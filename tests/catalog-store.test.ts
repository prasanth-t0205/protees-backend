import { beforeAll, describe, it, expect, createTestContext } from 'exisjs/testing'
import server from '../src/http/server'
import { signAuthToken } from '../src/common/auth/jwt'

describe('Categories, Shades & Settings APIs', () => {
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

  it('serves public GET routes and blocks unauthenticated/customer writes', async () => {
    expect((await api.get('/categories')).status).toBe(200)
    expect((await api.get('/shades')).status).toBe(200)
    expect((await api.get('/settings')).status).toBe(200)

    expect((await api.post('/categories', { title: 'Blocked' })).status).toBe(401)
    expect((await api.post('/shades', { name: 'Blocked', hex: '#112233' })).status).toBe(401)
    expect((await api.patch('/settings', { brandName: 'Hacked' })).status).toBe(401)

    const custHeaders = { Authorization: `Bearer ${customerToken}` }
    expect((await api.post('/categories', { title: 'Blocked' }).set('Authorization', custHeaders.Authorization)).status).toBe(403)
    expect((await api.post('/shades', { name: 'Blocked', hex: '#112233' }).set('Authorization', custHeaders.Authorization)).status).toBe(403)
    expect((await api.patch('/settings', { brandName: 'Hacked' }).set('Authorization', custHeaders.Authorization)).status).toBe(403)
  })

  it('creates, renames with product sync, protects non-empty delete, and deletes a category', async () => {
    const auth = `Bearer ${adminToken}`
    const handle = `test-hoodies-${Date.now()}`
    const initialTitle = `Test Hoodies ${Date.now()}`
    const renamedTitle = `${initialTitle} Pro`

    const createCat = await api
      .post('/categories', { title: initialTitle, handle, note: '380 GSM fleece' })
      .set('Authorization', auth)
    expect(createCat.status).toBe(201)

    const prodRes = await api
      .post('/products', {
        name: 'Cat Sync Product',
        slug: `cat-sync-${Date.now()}`,
        category: initialTitle,
        colour: 'Black',
        price: 1499,
        mrp: 1999,
        image: 'https://kelvo.in/cdn/shop/files/234.png',
        swatches: [{ name: 'Black', hex: '#191920' }],
      })
      .set('Authorization', auth)
    expect(prodRes.status).toBe(201)
    const productId = (prodRes.body as { data: { id: string } }).data.id

    const patchCat = await api
      .patch(`/categories/${handle}`, { title: renamedTitle })
      .set('Authorization', auth)
    expect(patchCat.status).toBe(200)

    const prodAfterRename = await api.get(`/products/${productId}`)
    expect((prodAfterRename.body as { data: { category: string } }).data.category).toBe(renamedTitle)

    // Deleting non-empty category must fail with 409
    const blockedDelete = await api.delete(`/categories/${handle}`).set('Authorization', auth)
    expect(blockedDelete.status).toBe(409)

    // Delete product first, then category deletes cleanly
    expect((await api.delete(`/products/${productId}`).set('Authorization', auth)).status).toBe(200)
    expect((await api.delete(`/categories/${handle}`).set('Authorization', auth)).status).toBe(200)
  })

  it('validates hex colors, creates and deletes shades safely', async () => {
    const auth = `Bearer ${adminToken}`
    const shadeName = `TestOlive${Date.now()}`

    const badHex = await api
      .post('/shades', { name: shadeName, hex: 'not-a-color' })
      .set('Authorization', auth)
    expect(badHex.status).toBe(400)

    const created = await api
      .post('/shades', { name: shadeName, hex: '#3d5a45' })
      .set('Authorization', auth)
    expect(created.status).toBe(201)
    expect((created.body as { data: { hex: string } }).data.hex).toBe('#3D5A45')

    const deleted = await api.delete(`/shades/${shadeName}`).set('Authorization', auth)
    expect(deleted.status).toBe(200)
  })

  it('validates and updates settings cleanly without leaking internal keys', async () => {
    const auth = `Bearer ${adminToken}`
    const original = (await api.get('/settings')).body as { data: { whatsappNumber: string; brandName: string } }

    const badPhone = await api
      .patch('/settings', { whatsappNumber: '123' })
      .set('Authorization', auth)
    expect(badPhone.status).toBe(400)

    const updated = await api
      .patch('/settings', { whatsappNumber: '+91 98765 43210' })
      .set('Authorization', auth)
    const body = updated.body as { success: boolean; data: Record<string, unknown> }
    expect(updated.status).toBe(200)
    expect(body.data.whatsappNumber).toBe('919876543210')
    expect(body.data._id).toBeUndefined()
    expect(body.data.key).toBeUndefined()

    // Restore original setting
    await api
      .patch('/settings', { whatsappNumber: original.data.whatsappNumber })
      .set('Authorization', auth)
  })
})
