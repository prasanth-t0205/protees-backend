import { describe, it, expect, startTestServer } from 'exisjs/testing'
import app from '../src/http/server'
import { signAuthToken } from '../src/common/auth/jwt'
import { getCollection } from '../src/database/db'
import { listAllReferencedMediaUrls } from '../src/common/utils/media-cleanup'
import { cleanupOrphanUploads } from '../src/http/uploads/service'

const VALID_PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
  0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41,
  0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
  0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00,
  0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
  0x42, 0x60, 0x82,
])

async function uploadOnePng(server: Awaited<ReturnType<typeof startTestServer>>, adminToken: string) {
  const form = new FormData()
  form.append('images', new Blob([VALID_PNG], { type: 'image/png' }), 'test.png')
  const res = await server.request('/uploads', {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
    body: form,
  })
  expect(res.status).toBe(201)
  const body = (await res.json()) as { files: Array<{ filename: string; url: string }> }
  return body.files[0]
}

describe('Orphan Upload Cleanup & WhatsApp Link Settings', () => {
  it('cleans up unused local uploads on product edit, delete, and orphan sweep without breaking shared duplicates', async () => {
    const server = await startTestServer(app)
    const adminToken = await signAuthToken({
      id: '000000000000000000000001',
      email: 'admin@protees.in',
      name: 'Test Admin',
      role: 'admin',
    })
    const authHeaders = {
      Authorization: `Bearer ${adminToken}`,
      'Content-Type': 'application/json',
    }
    const suffix = Date.now().toString(36)
    const createdSlugs: string[] = []
    const createdOrderIds: string[] = []
    let originalSettings: Record<string, unknown> | null = null

    try {
      const [fileA, fileB, fileOrphan] = await Promise.all([
        uploadOnePng(server, adminToken),
        uploadOnePng(server, adminToken),
        uploadOnePng(server, adminToken),
      ])

      const slug1 = `cleanup-p1-${suffix}`
      const slug2 = `cleanup-p2-${suffix}`
      const urlA = `http://localhost:4000${fileA.url}`
      const urlB = `http://localhost:4000${fileB.url}`

      // Create Product 1 (fileA + fileB) and duplicate Product 2 (fileA)
      const p1Res = await server.request('/products', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          name: `Cleanup Polo 1 ${suffix}`,
          slug: slug1,
          category: 'Premium Cotton Polo Tshirts',
          colour: 'Black',
          price: 1100,
          mrp: 1499,
          image: urlA,
          images: [urlA, urlB],
          swatches: [{ name: 'Black', hex: '#191920' }],
          fit: 'Classic',
          active: true,
        }),
      })
      expect(p1Res.status).toBe(201)
      createdSlugs.push(slug1)

      const p2Res = await server.request('/products', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          name: `Cleanup Polo 2 ${suffix}`,
          slug: slug2,
          category: 'Premium Cotton Polo Tshirts',
          colour: 'Black',
          price: 1200,
          mrp: 1599,
          image: urlA,
          images: [urlA],
          swatches: [{ name: 'Black', hex: '#191920' }],
          fit: 'Classic',
          active: true,
        }),
      })
      expect(p2Res.status).toBe(201)
      createdSlugs.push(slug2)

      // Removing fileB from Product 1 deletes fileB from disk while preserving shared fileA
      const patchP1 = await server.request(`/products/${slug1}`, {
        method: 'PATCH',
        headers: authHeaders,
        body: JSON.stringify({ image: urlA, images: [urlA] }),
      })
      expect(patchP1.status).toBe(200)
      expect((await server.request(fileB.url)).status).toBe(404)
      expect((await server.request(fileA.url)).status).toBe(200)

      // Deleting Product 1 leaves shared fileA intact while Product 2 references it
      const delP1 = await server.request(`/products/${slug1}`, {
        method: 'DELETE',
        headers: authHeaders,
      })
      expect(delP1.status).toBe(200)
      createdSlugs.splice(createdSlugs.indexOf(slug1), 1)
      expect((await server.request(fileA.url)).status).toBe(200)

      // Cron orphan sweep removes fileOrphan (unreferenced) while keeping fileA (referenced by Product 2)
      const swept = await cleanupOrphanUploads(await listAllReferencedMediaUrls(), {
        minAgeMs: 0,
      })
      expect(swept >= 1).toBe(true)
      expect((await server.request(fileOrphan.url)).status).toBe(404)
      expect((await server.request(fileA.url)).status).toBe(200)

      // Verify WhatsApp link generation uses updated StoreSettings (brandName + payment settings)
      const origSettingsRes = await server.request('/settings')
      originalSettings = ((await origSettingsRes.json()) as { data: Record<string, unknown> }).data

      const patchSettingsRes = await server.request('/settings', {
        method: 'PATCH',
        headers: authHeaders,
        body: JSON.stringify({
          brandName: 'Protees Studio',
          codEnabled: false,
          upiOnWhatsAppEnabled: true,
        }),
      })
      expect(patchSettingsRes.status).toBe(200)

      const probeToken = await signAuthToken({
        id: `probe-${suffix}`,
        email: `probe-${suffix}@protees-test.in`,
        name: 'Settings Probe',
        role: 'customer',
      })
      const probePhone = `9${String(Date.now()).slice(-9)}`
      const orderRes = await server.request('/orders', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${probeToken}`,
        },
        body: JSON.stringify({
          items: [{ slug: slug2, colour: 'Black', size: 'M', qty: 1 }],
          customer: { name: 'Settings Probe', phone: probePhone },
          address: {
            label: 'Home',
            recipient: 'Settings Probe',
            phone: probePhone,
            line1: '10 Cathedral Road',
            city: 'Chennai',
            state: 'Tamil Nadu',
            pincode: '600086',
          },
        }),
      })
      expect(orderRes.status).toBe(201)
      const orderData = ((await orderRes.json()) as { data: { orderId: string; whatsappUrl: string } }).data
      createdOrderIds.push(orderData.orderId)

      const decodedMsg = decodeURIComponent(orderData.whatsappUrl.split('text=')[1] ?? '')
      expect(decodedMsg).toContain('PROTEES STUDIO')
      expect(decodedMsg).toContain('UPI on WhatsApp confirmation')
      expect(decodedMsg).not.toContain('Cash on Delivery')

      // Deleting Product 2 deletes fileA from disk now that zero products reference it
      const delP2 = await server.request(`/products/${slug2}`, {
        method: 'DELETE',
        headers: authHeaders,
      })
      expect(delP2.status).toBe(200)
      createdSlugs.splice(createdSlugs.indexOf(slug2), 1)
      expect((await server.request(fileA.url)).status).toBe(404)
    } finally {
      if (originalSettings) {
        await server
          .request('/settings', {
            method: 'PATCH',
            headers: authHeaders,
            body: JSON.stringify({
              brandName: originalSettings.brandName,
              codEnabled: originalSettings.codEnabled,
              upiOnWhatsAppEnabled: originalSettings.upiOnWhatsAppEnabled,
            }),
          })
          .catch(() => {})
      }
      for (const slug of createdSlugs) {
        await server
          .request(`/products/${slug}`, { method: 'DELETE', headers: authHeaders })
          .catch(() => {})
      }
      if (createdOrderIds.length > 0) {
        await getCollection('orders').deleteMany({ orderId: { $in: createdOrderIds } })
      }
      await server.close()
    }
  })
})
