/**
 * Transaction builders for CTF and NegRisk redemption
 */

import { encodeFunctionData, prepareEncodeFunctionData, zeroHash, createPublicClient, http, type Hex, type Address } from 'viem';
import { polygon } from 'viem/chains';
import type { Transaction } from './types.js';
import { CONFIG } from './config.js';
import { validators } from './utils.js';

export async function checkNegRiskApproval(
  rpcUrl: string,
  ownerAddress: Address,
  operatorAddress: Address
): Promise<boolean> {
  try {
    const publicClient = createPublicClient({
      chain: polygon,
      transport: http(rpcUrl)
    });
    const isApproved = await publicClient.readContract({
      address: CONFIG.contracts.negRiskCtf as Address,
      abi: CONFIG.abis.erc1155,
      functionName: 'isApprovedForAll',
      args: [ownerAddress, operatorAddress]
    });
    return isApproved as boolean;
  } catch {
    return false;
  }
}

export function createSetApprovalForAllTx(
  ctfAddress: Address,
  operatorAddress: Address,
  approved: boolean = true
): Transaction {
  if (!validators.isValidAddress(ctfAddress)) {
    throw new Error(`Invalid CTF address: ${ctfAddress}`);
  }
  if (!validators.isValidAddress(operatorAddress)) {
    throw new Error(`Invalid operator address: ${operatorAddress}`);
  }
  const data = encodeFunctionData({
    abi: CONFIG.abis.erc1155,
    functionName: 'setApprovalForAll',
    args: [operatorAddress, approved]
  });
  return {
    to: ctfAddress,
    data,
    value: '0'
  };
}

const ctfRedeemPrepared = prepareEncodeFunctionData({
  abi: CONFIG.abis.ctfRedeem,
  functionName: 'redeemPositions'
});

const negRiskRedeemPrepared = prepareEncodeFunctionData({
  abi: CONFIG.abis.negRiskRedeem,
  functionName: 'redeemPositions'
});

export function createCtfRedeemTx(conditionId: Hex): Transaction {
  if (!validators.isValidBytes32(conditionId)) {
    throw new Error(`Invalid condition ID: ${conditionId}`);
  }
  const data = encodeFunctionData({
    ...ctfRedeemPrepared,
    args: [CONFIG.contracts.usdc, zeroHash, conditionId, [1n, 2n]]
  });
  return {
    to: CONFIG.contracts.ctf as Address,
    data,
    value: '0'
  };
}

export function createNegRiskRedeemTx(conditionId: Hex, amounts: bigint[]): Transaction {
  if (!validators.isValidBytes32(conditionId)) {
    throw new Error(`Invalid condition ID: ${conditionId}`);
  }
  if (!Array.isArray(amounts) || amounts.length === 0) {
    throw new Error('Amounts must be a non-empty array');
  }
  for (const amount of amounts) {
    if (typeof amount !== 'bigint' || amount < 0n) {
      throw new Error(`Invalid amount: ${amount}. Must be non-negative bigint.`);
    }
  }
  const data = encodeFunctionData({
    ...negRiskRedeemPrepared,
    args: [conditionId, amounts]
  });
  return {
    to: CONFIG.contracts.negRiskAdapter as Address,
    data,
    value: '0'
  };
}

export function prepareNegRiskAmounts(outcomes: { outcomeIndex: number; size: number }[]): bigint[] {
  const amounts: bigint[] = [0n, 0n];
  for (const outcome of outcomes) {
    const scaled = Math.floor(outcome.size * 1e6);
    const amount = BigInt(Math.max(0, scaled));
    if (outcome.outcomeIndex === 0 || outcome.outcomeIndex === 1) {
      amounts[outcome.outcomeIndex] = amount;
    }
  }
  return amounts;
}
