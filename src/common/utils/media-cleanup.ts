import type { ObjectId } from 'mongodb'
import { getCollection } from '../../database/db'
import { extractUploadFilename, tryDeleteUploadedFiles } from '../../http/uploads/service'

interface MediaProductProjection {
  _id: ObjectId
  image?: string
  images?: string[]
}

interface MediaCategoryProjection {
  _id: ObjectId
  image?: string
}

interface MediaSettingsProjection {
  heroSlides?: Array<{ cutout?: string }>
}

/**
 * Collects all image URLs currently referenced across products, categories, and storefront hero slides.
 */
export async function listAllReferencedMediaUrls(exclude?: {
  productId?: ObjectId
  categoryId?: ObjectId
}): Promise<string[]> {
  const [products, categories, storeSettings] = await Promise.all([
    getCollection<MediaProductProjection>('products')
      .find(exclude?.productId ? { _id: { $ne: exclude.productId } } : {}, {
        projection: { image: 1, images: 1 },
      })
      .toArray(),
    getCollection<MediaCategoryProjection>('categories')
      .find(exclude?.categoryId ? { _id: { $ne: exclude.categoryId } } : {}, {
        projection: { image: 1 },
      })
      .toArray(),
    getCollection<MediaSettingsProjection>('settings').findOne(
      { key: 'store' },
      { projection: { heroSlides: 1 } }
    ),
  ])

  const urls: string[] = []
  for (const p of products) {
    if (p.image) urls.push(p.image)
    if (Array.isArray(p.images)) urls.push(...p.images)
  }
  for (const c of categories) {
    if (c.image) urls.push(c.image)
  }
  for (const slide of storeSettings?.heroSlides ?? []) {
    if (slide.cutout) urls.push(slide.cutout)
  }
  return urls
}

/**
 * Deletes managed upload files from disk only when no remaining product or category references them.
 */
export async function deleteUnreferencedMediaUploads(
  candidateUrls: string[],
  exclude?: { productId?: ObjectId; categoryId?: ObjectId }
): Promise<void> {
  const candidates = candidateUrls
    .map((u) => extractUploadFilename(u))
    .filter((f): f is string => f !== null)
  if (candidates.length === 0) return

  const referencedUrls = await listAllReferencedMediaUrls(exclude)
  const stillReferenced = new Set(
    referencedUrls
      .map((u) => extractUploadFilename(u))
      .filter((f): f is string => f !== null)
  )

  const unused = candidates.filter((name) => !stillReferenced.has(name))
  if (unused.length > 0) {
    await tryDeleteUploadedFiles(unused)
  }
}
