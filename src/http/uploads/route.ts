import { controller, route } from 'exisjs/router'
import { fileUpload } from 'exisjs/middleware'
import { UploadParamsSchema } from './schema'
import {
  MAX_UPLOAD_FILES,
  deleteUploadedImage,
  readUploadedImage,
  saveUploadedImages,
  type RawUploadedFile,
} from './service'

export default controller({
  getFile: route.get('/:filename', {
    public: true,
    tags: ['Uploads'],
    summary: 'Serve an uploaded product image safely',
    params: UploadParamsSchema,
    handle: async ({ params, res }) => {
      const { buffer, mime, ext } = await readUploadedImage(params.filename)
      res.type(mime)
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin')
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
      if (ext === 'svg') {
        res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox")
      }
      return buffer
    },
  }),

  upload: route.post('/', {
    roles: ['admin'],
    httpCode: 201,
    tags: ['Uploads'],
    summary: 'Upload up to 4 verified product images (admin only)',
    middleware: [
      fileUpload.fields(
        [
          { name: 'images', maxCount: MAX_UPLOAD_FILES },
          { name: 'image', maxCount: 1 },
        ],
        {
          destination: 'memory',
          maxSize: '8MB',
          limits: { files: MAX_UPLOAD_FILES },
        }
      ),
    ],
    handle: async ({ req }) => {
      const incoming = (req.files?.length ? req.files : req.file ? [req.file] : []) as RawUploadedFile[]
      const files = await saveUploadedImages(incoming)
      return {
        success: true,
        files,
        urls: files.map((f) => f.url),
      }
    },
  }),

  remove: route.delete('/:filename', {
    roles: ['admin'],
    tags: ['Uploads'],
    summary: 'Delete an uploaded product image by UUID filename (admin only)',
    params: UploadParamsSchema,
    handle: async ({ params }) => {
      await deleteUploadedImage(params.filename)
      return { success: true, message: 'Deleted successfully' }
    },
  }),
})
