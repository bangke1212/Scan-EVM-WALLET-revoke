/**
 * Cek gejala leak — apakah riwayat transaksi address ini menunjukkan pola
 * dompet yang private key / seed-nya bocor?
 *
 * Jujur soal batasnya:
 *  - Leak-nya sendiri (key/seed bocor) TIDAK bisa dilihat dari chain —
 *    itu terjadi di luar chain. Yang bisa dilihat adalah GEJALANYA:
 *    pola sweeper (dana masuk lalu langsung disapu keluar ke address lain)
 *    dan dana yang mengalir ke address drainer yang dikenal.
 *  - Riwayat transaksi hanya bisa diambil lewat Blockscout v2 — sama
 *    seperti fitur relayer, hanya Ethereum + Optimism yang bisa diakses
 *    dari server ini. Chain lain: supported:false, cek manual di explorer.
 *  - "Tidak ada gejala" BUKAN jaminan key aman: key yang bocor tapi
 *    belum dipakai menyerang tidak meninggalkan jejak apa pun.
 *
 * Pola sweeper yang dideteksi: transfer masuk (native atau ERC-20)
 * bernilai > 0, lalu dalam 60 menit ada transfer keluar senilai >= 80%
 * dari yang masuk, ke address YANG BERBEDA dari pengirimnya. Transfer
 * bernilai 0, mint/burn (address nol), dan transfer NFT diabaikan.
 */
import { DRAINER_ADDRESSES } from "./chains";
import { BLOCKSCOUT_V2, fetchJson } from "./relayer";
import type { LeakInfo, LeakSignal } from "./types";

export const SWEEP_WINDOW_MS = 60 * 60 * 1000;
export const SWEEP_MIN_RATIO_NUM = 4; // >= 80% dari nilai masuk
export const SWEEP_MIN_RATIO_DEN = 5;

const ZERO = "0x0000000000000000000000000000000000000000";

export interface RawTx {
  hash: string;
  status?: string;
  timestamp?: string;
  from?: { hash: string };
  to?: { hash: string };
  value?: string;
}

export interface RawTokenTransfer {
  timestamp?: string;
  from?: { hash: string };
  to?: { hash: string };
  token_type?: string;
  token?: { address_hash?: string; symbol?: string };
  total?: { value?: string | null };
}

interface Flow {
  ts: number;
  from: string;
  to: string;
  value: bigint;
  label: string;
  hash: string;
}

function toFlow(
  ts: string | undefined,
  from: string | undefined,
  to: string | undefined,
  value: string | undefined | null,
  label: string,
  hash: string,
): Flow | null {
  if (!ts || !from || !to || value == null) return null;
  const t = Date.parse(ts);
  if (Number.isNaN(t)) return null;
  let v: bigint;
  try {
    v = BigInt(value);
  } catch {
    return null;
  }
  if (v <= BigInt(0)) return null;
  const f = from.toLowerCase();
  const tt = to.toLowerCase();
  if (f === ZERO || tt === ZERO) return null; // mint/burn
  return { ts: t, from: f, to: tt, value: v, label, hash };
}

/** Hitung kejadian sapu: tiap transfer masuk yang diikuti transfer keluar
 *  >= 80% nilainya dalam 60 menit, ke address berbeda dari pengirimnya.
 *  Tiap transfer keluar hanya dipakai sekali. */
function countSweeps(incoming: Flow[], outgoing: Flow[]): Flow[][] {
  const used = new Set<number>();
  const sweeps: Flow[][] = [];
  const sortedOut = [...outgoing].sort((a, b) => a.ts - b.ts);
  for (const inc of [...incoming].sort((a, b) => a.ts - b.ts)) {
    for (let i = 0; i < sortedOut.length; i++) {
      if (used.has(i)) continue;
      const out = sortedOut[i];
      if (out.ts < inc.ts || out.ts - inc.ts > SWEEP_WINDOW_MS) continue;
      if (out.to === inc.from) continue; // balik ke pengirim = bukan sapu
      if (out.to === inc.to) continue; // ke diri sendiri
      if (out.value * BigInt(SWEEP_MIN_RATIO_DEN) < inc.value * BigInt(SWEEP_MIN_RATIO_NUM)) continue;
      used.add(i);
      sweeps.push([inc, out]);
      break;
    }
  }
  return sweeps;
}

