import { ObjectId, type Filter } from 'mongodb'
import { paginate, getPaginationSkip } from 'exisjs'
import { HttpError } from 'exisjs/error'
import { getCollection } from '../../database/db'
import { deleteUnreferencedMediaUploads } from '../../common/utils/media-cleanup'
import { escapeRegex, slugify, stripDocumentId } from '../../common/utils/strings'
import type { CreateProductsInput, Products } from '../../models/Products'
import type { StoreSettings } from '../../models/Settings'
import type { CreateProductsDto, ProductsQueryDto, UpdateProductsDto } from './schema'

type ProductDocument = CreateProductsInput & {
  _id?: ObjectId
  createdAt: Date
  updatedAt: Date
}

type SettingsDocument = StoreSettings & {
  key: 'store'
}

const productCollection = () => getCollection<ProductDocument>('products')
const settingsCollection = () => getCollection<SettingsDocument>('settings')

async function syncProductOfTheWeek(previousSlug: string, nextSlug: string | null): Promise<void> {
  if (nextSlug === null) {
    await settingsCollection().updateOne(
      { key: 'store', productOfTheWeekSlug: previousSlug },
      { $unset: { productOfTheWeekSlug: 1 }, $set: { updatedAt: new Date() } }
    )
    return
  }

  if (nextSlug !== previousSlug) {
    const now = new Date()
    await settingsCollection().updateOne(
      { key: 'store', productOfTheWeekSlug: previousSlug },
      { $set: { productOfTheWeekSlug: nextSlug, updatedAt: now } }
    )
    await settingsCollection().updateOne(
      { key: 'store', 'heroSlides.productSlug': previousSlug },
      { $set: { 'heroSlides.$[slide].productSlug': nextSlug, updatedAt: now } },
      { arrayFilters: [{ 'slide.productSlug': previousSlug }] }
    )
  }
}

function buildLookupFilter(idOrSlug: string): Filter<ProductDocument> {
  return ObjectId.isValid(idOrSlug)
    ? { $or: [{ _id: new ObjectId(idOrSlug) }, { slug: idOrSlug }] }
    : { slug: idOrSlug }
}

function normalizeImages(image?: string, images?: string[]): string[] {
  const list = (images ?? []).map((s) => s.trim()).filter(Boolean)
  if (list.length > 0) return list.slice(0, 4)
  return image?.trim() ? [image.trim()] : []
}

function toProduct(doc: ProductDocument & { _id: ObjectId }): Products {
  return stripDocumentId(doc)
}

export async function getProducts(query: Partial<ProductsQueryDto> = {}) {
  const { skip, limit, page } = getPaginationSkip(query)
  const filter: Filter<ProductDocument> = {}

  if (query.category) filter.category = query.category
  if (query.fit) filter.fit = query.fit
  if (typeof query.active === 'boolean') filter.active = query.active
  if (query.search?.trim()) {
    const regex = new RegExp(escapeRegex(query.search.trim()), 'i')
    filter.$or = [{ name: regex }, { slug: regex }, { category: regex }, { colour: regex }, { fabric: regex }]
  }

  const col = productCollection()
  const [docs, total] = await Promise.all([
    col.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).toArray(),
    col.countDocuments(filter),
  ])

  return paginate(docs.map(toProduct), total, { page, limit })
}

export async function getProductById(
  idOrSlug: string,
  options: { includeInactive?: boolean } = {}
): Promise<Products> {
  const doc = await productCollection().findOne(buildLookupFilter(idOrSlug))
  if (!doc || (!options.includeInactive && !doc.active)) {
    throw HttpError.notFound('Product')
  }
  return toProduct(doc)
}

