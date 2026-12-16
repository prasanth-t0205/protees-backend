import { describe, it, expect, createTestContext } from 'exisjs/testing'
import server from '../src/http/server'
import { getCollection } from '../src/database/db'
import { resetAuthLockout } from '../src/http/auth/service'

interface AuthBody {
  success: boolean
  token?: string
  user?: {
    id: string
    name: string
    email: string
    role: string
    passwordHash?: string
  }
}

describe('Auth & Security API', () => {
  const api = createTestContext(server)
  const testEmail = `customer-${Date.now()}@protees.test`
  const lockoutEmail = `lockout-${Date.now()}@protees.test`

  it('rejects unauthenticated requests to /auth/me with 401', async () => {
    const res = await api.get('/auth/me')
    expect(res.status).toBe(401)
  })

  it('registers a customer, ignores escalated role, sets HttpOnly cookie, and hides passwordHash', async () => {
    const res = await api.post('/auth/register', {
      name: 'Arun Customer',
      email: testEmail,
      password: 'Password123!',
      role: 'admin',
    })
    const body = res.body as AuthBody

    expect(res.status).toBe(201)
    expect(body.success).toBe(true)
    expect(typeof body.token).toBe('string')
    expect(body.user?.role).toBe('customer')
    expect(body.user?.passwordHash).toBeUndefined()

    const setCookie = String(res.headers['set-cookie'] ?? '')
    expect(setCookie.includes('protees_token=')).toBe(true)
    expect(setCookie.toLowerCase().includes('httponly')).toBe(true)

    const meRes = await api.get('/auth/me', {
      headers: { Authorization: `Bearer ${body.token}` },
    })
    const meBody = meRes.body as AuthBody
    expect(meRes.status).toBe(200)
    expect(meBody.user?.email).toBe(testEmail)
  })

  it('allows cookie authentication, credential updates, and logout', async () => {
    const loginRes = await api.post('/auth/login', {
      email: testEmail,
      password: 'Password123!',
    })
    const loginBody = loginRes.body as AuthBody
    expect(loginRes.status).toBe(200)
    expect(loginBody.token).toBeDefined()

    const cookiePair = String(loginRes.headers['set-cookie'] ?? '').split(';')[0]
    const meCookie = await api.get('/auth/me', {
      headers: { Cookie: cookiePair },
    })
    expect(meCookie.status).toBe(200)

    const badUpdate = await api
      .patch('/auth/credentials', { currentPassword: 'WrongPassword!', name: 'Hacker' })
      .set('Authorization', `Bearer ${loginBody.token}`)
    expect(badUpdate.status).toBe(403)

    const goodUpdate = await api
      .patch('/auth/credentials', {
        currentPassword: 'Password123!',
        newPassword: 'UpdatedPassword123!',
        name: 'Arun Verified',
      })
      .set('Authorization', `Bearer ${loginBody.token}`)
    expect(goodUpdate.status).toBe(200)

    const newLogin = await api.post('/auth/login', {
      email: testEmail,
      password: 'UpdatedPassword123!',
    })
    expect(newLogin.status).toBe(200)

    const logoutRes = await api.post('/auth/logout', {})
    expect(logoutRes.status).toBe(200)
    expect(String(logoutRes.headers['set-cookie'] ?? '')).toContain('protees_token=')
  })

  it('persists brute-force lockouts in MongoDB and supports forgot/reset password flow', async () => {
    for (let i = 0; i < 5; i++) {
      const fail = await api.post('/auth/login', {
        email: lockoutEmail,
        password: 'WrongPassword123!',
      })
      expect(fail.status).toBe(401)
    }

    const locked = await api.post('/auth/login', {
      email: lockoutEmail,
      password: 'WrongPassword123!',
    })
    expect(locked.status).toBe(429)

    // Verify lockout counter is persisted in MongoDB rate_limits collection
    const persistedLock = await getCollection('rate_limits').findOne({
      key: `login_lockout:login:${lockoutEmail}`,
    })
    expect(persistedLock).toBeDefined()
    expect(persistedLock?.count).toBe(5)

    // Lock out testEmail too, then verify forgot/reset password clears lockout & updates password
    for (let i = 0; i < 5; i++) {
      await api.post('/auth/login', {
        email: testEmail,
        password: 'WrongPassword123!',
      })
    }
    expect(
      (
        await api.post('/auth/login', {
          email: testEmail,
          password: 'UpdatedPassword123!',
        })
      ).status
    ).toBe(429)

    // Uniform 200 for unknown email (no enumeration)
    const unknownReset = await api.post('/auth/forgot-password', {
      email: `missing-${Date.now()}@protees.test`,
    })
    expect(unknownReset.status).toBe(200)
    expect((unknownReset.body as { resetToken?: string }).resetToken).toBeUndefined()

    // Known email receives single-use reset token in test environment
    const resetReq = await api.post('/auth/forgot-password', {
      email: testEmail,
    })
    expect(resetReq.status).toBe(200)
    const resetToken = (resetReq.body as { resetToken?: string }).resetToken
    expect(typeof resetToken).toBe('string')

    // Invalid token rejected
    const badReset = await api.post('/auth/reset-password', {
      token: 'invalid-reset-token-123456',
      newPassword: 'BrandNewPassword123!',
    })
    expect(badReset.status).toBe(400)

    // Valid token resets password and clears login lockout
    const goodReset = await api.post('/auth/reset-password', {
      token: resetToken,
      newPassword: 'BrandNewPassword123!',
    })
    expect(goodReset.status).toBe(200)

    // Token cannot be reused
    const reuseReset = await api.post('/auth/reset-password', {
      token: resetToken,
      newPassword: 'AnotherPassword123!',
    })
    expect(reuseReset.status).toBe(400)

    // Old password rejected, new password succeeds immediately
    expect(
      (
        await api.post('/auth/login', {
          email: testEmail,
          password: 'UpdatedPassword123!',
        })
      ).status
    ).toBe(401)
    expect(
      (
        await api.post('/auth/login', {
          email: testEmail,
          password: 'BrandNewPassword123!',
        })
      ).status
    ).toBe(200)

    await Promise.all([
      resetAuthLockout(testEmail),
      resetAuthLockout(lockoutEmail),
      getCollection('users').deleteMany({
        email: { $regex: /@protees\.test$/ },
      }),
      getCollection('password_resets').deleteMany({
        email: { $regex: /@protees\.test$/ },
      }),
    ])
  })
})
