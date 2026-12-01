import { describe, it, expect } from "vitest";
import { analyzeLeak } from "../leak";
import type { RawTx, RawTokenTransfer } from "../leak";

const ME = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";
const SENDER = "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const SWEEPER = "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
const DRAINER = "0x880C95246D7525b84902E6c040818a7C72d3Aa77";

function tx(
  from: string,
  to: string,
  value: string,
  ts: string,
  hash = "0xhash",
): RawTx {
  return { hash, status: "ok", timestamp: ts, from: { hash: from }, to: { hash: to }, value };
}

function tt(
  from: string,
  to: string,
  value: string,
  ts: string,
  symbol = "USDC",
): RawTokenTransfer {
  return {
    timestamp: ts,
    from: { hash: from },
    to: { hash: to },
    token_type: "ERC-20",
    token: { address_hash: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", symbol },
    total: { value },
  };
}

describe("analyzeLeak", () => {
  it("dua kali sapu native -> critical", () => {
    const r = analyzeLeak(ME, [
      tx(SENDER, ME, "1000000000000000000", "2026-12-01T10:00:00.000Z", "0x1"),
      tx(ME, SWEEPER, "990000000000000000", "2026-12-01T10:05:00.000Z", "0x2"),
      tx(SENDER, ME, "500000000000000000", "2026-12-01T11:00:00.000Z", "0x3"),
      tx(ME, SWEEPER, "500000000000000000", "2026-12-01T11:10:00.000Z", "0x4"),
    ], []);
    expect(r.sweepCount).toBe(2);
    expect(r.signals.some((s) => s.level === "critical" && s.label.includes("sweeper"))).toBe(true);
  });

  it("satu kali sapu -> warning, bukan critical", () => {
    const r = analyzeLeak(ME, [
      tx(SENDER, ME, "1000000000000000000", "2026-12-01T10:00:00.000Z", "0x1"),
      tx(ME, SWEEPER, "1000000000000000000", "2026-12-01T10:20:00.000Z", "0x2"),
    ], []);
    expect(r.sweepCount).toBe(1);
    expect(r.signals[0].level).toBe("warning");
  });

  it("keluar setelah >60 menit -> bukan sapu", () => {
    const r = analyzeLeak(ME, [
      tx(SENDER, ME, "1000000000000000000", "2026-12-01T10:00:00.000Z", "0x1"),
      tx(ME, SWEEPER, "1000000000000000000", "2026-12-01T12:00:00.000Z", "0x2"),
    ], []);
    expect(r.sweepCount).toBe(0);
    expect(r.signals).toEqual([]);
  });

  it("dana balik ke pengirim -> bukan sapu", () => {
    const r = analyzeLeak(ME, [
      tx(SENDER, ME, "1000000000000000000", "2026-12-01T10:00:00.000Z", "0x1"),
      tx(ME, SENDER, "1000000000000000000", "2026-12-01T10:05:00.000Z", "0x2"),
    ], []);
    expect(r.sweepCount).toBe(0);
  });

  it("dana keluar <80% dari yang masuk -> bukan sapu", () => {
    const r = analyzeLeak(ME, [
      tx(SENDER, ME, "1000000000000000000", "2026-12-01T10:00:00.000Z", "0x1"),
      tx(ME, SWEEPER, "500000000000000000", "2026-12-01T10:05:00.000Z", "0x2"),
    ], []);
    expect(r.sweepCount).toBe(0);
  });

  it("dana keluar ke drainer -> critical", () => {
    const r = analyzeLeak(ME, [
      tx(ME, DRAINER, "1000000000000000000", "2026-12-01T10:00:00.000Z", "0x1"),
    ], []);
    expect(r.drainerOutflow).toBe(true);
    expect(r.signals.some((s) => s.level === "critical" && s.label.includes("DRAINER"))).toBe(true);
  });

  it("sapu token ERC-20 terdeteksi, NFT diabaikan", () => {
    const r = analyzeLeak(ME, [], [
      tt(SENDER, ME, "1000000", "2026-12-01T10:00:00.000Z"),
      tt(ME, SWEEPER, "1000000", "2026-12-01T10:03:00.000Z"),
      tt(SENDER, ME, "2000000", "2026-12-01T11:00:00.000Z"),
      tt(ME, SWEEPER, "2000000", "2026-12-01T11:02:00.000Z"),
      // NFT: token_type ERC-721 -> diabaikan
      {
        timestamp: "2026-12-01T12:00:00.000Z",
        from: { hash: SENDER },
        to: { hash: ME },
        token_type: "ERC-721",
        token: { address_hash: "0xBC4CA0EdA7647A8aB7C2061c2E118A18a936f13D", symbol: "BAYC" },
        total: { value: "1" },
      },
    ]);
    expect(r.sweepCount).toBe(2);
  });

  it("transfer bernilai 0 dan mint/burn diabaikan", () => {
    const r = analyzeLeak(ME, [
      tx(SENDER, ME, "0", "2026-12-01T10:00:00.000Z", "0x1"),
      tx("0x0000000000000000000000000000000000000000", ME, "1000000000000000000", "2026-12-01T10:01:00.000Z", "0x2"),
      tx(ME, SWEEPER, "1000000000000000000", "2026-12-01T10:05:00.000Z", "0x3"),
    ], []);
    expect(r.sweepCount).toBe(0);
    expect(r.signals).toEqual([]);
  });

  it("aktivitas normal vitalik (keluar value 0) -> bersih", () => {
    const r = analyzeLeak(ME, [
      tx(ME, "0x231b0Ee14048e9dCcD1d247744d114a4EB5E8E63", "0", "2026-11-28T08:48:59.000000Z", "0xa6c6"),
    ], []);
    expect(r.signals).toEqual([]);
  });
});
