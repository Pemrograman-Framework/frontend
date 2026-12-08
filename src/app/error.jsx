'use client'

export default function ErrorPage({ retry }) {
  return (
    <main role="alert">
      <h1>Aplikasi tidak dapat dimuat</h1>
      <p>Terjadi kesalahan. Silakan coba kembali.</p>
      <button type="button" onClick={() => retry()}>Coba lagi</button>
    </main>
  )
}
