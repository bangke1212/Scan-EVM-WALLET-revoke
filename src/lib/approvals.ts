/**
 * Pemeriksaan approval menyeluruh — bukan cuma token yang sedang dimiliki.
 * Tiga lapisan yang dipakai drainer 2026 (lihat Guide/README untuk kasusnya):
 *  1. ERC-20 `allowance` ke spender yang dicek — untuk SEMUA token utama,
 *     bukan hanya yang bersaldo > 0. Approval "tidur" (saldo token 0)
 *     tetap berbahaya: deposit di masa depan ikut bisa ditarik.
 *  2. Uniswap Permit2 — allowance token -> kontrak Permit2, plus
 *     sub-allowance per aplikasi di dalam Permit2.
 *  3. NFT `setApprovalForAll` — operator bisa memindahkan SEMUA NFT di
 *     sebuah koleksi, termasuk yang baru diterima nanti.
 * Semua lewat eth_call ke RPC publik, tanpa API key.
 */
import {
  DRAINER_ADDRESSES,
  NFT_COLLECTIONS,
  NFT_OPERATORS,
  PERMIT2_ADDRESS,
  PERMIT2_SPENDERS,
  RISKY_SPENDERS,
} from "./chains";
import type { ChainInfo, TokenInfo } from "./chains";
import { ethCall, ethCallBatch } from "./rpc";
import {
  MAX_UINT,
  UNLIMITED_THRESHOLD,
  allowanceData,
  formatUnits,
  padAddress,
  tokenAllowance,
} from "./evm";
import type {
  ApprovalFinding,
  NftApprovalFinding,
  Permit2Finding,
  SpenderKind,
} from "./types";

/** Jalankan janji dengan konkurensi terbatas supaya RPC publik tidak kebanjiran. */
export async function mapPool<T, R>(
  items: T[],
  size: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from(
    { length: Math.min(size, items.length) },
    async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    },
  );
  await Promise.all(workers);
  return out;
}

const IS_APPROVED_FOR_ALL_SELECTOR = "0xe985e9c5";
/** Permit2 `allowance(address owner, address token, address spender)` —
 *  selector dihitung dari keccak256 signature (terverifikasi 1 Des 2026). */
const PERMIT2_ALLOWANCE_SELECTOR = "0x927da105";

interface SpenderCheck {
  address: string;
  name: string;
  kind: SpenderKind;
  source: string;
}

/** Semua spender yang dicek allowance ERC-20-nya: protokol + denylist. */
function allSpenders(): SpenderCheck[] {
  return [
    ...RISKY_SPENDERS.map((s) => ({
      address: s.address,
      name: s.name,
      kind: s.kind,
      source: "erc20" as const,
    })),
    ...DRAINER_ADDRESSES.map((d) => ({
      address: d.address,
      name: d.name,
      kind: "drainer" as SpenderKind,
      source: "erc20" as const,
    })),
  ];
}

/**
 * Cek allowance SEMUA token utama ke semua spender yang dicek.
 * `holdings` dipakai hanya untuk menandai apakah approval-nya dormant
 * (token bersaldo 0) — bukan untuk menyaring.
 */
