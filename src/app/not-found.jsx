import Link from 'next/link'

export default function NotFound() {
  return (
    <main>
      <h1>Halaman tidak ditemukan</h1>
      <p>Alamat yang diminta tidak tersedia.</p>
      <Link href="/">Kembali ke aplikasi</Link>
    </main>
  )
}
