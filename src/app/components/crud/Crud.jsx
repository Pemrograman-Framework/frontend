'use client'

import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Search, Plus, Pencil, Trash2 } from 'lucide-react'
import { Modal, Pager } from '../ui/ui.jsx'

// Form tambah/ubah: React Hook Form + skema Zod. Dipasang hanya saat modal terbuka sehingga state form selalu bersih.
function CrudForm({ fields, schema, initial, onSubmit, onCancel }) {
  const { register, handleSubmit, formState: { errors } } = useForm({
    resolver: schema ? zodResolver(schema) : undefined,
    defaultValues: initial,
  })
  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="grid2">
      {fields.map((f) => (
        <div key={f.k} className={`field ${errors[f.k] ? 'bad' : ''} ${f.full ? 'full' : ''}`}>
          <label>{f.l}{f.req && ' *'}</label>
          {f.opts ? <select {...register(f.k)}><option value="">Pilih {f.l}</option>{f.opts.map((o) => <option key={o}>{o}</option>)}</select>
            : f.area ? <textarea rows={3} {...register(f.k)} />
            : <input type={f.type === 'number' ? 'number' : 'text'} {...register(f.k)} />}
          {errors[f.k] && <small className="msg">{errors[f.k].message}</small>}
        </div>))}
      <div className="mfoot full"><button type="button" className="btn" onClick={onCancel}>Batal</button><button className="btn primary">Simpan</button></div>
    </form>
  )
}

// Tabel + form tambah/ubah/hapus generik untuk Supplier, Produk, dan User
export default function Crud({ rows, cols, fields, blank, schema, onSave, onDelete, name, addLabel, extra, extraModal, sub, canManage = true }) {
  const [q, setQ] = useState(''), [page, setPage] = useState(1), [edit, setEdit] = useState(null), [del, setDel] = useState(null)
  const list = rows.filter((r) => JSON.stringify(r).toLowerCase().includes(q.toLowerCase()))
  const view = list.slice((page - 1) * 5, page * 5)
  const open = (r) => setEdit(r || 'new')
  const submit = (values) => {
    // Hasil validasi berupa string; kolom bertipe number dikonversi kembali ke angka sebelum disimpan.
    const nums = Object.fromEntries(fields.filter((f) => f.type === 'number').map((f) => [f.k, Number(values[f.k])]))
    const base = edit === 'new' ? blank : edit
    const merged = { ...base, ...values, ...nums }
    onSave({ ...merged, id: merged.id || Date.now() }, edit === 'new')
    setEdit(null)
  }
  return (
    <>
      <div className="toolbar"><div className="search"><Search size={14} /><input placeholder={`Cari ${name}...`} value={q} onChange={(e) => { setQ(e.target.value); setPage(1) }} /></div>
        {canManage && <button className="btn primary" onClick={() => open()}><Plus size={14} /> {addLabel}</button>}</div>
      <div className="card tbl">
        <table><thead><tr>{cols.map((c) => <th key={c.k} style={{ textAlign: c.right ? 'right' : 'left' }}>{c.l}</th>)}{(canManage || extra) && <th style={{ textAlign: 'right' }}>AKSI</th>}</tr></thead>
          <tbody>{view.map((r) => (
            <tr key={r.id}>{cols.map((c) => <td key={c.k} data-label={c.l} style={{ textAlign: c.right ? 'right' : 'left', fontWeight: c.bold ? 700 : 400 }}>{c.render ? c.render(r) : r[c.k]}</td>)}
              {(canManage || extra) && <td className="acts" data-label="Aksi">{extra && extra(r)}{canManage && <><button className="icon blue" aria-label={`Edit ${name}`} onClick={() => open(r)}><Pencil size={14} /></button><button className="icon red" aria-label={`Hapus ${name}`} onClick={() => setDel(r)}><Trash2 size={14} /></button></>}</td>}</tr>))}
            {!view.length && <tr><td colSpan={cols.length + (canManage || extra ? 1 : 0)} className="empty">Tidak ada data.</td></tr>}</tbody></table>
        <Pager page={page} total={list.length} set={setPage} label={sub} />
      </div>
      {edit && (
        <Modal title={edit === 'new' ? addLabel : `Edit ${name}`} onClose={() => setEdit(null)} w={520}>
          <CrudForm fields={fields} schema={schema} initial={edit === 'new' ? blank : edit} onSubmit={submit} onCancel={() => setEdit(null)} />
        </Modal>)}
      {del && (
        <Modal title={`Hapus ${name}?`} sub={`Data ${del.nama || del.email || del.sku || name} akan dihapus permanen. Tindakan ini tidak dapat dibatalkan.`} onClose={() => setDel(null)}>
          <div className="mfoot"><button className="btn" onClick={() => setDel(null)}>Batal</button><button className="btn danger" onClick={() => { onDelete(del); setDel(null) }}>Ya, Hapus</button></div>
        </Modal>)}
      {extraModal}
    </>
  )
}
