"use client";

import { useCallback, useEffect, useState } from "react";
import { CHAINS } from "@/lib/chains";
import type { ScanSummary } from "@/lib/scan";

const EXAMPLE_ADDRESS = "0xD1a8b5B354Efa117b55b26e9682988009E948128";

interface WatchItem {
  address: string;
  addedAt: string;
  lastScore: number | null;
  lastVerdict: string | null;
  lastScannedAt: string | null;
}

const WATCH_KEY = "evm-shield-watchlist-v1";

function loadWatchlist(): WatchItem[] {
  try {
    const raw = localStorage.getItem(WATCH_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as WatchItem[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function verdictClass(v: string): string {
  if (v === "kritis") return "badge badge-critical";
  if (v === "berisiko") return "badge badge-risky";
  if (v === "waspada") return "badge badge-warn";
  return "badge badge-safe";
}

function shortAddress(a: string): string {
  return `${a.slice(0, 6)}...${a.slice(-4)}`;
}

export default function Home() {
  const [address, setAddress] = useState("");
  const [selectedChains, setSelectedChains] = useState<string[]>(
    CHAINS.map((c) => c.id),
  );
  const [loading, setLoading] = useState(false);
  const [scanError, setScanError] = useState("");
  const [result, setResult] = useState<ScanSummary | null>(null);
  const [watchlist, setWatchlist] = useState<WatchItem[]>([]);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    setWatchlist(loadWatchlist());
  }, []);

  const saveWatchlist = useCallback((items: WatchItem[]) => {
    setWatchlist(items);
    try {
      localStorage.setItem(WATCH_KEY, JSON.stringify(items));
    } catch {
      // penyimpanan penuh / tidak tersedia — watchlist tetap tampil di sesi ini
    }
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
      setWatchlist((prev) => {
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
        try {
          localStorage.setItem(WATCH_KEY, JSON.stringify(updated));
        } catch {
          // abaikan
        }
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
    if (!/^0x[0-9a-fA-F]{40}$/.test(address.trim())) {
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
    saveWatchlist([item, ...watchlist]);
    setNotice("Disimpan ke watchlist. Scan ulang berkala dari daftar di bawah.");
  };

  const removeFromWatchlist = (addr: string) => {
    saveWatchlist(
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
        <h1>Scan EVM Wallet</h1>
        <p>
          Cek address EVM apa pun di 6 chain — delegasi EIP-7702, approval
          token tak terbatas, saldo &amp; token — sebelum terlambat. Tanpa
          connect wallet, tanpa API key, tanpa private key.
        </p>
      </header>

      <section className="card">
        <form onSubmit={onSubmit}>
          <label htmlFor="address">Address EVM</label>
          <div className="row">
            <input
              id="address"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="0x..."
              spellCheck={false}
              autoComplete="off"
            />
            <button type="submit" disabled={loading}>
              {loading ? "Memindai..." : "Scan"}
            </button>
          </div>
          <div className="chain-picker">
            {CHAINS.map((c) => (
              <label key={c.id} className="chain-check">
                <input
                  type="checkbox"
                  checked={selectedChains.includes(c.id)}
                  onChange={() => toggleChain(c.id)}
                />
                {c.name}
              </label>
            ))}
          </div>
          <button
            type="button"
            className="link-button"
            onClick={() => {
              setAddress(EXAMPLE_ADDRESS);
              void runScan(EXAMPLE_ADDRESS, selectedChains);
            }}
          >
            Coba contoh: address yang terdelegasi ke Uniswap di BSC
          </button>
        </form>
        {scanError && <p className="error">{scanError}</p>}
        {notice && <p className="notice">{notice}</p>}
      </section>

      {result && (
        <section className="card result">
          <div className="verdict-row">
            <div>
              <div className="address-line">
                {shortAddress(result.address)}
                <a
                  href={`https://etherscan.io/address/${result.address}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Etherscan
                </a>
                <a
                  href={`https://bscscan.com/address/${result.address}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  BscScan
                </a>
              </div>
              <p className="verdict-text">{result.verdictText}</p>
            </div>
            <div className="score-box">
              <span className={verdictClass(result.verdict)}>
                {result.verdict.toUpperCase()}
              </span>
              <strong>{result.score}/100 risiko</strong>
              <small>
                dicek {new Date(result.scannedAt).toLocaleString("id-ID")}
              </small>
            </div>
          </div>

          <button type="button" onClick={addToWatchlist}>
            + Simpan ke watchlist
          </button>

          <div className="chains-grid">
            {result.chains.map((c) => (
              <article key={c.chainId} className="chain-card">
                <h3>{c.chainName}</h3>
                {!c.ok ? (
                  <p className="error">
                    Gagal: {c.error ?? "RPC tidak merespons"}
                  </p>
                ) : (
                  <>
                    <p>
                      <strong>{c.kindLabel}</strong>
                    </p>
                    {c.delegationTarget && (
                      <p className="mono">
                        → {shortAddress(c.delegationTarget)}
                        <br />
                        <small>{c.delegationLabel}</small>
                      </p>
                    )}
                    <p>
                      Saldo: {c.nativeBalance} {c.nativeSymbol} · Tx:{" "}
                      {c.txCount}
                    </p>
                    {c.tokens.length > 0 && (
                      <table>
                        <thead>
                          <tr>
                            <th>Token</th>
                            <th>Saldo</th>
                          </tr>
                        </thead>
                        <tbody>
                          {c.tokens.map((t) => (
                            <tr key={t.address}>
                              <td>{t.symbol}</td>
                              <td>{t.balance}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                    {c.approvals.length > 0 && (
                      <>
                        <h4>Approval aktif</h4>
                        <table>
                          <thead>
                            <tr>
                              <th>Token</th>
                              <th>Spender</th>
                              <th>Jumlah</th>
                            </tr>
                          </thead>
                          <tbody>
                            {c.approvals.map((a) => (
                              <tr
                                key={`${a.tokenAddress}-${a.spender}`}
                                className={a.unlimited ? "danger-row" : ""}
                              >
                                <td>{a.token}</td>
                                <td>{a.spenderName}</td>
                                <td>
                                  {a.unlimited ? "TAK TERBATAS ⚠" : a.allowance}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </>
                    )}
                    {c.risks.length > 0 && (
                      <ul className="risks">
                        {c.risks.map((r, i) => (
                          <li key={i}>{r}</li>
                        ))}
                      </ul>
                    )}
                  </>
                )}
              </article>
            ))}
          </div>
        </section>
      )}

      <section className="card">
        <div className="section-head">
          <h2>Watchlist saya</h2>
          <button
            type="button"
            onClick={rescanAll}
            disabled={loading || watchlist.length === 0}
          >
            Scan ulang semua
          </button>
        </div>
        {watchlist.length === 0 ? (
          <p className="muted">
            Belum ada address. Scan sebuah address lalu tekan “Simpan ke
            watchlist” — daftar tersimpan di browser kamu sendiri.
          </p>
        ) : (
          <ul className="watchlist">
            {watchlist.map((w) => (
              <li key={w.address}>
                <button
                  type="button"
                  className="link-button"
                  onClick={() => {
                    setAddress(w.address);
                    void runScan(w.address, selectedChains);
                  }}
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
                  onClick={() => removeFromWatchlist(w.address)}
                >
                  Hapus
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card guide">
        <h2>Kalau hasil scan menunjukkan bahaya</h2>
        <ol>
          <li>
            <strong>Pindahkan dana dulu</strong> ke dompet baru yang fresh
            (seed baru, jangan pernah dipakai di situs mencurigakan).
          </li>
          <li>
            <strong>Revoke approval tak terbatas</strong> lewat revoke.cash
            atau halaman token approval di explorer chain terkait.
          </li>
          <li>
            <strong>Revoke delegasi EIP-7702</strong> dengan mendelegasikan
            ulang ke alamat nol (
            <code>0x0000000000000000000000000000000000000000</code>) — bisa
            lewat Rabby (fitur revoke EIP-7702) atau kirim otorisasi baru dari
            wallet kamu.
          </li>
          <li>
            <strong>Jangan pakai lagi key dompet itu</strong> kalau kamu tidak
            pernah merasa mendelegasikannya sendiri.
          </li>
        </ol>
        <h2>Yang tidak bisa dilihat scan ini</h2>
        <ul>
          <li>Approval token di luar daftar token utama tiap chain.</li>
          <li>
            Pesan EIP-712 / batch yang sudah kamu sign di situs phishing (itu
            terjadi di luar chain, sebelum dieksekusi).
          </li>
          <li>
            Riwayat transaksi lengkap — untuk itu cek explorer (Etherscan /
            BscScan) masing-masing chain.
          </li>
        </ul>
        <p className="muted">
          Alat bantu, bukan jaminan keamanan. Data diambil langsung dari RPC
          publik tiap chain saat kamu menekan Scan. Aplikasi ini tidak pernah
          meminta private key atau seed phrase — jangan pernah memasukkannya di
          mana pun.
        </p>
      </section>
    </main>
  );
}
