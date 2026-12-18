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
  sizes?: string[]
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

  it('stores per-product available sizes and rejects unavailable sizes on checkout', async () => {
    const sizedSlug = `${testSlug}-sized`
    const createRes = await api
      .post('/products', {
        name: 'Limited Size Polo',
        slug: sizedSlug,
        category: 'Premium Cotton Polo Tshirts',
        colour: 'Black',
        price: 1199,
        mrp: 1599,
        images: ['https://kelvo.in/cdn/shop/files/234.png'],
        swatches: [{ name: 'Black', hex: '#191920' }],
        sizes: ['L', 'S', 'M'],
        fit: 'Classic',
      })
      .set('Authorization', `Bearer ${adminToken}`)

    expect(createRes.status).toBe(201)
    const created = createRes.body as ProductResponse
    expect(created.data.sizes).toEqual(['S', 'M', 'L'])

    const badSizeOrder = await api
      .post('/orders', {
        items: [{ slug: sizedSlug, colour: 'Black', size: 'XL', qty: 1 }],
        customer: { name: 'Arun K', phone: '9876543210' },
        address: {
          label: 'Home',
          recipient: 'Arun K',
          phone: '9876543210',
          line1: '14 Anna Salai',
          city: 'Chennai',
          state: 'Tamil Nadu',
          pincode: '600018',
        },
      })
      .set('Authorization', `Bearer ${customerToken}`)
    expect(badSizeOrder.status).toBe(400)

    const updateRes = await api
      .patch(`/products/${created.data.id}`, { sizes: ['M', 'XL'] })
      .set('Authorization', `Bearer ${adminToken}`)
    expect(updateRes.status).toBe(200)
    expect((updateRes.body as ProductResponse).data.sizes).toEqual(['M', 'XL'])

    const cleanupRes = await api
      .delete(`/products/${created.data.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
    expect(cleanupRes.status).toBe(200)
  })

  it('validates and atomically imports products via POST /products/bulk without conflicts', async () => {
    const [catsRes, shadesRes] = await Promise.all([api.get('/categories'), api.get('/shades')])
    const categories = (catsRes.body as { data: Array<{ title: string }> }).data ?? []
    const shades = (shadesRes.body as { data: Array<{ name: string; hex: string }> }).data ?? []
    expect(categories.length).toBeGreaterThan(0)
    expect(shades.length).toBeGreaterThan(0)

    const validCategory = categories[0].title
    const validShade = shades[0]
    const bulkSlugA = `${testSlug}-bulk-a`
    const bulkSlugB = `${testSlug}-bulk-b`

    const validItemA = {
      name: 'Bulk Polo Alpha',
      slug: bulkSlugA,
      category: validCategory.toLowerCase(),
      colour: validShade.name.toLowerCase(),
      price: 1199,
      mrp: 1599,
      images: ['https://kelvo.in/cdn/shop/files/234.png'],
      swatches: [{ name: validShade.name.toLowerCase(), hex: validShade.hex }],
      sizes: ['L', 'S', 'M'],
      fit: 'Classic' as const,
      active: true,
    }

    // RBAC check
    expect((await api.post('/products/bulk', { items: [validItemA] })).status).toBe(401)
    expect(
      (await api.post('/products/bulk', { items: [validItemA] }).set('Authorization', `Bearer ${customerToken}`)).status
    ).toBe(403)

    // Rejects unknown category without inserting validItemA
    const badCat = await api
      .post('/products/bulk', {
        items: [
          validItemA,
          { ...validItemA, name: 'Bulk Bad Cat', slug: bulkSlugB, category: 'Nonexistent Category XYZ' },
        ],
      })
      .set('Authorization', `Bearer ${adminToken}`)
    expect(badCat.status).toBe(400)
    expect((await api.get(`/products/${bulkSlugA}`)).status).toBe(404)

    // Rejects duplicate slugs within batch
    const dupInBatch = await api
      .post('/products/bulk', { items: [validItemA, { ...validItemA, name: 'Duplicate Row' }] })
      .set('Authorization', `Bearer ${adminToken}`)
    expect(dupInBatch.status).toBe(400)

    // Imports multiple valid items atomically and canonicalizes category/shade/sizes
    const okRes = await api
      .post('/products/bulk', {
        items: [
          validItemA,
          {
            ...validItemA,
            name: 'Bulk Polo Beta',
            slug: bulkSlugB,
            sizes: ['M', 'L'],
          },
        ],
      })
      .set('Authorization', `Bearer ${adminToken}`)

    expect(okRes.status).toBe(201)
    const okBody = okRes.body as { success: boolean; count: number; data: ProductItem[] }
    expect(okBody.count).toBe(2)
    expect(okBody.data[0].sizes).toEqual(['S', 'M', 'L'])

    // Rejects DB slug conflict if re-imported
    const conflictRes = await api
      .post('/products/bulk', { items: [validItemA] })
      .set('Authorization', `Bearer ${adminToken}`)
    expect(conflictRes.status).toBe(409)

    // Auto-generates unique slugs when slug is omitted on two items with the same name
    const autoName = `Auto Slug Polo ${Date.now()}`
    const autoRes = await api
      .post('/products/bulk', {
        items: [
          { ...validItemA, name: autoName, slug: undefined },
          { ...validItemA, name: autoName, slug: undefined },
        ],
      })
      .set('Authorization', `Bearer ${adminToken}`)
    expect(autoRes.status).toBe(201)
    const autoBody = autoRes.body as { data: ProductItem[] }
    expect(autoBody.data[0].slug).toBeTruthy()
    expect(autoBody.data[1].slug).toBe(`${autoBody.data[0].slug}-2`)

    // Clean up imported test products
    await Promise.all([
      api.delete(`/products/${bulkSlugA}`).set('Authorization', `Bearer ${adminToken}`),
      api.delete(`/products/${bulkSlugB}`).set('Authorization', `Bearer ${adminToken}`),
      api.delete(`/products/${autoBody.data[0].id}`).set('Authorization', `Bearer ${adminToken}`),
      api.delete(`/products/${autoBody.data[1].id}`).set('Authorization', `Bearer ${adminToken}`),
    ])
  })
})
