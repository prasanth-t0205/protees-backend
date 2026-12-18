import { beforeAll, describe, it, expect, createTestContext } from 'exisjs/testing'
import { ObjectId } from 'mongodb'
import server from '../src/http/server'
import { signAuthToken } from '../src/common/auth/jwt'
import { getCollection } from '../src/database/db'
import { expireStalePendingOrders } from '../src/http/orders/fulfillment.service'
import type { OrderDocument } from '../src/models/Orders'
import type { UserDocument } from '../src/models/Users'

describe('Customer Profile, WhatsApp Orders, Tracking & Expiry Cron', () => {
  const api = createTestContext(server)
  const runSuffix = Date.now().toString(36)
  const customerEmail = `customer-${runSuffix}@protees-test.in`
  const customerPassword = 'StrongTestPass#2026'
  const testProductSlug = `test-polo-${runSuffix}`

  let adminToken = ''
  let customerToken = ''
  let customerId = ''
  let secondCustomerToken = ''
  let secondCustomerId = ''
  let createdProductId = ''
  const createdOrderIds: string[] = []

  beforeAll(async () => {
    adminToken = await signAuthToken({
      id: '000000000000000000000001',
      email: 'admin@protees.in',
      name: 'Test Admin',
      role: 'admin',
    })

    // Seed an active test product priced at ₹650 (under free-shipping threshold ₹999).
    const prodRes = await api
      .post('/products', {
        name: `Test Polo ${runSuffix}`,
        slug: testProductSlug,
        category: 'Premium Cotton Polo Tshirts',
        colour: 'Rama Blue',
        price: 650,
        mrp: 999,
        image: 'https://kelvo.in/cdn/shop/files/234.png',
        swatches: [
          { name: 'Rama Blue', hex: '#23364f' },
          { name: 'Black', hex: '#141414' },
        ],
        fit: 'Classic',
        active: true,
      })
      .set('Authorization', `Bearer ${adminToken}`)

    expect(prodRes.status).toBe(201)
    createdProductId = (prodRes.body as { data: { id: string } }).data.id
  })

  it('enforces auth & RBAC on profile and admin order endpoints', async () => {
    expect((await api.get('/profile')).status).toBe(401)
    expect((await api.get('/orders/mine')).status).toBe(401)
    expect((await api.get('/orders')).status).toBe(401)
    expect((await api.get('/orders/summary')).status).toBe(401)

    const regRes = await api.post('/auth/register', {
      name: 'Arun Customer',
      email: customerEmail,
      phone: '+91 98765 43210',
      password: customerPassword,
    })
    expect(regRes.status).toBe(201)
    const regBody = regRes.body as { token: string; user: { id: string } }
    customerToken = regBody.token
    customerId = regBody.user.id

    const custAuth = `Bearer ${customerToken}`
    expect((await api.get('/orders').set('Authorization', custAuth)).status).toBe(403)
    expect((await api.get('/orders/summary').set('Authorization', custAuth)).status).toBe(403)
  })

  it('manages customer profile details and default delivery addresses', async () => {
    const auth = `Bearer ${customerToken}`

    const patchProfile = await api
      .patch('/profile', {
        name: 'Arun K',
        phone: '9876543210',
        whatsappUpdates: false,
      })
      .set('Authorization', auth)
    expect(patchProfile.status).toBe(200)

    const addr1Res = await api
      .post('/profile/addresses', {
        label: 'Home',
        recipient: 'Arun K',
        phone: '9876543210',
        line1: '14Anna Salai, Teynampet',
        landmark: 'Near Metro',
        city: 'Chennai',
        state: 'Tamil Nadu',
        pincode: '600018',
      })
      .set('Authorization', auth)
    expect(addr1Res.status).toBe(201)
    const afterAddr1 = (addr1Res.body as { data: { addresses: Array<{ id: string; isDefault: boolean }> } }).data
    expect(afterAddr1.addresses.length).toBe(1)
    expect(afterAddr1.addresses[0].isDefault).toBe(true)
    const firstId = afterAddr1.addresses[0].id

    const addr2Res = await api
      .post('/profile/addresses', {
        label: 'Work',
        recipient: 'Arun Office',
        phone: '9876543210',
        line1: '22 OMR IT Corridor',
        city: 'Chennai',
        state: 'Tamil Nadu',
        pincode: '600097',
        isDefault: true,
      })
      .set('Authorization', auth)
    expect(addr2Res.status).toBe(201)
    const afterAddr2 = (addr2Res.body as { data: { addresses: Array<{ id: string; isDefault: boolean }> } }).data
    expect(afterAddr2.addresses.find((a) => a.id === firstId)?.isDefault).toBe(false)
    const secondId = afterAddr2.addresses.find((a) => a.id !== firstId)!.id
    expect(afterAddr2.addresses.find((a) => a.id === secondId)?.isDefault).toBe(true)

    // Deleting the default address promotes the remaining address to default.
    const delRes = await api.delete(`/profile/addresses/${secondId}`).set('Authorization', auth)
    expect(delRes.status).toBe(200)
    const afterDel = (delRes.body as { data: { addresses: Array<{ id: string; isDefault: boolean }> } }).data
    expect(afterDel.addresses.length).toBe(1)
    expect(afterDel.addresses[0].id).toBe(firstId)
    expect(afterDel.addresses[0].isDefault).toBe(true)
  })

  it('creates server-priced WhatsApp orders with idempotency, customer scoping, and secure guest tracking', async () => {
    const custAuth = `Bearer ${customerToken}`

    // Rejects unauthenticated order creation
    const unauthOrder = await api.post('/orders', {
      items: [{ slug: testProductSlug, colour: 'Black', size: 'M', qty: 1 }],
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
    expect(unauthOrder.status).toBe(401)

    // Rejects unavailable colour or missing product
    const badColour = await api
      .post('/orders', {
        items: [{ slug: testProductSlug, colour: 'Neon Pink', size: 'M', qty: 1 }],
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
      .set('Authorization', custAuth)
    expect(badColour.status).toBe(400)

    // Qty 1 @ ₹650 => subtotal 650, shipping 79, total 729; idempotency prevents duplicates.
    const idemKey = `order-key-${runSuffix}-1`
    const payload = {
      items: [{ slug: testProductSlug, colour: 'rama blue', size: 'L', qty: 1 }],
      customer: { name: 'Arun K', phone: '9876543210', email: customerEmail },
      address: {
        label: 'Home',
        recipient: 'Arun K',
        phone: '9876543210',
        line1: '14 Anna Salai',
        city: 'Chennai',
        state: 'Tamil Nadu',
        pincode: '600018',
      },
      note: 'Call on arrival',
    }

    const create1 = await api
      .post('/orders', payload)
      .set('Authorization', custAuth)
      .set('Idempotency-Key', idemKey)
    expect(create1.status).toBe(201)
    const order1 = (create1.body as {
      data: {
        orderId: string
        subtotal: number
        shipping: number
        total: number
        status: string
        whatsappUrl: string
        items: Array<{ colour: string }>
      }
    }).data
    createdOrderIds.push(order1.orderId)

    expect(order1.orderId.startsWith('PRO-')).toBe(true)
    expect(order1.subtotal).toBe(650)
    expect(order1.shipping).toBe(79)
    expect(order1.total).toBe(729)
    expect(order1.status).toBe('Enquiry')
    expect(order1.items[0].colour).toBe('Rama Blue')
    expect(order1.whatsappUrl.includes('wa.me/')).toBe(true)

    const createReplay = await api
      .post('/orders', payload)
      .set('Authorization', custAuth)
      .set('Idempotency-Key', idemKey)
    expect(createReplay.status).toBe(201)
    expect((createReplay.body as { data: { orderId: string } }).data.orderId).toBe(order1.orderId)

    // Repeating the same Enquiry without an Idempotency-Key reuses the open Enquiry row
    const duplicateEnquiry = await api
      .post('/orders', payload)
      .set('Authorization', custAuth)
    expect(duplicateEnquiry.status).toBe(201)
    expect((duplicateEnquiry.body as { data: { orderId: string } }).data.orderId).toBe(order1.orderId)

    // Second customer order above free-shipping threshold (2 x 650 = 1300 => shipping 0)
    const secondReg = await api.post('/auth/register', {
      name: 'Second Buyer',
      email: `second-${runSuffix}@protees-test.in`,
      phone: '9123456789',
      password: customerPassword,
    })
    expect(secondReg.status).toBe(201)
    const secondRegBody = secondReg.body as { token: string; user: { id: string } }
    secondCustomerToken = secondRegBody.token
    secondCustomerId = secondRegBody.user.id

    const secondOrderRes = await api
      .post('/orders', {
        items: [{ slug: testProductSlug, colour: 'Black', size: 'XL', qty: 2 }],
        customer: { name: 'Second Buyer', phone: '9123456789' },
        address: {
          label: 'Home',
          recipient: 'Second Buyer',
          phone: '9123456789',
          line1: '55 MG Road',
          city: 'Bengaluru',
          state: 'Karnataka',
          pincode: '560001',
        },
      })
      .set('Authorization', `Bearer ${secondCustomerToken}`)
    expect(secondOrderRes.status).toBe(201)
    const guestOrder = (secondOrderRes.body as { data: { orderId: string; shipping: number; total: number } }).data
    createdOrderIds.push(guestOrder.orderId)
    expect(guestOrder.shipping).toBe(0)
    expect(guestOrder.total).toBe(1300)

    // Open Enquiry cap blocks >3 distinct unconfirmed enquiries for the same customer
    const capItem2 = await api
      .post('/orders', { ...payload, items: [{ slug: testProductSlug, colour: 'Black', size: 'S', qty: 1 }] })
      .set('Authorization', custAuth)
    expect(capItem2.status).toBe(201)
    createdOrderIds.push((capItem2.body as { data: { orderId: string } }).data.orderId)

    const capItem3 = await api
      .post('/orders', { ...payload, items: [{ slug: testProductSlug, colour: 'Black', size: 'M', qty: 1 }] })
      .set('Authorization', custAuth)
    expect(capItem3.status).toBe(201)
    createdOrderIds.push((capItem3.body as { data: { orderId: string } }).data.orderId)

    const capBlocked = await api
      .post('/orders', { ...payload, items: [{ slug: testProductSlug, colour: 'Black', size: 'XXL', qty: 1 }] })
      .set('Authorization', custAuth)
    expect(capBlocked.status).toBe(429)

    // Customer /orders/mine only lists customer's order, never guest's order.
    const mineRes = await api.get('/orders/mine').set('Authorization', custAuth)
    expect(mineRes.status).toBe(200)
    const mineIds = (mineRes.body as { data: Array<{ orderId: string }> }).data.map((o) => o.orderId)
    expect(mineIds).toContain(order1.orderId)
    expect(mineIds).not.toContain(guestOrder.orderId)

    // Guest tracking requires matching phone (normalizes +91 format), blocks wrong phone with 404.
    const wrongTrack = await api.get(`/orders/track?orderId=${guestOrder.orderId}&phone=9999999999`)
    expect(wrongTrack.status).toBe(404)

    const validTrack = await api.get(`/orders/track?orderId=${guestOrder.orderId}&phone=%2B91%2091234%2056789`)
    expect(validTrack.status).toBe(200)
    expect((validTrack.body as { data: { orderId: string; total: number } }).data.total).toBe(1300)
  })

  it('supports admin fulfillment updates, funnel summary, and stale order expiry cron + cleanup', async () => {
    const adminAuth = `Bearer ${adminToken}`
    const [confirmedId, staleId] = createdOrderIds

    const listRes = await api.get(`/orders?search=${encodeURIComponent(confirmedId)}`).set('Authorization', adminAuth)
    expect(listRes.status).toBe(200)
    expect((listRes.body as { data: Array<{ orderId: string }> }).data.length).toBe(1)

    // Confirm and then dispatch first order with courier info
    const confirmRes = await api
      .patch(`/orders/${confirmedId}`, { status: 'Confirmed', note: 'UPI received on WhatsApp' })
      .set('Authorization', adminAuth)
    expect(confirmRes.status).toBe(200)

    const dispatchRes = await api
      .patch(`/orders/${confirmedId}`, {
        status: 'Delivered',
        tracking: {
          courier: 'BlueDart',
          trackingNumber: 'BD123456789',
          trackingUrl: 'https://bluedart.example/track/BD123456789',
        },
      })
      .set('Authorization', adminAuth)
    expect(dispatchRes.status).toBe(200)
    const dispatched = (dispatchRes.body as { data: { status: string; statusHistory: unknown[]; tracking: { courier: string } } }).data
    expect(dispatched.status).toBe('Delivered')
    expect(dispatched.tracking.courier).toBe('BlueDart')
    expect(dispatched.statusHistory.length).toBe(3)

    // Simulate second order having passed its 48h Enquiry TTL, then run expiry job
    await getCollection<OrderDocument>('orders').updateOne(
      { orderId: staleId },
      { $set: { expiresAt: new Date(Date.now() - 60_000) } }
    )
    const expiredCount = await expireStalePendingOrders()
    expect(expiredCount >= 1).toBe(true)

    const staleAfter = await getCollection<OrderDocument>('orders').findOne({ orderId: staleId })
    expect(staleAfter?.status).toBe('Cancelled')

    const summaryRes = await api.get('/orders/summary').set('Authorization', adminAuth)
    expect(summaryRes.status).toBe(200)
    const summary = (summaryRes.body as { data: { confirmedRevenue: number; countsByStatus: Record<string, number> } }).data
    expect(summary.confirmedRevenue >= 729).toBe(true)
    expect(summary.countsByStatus.Cancelled >= 1).toBe(true)

    // Cleanup test records before MongoDB test context closes
    if (createdOrderIds.length > 0) {
      await getCollection<OrderDocument>('orders').deleteMany({ orderId: { $in: createdOrderIds } })
    }
    const cleanUserIds = [customerId, secondCustomerId].filter((id) => id && ObjectId.isValid(id))
    if (cleanUserIds.length > 0) {
      await getCollection<UserDocument>('users').deleteMany({
        _id: { $in: cleanUserIds.map((id) => new ObjectId(id)) },
      })
    }
    if (createdProductId) {
      await api.delete(`/products/${createdProductId}`).set('Authorization', adminAuth)
    }
  })
})
