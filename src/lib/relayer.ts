/**
 * Pelacakan transaksi delegasi EIP-7702 + atribusi negara relayer.
 *
 * Fakta jujur yang mendasari fitur ini:
 *  - Transaksi on-chain TIDAK menyimpan negara. Yang bisa dilacak adalah
 *    alamat pengirim tx delegasi (relayer) + atribusi intel ancaman.
 *  - Blockscout v2 (Ethereum, Optimism) mengembalikan `authorization_list`
 *    yang sudah divalidasi explorer. RPC mentah TIDAK boleh dipakai untuk
 *    ini: ada tx spam EIP-7702 dengan authorization PALSU (r=0x1111...,
 *    s=0x2222...) yang di RPC terlihat seperti delegasi, tapi di Blockscout
 *    tampil sebagai list kosong — karena signaturenya tidak valid.
 *  - Base/Arbitrum/Polygon/BSC: endpoint Blockscout-nya diblokir dari
 *    server ini (403), bscscan butuh API key, Etherscan v2 gratis tidak
 *    mencakup chain-chain itu — jadi lookup relayer hanya didukung di
 *    Ethereum + Optimism, sisanya diarahkan cek manual di explorer.
 */
import type { RelayerInfo } from "./types";

export const BLOCKSCOUT_V2: Record<string, { api: string; explorer: string }> = {
  ethereum: {
    api: "https://eth.blockscout.com/api/v2",
    explorer: "https://etherscan.io",
  },
  optimism: {
    api: "https://optimism.blockscout.com/api/v2",
    explorer: "https://optimistic.etherscan.io",
  },
};

/** Relayer resmi yang alamatnya terverifikasi publik. Tambah entri HANYA
 *  dengan sumber yang bisa dicek — jangan pernah menebak alamat. */
export const KNOWN_RELAYERS: Record<
  string,
  { name: string; country: string; source: string }
> = {};

/** Konteks ekosistem (bukan atribusi per alamat): dari mana operasi
 *  drainer-as-a-service terkonsentrasi menurut intel ancaman publik. */
export const DRAINER_GEO_CONTEXT =
  "Ekosistem drainer-as-a-service terkonsentrasi di Rusia & CIS, Nigeria, " +
  "India, dan Turki (PhishDestroy threat intel). Inferno Drainer saja " +
  "meraup ~$87 juta dari 137 ribu korban sebelum tutup Nov 2023 (Group-IB). " +
  "Ini konteks ekosistem — BUKAN bukti alamat ini berasal dari negara itu.";

interface BlockscoutTx {
  hash: string;
  type?: number;
  timestamp?: string;
  from?: { hash: string };
  authorization_list?: { address: string; chain_id?: number }[];
}

export async function fetchJson(url: string, timeoutMs = 10000): Promise<unknown> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: { "User-Agent": "Mozilla/5.0", Accept: "application/json" },
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

/** Cari tx type-4 (EIP-7702) DARI address ini yang membawa authorization
 *  valid ke delegate. Maks 3 halaman (150 tx) supaya scan tetap cepat. */
export async function findDelegationTx(
  chainId: string,
  address: string,
): Promise<RelayerInfo> {
  const endpoint = BLOCKSCOUT_V2[chainId];
  if (!endpoint) {
    return { supported: false };
  }
  const base = `${endpoint.api}/addresses/${address}/transactions?filter=from`;
  let url: string | null = base;
  for (let page = 0; page < 3 && url; page++) {
    const data = (await fetchJson(url)) as {
      items?: BlockscoutTx[];
      next_page_params?: Record<string, string | number>;
    } | null;
    if (!data?.items) return { supported: true, found: false };
    for (const tx of data.items) {
      const auth = tx.authorization_list ?? [];
      if (tx.type === 4 && auth.length > 0) {
        return {
          supported: true,
          found: true,
          hash: tx.hash,
          relayer: tx.from?.hash ?? "",
          timestamp: tx.timestamp ?? "",
          delegate: auth[0].address,
          explorer: endpoint.explorer,
        };
      }
    }
    const np = data.next_page_params;
    url = np
      ? `${base}&${new URLSearchParams(
          Object.fromEntries(
            Object.entries(np).map(([k, v]) => [k, String(v)]),
          ),
        ).toString()}`
      : null;
  }
  return { supported: true, found: false };
}

/** Atribusi negara untuk relayer yang ditemukan. */
export function attributeRelayer(
  info: RelayerInfo,
  scannedAddress: string,
  delegateKnown: boolean,
): { country: string; note: string } {
  if (!info.supported || !info.found || !info.relayer) {
    return {
      country: "Tidak diketahui",
      note: "Tx delegasi tidak ditemukan di riwayat yang bisa diakses.",
    };
  }
  const relayer = info.relayer.toLowerCase();
  if (relayer === scannedAddress.toLowerCase()) {
    return {
      country: "Tidak diketahui (dikirim sendiri)",
      note:
        "Tx delegasi dikirim sendiri oleh pemilik dompet — bukan relayer " +
        "pihak ketiga. Negara pengirim tidak tercatat di transaksi on-chain.",
    };
  }
  const known = KNOWN_RELAYERS[relayer];
  if (known) {
    return {
      country: known.country,
      note: `Relayer ${known.name} — ${known.source}`,
    };
  }
  if (!delegateKnown) {
    return {
      country: "Tidak diketahui — relayer tak dikenal",
      note:
        "Relayer ini bukan layanan yang dikenal. " + DRAINER_GEO_CONTEXT,
    };
  }
  return {
    country: "Tidak diketahui",
    note:
      "Relayer bukan layanan yang dikenal dan negaranya tidak tercatat " +
      "di transaksi on-chain. Lacak lanjut: cek hosting/IP domain situs " +
      "yang meminta delegasi, dan bursa tempat dana dicairkan.",
  };
}
