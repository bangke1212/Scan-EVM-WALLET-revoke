"use client";

import { useState } from "react";
import { shortAddress, verdictClass } from "@/lib/format";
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
