/**
 * Penilaian risiko dari hasil scan per chain.
 * Bobot (total dibatasi 100):
 *  - delegasi ke kontrak TIDAK DIKENAL : +60 (kritis)
 *  - delegasi ke kontrak resmi         : +25
 *  - address adalah smart contract     : +10
 *  - approval tak terbatas             : +15 per approval
 *  - approval terbatas (saldo > 0)     : +5 per approval
 */
import type { ChainScanResult, ScanSummary } from "./types";

export function scoreScan(results: ChainScanResult[]): {
  score: number;
  verdict: ScanSummary["verdict"];
  verdictText: string;
} {
  let score = 0;
  let unknownDelegation = false;
  let knownDelegation = false;

  for (const r of results) {
    if (!r.ok) continue;
    if (r.kind === "delegated") {
      if (r.delegationLabel?.startsWith("TIDAK DIKENAL")) {
        score += 60;
        unknownDelegation = true;
      } else {
        score += 25;
        knownDelegation = true;
      }
    }
    if (r.kind === "contract") score += 10;
    for (const a of r.approvals) {
      score += a.unlimited ? 15 : 5;
    }
  }
  score = Math.min(100, score);

  if (unknownDelegation) {
    return {
      score,
      verdict: "kritis",
      verdictText:
        "KRITIS: dompet terdelegasi EIP-7702 ke kontrak yang tidak dikenal. Ini pola drain/phishing. Pindahkan dana ke dompet baru dan revoke delegasi SEGERA.",
    };
  }
  if (score >= 50) {
    return {
      score,
      verdict: "berisiko",
      verdictText:
        "BERISIKO: ada approval tak terbatas atau delegasi aktif. Periksa daftar di bawah, revoke yang tidak dipakai, dan jangan sign pesan dari situs tak dikenal.",
    };
  }
  if (score >= 20) {
    return {
      score,
      verdict: "waspada",
      verdictText: knownDelegation
        ? "WASPADA: dompet terdelegasi ke kontrak resmi (Uniswap Calibur). Delegasinya sah, tapi dompet ini bisa dieksekusi via relayer — jaga baik-baik apa yang kamu sign."
        : "WASPADA: ada approval aktif ke spender pihak ketiga. Revoke approval yang sudah tidak dipakai.",
    };
  }
  return {
    score,
    verdict: "aman",
    verdictText:
      "AMAN (dari yang bisa dicek): tidak ada delegasi EIP-7702 mencurigakan dan tidak ada approval tak terbatas pada token utama. Tetap waspada — scan ini tidak bisa melihat approval token lain atau phishing di luar chain.",
  };
}
