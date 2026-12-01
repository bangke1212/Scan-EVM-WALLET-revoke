"use client";

import { useCallback, useEffect, useState } from "react";
import { CHAINS } from "@/lib/chains";
import { isAddress } from "@/lib/evm";
import type { ScanSummary } from "@/lib/types";
import {
  loadWatchlist,
  saveWatchlist,
} from "@/lib/watchlist";
import type { WatchItem } from "@/lib/watchlist";
import ScanForm from "@/components/ScanForm";
import ScanResults from "@/components/ScanResults";
import Watchlist from "@/components/Watchlist";
import Guide from "@/components/Guide";

const EXAMPLE_ADDRESS = "0xD1a8b5B354Efa117b55b26e9682988009E948128";

export default function Home() {
  const [address, setAddress] = useState("");
  const [selectedChains, setSelectedChains] = useState<string[]>(
    CHAINS.map((c) => c.id),
  );
  const [loading, setLoading] = useState(false);
  const [scanError, setScanError] = useState("");
  const [result, setResult] = useState<ScanSummary | null>(null);
  const [watchlist, setWatchlistState] = useState<WatchItem[]>([]);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    setWatchlistState(loadWatchlist());
  }, []);

  const persistWatchlist = useCallback((items: WatchItem[]) => {
    setWatchlistState(items);
    saveWatchlist(items);
  }, []);

  const runScan = useCallback(async (target: string, chains?: string[]) => {
    setLoading(true);
    setScanError("");
    setNotice("");
    try {
      const res = await fetch("/api/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ address: target, chains }),
      });
      const data = (await res.json()) as ScanSummary & { error?: string };
      if (!res.ok || data.error) {
        throw new Error(data.error ?? `Scan gagal (HTTP ${res.status})`);
      }
      setResult(data);
      setWatchlistState((prev) => {
        const updated = prev.map((w) =>
          w.address.toLowerCase() === data.address.toLowerCase()
            ? {
                ...w,
                lastScore: data.score,
                lastVerdict: data.verdict,
                lastScannedAt: data.scannedAt,
              }
            : w,
        );
        saveWatchlist(updated);
        return updated;
      });
    } catch (err) {
      setScanError(
        err instanceof Error ? err.message : "Scan gagal tanpa keterangan",
      );
      setResult(null);
    } finally {
      setLoading(false);
    }
  }, []);

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAddress(address.trim())) {
      setScanError("Address tidak valid. Format: 0x + 40 karakter hex.");
      return;
    }
    void runScan(address.trim(), selectedChains);
  };

  const toggleChain = (id: string) => {
    setSelectedChains((prev) =>
      prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id],
    );
  };

  const addToWatchlist = () => {
    if (!result) return;
    const addr = result.address;
    if (
      watchlist.some((w) => w.address.toLowerCase() === addr.toLowerCase())
    ) {
      setNotice("Address ini sudah ada di watchlist.");
      return;
    }
    const item: WatchItem = {
      address: addr,
      addedAt: new Date().toISOString(),
      lastScore: result.score,
      lastVerdict: result.verdict,
      lastScannedAt: result.scannedAt,
    };
    persistWatchlist([item, ...watchlist]);
    setNotice(
      "Disimpan ke watchlist. Scan ulang berkala dari daftar di bawah.",
    );
  };

  const removeFromWatchlist = (addr: string) => {
    persistWatchlist(
      watchlist.filter((w) => w.address.toLowerCase() !== addr.toLowerCase()),
    );
  };

  const rescanAll = () => {
    if (watchlist.length === 0) return;
    void (async () => {
      for (const item of watchlist) {
        await runScan(item.address);
      }
      setNotice("Semua address di watchlist sudah di-scan ulang.");
    })();
  };

  return (
    <main className="container">
      <header className="hero">
        <div className="hero-banner">
          <img
            src="/dolphin-hero.webp"
            alt="Dua lumba-lumba melompat dari laut biru jernih"
          />
          <div className="hero-text">
            <h1>🐬 Scan EVM Wallet</h1>
            <p>
              Cek address EVM apa pun di 6 chain — delegasi EIP-7702, approval
              token tak terbatas, saldo &amp; token — sebelum terlambat. Tanpa
              connect wallet, tanpa API key, tanpa private key.
            </p>
          </div>
        </div>
      </header>

      <section className="card">
        <ScanForm
          address={address}
          onAddressChange={setAddress}
          selectedChains={selectedChains}
          onToggleChain={toggleChain}
          loading={loading}
          onSubmit={onSubmit}
          onExample={() => {
            setAddress(EXAMPLE_ADDRESS);
            void runScan(EXAMPLE_ADDRESS, selectedChains);
          }}
        />
        {scanError && <p className="error">{scanError}</p>}
        {notice && <p className="notice">{notice}</p>}
      </section>

      {result && (
        <ScanResults result={result} onSaveToWatchlist={addToWatchlist} />
      )}

      <Watchlist
        items={watchlist}
        loading={loading}
        onScan={(addr) => {
          setAddress(addr);
          void runScan(addr, selectedChains);
        }}
        onRemove={removeFromWatchlist}
        onRescanAll={rescanAll}
      />

      <Guide />
    </main>
  );
}