export async function checkTokenApprovals(
  chain: ChainInfo,
  address: string,
  holdings: { address: string }[],
): Promise<ApprovalFinding[]> {
  const spenders = allSpenders();
  const held = new Set(holdings.map((h) => h.address.toLowerCase()));
  const jobs: { token: TokenInfo; spender: SpenderCheck }[] = [];
  for (const token of chain.tokens) {
    for (const spender of spenders) jobs.push({ token, spender });
  }
  // Satu JSON-RPC batch untuk seluruh matriks; bila batch ditolak,
  // jatuh kembali ke panggilan satu per satu.
  let raws: (string | null)[];
  try {
    raws = await ethCallBatch(
      chain,
      jobs.map(({ token, spender }) => ({
        to: token.address,
        data: allowanceData(address, spender.address),
      })),
    );
  } catch {
    raws = await mapPool(jobs, 8, async ({ token, spender }) => {
      try {
        return await tokenAllowance(chain, token, address, spender.address)
          .then((v) => `0x${v.toString(16)}`)
          .catch(() => null);
      } catch {
        return null;
      }
    });
  }
  const findings: ApprovalFinding[] = [];
  jobs.forEach(({ token, spender }, i) => {
    const hex = raws[i];
    if (!hex) return;
    let allowance: bigint;
    try {
      allowance = BigInt(hex);
    } catch {
      return;
    }
    if (allowance === BigInt(0)) return;
    const unlimited = allowance >= UNLIMITED_THRESHOLD;
    findings.push({
      token: token.symbol,
      tokenAddress: token.address,
      spender: spender.address,
      spenderName: spender.name,
      allowance:
        allowance >= MAX_UINT
          ? "unlimited (2^256-1)"
          : formatUnits(allowance, token.decimals),
      unlimited,
      spenderKind: spender.kind,
      dormant: !held.has(token.address.toLowerCase()),
    });
  });
  return findings;
}

/** Decode hasil Permit2 `allowance`: (uint160 amount, uint48 expiration,
 *  uint48 nonce) — tiga word 32 byte. */
export function decodePermit2Allowance(
  hex: string,
): { amount: bigint; expiration: number; nonce: bigint } {
  const clean = hex.startsWith("0x") ? hex.slice(2) : hex;
  const padded = clean.padStart(192, "0");
  const amount = BigInt(`0x${padded.slice(0, 64)}`);
  // uint48 expiration tersimpan di 6 byte terakhir word kedua.
  const expiration = Number(BigInt(`0x${padded.slice(64, 128)}`));
  const nonce = BigInt(`0x${padded.slice(128, 192)}`);
  return { amount, expiration, nonce };
}

async function permit2SubAllowance(
  chain: ChainInfo,
  owner: string,
  token: string,
  spender: string,
): Promise<{ amount: bigint; expiration: number; nonce: bigint } | null> {
  try {
    const hex = await ethCall(
      chain,
      PERMIT2_ADDRESS,
      PERMIT2_ALLOWANCE_SELECTOR +
        padAddress(owner) +
        padAddress(token) +
        padAddress(spender),
    );
    return decodePermit2Allowance(hex);
  } catch {
    return null;
  }
}

/**
 * Cek Permit2: pertama allowance token -> kontrak Permit2 (gerbang masuk),
 * lalu sub-allowance tiap aplikasi di dalam Permit2. Sub-allowance aktif =
 * amount > 0 dan belum kedaluwarsa.
 */
