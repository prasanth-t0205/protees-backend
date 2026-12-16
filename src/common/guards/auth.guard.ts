import type { ExecutionContext } from 'exisjs/decorators'
import { AUTH_COOKIE_NAME, verifyAuthToken } from '../auth/jwt'

export const authGuard = async (context: ExecutionContext) => {
  const req = context.switchToHttp().getRequest()
  if (req.user) return true

  const authHeader = req.headers?.authorization
  const bearer =
    typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : undefined
  const token = bearer || req.cookies?.[AUTH_COOKIE_NAME]
  if (!token) return false

  const user = await verifyAuthToken(token)
  if (!user) return false

  req.user = user
  return true
}
