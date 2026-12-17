import { beforeAll, describe, it, expect, createTestContext } from 'exisjs/testing'
import server from '../src/http/server'
import { getCollection } from '../src/database/db'
import { signAuthToken } from '../src/common/auth/jwt'
import { buildWhatsAppOrderUrl } from '../src/http/orders/whatsapp'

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
      .post('/categories', {
        title: initialTitle,
        handle,
        note: '380 GSM fleece',
        image: 'https://kelvo.in/cdn/shop/files/HOODIEGREEN.png',
      })
      .set('Authorization', auth)
    expect(createCat.status).toBe(201)
    expect((createCat.body as { data: { image?: string } }).data.image).toBe(
      'https://kelvo.in/cdn/shop/files/HOODIEGREEN.png'
    )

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
      .patch(`/categories/${handle}`, {
        title: renamedTitle,
        image: 'https://kelvo.in/cdn/shop/files/234.png',
      })
      .set('Authorization', auth)
    expect(patchCat.status).toBe(200)
    expect((patchCat.body as { data: { image?: string } }).data.image).toBe(
      'https://kelvo.in/cdn/shop/files/234.png'
    )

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

  it('assigns and validates productOfTheWeekSlug and syncs on product changes', async () => {
    const auth = `Bearer ${adminToken}`
    const original = (await api.get('/settings')).body as { data: { productOfTheWeekSlug?: string } }
    const slug = `potw-test-${Date.now()}`

    const createdProd = await api
      .post('/products', {
        name: 'POTW Test Polo',
        slug,
        category: 'Premium Cotton Polo Tshirts',
        colour: 'Black',
        price: 1299,
        mrp: 1699,
        image: 'https://kelvo.in/cdn/shop/files/234.png',
        swatches: [{ name: 'Black', hex: '#191920' }],
        active: true,
      })
      .set('Authorization', auth)
    expect(createdProd.status).toBe(201)

    // Unknown slug must return 400
    const unknownRes = await api
      .patch('/settings', { productOfTheWeekSlug: 'does-not-exist-potw' })
      .set('Authorization', auth)
    expect(unknownRes.status).toBe(400)

    // Assign active product
    const assignRes = await api
      .patch('/settings', { productOfTheWeekSlug: slug })
      .set('Authorization', auth)
    expect(assignRes.status).toBe(200)
    expect((assignRes.body as { data: { productOfTheWeekSlug?: string } }).data.productOfTheWeekSlug).toBe(slug)

    // Clear with empty string
    const clearRes = await api
      .patch('/settings', { productOfTheWeekSlug: '' })
      .set('Authorization', auth)
    expect(clearRes.status).toBe(200)
    expect((clearRes.body as { data: { productOfTheWeekSlug?: string } }).data.productOfTheWeekSlug).toBeUndefined()

    // Re-assign then delete product -> automatically cleared on settings
    expect((await api.patch('/settings', { productOfTheWeekSlug: slug }).set('Authorization', auth)).status).toBe(200)
    expect((await api.delete(`/products/${slug}`).set('Authorization', auth)).status).toBe(200)
    const afterDelete = (await api.get('/settings')).body as { data: { productOfTheWeekSlug?: string } }
    expect(afterDelete.data.productOfTheWeekSlug).toBeUndefined()

    // Restore original Product of the Week if one existed
    if (original.data.productOfTheWeekSlug) {
      await api
        .patch('/settings', { productOfTheWeekSlug: original.data.productOfTheWeekSlug })
        .set('Authorization', auth)
    }
  })

  it('returns default hero slides and validates admin hero section updates', async () => {
    const auth = `Bearer ${adminToken}`
    const settingsCol = getCollection<{ key: string; heroEyebrow?: string; heroSlides?: unknown[] }>('settings')
    const rawBefore = await settingsCol.findOne({ key: 'store' })

    const initial = (await api.get('/settings')).body as {
      data: {
        heroEyebrow: string
        heroSlides: Array<{ word: string; title: string; text: string; productSlug: string; cutout: string }>
      }
    }
    expect(typeof initial.data.heroEyebrow).toBe('string')
    expect(Array.isArray(initial.data.heroSlides)).toBe(true)
    expect(initial.data.heroSlides.length).toBeGreaterThanOrEqual(1)

    const prodSlug = `hero-test-${Date.now()}`
    const createdProd = await api
      .post('/products', {
        name: 'Hero Spotlight Tee',
        slug: prodSlug,
        category: 'Premium Cotton Polo Tshirts',
        colour: 'Black',
        price: 1199,
        mrp: 1599,
        image: 'https://kelvo.in/cdn/shop/files/234.png',
        swatches: [{ name: 'Black', hex: '#191920' }],
        active: true,
      })
      .set('Authorization', auth)
    expect(createdProd.status).toBe(201)

    // Unknown product reference inside heroSlides must fail with 400
    const invalidRes = await api
      .patch('/settings', {
        heroSlides: [
          {
            word: 'Classic',
            title: 'Everyday',
            text: 'Clean combed cotton.',
            productSlug: 'nonexistent-hero-product',
            cutout: '/placeholder/onyx.webp',
          },
        ],
      })
      .set('Authorization', auth)
    expect(invalidRes.status).toBe(400)

    // Valid hero update succeeds
    const validRes = await api
      .patch('/settings', {
        heroEyebrow: 'Winter Capsule',
        heroSlides: [
          {
            word: 'Signature',
            title: 'The Combed Polo',
            text: 'Breathable 240 GSM pique polo.',
            productSlug: prodSlug,
            cutout: '/placeholder/onyx.webp',
          },
        ],
      })
      .set('Authorization', auth)
    expect(validRes.status).toBe(200)
    const body = validRes.body as {
      data: { heroEyebrow: string; heroSlides: Array<{ word: string; productSlug: string }> }
    }
    expect(body.data.heroEyebrow).toBe('Winter Capsule')
    expect(body.data.heroSlides).toHaveLength(1)
    expect(body.data.heroSlides[0].productSlug).toBe(prodSlug)

    // Restore original settings document & clean up test product
    if (rawBefore?.heroSlides) {
      await settingsCol.updateOne(
        { key: 'store' },
        {
          $set: {
            heroEyebrow: rawBefore.heroEyebrow ?? initial.data.heroEyebrow,
            heroSlides: rawBefore.heroSlides,
          },
        }
      )
    } else {
      await settingsCol.updateOne(
        { key: 'store' },
        {
          $unset: { heroSlides: 1, heroEyebrow: 1 },
        }
      )
    }
    await api.delete(`/products/${prodSlug}`).set('Authorization', auth)
  })

  it('persists custom WhatsApp message templates and renders placeholders cleanly', async () => {
    const auth = `Bearer ${adminToken}`
    const settingsCol = getCollection<{ key: string; whatsappTemplates?: Record<string, string> }>('settings')
    const rawBefore = await settingsCol.findOne({ key: 'store' })

    const initial = (await api.get('/settings')).body as {
      data: { whatsappTemplates: Record<string, string> }
    }
    expect(typeof initial.data.whatsappTemplates.orderCheckout).toBe('string')
    expect(typeof initial.data.whatsappTemplates.returnRequest).toBe('string')
    expect(typeof initial.data.whatsappTemplates.exchangeInquiry).toBe('string')
    expect(typeof initial.data.whatsappTemplates.orderInquiry).toBe('string')
    expect(typeof initial.data.whatsappTemplates.supportInquiry).toBe('string')
    expect(typeof initial.data.whatsappTemplates.adminOrderReply).toBe('string')

    const emptyRes = await api
      .patch('/settings', { whatsappTemplates: { supportInquiry: '   ' } })
      .set('Authorization', auth)
    expect(emptyRes.status).toBe(400)

    const patchRes = await api
      .patch('/settings', {
        whatsappTemplates: {
          supportInquiry: 'Hello {{brandName}} support team!',
        },
      })
      .set('Authorization', auth)
    expect(patchRes.status).toBe(200)
    const patched = (patchRes.body as { data: { whatsappTemplates: Record<string, string> } }).data.whatsappTemplates
    expect(patched.supportInquiry).toBe('Hello {{brandName}} support team!')
    expect(patched.orderCheckout).toBe(initial.data.whatsappTemplates.orderCheckout)

    const url = buildWhatsAppOrderUrl({
      whatsappNumber: '919080899255',
      brandName: 'Protees Custom',
      orderId: 'PRO-99AAA',
      items: [
        {
          slug: 'classic-polo',
          productId: 'p1',
          name: 'Classic Polo',
          colour: 'Black',
          size: 'L',
          qty: 2,
          price: 1000,
          lineTotal: 2000,
          image: 'https://kelvo.in/cdn/shop/files/234.png',
        },
      ],
      subtotal: 2000,
      shipping: 0,
      total: 2000,
      customerName: 'Arun',
      customerPhone: '9876543210',
      addressSummary: 'Chennai',
      template: 'Custom Order {{orderId}} from {{brand}} Total={{total}} Qty={{totalUnits}}',
    })
    expect(decodeURIComponent(url.split('text=')[1] ?? '')).toBe(
      'Custom Order PRO-99AAA from PROTEES CUSTOM Total=₹2,000 Qty=2'
    )

    if (rawBefore?.whatsappTemplates) {
      await settingsCol.updateOne(
        { key: 'store' },
        { $set: { whatsappTemplates: rawBefore.whatsappTemplates } }
      )
    } else {
      await settingsCol.updateOne(
        { key: 'store' },
        { $unset: { whatsappTemplates: 1 } }
      )
    }
  })
})
