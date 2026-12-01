/** Panduan statis: apa yang dilakukan bila scan menemukan bahaya,
 *  plus kasus nyata 2026 supaya jelas kenapa tiap vektor dicek. */
export default function Guide() {
  return (
    <section className="card guide">
      <h2>Kalau hasil scan menunjukkan bahaya</h2>
      <ol>
        <li>
          <strong>Pindahkan dana dulu</strong> ke dompet baru yang fresh
          (seed baru, jangan pernah dipakai di situs mencurigakan).
        </li>
        <li>
          <strong>Revoke approval tak terbatas</strong> lewat revoke.cash
          atau halaman token approval di explorer chain terkait.
        </li>
        <li>
          <strong>Revoke Permit2</strong>: cabut approval token → kontrak
          Permit2, atau pakai fitur lockdown / invalidate nonce di
          revoke.cash — sub-allowance di dalam Permit2 ikut mati.
        </li>
        <li>
          <strong>Revoke operator NFT</strong>: kirim{" "}
          <code>setApprovalForAll(operator, false)</code> di kontrak
          koleksinya, atau lewat revoke.cash.
        </li>
        <li>
          <strong>Revoke delegasi EIP-7702</strong> dengan mendelegasikan
          ulang ke alamat nol (
          <code>0x0000000000000000000000000000000000000000</code>) — bisa
          lewat Rabby (fitur revoke EIP-7702) atau kirim otorisasi baru dari
          wallet kamu.
        </li>
        <li>
          <strong>Jangan pakai lagi key dompet itu</strong> kalau kamu tidak
          pernah merasa mendelegasikannya sendiri.
        </li>
      </ol>
      <h2>Kenapa dompet bisa kena drain — kasus nyata 2026</h2>
      <ul>
        <li>
          <strong>Approval tak terbatas (ERC-20).</strong> Satu kali
          approve <code>2^256-1</code> memberi spender hak menarik tokenmu
          selamanya, tanpa kedaluwarsa. Sembilan dari sepuluh drain 2026
          berawal dari approval lama yang terlupakan — termasuk{" "}
          <strong>Across Protocol, 10 Nov 2026 (~$350 ribu)</strong>:
          domainnya dibajak lewat social engineering ke registrar,
          pengunjung situs palsu diminta sign approval &amp; permit.
        </li>
        <li>
          <strong>Permit &amp; Permit2 (tanda tangan off-chain).</strong>{" "}
          EIP-2612 Permit dan Permit2 Uniswap memberi izin lewat pesan yang
          di-sign — tanpa transaksi, tanpa gas, tidak muncul di riwayat.
          Satu signature bisa mengizinkan banyak token sekaligus.
        </li>
        <li>
          <strong>Airdrop / situs palsu.</strong> Akun X palsu HyperSwap,
          Juli 2026: korban klik link airdrop, approve satu kali,{" "}
          <strong>$12.300 terkuras dalam 84 detik</strong> — posisi
          liquidity NFT-nya diambil lalu dicairkan.
        </li>
        <li>
          <strong>Delegasi EIP-7702.</strong> Satu otorisasi menyerahkan
          kendali seluruh akun ke sebuah kontrak.{" "}
          <strong>Binance, 29 Okt 2026 (~$5,3 miliar)</strong>: 50 otorisasi
          yang di-sign kunci hot wallet dipakai memasang sweeper yang
          menguras ~$2,5 miliar dalam 4 menit. Wintermute menemukan 97%
          delegasi awal mainnet mengarah ke sweeper yang sama.
        </li>
        <li>
          <strong>Operator NFT (setApprovalForAll).</strong> Sekali
          disetujui, operator bisa memindahkan SEMUA NFT di koleksi itu —
          termasuk yang baru kamu terima nanti.
        </li>
        <li>
          <strong>Address poisoning &amp; seed phrase.</strong> Alamat
          palsu yang mirip dikirim sebagai &quot;dust&quot; supaya kamu
          menyalinnya dari riwayat (kasus USDT ~$50 juta, Des 2025); dan
          penipuan support palsu yang meminta seed phrase (korban tunggal
          ~$284,8 juta, Jan 2026). Keduanya tidak terlihat dari chain.
        </li>
      </ul>
      <h2>Negara asal transaksi drain — apa yang bisa dan tidak bisa dilacak</h2>
      <ul>
        <li>
          <strong>Transaksi on-chain tidak menyimpan negara.</strong> Yang
          bisa dilacak adalah alamat <em>relayer</em> — pengirim tx
          delegasi EIP-7702 — yang ditampilkan scanner ini per chain
          (Ethereum &amp; Optimism).
        </li>
        <li>
          <strong>Atribusi intel ancaman.</strong> Ekosistem
          drainer-as-a-service terkonsentrasi di Rusia &amp; CIS, Nigeria,
          India, dan Turki (PhishDestroy). Inferno Drainer meraup ~$87
          juta dari 137 ribu korban sebelum tutup Nov 2023 (Group-IB).
          Itu konteks ekosistem — bukan bukti satu alamat berasal dari
          negara tertentu.
        </li>
        <li>
          <strong>Hati-hati otorisasi palsu.</strong> Ada tx spam EIP-7702
          dengan authorization yang signaturenya jelas palsu (r=0x1111...,
          s=0x2222...) — di RPC mentah terlihat seperti delegasi, padahal
          tidak berlaku. Scanner ini memakai daftar authorization yang
          sudah divalidasi explorer, bukan RPC mentah.
        </li>
        <li>
          <strong>Lacak lanjut di luar chain:</strong> negara hosting / IP
          domain situs phishing yang meminta delegasi (whois / IP geo),
          dan yurisdiksi bursa tempat dana hasil drain dicairkan (label
          Arkham / Etherscan).
        </li>
      </ul>
      <h2>Gejala leak — pola sweeper (dompet yang key-nya bocor)</h2>
      <ul>
        <li>
          <strong>Leak-nya sendiri tidak bisa dilihat.</strong> Private key
          / seed phrase yang bocor terjadi di luar chain. Yang bisa dilihat
          adalah gejalanya dari riwayat transaksi.
        </li>
        <li>
          <strong>Pola sweeper:</strong> dana masuk lalu dalam 60 menit
          disapu keluar (≥80% nilainya) ke address lain yang berbeda dari
          pengirimnya — native maupun token ERC-20. Dua kejadian atau lebih
          = KRITIS, satu kejadian = peringatan untuk dipantau.
        </li>
        <li>
          <strong>Dana ke drainer:</strong> dana yang mengalir ke address
          drainer yang sudah dikenal (denylist) juga langsung KRITIS.
        </li>
        <li>
          <strong>Hanya Ethereum &amp; Optimism</strong> — riwayat transaksi
          chain lain tidak bisa diambil dari server (explorer diblokir /
          butuh API key). Di chain itu, cek manual di explorer: waspada
          kalau setiap dana masuk langsung keluar lagi.
        </li>
        <li>
          <strong>"Tidak ada gejala" bukan jaminan aman.</strong> Key yang
          bocor tapi belum dipakai menyerang tidak meninggalkan jejak —
          kalau kamu pernah memasukkan seed/private key di situs yang
          mencurigakan, pindahkan dana ke dompet fresh apa pun hasil
          scan-nya.
        </li>
      </ul>
      <h2>Yang tidak bisa dilihat scan ini</h2>
      <ul>
        <li>
          Approval token di luar daftar token utama tiap chain, dan approval
          ke spender di luar daftar yang dicek — untuk daftar lengkap pakai
          revoke.cash / approval checker explorer.
        </li>
        <li>
          Pesan EIP-712 / batch yang sudah kamu sign di situs phishing (itu
          terjadi di luar chain, sebelum dieksekusi).
        </li>
        <li>
          Address poisoning (alamat dust yang mirip) dan kebocoran seed
          phrase itu sendiri — tidak ada jejaknya di chain. Yang bisa
          dilihat hanya <em>gejala</em> leak-nya (pola sweeper, lihat
          bagian di atas).
        </li>
        <li>
          Riwayat transaksi lengkap — untuk itu cek explorer (Etherscan /
          BscScan) masing-masing chain.
        </li>
      </ul>
      <p className="muted">
        Alat bantu, bukan jaminan keamanan. Data diambil langsung dari RPC
        publik tiap chain saat kamu menekan Scan. Aplikasi ini tidak pernah
        meminta private key atau seed phrase — jangan pernah memasukkannya di
        mana pun.
      </p>
    </section>
  );
}
