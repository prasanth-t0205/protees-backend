import { defineBoundary } from 'exisjs/router'
import type { Request, Response, Next, BoundaryContext } from 'exisjs/router'
import { AUTH_COOKIE_NAME, verifyAuthToken } from '../common/auth/jwt'

export const config = defineBoundary({
  headers: {
    'X-Content-Type-Options': 'nosniff',
  },
})

function extractCookieToken(req: Request): string | undefined {
  if (req.cookies?.[AUTH_COOKIE_NAME]) {
    return req.cookies[AUTH_COOKIE_NAME]
  }
  const rawCookie = req.headers.cookie
  if (!rawCookie) return undefined
  for (const part of rawCookie.split(';')) {
    const eq = part.indexOf('=')
    if (eq === -1) continue
    const key = part.slice(0, eq).trim()
    if (key === AUTH_COOKIE_NAME) {
      return decodeURIComponent(part.slice(eq + 1).trim())
    }
  }
  return undefined
}

function extractToken(req: Request): string | undefined {
  const authHeader = req.headers.authorization
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const bearer = authHeader.slice(7).trim()
    if (bearer) return bearer
  }
  return extractCookieToken(req)
}

// Populates req.user when a valid JWT (Bearer header or HttpOnly cookie) is present.
// ExisJS authorization (`defaultPolicy: 'authenticated'`) enforces login & `roles` checks right after.
export async function authenticate(req: Request, _res: Response, next: Next) {
  const token = extractToken(req)
  if (token) {
    const user = await verifyAuthToken(token)
    if (user) {
      req.user = user
    }
  }
  next()
}

export default async function (_ctx: BoundaryContext, next: Next) {
  return next()
}