export async function checkPermit2(
  chain: ChainInfo,
  address: string,
): Promise<Permit2Finding[]> {
  const now = Math.floor(Date.now() / 1000);
  // Ronde 1: allowance token -> Permit2 untuk semua token (satu batch).
  let toPermit2: (string | null)[];
  try {
    toPermit2 = await ethCallBatch(
      chain,
      chain.tokens.map((token) => ({
        to: token.address,
        data: allowanceData(address, PERMIT2_ADDRESS),
      })),
    );
  } catch {
    toPermit2 = await mapPool(chain.tokens, 8, async (token) => {
      try {
        const v = await tokenAllowance(chain, token, address, PERMIT2_ADDRESS);
        return `0x${v.toString(16)}`;
      } catch {
        return null;
      }
    });
  }
  const activeTokens = chain.tokens.filter((_, i) => {
    const hex = toPermit2[i];
    if (!hex) return false;
    try {
      return BigInt(hex) > BigInt(0);
    } catch {
      return false;
    }
  });
  if (activeTokens.length === 0) return [];

  // Ronde 2: sub-allowance tiap token aktif x tiap spender Permit2 (satu batch).
  const subJobs: { token: TokenInfo; spender: (typeof PERMIT2_SPENDERS)[number] }[] = [];
  for (const token of activeTokens) {
    for (const spender of PERMIT2_SPENDERS) subJobs.push({ token, spender });
  }
  let subRaws: (string | null)[];
  try {
    subRaws = await ethCallBatch(
      chain,
      subJobs.map(({ token, spender }) => ({
        to: PERMIT2_ADDRESS,
        data:
          PERMIT2_ALLOWANCE_SELECTOR +
          padAddress(address) +
          padAddress(token.address) +
          padAddress(spender.address),
      })),
    );
  } catch {
    subRaws = await mapPool(subJobs, 4, async ({ token, spender }) => {
      const sub = await permit2SubAllowance(chain, address, token.address, spender.address);
      if (!sub) return null;
      // Encode ulang sebagai hex mentah supaya decode di bawah seragam.
      const word = (n: bigint) => n.toString(16).padStart(64, "0");
      return `0x${word(sub.amount)}${word(BigInt(sub.expiration))}${word(sub.nonce)}`;
    });
  }

  const findings: Permit2Finding[] = [];
  activeTokens.forEach((token, ti) => {
    const hex = toPermit2[chain.tokens.indexOf(token)];
    const amount = hex ? BigInt(hex) : BigInt(0);
    const subs: Permit2Finding["subAllowances"] = [];
    PERMIT2_SPENDERS.forEach((spender, si) => {
      const raw = subRaws[ti * PERMIT2_SPENDERS.length + si];
      if (!raw) return;
      let decoded;
      try {
        decoded = decodePermit2Allowance(raw);
      } catch {
        return;
      }
      if (decoded.amount === BigInt(0)) return;
      const active = decoded.expiration === 0 || decoded.expiration > now;
      subs.push({
        spender: spender.address,
        spenderName: spender.name,
        amount:
          decoded.amount >= MAX_UINT
            ? "unlimited (2^256-1)"
            : formatUnits(decoded.amount, token.decimals),
        expiration: decoded.expiration,
        active,
      });
    });
    findings.push({
      token: token.symbol,
      tokenAddress: token.address,
      permit2Allowance:
        amount >= MAX_UINT
          ? "unlimited (2^256-1)"
          : formatUnits(amount, token.decimals),
      unlimited: amount >= UNLIMITED_THRESHOLD,
      subAllowances: subs,
    });
  });
  return findings;
}

/**
 * Cek `setApprovalForAll` NFT — hanya di Ethereum (koleksi besar ada di
 * sana). Operator yang disetujui bisa memindahkan SEMUA NFT di koleksi itu,
 * termasuk yang baru diterima nanti.
 */
export async function checkNftApprovals(
  chain: ChainInfo,
  address: string,
): Promise<NftApprovalFinding[]> {
  if (chain.id !== "ethereum") return [];
  const jobs: { collection: (typeof NFT_COLLECTIONS)[number]; operator: (typeof NFT_OPERATORS)[number] }[] = [];
  for (const collection of NFT_COLLECTIONS) {
    for (const operator of NFT_OPERATORS) jobs.push({ collection, operator });
  }
  let raws: (string | null)[];
  try {
    raws = await ethCallBatch(
      chain,
      jobs.map(({ collection, operator }) => ({
        to: collection.address,
        data:
          IS_APPROVED_FOR_ALL_SELECTOR +
          padAddress(address) +
          padAddress(operator.address),
      })),
    );
  } catch {
    raws = await mapPool(jobs, 8, async ({ collection, operator }) => {
      try {
        return await ethCall(
          chain,
          collection.address,
          IS_APPROVED_FOR_ALL_SELECTOR +
            padAddress(address) +
            padAddress(operator.address),
        );
      } catch {
        return null;
      }
    });
  }
  const findings: NftApprovalFinding[] = [];
  jobs.forEach(({ collection, operator }, i) => {
    const hex = raws[i];
    if (!hex) return;
    let approved = false;
    try {
      approved = BigInt(hex) !== BigInt(0);
    } catch {
      return;
    }
    if (!approved) return;
    findings.push({
      collection: collection.name,
      collectionAddress: collection.address,
      operator: operator.address,
      operatorName: operator.name,
    });
  });
  return findings;
}
