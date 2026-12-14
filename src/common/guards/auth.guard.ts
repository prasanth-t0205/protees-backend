import type { ExecutionContext } from 'exisjs/decorators'
// Functional Guard Example
// Replace with a real check (verify the token's signature and expiry).
// Until then it refuses, so it can't reach production allowing everyone
export const authGuard = async (context: ExecutionContext) => {
  const token = context.switchToHttp().getRequest().headers.authorization
  if (!token) return false
  throw new Error('authGuard is not implemented: verify the token first')
}
