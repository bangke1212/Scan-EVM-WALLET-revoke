import { describe, it, expect, vi, afterEach } from "vitest";
import {
  attributeRelayer,
  findDelegationTx,
} from "../relayer";
import type { RelayerInfo } from "../types";

afterEach(() => vi.unstubAllGlobals());

function mockV2(pages: unknown[]) {
  let i = 0;
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({
      ok: true,
      json: async () => pages[Math.min(i++, pages.length - 1)],
    })),
  );
}

const AMB = "0x5a7fc11397e9a8ad41bf10bf13f22b0a63f96f6d";
const ME = "0xd8da6bf26964af9d7eed9e03e53415d37aa96045";

describe("findDelegationTx", () => {
  it("menemukan tx type-4 dengan authorization valid", async () => {
    mockV2([
      {
        items: [
          { hash: "0xaaa", type: 2, authorization_list: [] },
          {
            hash: "0xbbb",
            type: 4,
            timestamp: "2025-09-04T10:00:00.000000Z",
            from: { hash: ME },
            authorization_list: [{ address: AMB, chain_id: 1 }],
          },
        ],
      },
    ]);
    const r = await findDelegationTx("ethereum", ME);
    expect(r.found).toBe(true);
    expect(r.hash).toBe("0xbbb");
    expect(r.relayer).toBe(ME);
    expect(r.delegate).toBe(AMB);
  });

  it("melewati tx type-4 dengan authorization kosong (spam/palsu)", async () => {
    mockV2([
      {
        items: [
          {
            hash: "0xccc",
            type: 4,
            from: { hash: "0xfc38f47163887453e8baAEbD779BFf80D02584b9" },
            authorization_list: [],
          },
        ],
      },
    ]);
    const r = await findDelegationTx("ethereum", ME);
    expect(r.found).toBe(false);
  });

  it("chain tanpa dukungan explorer -> supported false", async () => {
    const r = await findDelegationTx("bsc", ME);
    expect(r.supported).toBe(false);
  });

  it("explorer gagal -> found false, bukan throw", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false })));
    const r = await findDelegationTx("ethereum", ME);
    expect(r.supported).toBe(true);
    expect(r.found).toBe(false);
  });
});

describe("attributeRelayer", () => {
  const base: RelayerInfo = {
    supported: true,
    found: true,
    hash: "0xbbb",
    relayer: ME,
    timestamp: "2025-09-04T10:00:00.000000Z",
    delegate: AMB,
  };

  it("relayer = pemilik sendiri -> dikirim sendiri", () => {
    const a = attributeRelayer(base, ME, true);
    expect(a.country).toMatch(/dikirim sendiri/i);
  });

  it("relayer tak dikenal + delegate tak dikenal -> konteks ekosistem", () => {
    const a = attributeRelayer(
      { ...base, relayer: "0x880C95246D7525b84902E6c040818a7C72d3Aa77" },
      ME,
      false,
    );
    expect(a.country).toMatch(/tidak diketahui/i);
    expect(a.note).toMatch(/Rusia/);
  });

  it("tx tidak ditemukan -> tidak diketahui", () => {
    const a = attributeRelayer({ supported: true, found: false }, ME, true);
    expect(a.country).toBe("Tidak diketahui");
  });
});
