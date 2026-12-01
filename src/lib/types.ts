/**
 * Tipe bersama untuk hasil scan. Tidak ada logika di sini — hanya bentuk data
 * yang dipakai API route, mesin scan, dan komponen UI.
 */

export type AccountKind = "eoa" | "delegated" | "contract";

export type Verdict = "aman" | "waspada" | "berisiko" | "kritis";

/** Klasifikasi spender dari sudut pandang risiko drain. */
export type SpenderKind = "safe" | "risky" | "drainer";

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
  /** safe = protokol terkenal; risky = lapisan approval bersama (Permit2);
   *  drainer = alamat yang dilaporkan publik sebagai penipu. */
  spenderKind: SpenderKind;
  /** True bila tokennya sendiri bersaldo 0 — approval "tidur" yang tetap
   *  berbahaya karena deposit di masa depan ikut bisa ditarik. */
  dormant: boolean;
}

/** Temuan seputar Uniswap Permit2 (lapisan approval bersama). */
export interface Permit2Finding {
  token: string;
  tokenAddress: string;
  /** Allowance token -> kontrak Permit2 (gerbang masuk semua sub-allowance). */
  permit2Allowance: string;
  unlimited: boolean;
  subAllowances: {
    spender: string;
    spenderName: string;
    amount: string;
    /** Epoch detik; 0 = tidak ada batas yang terbaca. */
    expiration: number;
    active: boolean;
  }[];
}

/** Approval operator NFT (ERC-721/1155 setApprovalForAll). */
export interface NftApprovalFinding {
  collection: string;
  collectionAddress: string;
  operator: string;
  operatorName: string;
}

export interface ScoreBreakdownItem {
  label: string;
  points: number;
  detail?: string;
}

/** Transaksi delegasi EIP-7702 yang memasang code ke dompet ini + relayer
 *  yang mengirimnya. `supported: false` = explorer chain ini tidak bisa
 *  diakses dari server (cek manual di explorer). */
export interface RelayerInfo {
  supported: boolean;
  found?: boolean;
  hash?: string;
  /** Pengirim tx delegasi — inilah "relayer"-nya. */
  relayer?: string;
  timestamp?: string;
  delegate?: string;
  explorer?: string;
}

/** Sinyal gejala leak (pola sweeper / dana ke drainer) di satu chain. */
export interface LeakSignal {
  level: "critical" | "warning";
  label: string;
  detail: string;
}

/** Hasil cek gejala leak dari riwayat transaksi (Blockscout v2).
 *  `supported: false` = explorer chain ini tidak bisa diakses dari server.
 *  `checked: false` = didukung tapi riwayat gagal diambil (jangan vonis). */
export interface LeakInfo {
  supported: boolean;
  checked: boolean;
  signals: LeakSignal[];
  sweepCount: number;
  drainerOutflow: boolean;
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
  relayer?: RelayerInfo;
  leak?: LeakInfo;
  nativeBalance?: string;
  nativeSymbol?: string;
  txCount?: number;
  tokens: TokenHolding[];
  approvals: ApprovalFinding[];
  permit2: Permit2Finding[];
  nftApprovals: NftApprovalFinding[];
  risks: string[];
}

export interface ScanSummary {
  address: string;
  /** 0–100, makin besar makin berisiko. */
  score: number;
  verdict: Verdict;
  verdictText: string;
  /** Rincian per kategori supaya skornya bisa dijelaskan, bukan angka ajaib. */
  breakdown: ScoreBreakdownItem[];
  chains: ChainScanResult[];
  scannedAt: string;
  /** True bila hasil diambil dari cache server (TTL 60 detik). */
  cached?: boolean;
}
