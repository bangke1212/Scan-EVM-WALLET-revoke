"use client";

import { shortAddress } from "@/lib/format";
import type { WatchItem } from "@/lib/watchlist";

interface WatchlistProps {
  items: WatchItem[];
  loading: boolean;
  onScan: (address: string) => void;
  onRemove: (address: string) => void;
  onRescanAll: () => void;
}

export default function Watchlist({
  items,
  loading,
  onScan,
  onRemove,
  onRescanAll,
}: WatchlistProps) {
  return (
    <section className="card">
      <div className="section-head">
        <h2>Watchlist saya</h2>
        <button
          type="button"
          onClick={onRescanAll}
          disabled={loading || items.length === 0}
        >
          Scan ulang semua
        </button>
      </div>
      {items.length === 0 ? (
        <p className="muted">
          Belum ada address. Scan sebuah address lalu tekan “Simpan ke
          watchlist” — daftar tersimpan di browser kamu sendiri.
        </p>
      ) : (
        <ul className="watchlist">
          {items.map((w) => (
            <li key={w.address}>
              <button
                type="button"
                className="link-button"
                onClick={() => onScan(w.address)}
              >
                {shortAddress(w.address)}
              </button>
              <span>
                {w.lastVerdict
                  ? `${w.lastVerdict} · skor ${w.lastScore}`
                  : "belum pernah di-scan"}
              </span>
              <button
                type="button"
                className="danger-link"
                onClick={() => onRemove(w.address)}
              >
                Hapus
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
