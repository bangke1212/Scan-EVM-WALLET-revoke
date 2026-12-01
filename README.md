# Scan EVM Wallet — Cek & Revoke

DApp fullstack (Next.js, App Router) untuk memindai address EVM apa pun di
6 chain — **Ethereum, BNB Chain, Base, Arbitrum, Optimism, Polygon** — dan
menilai risiko kebocoran / exploit / drain sebelum terlambat.

## Yang dicek setiap scan

- **Delegasi EIP-7702** (`eth_getCode`): apakah address adalah EOA biasa,
  smart contract, atau terdelegasi. Delegasi ke kontrak yang dikenal
  (Uniswap Calibur v1.0/v1.1, resmi & diaudit) dibedakan dari delegasi ke
  kontrak **tidak dikenal** — pola klasik phishing/drain. Saldo native di
  dompet terdelegasi ikut dihitung sebagai dana terekspos.
- **Saldo native & jumlah transaksi** (`eth_getBalance`,
  `eth_getTransactionCount`).
- **Saldo token utama** tiap chain (`balanceOf` via `eth_call`): USDC, USDT,
  DAI, WETH/WBNB/WMATIC, dan lain-lain.
- **Approval token (ERC-20)** (`allowance` via `eth_call`) ke semua spender
  yang dicek — untuk **SEMUA token utama, bukan cuma yang bersaldo > 0**.
  Approval "tidur" (saldo token 0 tapi allowance tak terbatas) ikut
  ketahuan, karena deposit berikutnya ikut bisa ditarik. Spender
  diklasifikasikan: protokol terkenal, lapisan berisiko (Permit2), dan
  **denylist drainer** dari laporan publik.
- **Permit2 (Uniswap)**: allowance token → kontrak Permit2, plus
  sub-allowance aktif per aplikasi di dalam Permit2 (yang masih berlaku).
- **Approval operator NFT** (`isApprovedForAll`): operator marketplace
  (OpenSea Seaport, Blur) atas koleksi besar di Ethereum (BAYC, MAYC,
  Azuki, Doodles) — operator bisa memindahkan semua NFT di koleksi itu.
- **Skor risiko 0–100 per kategori + rincian skor** (bukan angka ajaib) +
  vonis: Aman / Waspada / Berisiko / Kritis, plus langkah aman (pindah dana,
  revoke approval, revoke Permit2, revoke operator NFT, revoke delegasi).
- **Pelacakan relayer delegasi + negara**: tx type-4 (EIP-7702) yang
  memasang delegasi dicari lewat Blockscout v2 (Ethereum & Optimism) —
  pengirim tx itulah relayernya, lengkap dengan hash & tanggal. Negaranya
  ditampilkan bila relayer itu layanan yang terverifikasi; bila tidak,
  scanner jujur bilang "tidak diketahui" + konteks intel ancaman
  (drainer-as-a-service terkonsentrasi di Rusia & CIS, Nigeria, India,
  Turki). Transaksi on-chain tidak menyimpan negara.
- **Kotak Indikator Phishing**: ringkasan satu tempat — kemungkinan kena
  phishing / ada izin berisiko / bersih — dari sinyal on-chain: delegasi
  tak dikenal, approval drainer, delegasi dikirim pihak ketiga, Permit2
  tak terbatas, approval dormant, operator NFT, plus gejala leak.
- **Cek gejala leak (pola sweeper)**: riwayat transaksi (Blockscout v2,
  Ethereum & Optimism) dianalisis — dana masuk lalu disapu keluar ≥80%
  dalam 60 menit ke address lain, atau dana mengalir ke drainer yang
  dikenal. 2+ kejadian = KRITIS. "Tidak ada gejala" bukan jaminan key
  aman.
- **Tema samudra (terang)**: latar gradasi langit-laut, kartu putih,
  aksen teal, dan banner hero foto lumba-lumba di laut
  (`public/dolphin-hero.webp`). Foto disimpan di repo sebagai base64 teks
  (`dolphin-hero.webp.b64`) dan dipulihkan saat build lewat
  `scripts/decode-hero.mjs` (prebuild) — karena jalur push ke GitHub di
  sini hanya menerima file teks.

### Model skor (per kategori, ada cap)

| Kategori | Poin |
| --- | --- |
| Delegasi EIP-7702 ke kontrak tidak dikenal | +60 pertama, +10/chain tambahan (cap 80), langsung Kritis |
| Approval ke alamat drainer (denylist) | +50, langsung Kritis |
| Delegasi EIP-7702 ke kontrak resmi (Calibur, Ambire) | +25 (sekali saja, bukan per chain) |
| Approval tak terbatas → spender berisiko (Permit2) | +20 (cap 40) |
| Approval tak terbatas → protokol terkenal | +8 (cap 24) |
| Approval terbatas, token bersaldo > 0 | +5 (cap 15) |
| Approval tak terbatas DORMANT (saldo token 0) | +10 (cap 30) |
| Token → Permit2 tak terbatas | +10 (cap 20) |
| Sub-allowance Permit2 aktif | +8 (cap 24) |
| Operator NFT disetujui | +15 (cap 30) |
| Address adalah smart contract | +10 |
| Delegasi + saldo native > 0 | +10 (sekali saja) |

