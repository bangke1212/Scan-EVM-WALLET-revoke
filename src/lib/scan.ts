/**
 * Mesin scan: memanggil RPC publik (tanpa API key) untuk memeriksa satu
 * address EVM di satu chain:
 *  - eth_getCode  -> apakah EOA biasa, kontrak, atau terdelegasi EIP-7702
 *  - eth_getBalance / eth_getTransactionCount -> saldo & jumlah tx
 *  - balanceOf / allowance (eth_call) untuk token utama -> saldo token &
 *    approval ke spender berisiko (hanya dicek untuk token yang saldonya > 0,
 *    supaya tidak membanjiri RPC publik)
 */
import {
  CHAINS,
  KNOWN_DELEGATES,
  RISKY_SPENDERS,
  ZERO_ADDRESS,
} from "./chains";
import type { ChainInfo, TokenInfo } from "./chains";

export type AccountKind = "eoa" | "delegated" | "contract";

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
  score: number; // 0-100, makin besar makin berisiko
  verdict: "aman" | "waspada" | "berisiko" | "kritis";
  verdictText: string;
  chains: ChainScanResult[];
  scannedAt: string;
}

const RPC_TIMEOUT_MS = 8000;
const MAX_UINT = BigInt(
  "0xffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff",
);
const UNLIMITED_THRESHOLD = BigInt(2) ** BigInt(255);

function isAddress(value: string): boolean {
  return /^0x[0-9a-fA-F]{40}$/.test(value);
}

function padAddress(address: string): string {
  return address.toLowerCase().replace(/^0x/, "").padStart(64, "0");
}

function formatUnits(raw: bigint, decimals: number): string {
  const divisor = BigInt(10) ** BigInt(decimals);
  const whole = raw / divisor;
  const frac = raw % divisor;
  if (frac === BigInt(0)) return whole.toString();
  const fracStr = frac.toString().padStart(decimals, "0").replace(/0+$/, "");
  return `${whole.toString()}.${fracStr}`;
}

async function rpcCall(
  rpcs: string[],
  method: string,
  params: unknown[],
): Promise<string> {
  let lastError: unknown = null;
  for (const url of rpcs) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), RPC_TIMEOUT_MS);
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
        cache: "no-store",
        signal: controller.signal,
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = (await res.json()) as {
        result?: string;
        error?: { message?: string };
      };
      if (json.error) throw new Error(json.error.message ?? "RPC error");
      if (typeof json.result !== "string")
        throw new Error("RPC tanpa result");
      return json.result;
    } catch (err) {
      lastError = err;
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error("Semua RPC gagal");
}

async function ethCall(
  chain: ChainInfo,
  to: string,
  data: string,
): Promise<string> {
  return rpcCall(chain.rpcs, "eth_call", [
    { to, data },
    "latest",
  ]);
}

const BALANCE_OF = "0x70a08231";
const ALLOWANCE = "0xdd62ed3e";

async function tokenBalance(
  chain: ChainInfo,
  token: TokenInfo,
  owner: string,
): Promise<bigint> {
  try {
    const hex = await ethCall(chain, token.address, BALANCE_OF + padAddress(owner));
    return BigInt(hex);
  } catch {
    return BigInt(0);
  }
}

async function tokenAllowance(
  chain: ChainInfo,
  token: TokenInfo,
  owner: string,
  spender: string,
): Promise<bigint> {
  try {
    const hex = await ethCall(
      chain,
      token.address,
      ALLOWANCE + padAddress(owner) + padAddress(spender),
    );
    return BigInt(hex);
  } catch {
    return BigInt(0);
  }
}

function delegationInfo(code: string): {
  kind: AccountKind;
  target?: string;
  label?: string;
} {
  if (code === "0x") return { kind: "eoa" };
  const lower = code.toLowerCase();
  if (lower.startsWith("0xef0100") && lower.length === 48) {
    const target = `0x${lower.slice(8)}`;
    const known = KNOWN_DELEGATES[target.toLowerCase()];
    return {
      kind: "delegated",
      target,
      label: known ?? "TIDAK DIKENAL — anggap mencurigakan",
    };
  }
  return { kind: "contract" };
}

