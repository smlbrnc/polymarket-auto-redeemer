/**
 * Minimal utilities for redeemer
 */

export const validators = {
  isValidAddress(address: string): boolean {
    return /^0x[a-fA-F0-9]{40}$/.test(address);
  },
  isValidBytes32(hash: string): boolean {
    return /^0x[a-fA-F0-9]{64}$/.test(hash);
  }
};

export function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  errorMessage: string = 'Operation timed out'
): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error(errorMessage)), timeoutMs)
    )
  ]);
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function getWorkingRpcUrl(
  rpcUrls: readonly string[],
  timeoutMs: number = 5000
): Promise<string> {
  for (const url of rpcUrls) {
    try {
      const response = await withTimeout(
        fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ jsonrpc: '2.0', method: 'eth_blockNumber', params: [], id: 1 })
        }),
        timeoutMs,
        'RPC timeout'
      );
      if (response.ok) {
        const data = await response.json();
        if (data.result) {
          return url;
        }
      }
    } catch {
      continue;
    }
  }
  return rpcUrls[0];
}
