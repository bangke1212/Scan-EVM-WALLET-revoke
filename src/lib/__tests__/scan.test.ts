import { describe, expect, it } from "vitest";
import { delegationInfo, formatUnits } from "../evm";
import { scoreScan } from "../scoring";
import type { ChainScanResult } from "../types";

const CALIBUR_V1 = "0x000000009b1d0af20d8c6d0a44e162d11f9b8f00";
const UNKNOWN = "0x1111111111111111111111111111111111111111";

function chainResult(
  overrides: Partial<ChainScanResult> = {},
): ChainScanResult {
  return {
    chainId: "bsc",
    chainName: "BNB Chain",
    explorer: "https://bscscan.com",
    ok: true,
    tokens: [],
    approvals: [],
    permit2: [],
    nftApprovals: [],
    risks: [],
    ...overrides,
  };
}

describe("delegationInfo", () => {
  it("EOA biasa tanpa code", () => {
    expect(delegationInfo("0x")).toEqual({ kind: "eoa" });
  });

  it("delegasi ke Calibur v1.0 dikenali sebagai resmi", () => {
    const info = delegationInfo(`0xef0100${CALIBUR_V1.slice(2)}`);
    expect(info.kind).toBe("delegated");
    expect(info.target?.toLowerCase()).toBe(CALIBUR_V1.toLowerCase());
    expect(info.label).toMatch(/RESMI/);
  });

  it("delegasi ke Ambire Wallet dikenali sebagai resmi", () => {
    const info = delegationInfo(
      "0xef01005a7fc11397e9a8ad41bf10bf13f22b0a63f96f6d",
    );
    expect(info.kind).toBe("delegated");
    expect(info.label).toMatch(/Ambire/);
  });

  it("delegasi tak dikenal ditandai", () => {
    const info = delegationInfo(`0xef0100${UNKNOWN.slice(2)}`);
    expect(info.kind).toBe("delegated");
    expect(info.label).toMatch(/TIDAK DIKENAL/);
  });

  it("code kontrak biasa bukan delegasi", () => {
    expect(delegationInfo("0x608060405234801561001057600080fd5b50")).toEqual({
      kind: "contract",
    });
  });
});

describe("formatUnits", () => {
  it("membulatkan tanpa sisa desimal", () => {
    expect(formatUnits(BigInt(1_000_000), 6)).toBe("1");
  });

  it("memangkas nol di belakang koma", () => {
    expect(formatUnits(BigInt(1_500_000), 6)).toBe("1.5");
  });

  it("menangani 18 desimal", () => {
    expect(formatUnits(BigInt("1500000000000000000"), 18)).toBe("1.5");
  });
});

describe("scoreScan", () => {
  it("tanpa temuan = aman, skor 0", () => {
    const r = scoreScan([chainResult()]);
    expect(r.score).toBe(0);
    expect(r.verdict).toBe("aman");
  });

  it("delegasi resmi saja = waspada, skor 25", () => {
    const r = scoreScan([
      chainResult({
        kind: "delegated",
        delegationTarget: CALIBUR_V1,
        delegationLabel: "Uniswap Calibur v1.0.0 — RESMI",
      }),
    ]);
    expect(r.score).toBe(25);
    expect(r.verdict).toBe("waspada");
  });

  it("delegasi tak dikenal = kritis", () => {
    const r = scoreScan([
      chainResult({
        kind: "delegated",
        delegationTarget: UNKNOWN,
        delegationLabel: "TIDAK DIKENAL — anggap mencurigakan",
      }),
    ]);
    expect(r.verdict).toBe("kritis");
    expect(r.score).toBeGreaterThanOrEqual(60);
  });

  it("approval tak terbatas ke Permit2 (risky) = 20, waspada", () => {
    const r = scoreScan([
      chainResult({
        approvals: [
          {
            token: "USDC",
            tokenAddress: "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d",
            spender: "0x000000000022D473030F116dDEE9F6B43aC78BA3",
            spenderName: "Permit2 (Uniswap)",
            allowance: "unlimited (2^256-1)",
            unlimited: true,
            spenderKind: "risky",
            dormant: false,
          },
        ],
      }),
    ]);
    expect(r.score).toBe(20);
    expect(r.verdict).toBe("waspada");
    expect(r.breakdown.length).toBeGreaterThan(0);
  });
});
