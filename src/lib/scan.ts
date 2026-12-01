/**
 * Orkestrator scan: untuk satu address, jalankan pemeriksaan di tiap chain
 * yang dipilih lalu nilai risikonya.
 *  - eth_getCode  -> EOA / kontrak / terdelegasi EIP-7702
 *  - eth_getBalance / eth_getTransactionCount -> saldo & jumlah tx
 *  - balanceOf (eth_call) untuk token utama
 *  - allowance (eth_call) untuk SEMUA token utama — bukan cuma yang
 *    bersaldo > 0, supaya approval "tidur" ikut ketahuan
 *  - Permit2: allowance token -> Permit2 + sub-allowance per aplikasi
 *  - NFT setApprovalForAll (Ethereum): operator marketplace per koleksi besar
 *  - denylist drainer: approval ke alamat yang dilaporkan publik sebagai penipu
 */
import { CHAINS } from "./chains";
import type { ChainInfo } from "./chains";
import {
  checkNftApprovals,
  checkPermit2,
  checkTokenApprovals,
  mapPool,
} from "./approvals";
import { getChainRpcs, rpcCall, ethCallBatch } from "./rpc";
import {
  balanceOfData,
  delegationInfo,
  formatUnits,
  isAddress,
  tokenBalance,
} from "./evm";
import { scoreScan } from "./scoring";
import { attributeRelayer, findDelegationTx } from "./relayer";
import { checkLeak } from "./leak";
import type {
  ChainScanResult,
  ScanSummary,
  TokenHolding,
} from "./types";

