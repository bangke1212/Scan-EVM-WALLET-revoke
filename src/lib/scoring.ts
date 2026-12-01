/**
 * Penilaian risiko dari hasil scan — per kategori, masing-masing dibatasi
 * (cap) supaya satu kategori tidak mendominasi skor sendirian.
 *
 * Bobot (total dibatasi 100):
 *  - delegasi EIP-7702 ke kontrak TIDAK DIKENAL : +60 pertama, +10 tiap
 *    chain tambahan (cap 80) — langsung KRITIS
 *  - approval ke alamat drainer (denylist)      : +50 per approval, langsung KRITIS
 *  - delegasi EIP-7702 ke kontrak resmi         : +25 (sekali saja, bukan
 *    per chain — satu keputusan delegasi yang sama)
 *  - approval tak terbatas ke spender risky     : +20 (cap 40)
 *  - approval tak terbatas ke spender safe      : +8  (cap 24)
 *  - approval terbatas, token bersaldo > 0      : +5  (cap 15)
 *  - approval tak terbatas DORMANT (saldo 0)    : +10 (cap 30)
 *  - token -> Permit2 tak terbatas              : +10 (cap 20)
 *  - sub-allowance Permit2 aktif               : +8  (cap 24)
 *  - operator NFT disetujui (setApprovalForAll): +15 (cap 30)
 *  - address adalah smart contract              : +10
 *  - delegasi + saldo native > 0 (dana terekspos): +10 (sekali saja)
 *  - gejala leak: pola sweeper (>= 2 kejadian)   : +40, langsung KRITIS
 *  - gejala leak: dana keluar ke drainer         : +50, langsung KRITIS
 *  - gejala leak: satu kejadian sapu dana        : +15
 *
 * Vonis KRITIS hanya untuk sinyal serangan langsung (delegasi tak dikenal,
 * approval ke drainer, pola sweeper, atau dana ke drainer). Skor tinggi
 * dari izin-izin ke protokol resmi menumpuk maksimal di BERISIKO — itu
 * eksposur, bukan bukti serangan.
 * Fungsi mengembalikan rincian per kategori supaya skornya bisa dijelaskan.
 */
import type {
  ChainScanResult,
  ScanSummary,
  ScoreBreakdownItem,
} from "./types";

const CAPS = {
  unlimitedRisky: 40,
  unlimitedSafe: 24,
  limited: 15,
  dormant: 30,
  permit2Token: 20,
  permit2Sub: 24,
  nft: 30,
} as const;

