import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const projectRoot = dirname(fileURLToPath(import.meta.url))
const backendApiUrl = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api').replace(/\/+$/, '')
const backendOrigin = backendApiUrl.replace(/\/api$/, '')

const nextConfig = {
  async rewrites() {
    return [
      { source: '/api/:path*', destination: `${backendApiUrl}/:path*` },
      { source: '/uploads/:path*', destination: `${backendOrigin}/uploads/:path*` },
    ]
  },
  experimental: {
    agentUpgrade: 'security',
  },
  turbopack: {
    root: projectRoot,
  },
}

export default nextConfig
