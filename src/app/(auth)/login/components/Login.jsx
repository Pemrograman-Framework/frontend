import { useState } from 'react'
import { Eye, EyeOff, AlertCircle } from 'lucide-react'
import { Modal } from '../../../components/ui/ui.jsx'
import { apiBaseUrl } from '../../../../lib/api.js'

const authRequest = async (endpoint, body) => {
  let response
  try {
    response = await fetch(`${apiBaseUrl}/auth/${endpoint}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
  } catch {
    throw new Error('Backend tidak tersedia. Coba lagi setelah server aktif.')
  }
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.message || 'Permintaan gagal. Coba lagi.')
  return data
}

export default function Login({ onLogin }) {
  const [email, setEmail] = useState(''), [pw, setPw] = useState(''), [show, setShow] = useState(false)
  const [err, setErr] = useState({}), [left, setLeft] = useState(3), [forgot, setForgot] = useState(false)
  const [forgotStep, setForgotStep] = useState('email'), [otp, setOtp] = useState(''), [resetToken, setResetToken] = useState('')
  const [newPassword, setNewPassword] = useState(''), [confirmPassword, setConfirmPassword] = useState('')
  const [forgotError, setForgotError] = useState(''), [forgotLoading, setForgotLoading] = useState(false)
  const [loading, setLoading] = useState(false)
  const startForgot = () => {
    setForgotStep('email')
    setOtp('')
    setResetToken('')
    setNewPassword('')
    setConfirmPassword('')
    setForgotError('')
    setForgot(true)
  }
  const sendOtp = async () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return setForgotError('Masukkan alamat email dengan format yang benar.')
    setForgotLoading(true)
    setForgotError('')
    try {
      await authRequest('forgot', { email })
      setForgotStep('otp')
    } catch (error) {
      setForgotError(error.message)
    } finally {
      setForgotLoading(false)
    }
  }
  const verifyOtp = async () => {
    if (!/^\d{4}$/.test(otp)) return setForgotError('Masukkan kode OTP 4 digit.')
    setForgotLoading(true)
    setForgotError('')
    try {
      const data = await authRequest('verify-otp', { email, otp })
      setResetToken(data.resetToken)
      setForgotStep('password')
    } catch (error) {
      setForgotError(error.message)
    } finally {
      setForgotLoading(false)
    }
  }
  const resetPassword = async () => {
    if (newPassword.length < 8) return setForgotError('Gunakan password minimal 8 karakter.')
    if (newPassword !== confirmPassword) return setForgotError('Konfirmasi password tidak sama.')
    setForgotLoading(true)
    setForgotError('')
    try {
      await authRequest('reset-password', { resetToken, password: newPassword })
      setForgotStep('done')
    } catch (error) {
      setForgotError(error.message)
    } finally {
      setForgotLoading(false)
    }
  }
  const submit = async (e) => {
    e.preventDefault()
    const n = {}
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) n.email = 'Pastikan format email sudah benar.'
    if (!pw) n.pw = 'Kata sandi wajib diisi.'
    if (Object.keys(n).length) return setErr(n)
    setLoading(true)
    try {
      const response = await fetch(`${apiBaseUrl}/auth/login`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password: pw }),
      })
      if (!response.ok) throw new Error('Login gagal.')
      const { user } = await response.json()
      onLogin(user)
    } catch {
      const remaining = left - 1
      setLeft(remaining)
      setErr({ form: true, pw: remaining > 0 ? `Kata sandi salah atau backend tidak tersedia. Sisa percobaan: ${remaining} kali.` : 'Akun terkunci sementara. Silakan reset password.' })
    } finally {
      setLoading(false)
    }
  }
  return (
    <div className="login">
      <div className="hero">
        <span className="hero-orb o1" /><span className="hero-orb o2" />
        <img className="hero-logo" src="/anna-brew-logo-white.png" alt="Anna Brew" />
        <small>© 2026 ANNA BREW Coffee Roasters. All rights reserved.</small></div>
      <form onSubmit={submit} noValidate>
        <img className="form-logo" src="/anna-brew-logo.png" alt="Anna Brew" />
        <h2>Masuk ke Dashboard</h2><p className="muted">Gunakan kredensial staff resmi Anda untuk mengakses sistem.</p>
        {err.form && <div className="alert"><AlertCircle size={16} /><div><b>Email atau kata sandi tidak sesuai</b><p>Periksa kembali email dan kata sandi Anda, lalu coba lagi.</p></div></div>}
        <div className={`field ${err.email || err.form ? 'bad' : ''}`}><label>Alamat Email</label><input value={email} onChange={(e) => { setEmail(e.target.value); setErr({}) }} />{err.email && <small className="msg">{err.email}</small>}</div>
        <div className={`field ${err.pw ? 'bad' : ''}`}><label>Kata Sandi</label><div className="pw"><input type={show ? 'text' : 'password'} value={pw} placeholder="Masukkan kata sandi" onChange={(e) => { setPw(e.target.value); setErr({}) }} /><button type="button" onClick={() => setShow(!show)}>{show ? <Eye size={16} /> : <EyeOff size={16} />}</button></div>{err.pw && <small className="msg">{err.pw}</small>}</div>
        <button className="btn primary big" disabled={left <= 0 || loading}>{loading ? 'Memeriksa...' : 'Masuk Sekarang'}</button>
        <a className="link" onClick={startForgot}>Lupa Password?</a>
      </form>
      {forgot && (
        <Modal title="Lupa Password" sub={forgotStep === 'email' ? 'Masukkan email akun untuk menerima kode OTP.' : undefined} onClose={() => setForgot(false)}>
          {forgotStep === 'email' && <div className="field"><label>Alamat Email</label><input type="email" autoComplete="email" value={email} onChange={(event) => { setEmail(event.target.value); setForgotError('') }} /></div>}
          {forgotStep === 'otp' && <><p className="muted">Jika email terdaftar, kode OTP 4 digit telah dikirim ke {email}. Kode berlaku 10 menit.</p><div className={`field ${forgotError ? 'bad' : ''}`}><label>Kode OTP</label><input inputMode="numeric" autoComplete="one-time-code" maxLength={4} value={otp} onChange={(event) => { setOtp(event.target.value.replace(/\D/g, '').slice(0, 4)); setForgotError('') }} /></div></>}
          {forgotStep === 'password' && <><div className={`field ${forgotError ? 'bad' : ''}`}><label>Password baru</label><input type="password" autoComplete="new-password" value={newPassword} onChange={(event) => { setNewPassword(event.target.value); setForgotError('') }} /></div><div className={`field ${forgotError ? 'bad' : ''}`}><label>Konfirmasi password baru</label><input type="password" autoComplete="new-password" value={confirmPassword} onChange={(event) => { setConfirmPassword(event.target.value); setForgotError('') }} /></div></>}
          {forgotStep === 'done' && <p className="okmsg">Password berhasil diubah. Silakan masuk dengan password baru.</p>}
          {forgotError && <small className="msg">{forgotError}</small>}
          <div className="mfoot">
            {forgotStep !== 'done' && <button className="btn" onClick={() => setForgot(false)}>Tutup</button>}
            {forgotStep === 'email' && <button className="btn primary" disabled={forgotLoading} onClick={sendOtp}>{forgotLoading ? 'Mengirim...' : 'Kirim Kode OTP'}</button>}
            {forgotStep === 'otp' && <><button className="btn" disabled={forgotLoading} onClick={sendOtp}>Kirim Ulang</button><button className="btn primary" disabled={forgotLoading} onClick={verifyOtp}>{forgotLoading ? 'Memeriksa...' : 'Verifikasi Kode'}</button></>}
            {forgotStep === 'password' && <button className="btn primary" disabled={forgotLoading} onClick={resetPassword}>{forgotLoading ? 'Menyimpan...' : 'Simpan Password'}</button>}
            {forgotStep === 'done' && <button className="btn primary" onClick={() => setForgot(false)}>Kembali ke Login</button>}
          </div>
        </Modal>)}
    </div>
  )
}