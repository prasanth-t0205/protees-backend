import { SignJWT, jwtVerify } from 'jose'
import type { ExisUser } from 'exisjs'
import type { Response } from 'exisjs/router'
import { env } from '../../config/env'
import type { UserRole } from './user'

export const AUTH_COOKIE_NAME = 'protees_token'
export const TOKEN_TTL_SECONDS = 60 * 60 * 24 * 7 // 7 days

const JWT_ISSUER = 'protees-api'
const JWT_AUDIENCE = 'protees-clients'
const secretKey = new TextEncoder().encode(env.JWT_SECRET)

export async function signAuthToken(user: ExisUser): Promise<string> {
  return new SignJWT({
    email: user.email,
    name: user.name,
    role: user.role,
  })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(user.id)
    .setIssuer(JWT_ISSUER)
    .setAudience(JWT_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${TOKEN_TTL_SECONDS}s`)
    .sign(secretKey)
}

export async function verifyAuthToken(token: string): Promise<ExisUser | null> {
  try {
    const { payload } = await jwtVerify(token, secretKey, {
      algorithms: ['HS256'],
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
    })

    if (
      typeof payload.sub !== 'string' ||
      typeof payload.email !== 'string' ||
      typeof payload.name !== 'string' ||
      (payload.role !== 'admin' && payload.role !== 'customer')
    ) {
      return null
    }

    return {
      id: payload.sub,
      email: payload.email,
      name: payload.name,
      role: payload.role as UserRole,
    }
  } catch {
    return null
  }
}

export function setAuthCookie(res: Response, token: string, isSecure: boolean) {
  res.cookie(AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'Lax',
    secure: isSecure,
    path: '/',
    maxAge: TOKEN_TTL_SECONDS,
  })
}

export function clearAuthCookie(res: Response, isSecure: boolean) {
  res.clearCookie(AUTH_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'Lax',
    secure: isSecure,
    path: '/',
  })
}
