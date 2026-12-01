# Scan EVM Wallet — Cek & Revoke

DApp fullstack (Next.js, App Router) untuk memindai address EVM apa pun di
6 chain — **Ethereum, BNB Chain, Base, Arbitrum, Optimism, Polygon** — dan
menilai risiko kebocoran / exploit / drain sebelum terlambat.

## Yang dicek setiap scan

- **Delegasi EIP-7702** (`eth_getCode`): apakah address adalah EOA biasa,
  smart contract, atau terdelegasi. Delegasi ke kontrak yang dikenal
  (Uniswap Calibur v1.0/v1.1, resmi & diaudit) dibedakan dari delegasi ke
  kontrak **tidak dikenal** — pola klasik phishing/drain.
- **Saldo native & jumlah transaksi** (`eth_getBalance`,
  `eth_getTransactionCount`).
- **Saldo token utama** tiap chain (`balanceOf` via `eth_call`): USDC, USDT,
  DAI, WETH/WBNB/WMATIC, dan lain-lain.
- **Approval token tak terbatas** (`allowance` via `eth_call`) ke spender
  berisiko: Permit2, Uniswap Universal Router, SwapRouter02, V2 Router,
  PancakeSwap V2/V3, 1inch Router v6, OpenSea Seaport — hanya dicek untuk
  token yang benar-benar dimiliki, supaya RPC publik tidak dibanjiri.
- **Skor risiko 0–100** + vonis: Aman / Waspada / Berisiko / Kritis, plus
  langkah aman (pindah dana, revoke approval, revoke delegasi).

## Fitur

- Scan sekali: tempel address, pilih chain, lihat hasil per chain.
- **Watchlist**: simpan address kamu (tersimpan di browser sendiri,
  localStorage), scan ulang satu per satu atau semuanya sekaligus.
- Tombol contoh: address yang terdelegasi ke Uniswap Calibur di BSC
  (`0xD1a8...`) — contoh nyata hasil scan.
- Tanpa connect wallet, tanpa API key, tanpa private key. Data diambil
  langsung dari RPC publik tiap chain saat scan.

## Menjalankan lokal

```bash
npm install
npm test      # unit test (vitest)
npm run dev
```

Buka http://localhost:3000

## Deploy ke Vercel

1. Import repo ini di https://vercel.com/new (pilih repo
   `bangke1212/Scan-EVM-WALLET-revoke`).
2. Framework terdeteksi otomatis sebagai Next.js — tidak ada environment
   variable yang wajib diisi.
3. Deploy. Selesai.

Tidak ada database yang dibutuhkan untuk v1: scan berjalan lewat API route
(`src/app/api/scan`) yang memanggil RPC publik, dan watchlist tersimpan di
browser pengguna.

## Struktur kode

```
src/
  app/
    api/scan/route.ts   # POST /api/scan — validasi, rate limit (30/mnt/IP),
                        # cache 60 detik, lalu panggil mesin scan
    page.tsx            # komposer UI (state scan + watchlist)
    layout.tsx          # metadata + font
    globals.css         # tema gelap
  components/
    ScanForm.tsx        # form address + pilih chain + contoh
    ScanResults.tsx     # vonis, skor, kartu per chain, link revoke, export JSON
    Watchlist.tsx       # daftar pantauan (localStorage)
    Guide.tsx           # panduan revoke & batasan
  lib/
    chains.ts           # daftar chain, RPC publik, token utama, spender
                        # berisiko, delegasi resmi yang dikenal
    rpc.ts              # klien JSON-RPC (fallback + timeout + override
                        # RPC_<CHAIN> lewat env)
    evm.ts              # helper murni: formatUnits, delegationInfo
                        # (0xef0100 || address), balanceOf / allowance
    scoring.ts          # bobot skor risiko + vonis
    scan.ts             # orkestrator: scan per chain + rangkuman
    types.ts            # tipe bersama hasil scan
    format.ts           # format kecil untuk UI
    watchlist.ts        # simpan/baca watchlist (localStorage)
    __tests__/scan.test.ts  # unit test vitest
```

## Cara kerja scan (teknis)

- `src/lib/rpc.ts` — `rpcCall` mencoba tiap RPC sampai ada yang menjawab
  (timeout 8 detik); `RPC_<CHAIN_ID>` di env menimpa daftar RPC bawaan.
- `src/lib/evm.ts` — `eth_getCode` → deteksi delegasi (`0xef0100 ||
  address`, 23 byte), `balanceOf`/`allowance` via `eth_call`.
- `src/lib/scoring.ts` — skor 0–100 + vonis Aman / Waspada / Berisiko /
  Kritis.
- `src/app/api/scan/route.ts` — `POST /api/scan` dengan body
  `{ "address": "0x...", "chains": ["ethereum", "bsc"] }`.

## Batasan (jujur)

- Approval token di luar daftar token utama tiap chain tidak terlihat.
- Pesan EIP-712 / batch yang sudah di-sign di situs phishing tidak terlihat
  dari chain — itu terjadi sebelum dieksekusi.
- Riwayat transaksi lengkap tidak ditampilkan; cek explorer masing-masing
  chain (Etherscan / BscScan) untuk itu.
- RPC publik bisa lambat / rate-limit; tiap chain punya RPC cadangan.
- Ini alat bantu, bukan jaminan keamanan.

## Keamanan

Aplikasi ini **tidak pernah** meminta private key atau seed phrase. Jangan
pernah memasukkan keduanya di aplikasi apa pun — termasuk yang ini.
