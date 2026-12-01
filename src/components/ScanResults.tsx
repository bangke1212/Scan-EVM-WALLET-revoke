"use client";

import { useState } from "react";
import { shortAddress, verdictClass } from "@/lib/format";
import { attributeRelayer } from "@/lib/relayer";
import { detectPhishing } from "@/lib/phishing";
import type { ScanSummary } from "@/lib/types";

interface ScanResultsProps {
  result: ScanSummary;
  onSaveToWatchlist: () => void;
}

export default function ScanResults({
  result,
  onSaveToWatchlist,
}: ScanResultsProps) {
  const [copied, setCopied] = useState(false);

  const copyAddress = async () => {
    try {
      await navigator.clipboard.writeText(result.address);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // clipboard tidak tersedia — pengguna bisa menyalin manual
    }
  };

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(result, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `scan-${result.address.slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="card result">
      <div className="verdict-row">
        <div>
          <div className="address-line">
            {shortAddress(result.address)}
            <button
              type="button"
              className="link-button"
              onClick={copyAddress}
            >
              {copied ? "Disalin ✓" : "Salin"}
            </button>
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
            {result.cached ? " (cache)" : ""}
          </small>
        </div>
      </div>

      <div className="result-actions">
        <button type="button" onClick={onSaveToWatchlist}>
          + Simpan ke watchlist
        </button>
        <button type="button" className="secondary-button" onClick={exportJson}>
          Unduh hasil (JSON)
        </button>
      </div>

      {(() => {
        const ph = detectPhishing(result);
        return (
          <div
            className={`phishing-box phishing-${ph.verdict}`}
            role="status"
          >
            <h3>Indikator phishing</h3>
            <p>
              <strong>{ph.title}</strong>
            </p>
            <ul>
              {ph.signals.map((s, i) => (
                <li key={i} className={`signal-${s.level}`}>
                  <strong>{s.label}</strong>
                  <br />
                  <small>{s.detail}</small>
                </li>
              ))}
            </ul>
            <p className="muted">
              Ini mendeteksi jejak phishing di dompet (izin/delegasi yang
              dipasang penyerang), bukan linknya. Signature yang sudah
              di-sign tapi belum dieksekusi tidak terlihat dari chain.
            </p>
          </div>
        );
      })()}

      {result.breakdown.length > 0 && (
        <div className="score-breakdown">
          <h3>Rincian skor — kenapa {result.score}/100?</h3>
          <table>
            <tbody>
              {result.breakdown.map((b, i) => (
                <tr key={i}>
                  <td>
                    {b.label}
                    {b.detail ? <small> — {b.detail}</small> : null}
                  </td>
                  <td>+{b.points}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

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
                {c.kind === "delegated" && c.relayer && (
                  <div className="relayer-box">
                    <h4>Tx delegasi & relayer — dari negara mana?</h4>
                    {!c.relayer.supported ? (
                      <p className="muted">
                        Explorer chain ini tidak bisa diakses dari server —
                        lacak manual: cari tx type-4 dari address ini di{" "}
                        <a
                          href={`${c.explorer}/address/${result.address}`}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {c.chainName} explorer
                        </a>
                        . Pengirim tx itulah relayernya.
                      </p>
                    ) : !c.relayer.found ? (
                      <p className="muted">
                        Tx delegasi tidak ditemukan di 150 tx terakhir — kemungkinan
                        delegasi sudah lama. Lacak manual di{" "}
                        <a
                          href={`${c.explorer}/address/${result.address}`}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {c.chainName} explorer
                        </a>{" "}
                        (cari tx type-4 dari address ini).
                      </p>
                    ) : (
                      <>
                        <p>
                          Relayer:{" "}
                          <a
                            href={`${c.relayer.explorer}/address/${c.relayer.relayer}`}
                            target="_blank"
                            rel="noreferrer"
                            className="mono"
                          >
                            {shortAddress(c.relayer.relayer ?? "")}
                          </a>
                          <br />
                          <small>
                            Tx{" "}
                            <a
                              href={`${c.relayer.explorer}/tx/${c.relayer.hash}`}
                              target="_blank"
                              rel="noreferrer"
                              className="mono"
                            >
                              {shortAddress(c.relayer.hash ?? "")}
                            </a>
                            {" · "}
                            {c.relayer.timestamp
                              ? new Date(c.relayer.timestamp).toLocaleString(
                                  "id-ID",
                                )
                              : ""}
                          </small>
                        </p>
                        {(() => {
                          const attr = attributeRelayer(
                            c.relayer,
                            result.address,
                            !(c.delegationLabel ?? "").startsWith(
                              "TIDAK DIKENAL",
                            ),
                          );
                          return (
                            <p>
                              <strong>Negara: {attr.country}</strong>
                              <br />
                              <small>{attr.note}</small>
                            </p>
                          );
                        })()}
                      </>
                    )}
                    <p className="muted">
                      Transaksi on-chain tidak menyimpan negara — yang bisa
                      dilacak adalah alamat relayer + atribusi intel ancaman.
                    </p>
                  </div>
                )}
                {c.leak && (
                  <div
                    className={`leak-box ${
                      !c.leak.supported || !c.leak.checked
                        ? "leak-unknown"
                        : c.leak.signals.some((s) => s.level === "critical")
                          ? "leak-critical"
                          : c.leak.signals.length > 0
                            ? "leak-warning"
                            : "leak-clean"
                    }`}
                  >
                    <h4>Gejala leak — pola sweeper?</h4>
                    {!c.leak.supported ? (
                      <p className="muted">
                        Riwayat transaksi chain ini tidak bisa diakses dari
                        server — cek manual di{" "}
                        <a
                          href={`${c.explorer}/address/${result.address}`}
                          target="_blank"
                          rel="noreferrer"
                        >
                          {c.chainName} explorer
                        </a>
                        : waspada kalau setiap dana masuk langsung keluar lagi
                        ke address lain.
                      </p>
                    ) : !c.leak.checked ? (
                      <p className="muted">
                        Riwayat transaksi gagal diambil — gejala leak tidak
                        bisa dinilai di chain ini.
                      </p>
                    ) : c.leak.signals.length === 0 ? (
                      <p>
                        ✓ Tidak ada gejala leak di 100 transaksi terakhir —
                        tidak ada pola sapu dana atau aliran ke drainer.
                      </p>
                    ) : (
                      <ul>
                        {c.leak.signals.map((s, i) => (
                          <li key={i} className={`signal-${s.level}`}>
                            <strong>{s.label}</strong>
                            <br />
                            <small>{s.detail}</small>
                          </li>
                        ))}
                      </ul>
                    )}
                    <p className="muted">
                      Yang dicek: dana masuk lalu keluar ≥80% dalam 60 menit
                      ke address lain (native + token ERC-20). "Tidak ada
                      gejala" bukan jaminan key aman — key bocor yang belum
                      dipakai menyerang tidak meninggalkan jejak.
                    </p>
                  </div>
                )}
                <p>
                  Saldo: {c.nativeBalance} {c.nativeSymbol} · Tx: {c.txCount}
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
                          <th>Jenis</th>
                          <th>Jumlah</th>
                        </tr>
                      </thead>
                      <tbody>
                        {c.approvals.map((a) => (
                          <tr
                            key={`${a.tokenAddress}-${a.spender}`}
                            className={
                              a.unlimited || a.spenderKind === "drainer"
                                ? "danger-row"
                                : ""
                            }
                          >
                            <td>{a.token}</td>
                            <td>{a.spenderName}</td>
                            <td>
                              {a.spenderKind === "drainer"
                                ? "DRAINER ⚠"
                                : a.spenderKind === "risky"
                                  ? "Berisiko"
                                  : "Protokol"}
                              {a.dormant ? " · DORMANT" : ""}
                            </td>
                            <td>
                              {a.unlimited ? "TAK TERBATAS ⚠" : a.allowance}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </>
                )}
                {c.permit2.length > 0 && (
                  <>
                    <h4>Permit2 (Uniswap)</h4>
                    <table>
                      <thead>
                        <tr>
                          <th>Token</th>
                          <th>Ke Permit2</th>
                          <th>Sub-allowance aktif</th>
                        </tr>
                      </thead>
                      <tbody>
                        {c.permit2.map((p) => (
                          <tr
                            key={p.tokenAddress}
                            className={p.unlimited ? "danger-row" : ""}
                          >
                            <td>{p.token}</td>
                            <td>
                              {p.unlimited ? "TAK TERBATAS ⚠" : p.permit2Allowance}
                            </td>
                            <td>
                              {p.subAllowances.filter((s) => s.active)
                                .length === 0
                                ? "—"
                                : p.subAllowances
                                    .filter((s) => s.active)
                                    .map(
                                      (s) =>
                                        `${s.spenderName} (${s.amount})`,
                                    )
                                    .join(", ")}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </>
                )}
                {c.nftApprovals.length > 0 && (
                  <>
                    <h4>Approval operator NFT ⚠</h4>
                    <table>
                      <thead>
                        <tr>
                          <th>Koleksi</th>
                          <th>Operator</th>
                        </tr>
                      </thead>
                      <tbody>
                        {c.nftApprovals.map((n) => (
                          <tr
                            key={`${n.collectionAddress}-${n.operator}`}
                            className="danger-row"
                          >
                            <td>{n.collection}</td>
                            <td>{n.operatorName}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <p className="muted">
                      Operator ini bisa memindahkan SEMUA NFT di koleksi itu,
                      termasuk yang baru kamu terima nanti. Revoke lewat
                      revoke.cash atau kirim setApprovalForAll(operator,
                      false).
                    </p>
                  </>
                )}
                <p className="revoke-links">
                  <a
                    href={`https://revoke.cash/address/${result.address}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Revoke di revoke.cash
                  </a>
                  {" · "}
                  <a
                    href={`${c.explorer}/tokenapprovalchecker?a=${result.address}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Approval checker ({c.chainName})
                  </a>
                </p>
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
  );
}
