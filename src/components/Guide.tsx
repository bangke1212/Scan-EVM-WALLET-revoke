/** Panduan statis: apa yang dilakukan bila scan menemukan bahaya. */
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
      <h2>Yang tidak bisa dilihat scan ini</h2>
      <ul>
        <li>Approval token di luar daftar token utama tiap chain.</li>
        <li>
          Pesan EIP-712 / batch yang sudah kamu sign di situs phishing (itu
          terjadi di luar chain, sebelum dieksekusi).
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