async function scanChain(
  chain: ChainInfo,
  address: string,
): Promise<ChainScanResult> {
  const rpcs = getChainRpcs(chain);
  const base: ChainScanResult = {
    chainId: chain.id,
    chainName: chain.name,
    explorer: chain.explorer,
    ok: false,
    tokens: [],
    approvals: [],
    permit2: [],
    nftApprovals: [],
    risks: [],
  };
  try {
    const [code, balanceHex, nonceHex] = await Promise.all([
      rpcCall(rpcs, "eth_getCode", [address, "latest"]),
      rpcCall(rpcs, "eth_getBalance", [address, "latest"]),
      rpcCall(rpcs, "eth_getTransactionCount", [address, "latest"]),
    ]);

    const info = delegationInfo(code);
    const nativeBalance = BigInt(balanceHex);
    const txCount = parseInt(nonceHex, 16);

    // Cek gejala leak (riwayat tx, Blockscout v2) dimulai sekarang supaya
    // jalan paralel dengan pemeriksaan token/approval di bawah.
    const leakPromise = checkLeak(chain.id, address);

    base.ok = true;
    base.kind = info.kind;
    base.delegationTarget = info.target;
    base.delegationLabel = info.label;
    base.nativeBalance = formatUnits(nativeBalance, 18);
    base.nativeSymbol = chain.symbol;
    base.txCount = txCount;

    if (info.kind === "eoa") {
      base.kindLabel = "EOA biasa (tanpa code)";
    } else if (info.kind === "delegated") {
      base.kindLabel = "TERDELEGASI EIP-7702";
      if (info.label?.startsWith("TIDAK DIKENAL")) {
        base.risks.push(
          `Delegasi EIP-7702 ke kontrak TIDAK DIKENAL ${info.target} — pola klasik drain/phishing. Segera revoke.`,
        );
      } else {
        base.risks.push(
          `Delegasi EIP-7702 ke ${info.label}. Kontraknya resmi, tapi dompet ini bisa dieksekusi batch via relayer — jangan pernah sign pesan EIP-712 dari situs tak dikenal.`,
        );
      }
      if (nativeBalance > BigInt(0)) {
        base.risks.push(
          `Saldo ${base.nativeBalance} ${chain.symbol} masih ada di dompet terdelegasi ini — dana terekspos penuh bila delegasinya jahat.`,
        );
      }
      // Lacak tx delegasi + relayer (negara relayer, bila bisa diketahui).
      base.relayer = await findDelegationTx(chain.id, address);
      if (base.relayer.supported && base.relayer.found && base.relayer.relayer) {
        const attr = attributeRelayer(
          base.relayer,
          address,
          !info.label?.startsWith("TIDAK DIKENAL"),
        );
        base.risks.push(
          `Tx delegasi dikirim oleh relayer ${base.relayer.relayer} — negara: ${attr.country}.`,
        );
      }
    } else {
      base.kindLabel = "Smart contract";
      base.risks.push("Address ini adalah smart contract, bukan dompet biasa.");
    }

    // Saldo token utama — satu JSON-RPC batch per chain.
    let balanceRaws: (string | null)[];
    try {
      balanceRaws = await ethCallBatch(
        chain,
        chain.tokens.map((token) => ({
          to: token.address,
          data: balanceOfData(address),
        })),
      );
    } catch {
      balanceRaws = await mapPool(chain.tokens, 8, async (token) => {
        try {
          const v = await tokenBalance(chain, token, address);
          return `0x${v.toString(16)}`;
        } catch {
          return null;
        }
      });
    }
    const holdings: TokenHolding[] = [];
    chain.tokens.forEach((token, i) => {
      const hex = balanceRaws[i];
      if (!hex) return;
      let raw: bigint;
      try {
        raw = BigInt(hex);
      } catch {
        return;
      }
      if (raw > BigInt(0)) {
        holdings.push({
          symbol: token.symbol,
          address: token.address,
          balance: formatUnits(raw, token.decimals),
          balanceRaw: raw.toString(),
        });
      }
    });
    base.tokens = holdings;

    // Approval ERC-20 untuk SEMUA token utama (termasuk yang bersaldo 0).
    base.approvals = await checkTokenApprovals(chain, address, holdings);
    for (const a of base.approvals) {
      if (a.spenderKind === "drainer") {
        base.risks.push(
          `Approval ke alamat DRAINER (${a.spenderName}): ${a.token} bisa ditarik kapan saja. Revoke SEGERA.`,
        );
      } else if (a.unlimited && a.dormant) {
        base.risks.push(
          `Approval TAK TERBATAS (DORMANT): ${a.token} ke ${a.spenderName} — saldonya 0 sekarang, tapi deposit berikutnya ikut bisa ditarik.`,
        );
      } else if (a.unlimited) {
        base.risks.push(
          `Approval TAK TERBATAS: ${a.token} ke ${a.spenderName}. Spender bisa memindahkan semua ${a.token} kapan saja — revoke bila tidak dipakai.`,
        );
      }
    }

    // Permit2: gerbang sub-allowance.
    base.permit2 = await checkPermit2(chain, address);
    for (const p of base.permit2) {
      if (p.unlimited) {
        base.risks.push(
          `Token ${p.token} di-approve TAK TERBATAS ke kontrak Permit2 — semua aplikasi yang dapat sub-allowance bisa menariknya.`,
        );
      }
      for (const s of p.subAllowances) {
        if (s.active) {
          base.risks.push(
            `Sub-allowance Permit2 aktif: ${p.token} → ${s.spenderName} (${s.amount}${s.expiration > 0 ? `, sampai ${new Date(s.expiration * 1000).toLocaleDateString("id-ID")}` : ""}).`,
          );
        }
      }
    }

    // Approval operator NFT (hanya Ethereum).
    base.nftApprovals = await checkNftApprovals(chain, address);
    for (const n of base.nftApprovals) {
      base.risks.push(
        `Operator NFT disetujui: ${n.operatorName} bisa memindahkan SEMUA ${n.collection} milikmu (termasuk yang baru diterima nanti).`,
      );
    }

    // Gejala leak dari riwayat transaksi.
    base.leak = await leakPromise;
    if (base.leak.checked) {
      for (const s of base.leak.signals) {
        base.risks.push(`${s.label} — ${s.detail}`);
      }
    }

    if (
      txCount === 0 &&
      nativeBalance === BigInt(0) &&
      holdings.length === 0
    ) {
      base.risks.push("Dompet kosong / belum pernah dipakai di chain ini.");
    }
    return base;
  } catch (err) {
    base.error =
      err instanceof Error ? err.message : "Gagal menghubungi RPC chain ini";
    return base;
  }
}

export async function scanAddress(
  address: string,
  chainIds?: string[],
): Promise<ScanSummary> {
  const normalized = address.trim();
  if (!isAddress(normalized)) {
    throw new Error("Address tidak valid. Format: 0x + 40 karakter hex.");
  }
  const selected =
    chainIds && chainIds.length > 0
      ? CHAINS.filter((c) => chainIds.includes(c.id))
      : CHAINS;
  const chains = selected.length > 0 ? selected : CHAINS;

  const results = await Promise.all(
    chains.map((chain) => scanChain(chain, normalized)),
  );
  const { score, verdict, verdictText, breakdown } = scoreScan(results);
  return {
    address: normalized,
    score,
    verdict,
    verdictText,
    breakdown,
    chains: results,
    scannedAt: new Date().toISOString(),
  };
}
