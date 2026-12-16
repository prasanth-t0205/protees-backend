import { beforeAll, describe, it, expect, createTestContext } from 'exisjs/testing'
import server from '../src/http/server'
import { signAuthToken } from '../src/common/auth/jwt'

interface ProductItem {
  id: string
  slug: string
  name: string
  price: number
  mrp: number
  images: string[]
}

interface ProductResponse {
  success: boolean
  data: ProductItem
}

interface ProductsListResponse {
  success: boolean
  data: ProductItem[]
}

describe('Products API', () => {
  const api = createTestContext(server)
  const testSlug = `test-polo-${Date.now()}`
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

  it('lists active products publicly at GET /products', async () => {
    const res = await api.get('/products')
    const body = res.body as ProductsListResponse

    expect(res.status).toBe(200)
    expect(body.success).toBe(true)
    expect(Array.isArray(body.data)).toBe(true)
  })

  it('blocks unauthenticated (401) and non-admin (403) writes on /products', async () => {
    const payload = {
      name: 'Blocked Polo',
      slug: `${testSlug}-blocked`,
      category: 'Premium Cotton Polo Tshirts',
      colour: 'Black',
      price: 1199,
      mrp: 1599,
      image: 'https://kelvo.in/cdn/shop/files/234.png',
      swatches: [{ name: 'Black', hex: '#191920' }],
    }

    const unauth = await api.post('/products', payload)
    expect(unauth.status).toBe(401)

    const customerRes = await api
      .post('/products', payload)
      .set('Authorization', `Bearer ${customerToken}`)
    expect(customerRes.status).toBe(403)
  })

  it('rejects products whose MRP is lower than selling price', async () => {
    const res = await api
      .post('/products', {
        name: 'Invalid Price Polo',
        slug: `${testSlug}-invalid`,
        category: 'Premium Cotton Polo Tshirts',
        colour: 'Black',
        price: 1500,
        mrp: 1200,
        image: 'https://kelvo.in/cdn/shop/files/234.png',
        swatches: [{ name: 'Black', hex: '#191920' }],
      })
      .set('Authorization', `Bearer ${adminToken}`)

    expect(res.status).toBe(400)
  })

  it('creates, fetches, updates, and deletes a product as admin in MongoDB', async () => {
    const createRes = await api
      .post('/products', {
        name: 'Test Supima Polo',
        slug: testSlug,
        category: 'Premium Cotton Polo Tshirts',
        colour: 'Black',
        price: 1199,
        mrp: 1599,
        images: ['https://kelvo.in/cdn/shop/files/234.png'],
        swatches: [{ name: 'Black', hex: '#191920' }],
        fit: 'Classic',
      })
      .set('Authorization', `Bearer ${adminToken}`)
    const created = createRes.body as ProductResponse

    expect(createRes.status).toBe(201)
    expect(created.success).toBe(true)
    expect(created.data.slug).toBe(testSlug)

    const id = created.data.id

    const getRes = await api.get(`/products/${testSlug}`)
    const fetched = getRes.body as ProductResponse
    expect(getRes.status).toBe(200)
    expect(fetched.data.id).toBe(id)

    const updateRes = await api
      .patch(`/products/${id}`, {
        price: 1099,
        label: 'Limited',
      })
      .set('Authorization', `Bearer ${adminToken}`)
    const updated = updateRes.body as ProductResponse
    expect(updateRes.status).toBe(200)
    expect(updated.data.price).toBe(1099)

    const delRes = await api
      .delete(`/products/${id}`)
      .set('Authorization', `Bearer ${adminToken}`)
    const deleted = delRes.body as { success: boolean }
    expect(delRes.status).toBe(200)
    expect(deleted.success).toBe(true)

    const afterDeleteRes = await api.get(`/products/${id}`)
    expect(afterDeleteRes.status).toBe(404)
  })
})
