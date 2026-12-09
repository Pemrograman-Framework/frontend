'use client'

import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { KeyRound } from 'lucide-react'
import Crud from '../../components/crud/Crud.jsx'
import { Badge, Modal } from '../../components/ui/ui.jsx'
import { apiBaseUrl, errorMessage } from '../../../lib/api.js'
import { userSchema, newPasswordSchema } from '../../../lib/schemas.js'

export default function Users({ c }) {
  const { db, set, notify, user } = c
  const [passwordUser, setPasswordUser] = useState(null)
  const [passwordError, setPasswordError] = useState('')
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm({
    resolver: zodResolver(newPasswordSchema),
    defaultValues: { password: '', confirmPassword: '' },
  })
  const canManage = ['Manager', 'Admin'].includes(user.role)
  const closePassword = () => {
    setPasswordUser(null)
    setPasswordError('')
    reset()
  }
  const changePassword = async ({ password }) => {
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
      if (!response.ok) throw new Error(errorMessage(data, 'Password gagal diubah.'))
      notify('Password berhasil diubah', `Password akun ${passwordUser.nama} telah diperbarui.`)
      closePassword()
    } catch (error) {
      setPasswordError(error.message || 'Password gagal diubah. Periksa koneksi backend.')
    }
  }
  return (
    <>
      <Crud name="user" addLabel="Tambah User" sub="user" rows={db.users} canManage={canManage} schema={userSchema}
        blank={{ nama: '', email: '', lokasi: '', role: '', st: 'Aktif', gabung: '' }}
        cols={[{ k: 'nama', l: 'NAMA', bold: true }, { k: 'email', l: 'EMAIL' }, { k: 'lokasi', l: 'LOKASI' }, { k: 'role', l: 'ROLE', render: (r) => <Badge t={r.role} /> }]}
        fields={[{ k: 'nama', l: 'Nama Lengkap', req: 1, full: 1 }, { k: 'email', l: 'Alamat Email', req: 1, type: 'email', full: 1 }, { k: 'lokasi', l: 'Lokasi', req: 1, full: 1 }, { k: 'role', l: 'Role', req: 1, opts: ['Admin', 'Manager', 'Staff', 'Staff Gudang'] }, { k: 'st', l: 'Status Akun', opts: ['Aktif', 'Nonaktif'] }]}
        onSave={(r, isNew) => { set('users', (l) => (isNew ? [...l, r] : l.map((x) => (x.id === r.id ? r : x)))); notify('User berhasil disimpan!', `${r.nama} (${r.role}).${isNew ? ' Password awal ditetapkan server; gunakan tombol kunci untuk mengaturnya.' : ''}`) }}
        onDelete={(r) => { set('users', (l) => l.filter((x) => x.id !== r.id)); notify('User dihapus', r.nama) }}
        extra={canManage ? (r) => <button className="icon amber" title="Ganti password" aria-label={`Ganti password ${r.nama}`} onClick={() => { setPasswordUser(r); setPasswordError('') }}><KeyRound size={14} /></button> : undefined} />
      {passwordUser && (
        <Modal title="Ganti Password Akun" sub={`Atur password baru untuk ${passwordUser.nama} (${passwordUser.email}).`} onClose={closePassword}>
          <form onSubmit={handleSubmit(changePassword)} noValidate>
            <div className={`field ${errors.password || passwordError ? 'bad' : ''}`}><label>Password baru</label><input type="password" autoComplete="new-password" {...register('password')} />{errors.password && <small className="msg">{errors.password.message}</small>}</div>
            <div className={`field ${errors.confirmPassword || passwordError ? 'bad' : ''}`}><label>Konfirmasi password</label><input type="password" autoComplete="new-password" {...register('confirmPassword')} />{errors.confirmPassword && <small className="msg">{errors.confirmPassword.message}</small>}</div>
            {passwordError && <small className="msg">{passwordError}</small>}
            <div className="mfoot"><button type="button" className="btn" onClick={closePassword}>Batal</button><button className="btn primary" disabled={isSubmitting}>{isSubmitting ? 'Menyimpan...' : 'Simpan Password'}</button></div>
          </form>
        </Modal>
      )}
    </>
  )
}
