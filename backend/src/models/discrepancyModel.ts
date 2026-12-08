import type { PoolConnection } from 'mysql2/promise'
import { database } from '../config/database.js'
import { entity, field, numeric, text, type DbRow } from './helpers.js'

const MIGRATION_VERSION = 2
const ACTIVE_COLUMNS = [
  'disc_number', 'po_id', 'po_item_id', 'type', 'qty_problem', 'qty_good',
  'description', 'photo_name', 'photo_data', 'photo_mime_type', 'status',
  'reported_by', 'loss', 'qty_label', 'reported_label', 'created_at',
]
const STATUS_TO_DATABASE: Record<string, string> = {
  'Menunggu Review': 'reviewed',
  Selesai: 'resolved',
  Ditutup: 'closed',
  submitted: 'submitted',
  reviewed: 'reviewed',
  resolved: 'resolved',
  closed: 'closed',
}
const STATUS_TO_WEB: Record<string, string> = {
  submitted: 'Menunggu Review',
  reviewed: 'Menunggu Review',
  resolved: 'Selesai',
  closed: 'Ditutup',
}
const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des']

const formatDate = (value: unknown) => {
  const date = value instanceof Date ? value : new Date(String(value))
  if (Number.isNaN(date.getTime())) return '-'
  return `${String(date.getDate()).padStart(2, '0')} ${months[date.getMonth()]} ${date.getFullYear()}`
}

export const createDiscrepancyTable = async () => {
  await database.execute(`CREATE TABLE IF NOT EXISTS anna_brew_migrations (
    version INT PRIMARY KEY,
    applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
  ) ENGINE=InnoDB`)

  const [columns] = await database.query<DbRow[]>(
    'SELECT COLUMN_NAME AS name FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?',
    ['discrepancies'],
  )
  const existing = new Set(columns.map((column) => text(column.name)))
  if (existing.size > 0) {
    const missing = ACTIVE_COLUMNS.filter((column) => !existing.has(column))
    if (missing.length && !existing.has('disc_number')) {
      const [archives] = await database.query<DbRow[]>(
        'SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?',
        ['discrepancies_legacy_v1'],
      )
      if (archives.length) {
        throw new Error('Legacy discrepancy table is incompatible and its v1 archive already exists; manual migration review is required.')
      }
      await database.execute('RENAME TABLE discrepancies TO discrepancies_legacy_v1')
    } else if (missing.length) {
      throw new Error(`The active discrepancies table is missing required columns: ${missing.join(', ')}`)
    }
  }

  await database.execute(`CREATE TABLE IF NOT EXISTS discrepancies (
    id INT AUTO_INCREMENT PRIMARY KEY,
    disc_number VARCHAR(30) NOT NULL UNIQUE,
    po_id INT NOT NULL,
    po_item_id INT NOT NULL,
    type VARCHAR(40) NOT NULL,
    qty_problem INT NOT NULL,
    qty_good INT NOT NULL DEFAULT 0,
    description VARCHAR(500) NULL,
    photo_name VARCHAR(200) NULL,
    photo_data MEDIUMBLOB NULL,
    photo_mime_type VARCHAR(30) NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'submitted',
    reported_by INT NULL,
    loss DECIMAL(14,2) NULL,
    qty_label VARCHAR(100) NULL,
    reported_label VARCHAR(100) NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_discrepancies_v2_po FOREIGN KEY (po_id) REFERENCES purchase_orders(id) ON DELETE CASCADE,
    CONSTRAINT fk_discrepancies_v2_item FOREIGN KEY (po_item_id) REFERENCES purchase_order_items(id) ON DELETE CASCADE
  ) ENGINE=InnoDB`)
  await database.execute('INSERT IGNORE INTO anna_brew_migrations (version) VALUES (?)', [MIGRATION_VERSION])
}

export const findAllDiscrepancies = async () => {
  const [rows] = await database.query<DbRow[]>(
    `SELECT d.disc_number, d.type, d.qty_problem, d.qty_good, d.description,
            d.photo_name, d.status, d.loss, d.qty_label, d.reported_label, d.created_at,
            po.po_number, s.name AS supplier_name, p.name AS product_name, p.unit,
            i.unit_price, u.name AS reporter
       FROM discrepancies d
       JOIN purchase_orders po ON po.id = d.po_id
       JOIN suppliers s ON s.id = po.supplier_id
       JOIN purchase_order_items i ON i.id = d.po_item_id
       JOIN products p ON p.id = i.product_id
       LEFT JOIN users u ON u.id = d.reported_by
      ORDER BY d.created_at DESC, d.id DESC`,
  )
  return rows.map((row) => ({
    id: text(row.disc_number),
    po: text(row.po_number),
    sup: text(row.supplier_name),
    jenis: text(row.type),
    tgl: formatDate(row.created_at),
    st: STATUS_TO_WEB[text(row.status)] || text(row.status),
    desc: text(row.description),
    rugi: row.loss != null ? numeric(row.loss) : numeric(row.qty_problem) * numeric(row.unit_price),
    qty: text(row.qty_label) || `${text(row.qty_problem)} ${text(row.unit)}`,
    by: text(row.reported_label) || text(row.reporter) || '-',
    foto: row.photo_name ? `/uploads/${text(row.photo_name)}` : null,
  }))
}

export const replaceDiscrepancies = async (connection: PoolConnection, rows: unknown[]) => {
  for (const value of rows.map(entity)) {
    const id = field(value, 'id')
    if (id == null) continue
    const status = STATUS_TO_DATABASE[text(value.st)]
    if (!status) throw new Error(`Unsupported discrepancy status for ${String(id)}.`)
    await connection.execute(
      `UPDATE discrepancies
          SET type = ?, description = ?, status = ?, loss = ?, qty_label = ?, reported_label = ?
        WHERE disc_number = ?`,
      [
        field(value, 'jenis'),
        field(value, 'desc'),
        status,
        field(value, 'rugi'),
        field(value, 'qty'),
        field(value, 'by'),
        id,
      ],
    )
  }
}
