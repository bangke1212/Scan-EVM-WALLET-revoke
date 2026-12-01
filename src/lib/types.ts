/**
 * Tipe bersama untuk hasil scan. Tidak ada logika di sini — hanya bentuk data
 * yang dipakai API route, mesin scan, dan komponen UI.
 */

export type AccountKind = "eoa" | "delegated" | "contract";

export type Verdict = "aman" | "waspada" | "berisiko" | "kritis";

export interface TokenHolding {
  symbol: string;
  address: string;
  balance: string;
  balanceRaw: string;
}

export interface ApprovalFinding {
  token: string;
  tokenAddress: string;
  spender: string;
  spenderName: string;
  allowance: string;
  unlimited: boolean;
}

export interface ChainScanResult {
  chainId: string;
  chainName: string;
  explorer: string;
  ok: boolean;
  error?: string;
  kind?: AccountKind;
  kindLabel?: string;
  delegationTarget?: string;
  delegationLabel?: string;
  nativeBalance?: string;
  nativeSymbol?: string;
  txCount?: number;
  tokens: TokenHolding[];
  approvals: ApprovalFinding[];
  risks: string[];
}

export interface ScanSummary {
  address: string;
  /** 0–100, makin besar makin berisiko. */
  score: number;
  verdict: Verdict;
  verdictText: string;
  chains: ChainScanResult[];
  scannedAt: string;
  /** True bila hasil diambil dari cache server (TTL 60 detik). */
  cached?: boolean;
}
