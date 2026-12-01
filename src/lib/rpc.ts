/**
 * Klien JSON-RPC minimal dengan fallback antar endpoint dan timeout.
 * Tidak ada API key — memakai RPC publik, dengan override opsional lewat
 * environment variable `RPC_<CHAIN_ID>` (daftar URL dipisah koma), mis.:
 *   RPC_BSC=https://bsc-dataseed.binance.org,https://bsc.publicnode.com
 */
import type { ChainInfo } from "./chains";

const RPC_TIMEOUT_MS = 8000;

/** Daftar RPC efektif untuk sebuah chain: override env dulu, lalu bawaan. */
export function getChainRpcs(chain: ChainInfo): string[] {
  const override = process.env[`RPC_${chain.id.toUpperCase()}`];
  const extra = override
    ? override
        .split(",")
        .map((u) => u.trim())
        .filter(Boolean)
    : [];
  return [...extra, ...chain.rpcs];
}

export async function rpcCall(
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

export async function ethCall(
  chain: ChainInfo,
  to: string,
  data: string,
): Promise<string> {
  return rpcCall(getChainRpcs(chain), "eth_call", [{ to, data }, "latest"]);
}

const RPC_BATCH_TIMEOUT_MS = 15000;

/**
 * JSON-RPC batch: banyak call dalam SATU HTTP request. Dipakai untuk
 * matriks allowance (puluhan eth_call per chain) supaya scan tidak
 * membanjiri RPC publik dengan puluhan request paralel — batch jauh lebih
 * cepat dan lebih ramah rate limit. Satu call yang gagal menghasilkan
 * null di posisinya, bukan menggagalkan seluruh batch. Bila endpoint
 * menolak batch, panggil RPC berikutnya; bila semua gagal, throw.
 */
export async function rpcBatch(
  rpcs: string[],
  calls: { method: string; params: unknown[] }[],
): Promise<(string | null)[]> {
  if (calls.length === 0) return [];
  let lastError: unknown = null;
  for (const url of rpcs) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), RPC_BATCH_TIMEOUT_MS);
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          calls.map((c, i) => ({
            jsonrpc: "2.0",
            id: i + 1,
            method: c.method,
            params: c.params,
          })),
        ),
        cache: "no-store",
        signal: controller.signal,
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json: unknown = await res.json();
      if (!Array.isArray(json)) throw new Error("RPC batch tanpa array");
      const out: (string | null)[] = new Array(calls.length).fill(null);
      for (const item of json as { id?: unknown; result?: unknown }[]) {
        const idx = (typeof item.id === "number" ? item.id : 0) - 1;
        if (idx >= 0 && idx < calls.length) {
          out[idx] = typeof item.result === "string" ? item.result : null;
        }
      }
      return out;
    } catch (err) {
      lastError = err;
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Semua RPC gagal");
}

/** Batch khusus eth_call: satu HTTP request untuk banyak (to, data). */
export async function ethCallBatch(
  chain: ChainInfo,
  calls: { to: string; data: string }[],
): Promise<(string | null)[]> {
  return rpcBatch(
    getChainRpcs(chain),
    calls.map((c) => ({
      method: "eth_call",
      params: [{ to: c.to, data: c.data }, "latest"],
    })),
  );
}