async function scanChain(
  chain: ChainInfo,
  address: string,
): Promise<ChainScanResult> {
  const base: ChainScanResult = {
    chainId: chain.id,
    chainName: chain.name,
    explorer: chain.explorer,
    ok: false,
    tokens: [],
    approvals: [],
    risks: [],
  };
  try {
    const [code, balanceHex, nonceHex] = await Promise.all([
      rpcCall(chain.rpcs, "eth_getCode", [address, "latest"]),
      rpcCall(chain.rpcs, "eth_getBalance", [address, "latest"]),
      rpcCall(chain.rpcs, "eth_getTransactionCount", [address, "latest"]),
    ]);

    const info = delegationInfo(code);
    const nativeBalance = BigInt(balanceHex);
    const txCount = parseInt(nonceHex, 16);

    base.ok = true;
    base.kind = info.kind;
    base.delegationTarget = info.target;
    base.delegationLabel = info.label;
    base.nativeBalance = formatUnits(nativeBalance, 18);
    base.nativeSymbol = chain.symbol;
    base.txCount = txCount;

    if (info.kind === "eoa") {
      base.kindLabel = "EOA biasa (tanpa code)";
    } else if (info.kind === "delegated") {
      base.kindLabel = "TERDELEGASI EIP-7702";
      if (info.label?.startsWith("TIDAK DIKENAL")) {
        base.risks.push(
          `Delegasi EIP-7702 ke kontrak TIDAK DIKENAL ${info.target} — pola klasik drain/phishing. Segera revoke.`,
        );
      } else {
        base.risks.push(
          `Delegasi EIP-7702 ke ${info.label}. Kontraknya resmi, tapi dompet ini bisa dieksekusi batch via relayer — jangan pernah sign pesan EIP-712 dari situs tak dikenal.`,
        );
      }
    } else {
      base.kindLabel = "Smart contract";
      base.risks.push(
        "Address ini adalah smart contract, bukan dompet biasa.",
      );
    }

    // Saldo token utama
    const holdings: TokenHolding[] = [];
    for (const token of chain.tokens) {
      const raw = await tokenBalance(chain, token, address);
      if (raw > BigInt(0)) {
        holdings.push({
          symbol: token.symbol,
          address: token.address,
          balance: formatUnits(raw, token.decimals),
          balanceRaw: raw.toString(),
        });
      }
    }
    base.tokens = holdings;

    // Approval hanya untuk token yang dimiliki
    for (const holding of holdings) {
      const token = chain.tokens.find(
        (t) => t.address.toLowerCase() === holding.address.toLowerCase(),
      );
      if (!token) continue;
      for (const spender of RISKY_SPENDERS) {
        const allowance = await tokenAllowance(
          chain,
          token,
          address,
          spender.address,
        );
        if (allowance > BigInt(0)) {
          const unlimited = allowance >= UNLIMITED_THRESHOLD;
          base.approvals.push({
            token: token.symbol,
            tokenAddress: token.address,
            spender: spender.address,
            spenderName: spender.name,
            allowance:
              allowance >= MAX_UINT
                ? "unlimited (2^256-1)"
                : formatUnits(allowance, token.decimals),
            unlimited,
          });
          if (unlimited) {
            base.risks.push(
              `Approval TAK TERBATAS: ${token.symbol} ke ${spender.name}. Spender bisa memindahkan semua ${token.symbol} kapan saja — revoke bila tidak dipakai.`,
            );
          }
        }
      }
    }

    if (txCount === 0 && nativeBalance === BigInt(0) && holdings.length === 0) {
      base.risks.push("Dompet kosong / belum pernah dipakai di chain ini.");
    }
    return base;
  } catch (err) {
    base.error =
      err instanceof Error ? err.message : "Gagal menghubungi RPC chain ini";
    return base;
  }
}

function scoreScan(results: ChainScanResult[]): {
  score: number;
  verdict: ScanSummary["verdict"];
  verdictText: string;
} {
  let score = 0;
  let unknownDelegation = false;
  let knownDelegation = false;
  let unlimitedCount = 0;

  for (const r of results) {
    if (!r.ok) continue;
    if (r.kind === "delegated") {
      if (r.delegationLabel?.startsWith("TIDAK DIKENAL")) {
        score += 60;
        unknownDelegation = true;
      } else {
        score += 25;
        knownDelegation = true;
      }
    }
    if (r.kind === "contract") score += 10;
    for (const a of r.approvals) {
      if (a.unlimited) {
        score += 15;
        unlimitedCount += 1;
      } else {
        score += 5;
      }
    }
  }
  score = Math.min(100, score);

  if (unknownDelegation) {
    return {
      score,
      verdict: "kritis",
      verdictText:
        "KRITIS: dompet terdelegasi EIP-7702 ke kontrak yang tidak dikenal. Ini pola drain/phishing. Pindahkan dana ke dompet baru dan revoke delegasi SEGERA.",
    };
  }
  if (score >= 50) {
    return {
      score,
      verdict: "berisiko",
      verdictText:
        "BERISIKO: ada approval tak terbatas atau delegasi aktif. Periksa daftar di bawah, revoke yang tidak dipakai, dan jangan sign pesan dari situs tak dikenal.",
    };
  }
  if (score >= 20) {
    return {
      score,
      verdict: "waspada",
      verdictText:
        knownDelegation
          ? "WASPADA: dompet terdelegasi ke kontrak resmi (Uniswap Calibur). Delegasinya sah, tapi dompet ini bisa dieksekusi via relayer — jaga baik-baik apa yang kamu sign."
          : "WASPADA: ada approval aktif ke spender pihak ketiga. Revoke approval yang sudah tidak dipakai.",
    };
  }
  return {
    score,
    verdict: "aman",
    verdictText:
      "AMAN (dari yang bisa dicek): tidak ada delegasi EIP-7702 mencurigakan dan tidak ada approval tak terbatas pada token utama. Tetap waspada — scan ini tidak bisa melihat approval token lain atau phishing di luar chain.",
  };
}

export async function scanAddress(
  address: string,
  chainIds?: string[],
): Promise<ScanSummary> {
  const normalized = address.trim();
  if (!isAddress(normalized)) {
    throw new Error("Address tidak valid. Format: 0x + 40 karakter hex.");
  }
  const selected =
    chainIds && chainIds.length > 0
      ? CHAINS.filter((c) => chainIds.includes(c.id))
      : CHAINS;
  const chains = selected.length > 0 ? selected : CHAINS;

  const results = await Promise.all(
    chains.map((chain) => scanChain(chain, normalized)),
  );
  const { score, verdict, verdictText } = scoreScan(results);
  return {
    address: normalized,
    score,
    verdict,
    verdictText,
    chains: results,
    scannedAt: new Date().toISOString(),
  };
}

export { ZERO_ADDRESS };
