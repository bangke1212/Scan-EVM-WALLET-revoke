import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { CHAINS } from "@/lib/chains";
import { isAddress } from "@/lib/evm";
import { scanAddress } from "@/lib/scan";
import type { ScanSummary } from "@/lib/types";

export const maxDuration = 60;

/**
 * Pengaman sederhana di level route (per instance server):
 *  - rate limit 30 request / menit / IP — melindungi RPC publik dari banjiran
 *  - cache hasil scan 60 detik per (address, chain) — scan ulang yang sama
 *    tidak memanggil RPC lagi
 * Catatan: ini penyimpanan in-memory per instance; di serverless tiap
 * instance punya salinannya sendiri. Untuk limit global, pakai Upstash
 * Redis / Vercel KV.
 */
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX = 30;
const CACHE_TTL_MS = 60_000;

const rateLimitHits = new Map<string, number[]>();
const scanCache = new Map<string, { summary: ScanSummary; expiresAt: number }>();

function clientIp(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim() ?? "unknown";
  return "unknown";
}

function rateLimited(ip: string): boolean {
  const now = Date.now();
  const hits = (rateLimitHits.get(ip) ?? []).filter(
    (t) => now - t < RATE_LIMIT_WINDOW_MS,
  );
  if (hits.length >= RATE_LIMIT_MAX) {
    rateLimitHits.set(ip, hits);
    return true;
  }
  hits.push(now);
  rateLimitHits.set(ip, hits);
  return false;
}

function cacheKey(address: string, chains: string[] | undefined): string {
  const sorted = [...(chains ?? CHAINS.map((c) => c.id))].sort().join(",");
  return `${address.toLowerCase()}|${sorted}`;
}

export async function POST(request: NextRequest) {
  if (rateLimited(clientIp(request))) {
    return NextResponse.json(
      { error: "Terlalu banyak request. Coba lagi semenit lagi." },
      { status: 429, headers: { "Retry-After": "60" } },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Body harus JSON." }, { status: 400 });
  }
  if (typeof body !== "object" || body === null) {
    return NextResponse.json({ error: "Body harus objek JSON." }, { status: 400 });
  }
  const { address, chains } = body as {
    address?: unknown;
    chains?: unknown;
  };
  if (typeof address !== "string" || !isAddress(address.trim())) {
    return NextResponse.json(
      { error: "Address tidak valid. Format: 0x + 40 karakter hex." },
      { status: 400 },
    );
  }
  const knownIds = new Set(CHAINS.map((c) => c.id));
  let chainIds: string[] | undefined;
  if (chains !== undefined) {
    if (!Array.isArray(chains)) {
      return NextResponse.json(
        { error: "chains harus array berisi id chain." },
        { status: 400 },
      );
    }
    const cleaned = [...new Set(chains.filter((c): c is string => typeof c === "string"))];
    if (cleaned.length === 0 || cleaned.length > CHAINS.length) {
      return NextResponse.json(
        { error: `chains harus berisi 1–${CHAINS.length} id chain.` },
        { status: 400 },
      );
    }
    if (cleaned.some((c) => !knownIds.has(c))) {
      return NextResponse.json(
        { error: `id chain tidak dikenal. Pilihan: ${CHAINS.map((c) => c.id).join(", ")}.` },
        { status: 400 },
      );
    }
    chainIds = cleaned;
  }

  const key = cacheKey(address.trim(), chainIds);
  const cached = scanCache.get(key);
  if (cached && cached.expiresAt > Date.now()) {
    return NextResponse.json({ ...cached.summary, cached: true });
  }

  try {
    const summary = await scanAddress(address.trim(), chainIds);
    scanCache.set(key, { summary, expiresAt: Date.now() + CACHE_TTL_MS });
    return NextResponse.json(summary);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Scan gagal tanpa keterangan";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
