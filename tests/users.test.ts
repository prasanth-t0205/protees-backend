import { beforeAll, describe, it, expect, createTestContext } from 'exisjs/testing'
import server from '../src/http/server'
import { signAuthToken } from '../src/common/auth/jwt'

describe('Users API', () => {
  const api = createTestContext(server)
  let adminToken = ''
  let customerToken = ''

  beforeAll(async () => {
    adminToken = await signAuthToken({
      id: '000000000000000000000001',
      email: 'admin@protees.in',
      name: 'Test Admin',
      role: 'admin',
    })
    customerToken = await signAuthToken({
      id: '000000000000000000000002',
      email: 'customer@protees.in',
      name: 'Test Customer',
      role: 'customer',
    })
  })

  it('blocks unauthenticated (401) and customer (403) requests to GET /users', async () => {
    const unauth = await api.get('/users')
    expect(unauth.status).toBe(401)

    const forbidden = await api.get('/users', {
      headers: { Authorization: `Bearer ${customerToken}` },
    })
    expect(forbidden.status).toBe(403)
  })

  it('lists sanitized users at GET /users for admin', async () => {
    const res = await api.get('/users', {
      headers: { Authorization: `Bearer ${adminToken}` },
    })
    const users = res.body as Array<Record<string, unknown>>

    expect(res.status).toBe(200)
    expect(Array.isArray(users)).toBe(true)
    for (const u of users) {
      expect(u.passwordHash).toBeUndefined()
    }
  })
})