/** Fungsi murni — mudah diuji tanpa network. */
export function analyzeLeak(
  address: string,
  nativeTxs: RawTx[],
  tokenTransfers: RawTokenTransfer[],
): { signals: LeakSignal[]; sweepCount: number; drainerOutflow: boolean } {
  const me = address.toLowerCase();
  const drainers = new Map(
    DRAINER_ADDRESSES.map((d) => [d.address.toLowerCase(), d.name]),
  );
  const signals: LeakSignal[] = [];

  // --- Aliran native (ETH) ---
  const nativeIn: Flow[] = [];
  const nativeOut: Flow[] = [];
  for (const tx of nativeTxs) {
    if (tx.status && tx.status !== "ok") continue;
    const flow = toFlow(tx.timestamp, tx.from?.hash, tx.to?.hash, tx.value, "native", tx.hash);
    if (!flow) continue;
    if (flow.to === me) nativeIn.push(flow);
    if (flow.from === me) nativeOut.push(flow);
  }

  // --- Aliran token ERC-20, dikelompokkan per token ---
  const tokenIn = new Map<string, Flow[]>();
  const tokenOut = new Map<string, Flow[]>();
  for (const t of tokenTransfers) {
    if (t.token_type && t.token_type !== "ERC-20") continue; // NFT diabaikan
    const key = (t.token?.address_hash ?? t.token?.symbol ?? "").toLowerCase();
    if (!key) continue;
    const flow = toFlow(
      t.timestamp,
      t.from?.hash,
      t.to?.hash,
      t.total?.value,
      t.token?.symbol ?? "token",
      "",
    );
    if (!flow) continue;
    if (flow.to === me) {
      const arr = tokenIn.get(key) ?? [];
      arr.push(flow);
      tokenIn.set(key, arr);
    }
    if (flow.from === me) {
      const arr = tokenOut.get(key) ?? [];
      arr.push(flow);
      tokenOut.set(key, arr);
    }
  }

  // --- Dana keluar ke address drainer yang dikenal ---
  let drainerOutflow = false;
  const drainerHits: string[] = [];
  for (const out of [...nativeOut, ...[...tokenOut.values()].flat()]) {
    const name = drainers.get(out.to);
    if (name && !drainerHits.includes(name)) {
      drainerHits.push(name);
      drainerOutflow = true;
    }
  }
  if (drainerOutflow) {
    signals.push({
      level: "critical",
      label: "Dana keluar ke alamat DRAINER yang dikenal",
      detail: `Dana dari dompet ini pernah mengalir ke ${drainerHits.join(", ")} — address yang dilaporkan publik sebagai penipu.`,
    });
  }

  // --- Pola sweeper ---
  const sweeps = countSweeps(nativeIn, nativeOut);
  for (const [key, ins] of tokenIn) {
    sweeps.push(...countSweeps(ins, tokenOut.get(key) ?? []));
  }
  const sweepCount = sweeps.length;
  if (sweepCount >= 2) {
    const first = sweeps[0];
    signals.push({
      level: "critical",
      label: `Pola sweeper terdeteksi — ${sweepCount} kejadian`,
      detail:
        `Dana masuk lalu disapu keluar dalam 60 menit ke address lain ` +
        `(${sweepCount} kali, contoh: ${first[0].label} masuk lalu keluar ` +
        `ke ${first[1].to.slice(0, 10)}…). Ini pola klasik dompet yang ` +
        `private key / seed-nya bocor. Pindahkan dana ke dompet fresh SEGERA.`,
    });
  } else if (sweepCount === 1) {
    signals.push({
      level: "warning",
      label: "Satu kejadian sapu dana",
      detail:
        "Sekali dana masuk lalu keluar cepat ke address lain. Bisa jadi " +
        "kebetulan (mis. pindah dana sendiri), tapi pantau — kalau " +
        "terulang, anggap key bocor.",
    });
  }

  return { signals, sweepCount, drainerOutflow };
}

async function fetchPages<T>(
  baseUrl: string,
  maxPages = 2,
): Promise<T[]> {
  const items: T[] = [];
  let url: string | null = baseUrl;
  for (let page = 0; page < maxPages && url; page++) {
    const data = (await fetchJson(url)) as {
      items?: T[];
      next_page_params?: Record<string, string | number>;
    } | null;
    if (!data?.items) break;
    items.push(...data.items);
    const np = data.next_page_params;
    url = np
      ? `${baseUrl}&${new URLSearchParams(
          Object.fromEntries(
            Object.entries(np).map(([k, v]) => [k, String(v)]),
          ),
        ).toString()}`
      : null;
  }
  return items;
}

/** Cek gejala leak untuk satu chain (hanya Ethereum + Optimism). */
export async function checkLeak(
  chainId: string,
  address: string,
): Promise<LeakInfo> {
  const endpoint = BLOCKSCOUT_V2[chainId];
  if (!endpoint) {
    return { supported: false, checked: false, signals: [], sweepCount: 0, drainerOutflow: false };
  }
  try {
    const [nativeTxs, tokenTransfers] = await Promise.all([
      fetchPages<RawTx>(`${endpoint.api}/addresses/${address}/transactions`),
      fetchPages<RawTokenTransfer>(`${endpoint.api}/addresses/${address}/token-transfers`),
    ]);
    const { signals, sweepCount, drainerOutflow } = analyzeLeak(
      address,
      nativeTxs,
      tokenTransfers,
    );
    return { supported: true, checked: true, signals, sweepCount, drainerOutflow };
  } catch {
    return { supported: true, checked: false, signals: [], sweepCount: 0, drainerOutflow: false };
  }
}
