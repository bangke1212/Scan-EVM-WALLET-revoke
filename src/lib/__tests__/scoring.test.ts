import { describe, expect, it } from "vitest";
import { decodePermit2Allowance } from "../approvals";
import { scoreScan } from "../scoring";
import type { ChainScanResult } from "../types";

const DRAINER = "0x880C95246D7525b84902E6c040818a7C72d3Aa77";
const ROUTER = "0x3fC91A3afd70395Cd496C647d5a6CC9D4B2b7FAD";

function chainResult(
  overrides: Partial<ChainScanResult> = {},
): ChainScanResult {
  return {
    chainId: "ethereum",
    chainName: "Ethereum",
    explorer: "https://etherscan.io",
    ok: true,
    tokens: [],
    approvals: [],
    permit2: [],
    nftApprovals: [],
    risks: [],
    ...overrides,
  };
}

function approval(overrides: Record<string, unknown> = {}) {
  return {
    token: "USDC",
    tokenAddress: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
    spender: ROUTER,
    spenderName: "Uniswap Universal Router",
    allowance: "unlimited (2^256-1)",
    unlimited: true,
    spenderKind: "safe" as const,
    dormant: false,
    ...overrides,
  };
}

describe("scoreScan — kategori baru", () => {
  it("approval ke alamat drainer = kritis, +50", () => {
    const r = scoreScan([
      chainResult({
        approvals: [
          approval({
            spender: DRAINER,
            spenderName: "HyperSwap phishing",
            spenderKind: "drainer" as const,
          }),
        ],
      }),
    ]);
    expect(r.verdict).toBe("kritis");
    expect(r.score).toBe(50);
  });

  it("approval DORMANT tak terbatas tetap dihitung (+10)", () => {
    const r = scoreScan([
      chainResult({ approvals: [approval({ dormant: true })] }),
    ]);
    expect(r.score).toBe(10);
    expect(r.verdict).toBe("aman");
  });

  it("approval tak terbatas ke spender safe = +8", () => {
    const r = scoreScan([
      chainResult({ approvals: [approval()] }),
    ]);
    expect(r.score).toBe(8);
  });

  it("cap kategori: 10 approval risky tak terbatas tetap max 40", () => {
    const many = Array.from({ length: 10 }, (_, i) =>
      approval({
        token: `TKN${i}`,
        spenderKind: "risky" as const,
        spender: `0x${(i + 1).toString(16).padStart(40, "0")}`,
      }),
    );
    const r = scoreScan([chainResult({ approvals: many })]);
    // 10 x 20 = 200 tanpa cap; cap kategori 40 -> skor 40 (berisiko? tidak,
    // 40 = waspada karena < 50).
    expect(r.score).toBe(40);
    expect(r.verdict).toBe("waspada");
  });

  it("Permit2: token tak terbatas +10, sub-allowance aktif +8", () => {
    const r = scoreScan([
      chainResult({
        permit2: [
          {
            token: "USDC",
            tokenAddress: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
            permit2Allowance: "unlimited (2^256-1)",
            unlimited: true,
            subAllowances: [
              {
                spender: ROUTER,
                spenderName: "Uniswap Universal Router",
                amount: "1000",
                expiration: Math.floor(Date.now() / 1000) + 3600,
                active: true,
              },
            ],
          },
        ],
      }),
    ]);
    expect(r.score).toBe(18);
  });

  it("sub-allowance kedaluwarsa tidak dihitung", () => {
    const r = scoreScan([
      chainResult({
        permit2: [
          {
            token: "USDC",
            tokenAddress: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
            permit2Allowance: "100",
            unlimited: false,
            subAllowances: [
              {
                spender: ROUTER,
                spenderName: "Uniswap Universal Router",
                amount: "1000",
                expiration: 1000,
                active: false,
              },
            ],
          },
        ],
      }),
    ]);
    expect(r.score).toBe(0);
  });

  it("operator NFT disetujui = +15 per temuan", () => {
    const r = scoreScan([
      chainResult({
        nftApprovals: [
          {
            collection: "BAYC",
            collectionAddress: "0xBC4CA0EdA7647A8aB7C2061c2E118A18a936f13D",
            operator: "0x00000000000000ADc04C56Bf30aC9d3c0aAF14dC",
            operatorName: "OpenSea Seaport 1.5",
          },
        ],
      }),
    ]);
    expect(r.score).toBe(15);
  });

  it("skor total dibatasi 100", () => {
    const r = scoreScan([
      chainResult({
        kind: "delegated",
        delegationTarget: "0x1111111111111111111111111111111111111111",
        delegationLabel: "TIDAK DIKENAL — anggap mencurigakan",
        approvals: [
          approval({ spender: DRAINER, spenderKind: "drainer" as const }),
        ],
        nftApprovals: [
          {
            collection: "BAYC",
            collectionAddress: "0xBC4CA0EdA7647A8aB7C2061c2E118A18a936f13D",
            operator: "0x00000000000000ADc04C56Bf30aC9d3c0aAF14dC",
            operatorName: "OpenSea Seaport 1.5",
          },
        ],
      }),
    ]);
    expect(r.score).toBe(100);
    expect(r.verdict).toBe("kritis");
  });

  it("delegasi resmi di 2 chain dihitung sekali (+25), eksposur sekali (+10)", () => {
    const r = scoreScan([
      chainResult({
        chainId: "ethereum",
        chainName: "Ethereum",
        kind: "delegated",
        delegationTarget: "0x000000009b1d0af20d8c6d0a44e162d11f9b8f00",
        delegationLabel: "Uniswap Calibur v1.0.0 — RESMI",
        nativeBalance: "1.5",
      }),
      chainResult({
        chainId: "bsc",
        chainName: "BNB Chain",
        kind: "delegated",
        delegationTarget: "0x000000009b1d0af20d8c6d0a44e162d11f9b8f00",
        delegationLabel: "Uniswap Calibur v1.0.0 — RESMI",
        nativeBalance: "0.5",
      }),
    ]);
    expect(r.score).toBe(35);
    expect(r.verdict).toBe("waspada");
  });

  it("skor tinggi dari izin resmi saja maksimal BERISIKO, bukan kritis", () => {
    const many = Array.from({ length: 10 }, (_, i) =>
      approval({
        token: `TKN${i}`,
        spenderKind: "risky" as const,
        spender: `0x${(i + 1).toString(16).padStart(40, "0")}`,
      }),
    );
    const r = scoreScan([
      chainResult({
        kind: "delegated",
        delegationTarget: "0x000000009b1d0af20d8c6d0a44e162d11f9b8f00",
        delegationLabel: "Uniswap Calibur v1.0.0 — RESMI",
        nativeBalance: "2",
        approvals: many,
        permit2: [
          {
            token: "USDC",
            tokenAddress: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
            permit2Allowance: "unlimited (2^256-1)",
            unlimited: true,
            subAllowances: [],
          },
        ],
      }),
    ]);
    // 25 delegasi + 10 eksposur + 40 risky (cap) + 10 Permit2 = 85.
    expect(r.score).toBe(85);
    expect(r.verdict).toBe("berisiko");
  });

  it("breakdown menjelaskan tiap kategori", () => {
    const r = scoreScan([
      chainResult({ approvals: [approval({ dormant: true })] }),
    ]);
    expect(r.breakdown).toHaveLength(1);
    expect(r.breakdown[0].label).toMatch(/DORMANT/);
    expect(r.breakdown[0].points).toBe(10);
  });
});

describe("decodePermit2Allowance", () => {
  it("decode amount, expiration, nonce dari 3 word", () => {
    // amount = 1000, expiration = 1796100000, nonce = 7
    const word = (n: bigint) => n.toString(16).padStart(64, "0");
    const hex =
      "0x" +
      word(BigInt(1000)) +
      word(BigInt(1796100000)) +
      word(BigInt(7));
    const out = decodePermit2Allowance(hex);
    expect(out.amount).toBe(BigInt(1000));
    expect(out.expiration).toBe(1796100000);
    expect(out.nonce).toBe(BigInt(7));
  });

  it("amount unlimited (2^160-1) terbaca", () => {
    const word = (n: bigint) => n.toString(16).padStart(64, "0");
    const hex = "0x" + word(BigInt(2) ** BigInt(160) - BigInt(1)) + word(BigInt(0)) + word(BigInt(0));
    expect(decodePermit2Allowance(hex).amount).toBe(
      BigInt(2) ** BigInt(160) - BigInt(1),
    );
  });
});
