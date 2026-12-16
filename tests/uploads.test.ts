import { describe, it, expect, startTestServer } from 'exisjs/testing'
import app from '../src/http/server'
import { signAuthToken } from '../src/common/auth/jwt'

// Minimal valid 1x1 PNG binary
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

describe('Uploads API', () => {
  it('enforces admin auth, validates magic bytes, sanitizes SVG, serves files, and deletes safely', async () => {
    const server = await startTestServer(app)
    const adminToken = await signAuthToken({
      id: '000000000000000000000001',
      email: 'admin@protees.in',
      name: 'Test Admin',
      role: 'admin',
    })
    const customerToken = await signAuthToken({
      id: '000000000000000000000002',
      email: 'customer@protees.in',
      name: 'Test Customer',
      role: 'customer',
    })

    const uploadedFilenames: string[] = []

    try {
      // 1. Unauthenticated (401) and non-admin (403) blocked
      const unauthForm = new FormData()
      unauthForm.append('image', new Blob([VALID_PNG], { type: 'image/png' }), 'shirt.png')
      const unauthRes = await server.request('/uploads', { method: 'POST', body: unauthForm })
      expect(unauthRes.status).toBe(401)

      const custForm = new FormData()
      custForm.append('image', new Blob([VALID_PNG], { type: 'image/png' }), 'shirt.png')
      const custRes = await server.request('/uploads', {
        method: 'POST',
        headers: { Authorization: `Bearer ${customerToken}` },
        body: custForm,
      })
      expect(custRes.status).toBe(403)

      // 2. Spoofed non-image masquerading with image/png MIME type must fail magic-byte check (400)
      const spoofForm = new FormData()
      spoofForm.append(
        'images',
        new Blob([Buffer.from('<html><script>alert(1)</script></html>')], { type: 'image/png' }),
        'evil.png'
      )
      const spoofRes = await server.request('/uploads', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: spoofForm,
      })
      expect(spoofRes.status).toBe(400)

      // 3. Valid PNG + SVG containing a <script> tag uploaded together
      const dirtySvg =
        '<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><script>alert(2)</script><rect width="10" height="10"/></svg>'
      const goodForm = new FormData()
      goodForm.append('images', new Blob([VALID_PNG], { type: 'image/png' }), '../../evil-path.png')
      goodForm.append('images', new Blob([dirtySvg], { type: 'image/svg+xml' }), 'vector.svg')

      const uploadRes = await server.request('/uploads', {
        method: 'POST',
        headers: { Authorization: `Bearer ${adminToken}` },
        body: goodForm,
      })
      expect(uploadRes.status).toBe(201)

      const payload = (await uploadRes.json()) as {
        success: boolean
        files: Array<{ filename: string; url: string; mime: string }>
        urls: string[]
      }
      expect(payload.success).toBe(true)
      expect(payload.files.length).toBe(2)

      // Server generates UUID filenames, ignoring `../../evil-path.png`
      expect(payload.files[0].filename).toMatch(/^[0-9a-f-]+\.png$/)
      expect(payload.files[1].filename).toMatch(/^[0-9a-f-]+\.svg$/)
      uploadedFilenames.push(...payload.files.map((f) => f.filename))

      // 4. Serve PNG publicly with cross-origin image headers
      const pngRes = await server.request(payload.urls[0])
      expect(pngRes.status).toBe(200)
      expect(pngRes.headers.get('content-type')).toContain('image/png')
      expect(pngRes.headers.get('cross-origin-resource-policy')).toBe('cross-origin')

      // 5. Serve sanitized SVG without <script> / onload and with sandbox CSP
      const svgRes = await server.request(payload.urls[1])
      expect(svgRes.status).toBe(200)
      expect(svgRes.headers.get('content-security-policy')).toContain('sandbox')
      const svgText = await svgRes.text()
      expect(svgText).not.toContain('<script')
      expect(svgText).not.toContain('onload=')

      // 6. Reject path traversal or non-UUID filenames on DELETE
      const badDelete = await server.request('/uploads/..%2Fpackage.json', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      })
      expect(badDelete.status).toBe(400)

      // 7. Delete uploaded files cleanly
      for (const name of uploadedFilenames) {
        const del = await server.request(`/uploads/${name}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${adminToken}` },
        })
        expect(del.status).toBe(200)
      }
      uploadedFilenames.length = 0
    } finally {
      for (const name of uploadedFilenames) {
        await server
          .request(`/uploads/${name}`, {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${adminToken}` },
          })
          .catch(() => {})
      }
      await server.close()
    }
  })
})
