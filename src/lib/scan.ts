/**
 * Orkestrator scan: untuk satu address, jalankan pemeriksaan di tiap chain
 * yang dipilih lalu nilai risikonya.
 *  - eth_getCode  -> EOA / kontrak / terdelegasi EIP-7702
 *  - eth_getBalance / eth_getTransactionCount -> saldo & jumlah tx
 *  - balanceOf / allowance (eth_call) untuk token utama — approval hanya
 *    dicek untuk token yang saldonya > 0, supaya RPC publik tidak dibanjiri.
 */
import { CHAINS, RISKY_SPENDERS } from "./chains";
import type { ChainInfo } from "./chains";
import { getChainRpcs, rpcCall } from "./rpc";
import {
  MAX_UINT,
  UNLIMITED_THRESHOLD,
  delegationInfo,
  formatUnits,
  isAddress,
  tokenAllowance,
  tokenBalance,
} from "./evm";
import { scoreScan } from "./scoring";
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
    } else {
      base.kindLabel = "Smart contract";
      base.risks.push("Address ini adalah smart contract, bukan dompet biasa.");
    }

    // Saldo token utama
    const holdings: TokenHolding[] = [];
    for (const token of chain.tokens) {
      const raw = await tokenBalance(chain, token, address);
      if (raw > BigInt(0)) {
        holdings.push({
          symbol: token.symbol,
          address: token.address,
          balance: formatUnits(raw, token.decimals),
          balanceRaw: raw.toString(),
        });
      }
    }
    base.tokens = holdings;

    // Approval hanya untuk token yang dimiliki
    for (const holding of holdings) {
      const token = chain.tokens.find(
        (t) => t.address.toLowerCase() === holding.address.toLowerCase(),
      );
      if (!token) continue;
      for (const spender of RISKY_SPENDERS) {
        const allowance = await tokenAllowance(
          chain,
          token,
          address,
          spender.address,
        );
        if (allowance > BigInt(0)) {
          const unlimited = allowance >= UNLIMITED_THRESHOLD;
          base.approvals.push({
            token: token.symbol,
            tokenAddress: token.address,
            spender: spender.address,
            spenderName: spender.name,
            allowance:
              allowance >= MAX_UINT
                ? "unlimited (2^256-1)"
                : formatUnits(allowance, token.decimals),
            unlimited,
          });
          if (unlimited) {
            base.risks.push(
              `Approval TAK TERBATAS: ${token.symbol} ke ${spender.name}. Spender bisa memindahkan semua ${token.symbol} kapan saja — revoke bila tidak dipakai.`,
            );
          }
        }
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
  const { score, verdict, verdictText } = scoreScan(results);
  return {
    address: normalized,
    score,
    verdict,
    verdictText,
    chains: results,
    scannedAt: new Date().toISOString(),
  };
}
