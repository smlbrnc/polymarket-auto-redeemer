/**
 * Static configuration (contracts, API URLs)
 */

import type { Address } from 'viem';

const ctfRedeemAbi = [
  {
    type: 'function',
    name: 'redeemPositions',
    inputs: [
      { name: 'collateralToken', type: 'address' },
      { name: 'parentCollectionId', type: 'bytes32' },
      { name: 'conditionId', type: 'bytes32' },
      { name: 'indexSets', type: 'uint256[]' }
    ],
    outputs: [],
    stateMutability: 'nonpayable'
  }
] as const;

const negRiskRedeemAbi = [
  {
    type: 'function',
    name: 'redeemPositions',
    inputs: [
      { internalType: 'bytes32', name: '_conditionId', type: 'bytes32' },
      { internalType: 'uint256[]', name: '_amounts', type: 'uint256[]' }
    ],
    outputs: [],
    stateMutability: 'nonpayable'
  }
] as const;

const erc1155Abi = [
  {
    type: 'function',
    name: 'isApprovedForAll',
    inputs: [
      { name: 'account', type: 'address' },
      { name: 'operator', type: 'address' }
    ],
    outputs: [{ type: 'bool' }],
    stateMutability: 'view'
  },
  {
    type: 'function',
    name: 'setApprovalForAll',
    inputs: [
      { name: 'operator', type: 'address' },
      { name: 'approved', type: 'bool' }
    ],
    outputs: [],
    stateMutability: 'nonpayable'
  }
] as const;

export const CONFIG = {
  api: {
    relayerUrl: 'https://relayer-v2.polymarket.com',
    dataApiUrl: 'https://data-api.polymarket.com',
    timeout: 30000
  },
  blockchain: {
    chainId: 137,
    rpcUrls: [
      'https://rpc.ankr.com/polygon/7453be2835474edefd8b75d549ca03b64fa82127539b7698db5b116a5c6df249',
      'https://polygon-rpc.com',
      'https://polygon.llamarpc.com',
      'https://polygon-bor-rpc.publicnode.com'
    ]
  },
  contracts: {
    ctf: '0x4D97DCd97eC945f40cF65F87097ACe5EA0476045' as Address,
    usdc: '0x2791Bca1f2de4661ED88A30C99A7a9449Aa84174' as Address,
    negRiskAdapter: '0xd91E80cF2E7be2e162c6513ceD06f1dD0dA35296' as Address,
    negRiskCtf: '0x4D97DCd97eC945f40cF65F87097ACe5EA0476045' as Address
  },
  abis: {
    ctfRedeem: ctfRedeemAbi,
    negRiskRedeem: negRiskRedeemAbi,
    erc1155: erc1155Abi
  },
  app: {
    redeemTimeout: 120,
    redemptionDelay: 2000
  }
} as const;
