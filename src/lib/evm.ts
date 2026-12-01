/**
 * Helper EVM murni (tidak ada I/O selain eth_call):
 * validasi address, format satuan token, deteksi delegasi EIP-7702 dari
 * `eth_getCode`, serta `balanceOf` / `allowance` ERC-20.
 */
import { KNOWN_DELEGATES, RISKY_SPENDERS } from "./chains";
import type { ChainInfo, TokenInfo } from "./chains";
import type { AccountKind } from "./types";
import { ethCall } from "./rpc";

export const MAX_UINT = BigInt(
  "0xffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff",
);
/** Allowance >= 2^255 dianggap tak terbatas. */
export const UNLIMITED_THRESHOLD = BigInt(2) ** BigInt(255);

export function isAddress(value: string): boolean {
  return /^0x[0-9a-fA-F]{40}$/.test(value);
}

function padAddress(address: string): string {
  return address.toLowerCase().replace(/^0x/, "").padStart(64, "0");
}

export { padAddress };

export function formatUnits(raw: bigint, decimals: number): string {
  const divisor = BigInt(10) ** BigInt(decimals);
  const whole = raw / divisor;
  const frac = raw % divisor;
  if (frac === BigInt(0)) return whole.toString();
  const fracStr = frac.toString().padStart(decimals, "0").replace(/0+$/, "");
  return `${whole.toString()}.${fracStr}`;
}

export function delegationInfo(code: string): {
  kind: AccountKind;
  target?: string;
  label?: string;
} {
  if (code === "0x") return { kind: "eoa" };
  const lower = code.toLowerCase();
  // Indikator delegasi EIP-7702: 0xef0100 || address (23 byte).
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

const BALANCE_OF = "0x70a08231";
const ALLOWANCE = "0xdd62ed3e";

/** Calldata balanceOf(owner) — dipakai untuk batch eth_call. */
export function balanceOfData(owner: string): string {
  return BALANCE_OF + padAddress(owner);
}

/** Calldata allowance(owner, spender) — dipakai untuk batch eth_call. */
export function allowanceData(owner: string, spender: string): string {
  return ALLOWANCE + padAddress(owner) + padAddress(spender);
}

export async function tokenBalance(
  chain: ChainInfo,
  token: TokenInfo,
  owner: string,
): Promise<bigint> {
  try {
    const hex = await ethCall(
      chain,
      token.address,
      BALANCE_OF + padAddress(owner),
    );
    return BigInt(hex);
  } catch {
    return BigInt(0);
  }
}

export async function tokenAllowance(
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

export { RISKY_SPENDERS };
