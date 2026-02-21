/**
 * Redeemer logic: fetch positions and run redemption
 */

import { createWalletClient, http, type Hex, type WalletClient, type Address } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { polygon } from 'viem/chains';
import { RelayClient, RelayerTxType } from '@polymarket/builder-relayer-client';
import { BuilderConfig, type BuilderApiKeyCreds } from '@polymarket/builder-signing-sdk';

import { CONFIG } from './config.js';
import { createCtfRedeemTx, createNegRiskRedeemTx, prepareNegRiskAmounts, checkNegRiskApproval, createSetApprovalForAllTx } from './transactions.js';
import { validators, withTimeout, sleep, getWorkingRpcUrl } from './utils.js';
import type { Position, RawPositionData, RedemptionResult, AppConfigFromFile, RunRedeemResult } from './types.js';

const TRANSACTION_STATE_FAILED = 'STATE_FAILED';

async function fetchPositionsFromApi(walletAddress: string): Promise<RawPositionData[]> {
  const url = `${CONFIG.api.dataApiUrl}/positions?user=${walletAddress}&sizeThreshold=0.01&redeemable=true&limit=100&offset=0`;
  const response = await withTimeout(
    fetch(url, {
      headers: { 'User-Agent': 'Polymarket-Auto-Redeemer/1.0', Accept: 'application/json' }
    }),
    CONFIG.api.timeout,
    'Data API request timed out'
  );
  if (!response.ok) {
    const text = await response.text().catch(() => 'Unknown error');
    throw new Error(`Data API error ${response.status}: ${text}`);
  }
  const data: unknown = await response.json();
  if (!Array.isArray(data)) throw new Error('Invalid API response: expected array');
  return data as RawPositionData[];
}

/**
 * Fetch and group redeemable positions by conditionId
 */
export async function getRedeemablePositions(walletAddress: string): Promise<Position[]> {
  if (!validators.isValidAddress(walletAddress)) {
    throw new Error(`Invalid wallet address: ${walletAddress}`);
  }
  const positions = await fetchPositionsFromApi(walletAddress);
  const byCondition = new Map<string, Position>();

  for (const pos of positions) {
    if (!pos.conditionId || !validators.isValidBytes32(pos.conditionId)) continue;
    if (pos.redeemable === false) continue;

    const cid = pos.conditionId;
    if (!byCondition.has(cid)) {
      byCondition.set(cid, {
        conditionId: cid as Hex,
        title: pos.title || 'Unknown Market',
        negativeRisk: Boolean(pos.negativeRisk),
        outcomes: [],
        totalValue: 0,
        totalSize: 0
      });
    }
    const group = byCondition.get(cid)!;
    const outcome = {
      outcome: pos.outcome || 'Unknown',
      outcomeIndex: Number(pos.outcomeIndex) || 0,
      size: Math.max(0, Number(pos.size) || 0),
      value: Math.max(0, Number(pos.currentValue) || 0)
    };
    group.outcomes.push(outcome);
    group.totalValue += outcome.value;
    group.totalSize += outcome.size;
  }

  return Array.from(byCondition.values());
}

/**
 * Ensure NegRiskAdapter has approval to transfer CTF tokens on behalf of proxyWallet
 */
async function ensureNegRiskApproval(
  client: RelayClient,
  rpcUrl: string,
  proxyWallet: Address
): Promise<{ approved: boolean; txHash?: string }> {
  const isApproved = await checkNegRiskApproval(
    rpcUrl,
    proxyWallet,
    CONFIG.contracts.negRiskAdapter as Address
  );

  if (isApproved) {
    return { approved: true };
  }
  
  const approvalTx = createSetApprovalForAllTx(
    CONFIG.contracts.negRiskCtf as Address,
    CONFIG.contracts.negRiskAdapter as Address,
    true
  );

  try {
    const response = await withTimeout(
      client.execute([approvalTx], 'Approve NegRiskAdapter'),
      CONFIG.app.redeemTimeout * 1000,
      'Approval transaction timed out'
    );
    const result = (await response.wait()) as { transactionHash?: string; state?: string } | null;
    
    if (result?.transactionHash && result.state !== TRANSACTION_STATE_FAILED) {
      return { approved: true, txHash: result.transactionHash };
    }
    return { approved: false };
  } catch {
    return { approved: false };
  }
}

