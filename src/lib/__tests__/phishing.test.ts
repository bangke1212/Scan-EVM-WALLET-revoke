import { describe, it, expect } from "vitest";
import { detectPhishing } from "../phishing";
import type { ChainScanResult, ScanSummary } from "../types";

function base(overrides: Partial<ChainScanResult> = {}): ChainScanResult {
  return {
    chainId: "ethereum",
    chainName: "Ethereum",
    explorer: "https://etherscan.io",
    ok: true,
    kind: "eoa",
    kindLabel: "EOA biasa (tanpa code)",
    tokens: [],
    approvals: [],
    permit2: [],
    nftApprovals: [],
    risks: [],
    ...overrides,
  };
}

function summary(chains: ChainScanResult[]): ScanSummary {
  return {
    address: "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045",
    score: 0,
    verdict: "aman",
    verdictText: "",
    breakdown: [],
    chains,
    scannedAt: new Date().toISOString(),
  };
}

describe("detectPhishing", () => {
  it("delegasi tak dikenal -> phishing", () => {
    const r = detectPhishing(
      summary([
        base({
          kind: "delegated",
          delegationTarget: "0x00000000000000000000000000000000deadbeef",
          delegationLabel: "TIDAK DIKENAL",
        }),
      ]),
    );
    expect(r.verdict).toBe("phishing");
    expect(r.signals.some((s) => s.level === "critical")).toBe(true);
  });

  it("approval drainer -> phishing", () => {
    const r = detectPhishing(
      summary([
        base({
          approvals: [
            {
              token: "USDC",
              tokenAddress: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
              spender: "0x880C95246D7525b84902E6c040818a7C72d3Aa77",
              spenderName: "Drainer (HyperSwap palsu)",
              allowance: "unlimited (2^256-1)",
              unlimited: true,
              spenderKind: "drainer",
              dormant: false,
            },
          ],
        }),
      ]),
    );
    expect(r.verdict).toBe("phishing");
  });

  it("relayer pihak ketiga -> phishing", () => {
    const r = detectPhishing(
      summary([
        base({
          kind: "delegated",
          delegationTarget: "0x5a7fc11397e9a8ad41bf10bf13f22b0a63f96f6d",
          delegationLabel: "Ambire Wallet (EIP-7702 delegate)",
          relayer: {
            supported: true,
            found: true,
            hash: "0xbbb",
            relayer: "0x1111111111111111111111111111111111111111",
            timestamp: "2026-12-01T00:00:00.000000Z",
            delegate: "0x5a7fc11397e9a8ad41bf10bf13f22b0a63f96f6d",
          },
        }),
      ]),
    );
    expect(r.verdict).toBe("phishing");
    expect(r.signals[0].label).toMatch(/pihak ketiga/);
  });

  it("relayer = pemilik sendiri -> bukan sinyal phishing", () => {
    const r = detectPhishing(
      summary([
        base({
          kind: "delegated",
          delegationTarget: "0x5a7fc11397e9a8ad41bf10bf13f22b0a63f96f6d",
          delegationLabel: "Ambire Wallet (EIP-7702 delegate)",
          relayer: {
            supported: true,
            found: true,
            hash: "0xbbb",
            relayer: "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045",
            timestamp: "2026-12-01T00:00:00.000000Z",
            delegate: "0x5a7fc11397e9a8ad41bf10bf13f22b0a63f96f6d",
          },
        }),
      ]),
    );
    expect(r.verdict).toBe("clean");
  });

  it("Permit2 tak terbatas saja -> suspicious, bukan phishing", () => {
    const r = detectPhishing(
      summary([
        base({
          permit2: [
            {
              token: "DAI",
              tokenAddress: "0x6B175474E89094C44Da98b954EedeAC495271d0F",
              permit2Allowance: "unlimited (2^256-1)",
              unlimited: true,
              subAllowances: [],
            },
          ],
        }),
      ]),
    );
    expect(r.verdict).toBe("suspicious");
  });

  it("dompet bersih -> clean + peringatan signature", () => {
    const r = detectPhishing(summary([base()]));
    expect(r.verdict).toBe("clean");
    expect(r.signals[0].detail).toMatch(/belum dieksekusi/);
  });
});
