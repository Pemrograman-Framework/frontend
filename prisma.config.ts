import dotenv from 'dotenv'
import { defineConfig } from 'prisma/config'

dotenv.config({ path: 'backend/.env' })

function databaseUrl(): string {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL

  const url = new URL('mysql://localhost')
  url.hostname = process.env.DB_HOST || 'localhost'
  url.port = process.env.DB_PORT || '3306'
  url.username = process.env.DB_USER || 'root'
  url.password = process.env.DB_PASSWORD || ''
  url.pathname = `/${process.env.DB_NAME || 'anna_brew'}`
  if (process.env.DB_SSL === 'true' || process.env.DB_SSL_CA) {
    url.searchParams.set('sslaccept', 'strict')
  }
  return url.toString()
}

export default defineConfig({
  schema: 'backend/prisma/schema.prisma',
  migrations: { path: 'backend/prisma/migrations' },
  datasource: { url: databaseUrl() },
})