Vonis: Kritis hanya bila ada sinyal serangan langsung — delegasi tak
dikenal atau approval ke alamat drainer. Skor tinggi dari izin-izin ke
protokol resmi yang menumpuk maksimal Berisiko (≥ 50), Waspada ≥ 20, Aman
di bawah itu. Delegasi yang sama di banyak chain dihitung sekali, supaya
satu keputusan tidak melipatgandakan skor.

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
                        # yang dicek (dengan klasifikasi), denylist drainer,
                        # koleksi & operator NFT, delegasi resmi yang dikenal
    rpc.ts              # klien JSON-RPC (fallback + timeout + override
                        # RPC_<CHAIN> lewat env)
    evm.ts              # helper murni: formatUnits, delegationInfo
                        # (0xef0100 || address), balanceOf / allowance
    approvals.ts        # approval semua token, Permit2 (allowance +
                        # sub-allowance), setApprovalForAll NFT
    scoring.ts          # bobot skor risiko per kategori + vonis + rincian
    scan.ts             # orkestrator: scan per chain + rangkuman
    relayer.ts          # lacak tx delegasi EIP-7702 + atribusi negara
                        # relayer (Blockscout v2, authorization tervalidasi)
    leak.ts             # cek gejala leak: pola sweeper + dana ke drainer
                        # dari riwayat tx (Blockscout v2)
    phishing.ts         # ringkasan indikator phishing dari hasil scan
    types.ts            # tipe bersama hasil scan
    format.ts           # format kecil untuk UI
    watchlist.ts        # simpan/baca watchlist (localStorage)
    __tests__/scan.test.ts      # unit test vitest (delegasi, format, skor)
    __tests__/scoring.test.ts   # unit test skor kategori + decode Permit2
    __tests__/relayer.test.ts   # unit test lacak relayer + atribusi negara
```

## Cara kerja scan (teknis)

- `src/lib/rpc.ts` — `rpcCall` mencoba tiap RPC sampai ada yang menjawab
  (timeout 8 detik); `rpcBatch`/`ethCallBatch` mengirim banyak call dalam
  satu HTTP request (JSON-RPC batch) — matriks allowance per chain jadi 1
  request, bukan puluhan; `RPC_<CHAIN_ID>` di env menimpa daftar RPC bawaan.
- `src/lib/evm.ts` — `eth_getCode` → deteksi delegasi (`0xef0100 ||
  address`, 23 byte), `balanceOf`/`allowance` via `eth_call`.
- `src/lib/approvals.ts` — approval semua token (termasuk dormant),
  Permit2 (`allowance(owner, token, spender)`, selector `0x927da105`),
  `isApprovedForAll` NFT (selector `0xe985e9c5`); konkurensi dibatasi 8
  per batch supaya RPC publik tidak kebanjiran.
- `src/lib/scoring.ts` — skor 0–100 per kategori (dengan cap) + vonis
  Aman / Waspada / Berisiko / Kritis + rincian skor.
- `src/lib/relayer.ts` — cari tx type-4 yang memasang delegasi lewat
  Blockscout v2 (Ethereum & Optimism, maks 150 tx terakhir) dan atribusikan
  negara relayernya. Pakai `authorization_list` yang divalidasi explorer —
  RPC mentah tidak dipakai karena ada tx spam dengan authorization palsu.
- `src/app/api/scan/route.ts` — `POST /api/scan` dengan body
  `{ "address": "0x...", "chains": ["ethereum", "bsc"] }`.

## Batasan (jujur)

- Approval token di luar daftar token utama tiap chain tidak terlihat, dan
  approval ke spender di luar daftar yang dicek juga tidak terlihat — untuk
  daftar lengkap pakai revoke.cash / approval checker explorer.
- Pesan EIP-712 / batch yang sudah di-sign di situs phishing tidak terlihat
  dari chain — itu terjadi sebelum dieksekusi.
- Address poisoning dan kebocoran seed phrase tidak ada jejaknya di chain.
- Riwayat transaksi lengkap tidak ditampilkan; cek explorer masing-masing
  chain (Etherscan / BscScan) untuk itu.
- RPC publik bisa lambat / rate-limit; tiap chain punya RPC cadangan.
- Denylist drainer sengaja kecil dan konservatif (hanya alamat yang
  terverifikasi dari laporan publik) — alamat penipu baru belum tentu ada
  di dalamnya.
- Negara relayer hanya bisa diketahui bila relayer itu layanan yang
  terverifikasi — transaksi on-chain tidak menyimpan negara. Lookup tx
  delegasi hanya didukung Ethereum & Optimism (Blockscout v2); chain lain
  explorernya diblokir dari server ini / butuh API key, jadi diarahkan cek
  manual. Delegasi yang sudah lama (di luar 150 tx terakhir) juga tidak
  ketemu — cek manual di explorer (cari tx type-4).
- Ini alat bantu, bukan jaminan keamanan.

## Keamanan

Aplikasi ini **tidak pernah** meminta private key atau seed phrase. Jangan
pernah memasukkan keduanya di aplikasi apa pun — termasuk yang ini.
