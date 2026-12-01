/**
 * Watchlist: daftar address yang dipantau, tersimpan di localStorage
 * browser pengguna sendiri (tidak ada server / database di v1).
 */
import type { Verdict } from "./types";

export interface WatchItem {
  address: string;
  addedAt: string;
  lastScore: number | null;
  lastVerdict: Verdict | null;
  lastScannedAt: string | null;
}

const WATCH_KEY = "evm-shield-watchlist-v1";

export function loadWatchlist(): WatchItem[] {
  try {
    const raw = localStorage.getItem(WATCH_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as WatchItem[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveWatchlist(items: WatchItem[]): void {
  try {
    localStorage.setItem(WATCH_KEY, JSON.stringify(items));
  } catch {
    // penyimpanan penuh / tidak tersedia — watchlist tetap tampil di sesi ini
  }
}