export function scoreScan(results: ChainScanResult[]): {
  score: number;
  verdict: ScanSummary["verdict"];
  verdictText: string;
  breakdown: ScoreBreakdownItem[];
} {
  const breakdown: ScoreBreakdownItem[] = [];
  const add = (label: string, points: number, detail?: string) => {
    if (points > 0) breakdown.push({ label, points, detail });
  };

  let score = 0;
  let unknownDelegation = false;
  let knownDelegation = false;
  let drainerApproval = false;
  let unknownCount = 0;
  const knownChains: string[] = [];
  let exposedChains = 0;

  let riskyUnlimited = 0;
  let safeUnlimited = 0;
  let limitedCount = 0;
  let dormantUnlimited = 0;
  let permit2Token = 0;
  let permit2Sub = 0;
  let nftCount = 0;
  let leakCritical = false;
  let leakCriticalLabel = "";
  let singleSweep = false;

  for (const r of results) {
    if (!r.ok) continue;

    // Gejala leak dari riwayat transaksi.
    if (r.leak?.checked) {
      if (r.leak.drainerOutflow) {
        leakCritical = true;
        leakCriticalLabel = "Dana keluar ke alamat drainer yang dikenal";
        score += 50;
        add("Dana keluar ke alamat drainer", 50, r.chainName);
      } else if (r.leak.sweepCount >= 2) {
        leakCritical = true;
        leakCriticalLabel = `Pola sweeper terdeteksi — ${r.leak.sweepCount} kejadian`;
        score += 40;
        add("Pola sweeper (dana masuk langsung disapu keluar)", 40, `${r.leak.sweepCount} kejadian di ${r.chainName}`);
      } else if (r.leak.sweepCount === 1) {
        singleSweep = true;
      }
    }

    if (r.kind === "delegated") {
      if (r.delegationLabel?.startsWith("TIDAK DIKENAL")) {
        unknownCount += 1;
        unknownDelegation = true;
      } else {
        knownDelegation = true;
        knownChains.push(r.chainName);
      }
      // Dana masih di dompet yang terdelegasi = terekspos penuh.
      if (r.nativeBalance && r.nativeBalance !== "0") exposedChains += 1;
    }
    if (r.kind === "contract") {
      score += 10;
      add("Address adalah smart contract", 10, r.chainName);
    }

    for (const a of r.approvals) {
      if (a.spenderKind === "drainer") {
        score += 50;
        drainerApproval = true;
        add("Approval ke alamat drainer (denylist)", 50, `${a.token} → ${a.spenderName}`);
        continue;
      }
      if (a.unlimited) {
        if (a.dormant) dormantUnlimited += 1;
        else if (a.spenderKind === "risky") riskyUnlimited += 1;
        else safeUnlimited += 1;
      } else {
        limitedCount += 1;
      }
    }

    for (const p of r.permit2 ?? []) {
      if (p.unlimited) permit2Token += 1;
      for (const s of p.subAllowances) {
        if (s.active) permit2Sub += 1;
      }
    }

    nftCount += (r.nftApprovals ?? []).length;
  }

  // Delegasi dihitung sekali per kategori (bukan per chain): satu
  // keputusan delegasi yang sama tidak boleh melipatgandakan skor.
  if (unknownCount > 0) {
    const pts = Math.min(80, 60 + (unknownCount - 1) * 10);
    score += pts;
    add("Delegasi EIP-7702 ke kontrak tidak dikenal", pts, `${unknownCount} chain`);
  }
  if (knownDelegation) {
    score += 25;
    add("Delegasi EIP-7702 ke kontrak resmi", 25, knownChains.join(", "));
  }
  if (exposedChains > 0) {
    score += 10;
    add("Saldo native di dompet terdelegasi", 10, `${exposedChains} chain`);
  }

  const riskyPts = Math.min(CAPS.unlimitedRisky, riskyUnlimited * 20);
  add("Approval tak terbatas (spender berisiko)", riskyPts, `${riskyUnlimited} temuan`);
  const safePts = Math.min(CAPS.unlimitedSafe, safeUnlimited * 8);
  add("Approval tak terbatas (protokol terkenal)", safePts, `${safeUnlimited} temuan`);
  const limitedPts = Math.min(CAPS.limited, limitedCount * 5);
  add("Approval terbatas (token bersaldo)", limitedPts, `${limitedCount} temuan`);
  const dormantPts = Math.min(CAPS.dormant, dormantUnlimited * 10);
  add("Approval tak terbatas DORMANT (saldo token 0)", dormantPts, `${dormantUnlimited} temuan`);
  const p2TokenPts = Math.min(CAPS.permit2Token, permit2Token * 10);
  add("Token di-approve tak terbatas ke Permit2", p2TokenPts, `${permit2Token} token`);
  const p2SubPts = Math.min(CAPS.permit2Sub, permit2Sub * 8);
  add("Sub-allowance Permit2 aktif", p2SubPts, `${permit2Sub} temuan`);
  const nftPts = Math.min(CAPS.nft, nftCount * 15);
  add("Operator NFT disetujui (setApprovalForAll)", nftPts, `${nftCount} temuan`);
  if (singleSweep) {
    score += 15;
    add("Satu kejadian sapu dana", 15, "pantau — kalau terulang, anggap key bocor");
  }

  score += riskyPts + safePts + limitedPts + dormantPts + p2TokenPts + p2SubPts + nftPts;
  score = Math.min(100, score);

  if (unknownDelegation || drainerApproval || leakCritical) {
    return {
      score,
      verdict: "kritis",
      verdictText: unknownDelegation
        ? "KRITIS: dompet terdelegasi EIP-7702 ke kontrak yang tidak dikenal. Ini pola drain/phishing. Pindahkan dana ke dompet baru dan revoke delegasi SEGERA."
        : drainerApproval
          ? "KRITIS: ada approval aktif ke alamat yang dilaporkan publik sebagai drainer/penipu. Spender itu bisa menarik tokenmu kapan saja — revoke SEGERA dan pindahkan dana."
          : `KRITIS: ${leakCriticalLabel}. Ini gejala dompet yang private key / seed-nya bocor — pindahkan dana yang tersisa ke dompet baru (seed baru) SEGERA dan jangan pakai dompet ini lagi.`,
      breakdown,
    };
  }
  if (score >= 50) {
    return {
      score,
      verdict: "berisiko",
      verdictText:
        score >= 70
          ? "BERISIKO TINGGI: izin berbahaya menumpuk (delegasi resmi + banyak approval tak terbatas / Permit2). Tidak ada sinyal serangan langsung, tapi satu celah di salah satu protokol yang di-approve bisa menguras dompet ini — revoke semua yang tidak dipakai."
          : "BERISIKO: ada approval tak terbatas / Permit2 / operator NFT aktif. Periksa rincian skor di bawah, revoke yang tidak dipakai, dan jangan sign pesan dari situs tak dikenal.",
      breakdown,
    };
  }
  if (score >= 20) {
    return {
      score,
      verdict: "waspada",
      verdictText: knownDelegation
        ? "WASPADA: dompet terdelegasi ke kontrak resmi (Uniswap Calibur). Delegasinya sah, tapi dompet ini bisa dieksekusi via relayer — jaga baik-baik apa yang kamu sign."
        : "WASPADA: ada approval aktif ke spender pihak ketiga. Revoke approval yang sudah tidak dipakai.",
      breakdown,
    };
  }
  return {
    score,
    verdict: "aman",
    verdictText:
      "AMAN (dari yang bisa dicek): tidak ada delegasi EIP-7702 mencurigakan, approval drainer, atau izin berbahaya lain pada token utama. Tetap waspada — scan ini tidak bisa melihat approval token lain atau pesan phishing di luar chain.",
    breakdown,
  };
}
