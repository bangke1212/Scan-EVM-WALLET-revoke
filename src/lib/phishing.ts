/**
 * Indikator phishing — ringkasan satu tempat: apakah address ini menunjukkan
 * jejak kena link/situs phishing, berdasarkan data on-chain hasil scan?
 *
 * Jujur soal batasnya: ini mendeteksi JEJAK phishing (izin/delegasi yang
 * dipasang penyerang), bukan linknya. Signature yang sudah di-sign tapi
 * belum dieksekusi tidak terlihat dari chain.
 */
import type { ScanSummary } from "./types";

export type SignalLevel = "critical" | "warning" | "info";

export interface PhishingSignal {
  label: string;
  detail: string;
  level: SignalLevel;
}

export type PhishingVerdict = "phishing" | "suspicious" | "clean";

export interface PhishingReport {
  verdict: PhishingVerdict;
  title: string;
  signals: PhishingSignal[];
}

export function detectPhishing(result: ScanSummary): PhishingReport {
  const signals: PhishingSignal[] = [];
  const me = result.address.toLowerCase();

  for (const c of result.chains) {
    if (!c.ok) continue;

    if (c.kind === "delegated" && c.delegationLabel?.startsWith("TIDAK DIKENAL")) {
      signals.push({
        level: "critical",
        label: `Delegasi EIP-7702 ke kontrak TIDAK DIKENAL (${c.chainName})`,
        detail:
          "Pola klasik link 'upgrade wallet / claim airdrop'. " +
          `Target: ${c.delegationTarget}. Segera revoke delegasi.`,
      });
    }

    if (
      c.kind === "delegated" &&
      c.relayer?.supported &&
      c.relayer.found &&
      c.relayer.relayer &&
      c.relayer.relayer.toLowerCase() !== me
    ) {
      signals.push({
        level: "critical",
        label: `Delegasi dikirim pihak ketiga (${c.chainName})`,
        detail:
          `Relayer ${c.relayer.relayer} yang mengirim tx delegasi, bukan ` +
          "pemilik dompet — pola sponsored hijack: korban sign, penyerang yang kirim.",
      });
    }

    for (const a of c.approvals) {
      if (a.spenderKind === "drainer") {
        signals.push({
          level: "critical",
          label: `Approval ke alamat DRAINER (${c.chainName})`,
          detail: `${a.token} ke ${a.spenderName} — alamat yang dilaporkan publik sebagai penipu. Revoke SEGERA.`,
        });
      } else if (a.unlimited && a.dormant) {
        signals.push({
          level: "warning",
          label: `Approval tak terbatas DORMANT (${c.chainName})`,
          detail: `${a.token} ke ${a.spenderName} — saldo 0 sekarang, tapi deposit berikutnya ikut bisa ditarik.`,
        });
      }
    }

    for (const p of c.permit2) {
      const activeSubs = p.subAllowances.filter((s) => s.active);
      if (p.unlimited && activeSubs.length > 0) {
        signals.push({
          level: "warning",
          label: `Permit2 tak terbatas + sub-allowance aktif (${c.chainName})`,
          detail:
            `${p.token} ke Permit2, dengan sub-allowance aktif ke ` +
            activeSubs.map((s) => s.spenderName).join(", ") +
            " — pola phishing signature.",
        });
      } else if (p.unlimited) {
        signals.push({
          level: "warning",
          label: `Token di-approve tak terbatas ke Permit2 (${c.chainName})`,
          detail: `${p.token} — semua aplikasi yang dapat sub-allowance bisa menariknya.`,
        });
      }
    }

    for (const n of c.nftApprovals) {
      signals.push({
        level: "warning",
        label: `Operator NFT disetujui (${c.chainName})`,
        detail: `${n.operatorName} bisa memindahkan SEMUA ${n.collection} milikmu.`,
      });
    }

    // Gejala leak dari riwayat transaksi — bukti dompet sudah diserang.
    for (const s of c.leak?.signals ?? []) {
      signals.push({
        level: s.level,
        label: `${s.label} (${c.chainName})`,
        detail: s.detail,
      });
    }
  }

  const hasCritical = signals.some((s) => s.level === "critical");
  const hasWarning = signals.some((s) => s.level === "warning");

  if (hasCritical) {
    return {
      verdict: "phishing",
      title: "⚠ KEMUNGKINAN KENA PHISHING — segera amankan dana",
      signals,
    };
  }
  if (hasWarning) {
    return {
      verdict: "suspicious",
      title: "Ada izin berisiko — periksa sebelum terlambat",
      signals,
    };
  }
  return {
    verdict: "clean",
    title: "✓ Tidak ada indikasi phishing dari data on-chain",
    signals: [
      {
        level: "info",
        label: "Tidak ada delegasi jahat, approval drainer, atau relayer pihak ketiga",
        detail:
          "Tapi ingat: signature yang sudah di-sign dan belum dieksekusi " +
          "tidak terlihat dari chain — kalau kamu baru saja sign sesuatu di " +
          "situs yang mencurigakan, pindahkan dana ke dompet fresh.",
      },
    ],
  };
}
