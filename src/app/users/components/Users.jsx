import { useState } from 'react'
import { KeyRound } from 'lucide-react'
import Crud from '../../components/crud/Crud.jsx'
import { Badge, Modal } from '../../components/ui/ui.jsx'
import { apiBaseUrl } from '../../../lib/api.js'

export default function Users({ c }) {
  const { db, set, notify, user } = c
  const [passwordUser, setPasswordUser] = useState(null)
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [passwordError, setPasswordError] = useState('')
  const [savingPassword, setSavingPassword] = useState(false)
  const canManage = ['Manager', 'Admin'].includes(user.role)
  const closePassword = () => {
    setPasswordUser(null)
    setPassword('')
    setConfirmPassword('')
    setPasswordError('')
  }
  const changePassword = async (event) => {
    event.preventDefault()
    if (password.length < 8) return setPasswordError('Gunakan password minimal 8 karakter.')
    if (password !== confirmPassword) return setPasswordError('Konfirmasi password tidak sama.')
    setSavingPassword(true)
    setPasswordError('')
    try {
      const response = await fetch(`${apiBaseUrl}/data/users/${encodeURIComponent(passwordUser.id)}/password`, {
        method: 'PUT',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ password }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(data.message || 'Password gagal diubah.')
      notify('Password berhasil diubah', `Password akun ${passwordUser.nama} telah diperbarui.`)
      closePassword()
    } catch (error) {
      setPasswordError(error.message || 'Password gagal diubah. Periksa koneksi backend.')
    } finally {
      setSavingPassword(false)
    }
  }
  return (
    <>
      <Crud name="user" addLabel="Tambah User" sub="user" rows={db.users} canManage={canManage}
        blank={{ nama: '', email: '', lokasi: '', role: '', st: 'Aktif', gabung: '' }}
        cols={[{ k: 'nama', l: 'NAMA', bold: true }, { k: 'email', l: 'EMAIL' }, { k: 'lokasi', l: 'LOKASI' }, { k: 'role', l: 'ROLE', render: (r) => <Badge t={r.role} /> }]}
        fields={[{ k: 'nama', l: 'Nama Lengkap', req: 1, full: 1 }, { k: 'email', l: 'Alamat Email', req: 1, type: 'email', full: 1 }, { k: 'lokasi', l: 'Lokasi', req: 1, full: 1 }, { k: 'role', l: 'Role', req: 1, opts: ['Admin', 'Manager', 'Staff', 'Staff Gudang'] }, { k: 'st', l: 'Status Akun', opts: ['Aktif', 'Nonaktif'] }]}
        onSave={(r, isNew) => { set('users', (l) => (isNew ? [...l, r] : l.map((x) => (x.id === r.id ? r : x)))); notify('User berhasil disimpan!', `${r.nama} (${r.role}).${isNew ? ' Password awal ditetapkan server; gunakan tombol kunci untuk mengaturnya.' : ''}`) }}
        onDelete={(r) => { set('users', (l) => l.filter((x) => x.id !== r.id)); notify('User dihapus', r.nama) }}
        extra={canManage ? (r) => <button className="icon amber" title="Ganti password" aria-label={`Ganti password ${r.nama}`} onClick={() => { setPasswordUser(r); setPasswordError('') }}><KeyRound size={14} /></button> : undefined} />
      {passwordUser && (
        <Modal title="Ganti Password Akun" sub={`Atur password baru untuk ${passwordUser.nama} (${passwordUser.email}).`} onClose={closePassword}>
          <form onSubmit={changePassword}>
            <div className={`field ${passwordError ? 'bad' : ''}`}><label>Password baru</label><input type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} /></div>
            <div className={`field ${passwordError ? 'bad' : ''}`}><label>Konfirmasi password</label><input type="password" autoComplete="new-password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} /></div>
            {passwordError && <small className="msg">{passwordError}</small>}
            <div className="mfoot"><button type="button" className="btn" onClick={closePassword}>Batal</button><button className="btn primary" disabled={savingPassword}>{savingPassword ? 'Menyimpan...' : 'Simpan Password'}</button></div>
          </form>
        </Modal>
      )}
    </>
  )
}