/**
 * Run redemption for all redeemable positions using provided config
 */
export async function runRedeem(config: AppConfigFromFile): Promise<RunRedeemResult> {
  const rpcUrls = config.rpcUrl 
    ? [config.rpcUrl, ...CONFIG.blockchain.rpcUrls] 
    : CONFIG.blockchain.rpcUrls;
  const rpcUrl = await getWorkingRpcUrl(rpcUrls);
  console.log('[REDEEM] Using RPC:', rpcUrl);
  
  const account = privateKeyToAccount(config.privateKey as Hex);
  const wallet: WalletClient = createWalletClient({
    account,
    chain: polygon,
    transport: http(rpcUrl)
  });

  const builderCreds: BuilderApiKeyCreds = {
    key: config.apiKey,
    secret: config.apiSecret,
    passphrase: config.apiPassphrase
  };
  const builderConfig = new BuilderConfig({ localBuilderCreds: builderCreds });
  
  // Determine wallet type: 1 = PROXY (Magic/Email), 2 = SAFE (MetaMask)
  const signatureType = config.signatureType || 2; // Default to SAFE
  const relayerTxType = signatureType === 1 ? RelayerTxType.PROXY : RelayerTxType.SAFE;
  
  const client = new RelayClient(
    CONFIG.api.relayerUrl,
    CONFIG.blockchain.chainId,
    wallet,
    builderConfig,
    relayerTxType
  );

  const allPositions = await getRedeemablePositions(config.proxyWallet);
  const positions = allPositions.filter(p => p.totalValue > 0);
  if (positions.length === 0) {
    return { redeemed: 0, total: 0 };
  }

  const negRiskPositions = positions.filter(p => p.negativeRisk);
  const targetProxyWallet = config.proxyWallet as Address;
  
  if (negRiskPositions.length > 0) {
    const approvalResult = await ensureNegRiskApproval(client, rpcUrl, targetProxyWallet);
    if (approvalResult.txHash) {
      await sleep(CONFIG.app.redemptionDelay);
    }
  }

  const results: RedemptionResult[] = [];
  for (let i = 0; i < positions.length; i++) {
    const pos = positions[i]!;
    const title = (pos.title || 'Unknown').substring(0, 30);
    let tx;
    if (pos.negativeRisk) {
      const amounts = prepareNegRiskAmounts(pos.outcomes);
      tx = createNegRiskRedeemTx(pos.conditionId, amounts);
    } else {
      tx = createCtfRedeemTx(pos.conditionId);
    }
    try {
      const response = await withTimeout(
        client.execute([tx], `Redeem: ${title}`),
        CONFIG.app.redeemTimeout * 1000,
        'Relayer execution timed out'
      );
      const result = (await response.wait()) as { transactionHash?: string; state?: string } | null;
      if (result?.transactionHash) {
        const url = `https://polygonscan.com/tx/${result.transactionHash}`;
        const success = result.state !== TRANSACTION_STATE_FAILED;
        results.push({ success, txHash: result.transactionHash as Hex, url });
      } else {
        results.push({ success: false, error: 'No transaction hash' });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      results.push({ success: false, error: msg });
    }
    if (i < positions.length - 1) await sleep(CONFIG.app.redemptionDelay);
  }

  const successCount = results.filter((r) => r.success).length;
  const transactions = results.filter((r) => r.txHash).map((r) => r.txHash!);
  return { redeemed: successCount, total: positions.length, transactions };
}
