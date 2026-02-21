/**
 * Type Definitions for Polymarket Auto Redeemer
 */

import type { Hex, Address as ViemAddress } from 'viem';

export type Address = ViemAddress;

export interface Outcome {
  outcome: string;
  outcomeIndex: number;
  size: number;
  value: number;
}

export interface Position {
  conditionId: Hex;
  title: string;
  negativeRisk: boolean;
  outcomes: Outcome[];
  totalValue: number;
  totalSize: number;
}

export interface RawPositionData {
  conditionId: string;
  title?: string;
  negativeRisk?: boolean;
  outcome?: string;
  outcomeIndex?: number | string;
  size?: number | string;
  currentValue?: number | string;
  redeemable?: boolean;
}

export interface RedemptionResult {
  success: boolean;
  txHash?: Hex;
  url?: string;
  error?: string;
}

export interface Transaction {
  to: Address;
  data: Hex;
  value: string;
}

export interface AppConfigFromFile {
  privateKey: string;
  proxyWallet: string;
  apiKey: string;
  apiSecret: string;
  apiPassphrase: string;
  rpcUrl: string;
  checkIntervalMinutes?: number;
  signatureType?: 1 | 2; // 1 = POLY_PROXY (Magic/Email), 2 = SAFE (MetaMask/Browser)
}

export interface RunRedeemResult {
  redeemed: number;
  total: number;
  transactions?: Hex[];
  error?: string;
}