export async function createProduct(data: CreateProductsDto): Promise<Products> {
  if (data.mrp < data.price) {
    throw HttpError.badRequest('MRP must be greater than or equal to selling price')
  }

  const images = normalizeImages(data.image, data.images)
  if (images.length === 0) {
    throw HttpError.badRequest('At least one product image is required')
  }

  const slug = slugify(data.slug || data.name)
  if (!slug) {
    throw HttpError.badRequest('A valid product name or slug is required')
  }

  const col = productCollection()
  const existing = await col.findOne({ slug })
  if (existing) {
    throw HttpError.conflict(`Product with slug "${slug}" already exists`)
  }

  const now = new Date()
  const doc: ProductDocument = {
    slug,
    name: data.name.trim(),
    category: data.category.trim(),
    colour: data.colour.trim(),
    price: data.price,
    mrp: data.mrp,
    image: images[0],
    images,
    swatches: data.swatches,
    rating: data.rating ?? 4.8,
    reviews: data.reviews ?? 0,
    ...(data.label?.trim() ? { label: data.label.trim() } : {}),
    description: data.description?.trim() ?? '',
    highlights: data.highlights?.length ? data.highlights : ['Combed cotton construction'],
    fabric: data.fabric?.trim() ?? '100% combed cotton.',
    fit: data.fit ?? 'Classic',
    active: data.active ?? true,
    createdAt: now,
    updatedAt: now,
  }

  const result = await col.insertOne(doc)
  return toProduct({ ...doc, _id: result.insertedId })
}

export async function updateProduct(idOrSlug: string, data: UpdateProductsDto): Promise<Products> {
  const col = productCollection()
  const current = await col.findOne(buildLookupFilter(idOrSlug))
  if (!current) throw HttpError.notFound('Product')

  const nextPrice = data.price ?? current.price
  const nextMrp = data.mrp ?? current.mrp
  if (nextMrp < nextPrice) {
    throw HttpError.badRequest('MRP must be greater than or equal to selling price')
  }

  let nextSlug = current.slug
  if (data.slug !== undefined) {
    nextSlug = slugify(data.slug)
    if (!nextSlug) throw HttpError.badRequest('Product slug cannot be empty')
    if (nextSlug !== current.slug) {
      const conflict = await col.findOne({ slug: nextSlug, _id: { $ne: current._id } })
      if (conflict) throw HttpError.conflict(`Product with slug "${nextSlug}" already exists`)
    }
  }

  const prevImages = current.images?.length ? current.images : [current.image]
  let nextImages = prevImages
  if (data.images !== undefined || data.image !== undefined) {
    nextImages = normalizeImages(data.image ?? current.image, data.images ?? current.images)
    if (nextImages.length === 0) {
      throw HttpError.badRequest('At least one product image is required')
    }
  }

  const updateFields: Partial<ProductDocument> = {
    ...(data.name !== undefined ? { name: data.name.trim() } : {}),
    ...(data.slug !== undefined ? { slug: nextSlug } : {}),
    ...(data.category !== undefined ? { category: data.category.trim() } : {}),
    ...(data.colour !== undefined ? { colour: data.colour.trim() } : {}),
    ...(data.price !== undefined ? { price: data.price } : {}),
    ...(data.mrp !== undefined ? { mrp: data.mrp } : {}),
    ...(data.images !== undefined || data.image !== undefined ? { image: nextImages[0], images: nextImages } : {}),
    ...(data.swatches !== undefined ? { swatches: data.swatches } : {}),
    ...(data.rating !== undefined ? { rating: data.rating } : {}),
    ...(data.reviews !== undefined ? { reviews: data.reviews } : {}),
    ...(data.label !== undefined ? { label: data.label.trim() || undefined } : {}),
    ...(data.description !== undefined ? { description: data.description.trim() } : {}),
    ...(data.highlights !== undefined ? { highlights: data.highlights } : {}),
    ...(data.fabric !== undefined ? { fabric: data.fabric.trim() } : {}),
    ...(data.fit !== undefined ? { fit: data.fit } : {}),
    ...(data.active !== undefined ? { active: data.active } : {}),
    updatedAt: new Date(),
  }

  const updated = await col.findOneAndUpdate(
    { _id: current._id },
    { $set: updateFields },
    { returnDocument: 'after' }
  )
  if (!updated) throw HttpError.notFound('Product')

  await syncProductOfTheWeek(current.slug, updated.active ? updated.slug : null)

  const nextSet = new Set(nextImages)
  const removedUrls = prevImages.filter((url) => !nextSet.has(url))
  if (removedUrls.length > 0) {
    await deleteUnreferencedMediaUploads(removedUrls, { productId: current._id })
  }

  return toProduct(updated)
}

export async function deleteProduct(idOrSlug: string): Promise<boolean> {
  const deleted = await productCollection().findOneAndDelete(buildLookupFilter(idOrSlug))
  if (!deleted) throw HttpError.notFound('Product')

  await syncProductOfTheWeek(deleted.slug, null)
  await deleteUnreferencedMediaUploads([deleted.image, ...(deleted.images ?? [])])
  return true
}
