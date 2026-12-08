import type { AuthenticatedIdentity } from './auth.js'

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedIdentity
      requestId?: string
    }
  }
}

export {}
