import { ObjectId, type Filter } from 'mongodb'
import { paginate, getPaginationSkip } from 'exisjs'
import { HttpError } from 'exisjs/error'
import { getCollection } from '../../database/db'
import { deleteUnreferencedMediaUploads } from '../../common/utils/media-cleanup'
import { escapeRegex, slugify, stripDocumentId } from '../../common/utils/strings'
import { PRODUCT_SIZES, type CreateProductsInput, type ProductSize, type Products } from '../../models/Products'
import type { Category } from '../../models/Categories'
import type { FabricShade } from '../../models/Shades'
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
const categoriesCollection = () => getCollection<Pick<Category, 'title'>>('categories')
const shadesCollection = () => getCollection<Pick<FabricShade, 'name' | 'hex'>>('shades')
const settingsCollection = () => getCollection<SettingsDocument>('settings')

const NON_IMAGE_URL_EXT_RE =
  /\.(html?|php|aspx?|jsp|pdf|txt|csv|json|xml|zip|rar|7z|tar|gz|exe|msi|dmg|mp4|mov|avi|webm|mkv|mp3|wav|ogg|doc|docx|xls|xlsx|ppt|pptx|js|mjs|css|woff2?)$/i

function isValidImportImageUrl(raw: string): boolean {
  const trimmed = raw.trim()
  if (!trimmed || /\s/.test(trimmed)) return false
  if (trimmed.startsWith('/storage/') || trimmed.startsWith('/uploads/')) {
    return !NON_IMAGE_URL_EXT_RE.test(trimmed)
  }
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false
    if (parsed.username || parsed.password) return false
    const host = parsed.hostname.toLowerCase()
    if (!host || (!host.includes('.') && host !== 'localhost')) return false
    return !NON_IMAGE_URL_EXT_RE.test(parsed.pathname)
  } catch {
    return false
  }
}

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

function normalizeSizes(sizes?: readonly ProductSize[]): ProductSize[] {
  if (sizes === undefined) return [...PRODUCT_SIZES]
  const selected = new Set(sizes)
  const canonical = PRODUCT_SIZES.filter((size) => selected.has(size))
  if (canonical.length === 0) {
    throw HttpError.badRequest('At least one product size is required')
  }
  return canonical
}

function toProduct(doc: ProductDocument & { _id: ObjectId }): Products {
  const product = stripDocumentId(doc)
  return {
    ...product,
    sizes: product.sizes?.length
      ? PRODUCT_SIZES.filter((size) => product.sizes!.includes(size))
      : [...PRODUCT_SIZES],
  }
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
    sizes: normalizeSizes(data.sizes),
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

export async function bulkCreateProducts(items: CreateProductsDto[]): Promise<Products[]> {
  if (items.length === 0) {
    throw HttpError.badRequest('At least one product is required for bulk import')
  }
  if (items.length > 100) {
    throw HttpError.badRequest('Maximum 100 products can be imported at once')
  }

  const col = productCollection()
  const [categoryDocs, shadeDocs, existingSlugDocs] = await Promise.all([
    categoriesCollection().find({}, { projection: { title: 1 } }).toArray(),
    shadesCollection().find({}, { projection: { name: 1, hex: 1 } }).toArray(),
    col.find({}, { projection: { slug: 1 } }).toArray(),
  ])

  const existingSlugSet = new Set(existingSlugDocs.map((d) => d.slug))
  const categoryByLower = new Map(
    categoryDocs.map((c) => [c.title.trim().toLowerCase(), c.title.trim()])
  )
  const shadeByLower = new Map(
    shadeDocs.map((s) => [s.name.trim().toLowerCase(), { name: s.name.trim(), hex: s.hex }])
  )

  const seenSlugs = new Map<string, number>()
  const explicitConflicts = new Set<string>()
  const preparedDocs: ProductDocument[] = []
  const now = new Date()

  for (let i = 0; i < items.length; i++) {
    const data = items[i]
    const rowLabel = `Row ${i + 1}`

    if (data.mrp < data.price) {
      throw HttpError.badRequest(`${rowLabel}: MRP must be greater than or equal to selling price`)
    }

    const rawSlug = data.slug?.trim() ?? ''
    let slug: string
    if (rawSlug) {
      slug = slugify(rawSlug)
      if (!slug) {
        throw HttpError.badRequest(`${rowLabel}: A valid product slug is required`)
      }
      const prevRow = seenSlugs.get(slug)
      if (prevRow !== undefined) {
        throw HttpError.badRequest(
          `${rowLabel}: Duplicate slug "${slug}" already appears on Row ${prevRow + 1}`
        )
      }
      if (existingSlugSet.has(slug)) {
        explicitConflicts.add(slug)
      }
      seenSlugs.set(slug, i)
    } else {
      const baseSlug = slugify(data.name)
      if (!baseSlug) {
        throw HttpError.badRequest(`${rowLabel}: A valid product name or slug is required`)
      }
      let candidate = baseSlug
      let suffix = 2
      while (existingSlugSet.has(candidate) || seenSlugs.has(candidate)) {
        candidate = `${baseSlug}-${suffix}`
        suffix++
      }
      slug = candidate
      seenSlugs.set(slug, i)
    }

    const canonicalCategory = categoryByLower.get(data.category.trim().toLowerCase())
    if (!canonicalCategory) {
      throw HttpError.badRequest(
        `${rowLabel}: Unknown category "${data.category.trim()}". Create the category first or fix the spelling.`
      )
    }

    const canonicalPrimary = shadeByLower.get(data.colour.trim().toLowerCase())
    if (!canonicalPrimary) {
      throw HttpError.badRequest(
        `${rowLabel}: Unknown primary colour "${data.colour.trim()}". Add it in Fabric shades first.`
      )
    }

    const dedupedSwatches = new Map<string, { name: string; hex: string }>()
    for (const sw of data.swatches) {
      const matched = shadeByLower.get(sw.name.trim().toLowerCase())
      if (!matched) {
        throw HttpError.badRequest(
          `${rowLabel}: Unknown fabric shade "${sw.name.trim()}". Add it in Fabric shades first.`
        )
      }
      dedupedSwatches.set(matched.name, matched)
    }
    if (!dedupedSwatches.has(canonicalPrimary.name)) {
      dedupedSwatches.set(canonicalPrimary.name, canonicalPrimary)
    }

    const images = normalizeImages(data.image, data.images)
    if (images.length === 0) {
      throw HttpError.badRequest(`${rowLabel}: At least one product image URL is required`)
    }
    const invalidImage = images.find((url) => !isValidImportImageUrl(url))
    if (invalidImage) {
      throw HttpError.badRequest(`${rowLabel}: Invalid image URL "${invalidImage}"`)
    }

    let sizes: ProductSize[]
    try {
      sizes = normalizeSizes(data.sizes)
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Invalid sizes'
      throw HttpError.badRequest(`${rowLabel}: ${msg}`)
    }

    const highlights = (data.highlights ?? []).map((h) => h.trim()).filter(Boolean)

    preparedDocs.push({
      slug,
      name: data.name.trim(),
      category: canonicalCategory,
      colour: canonicalPrimary.name,
      price: data.price,
      mrp: data.mrp,
      image: images[0],
      images,
      swatches: [...dedupedSwatches.values()],
      sizes,
      rating: data.rating ?? 4.8,
      reviews: data.reviews ?? 0,
      ...(data.label?.trim() ? { label: data.label.trim() } : {}),
      description: data.description?.trim() ?? '',
      highlights: highlights.length > 0 ? highlights : ['Combed cotton construction'],
      fabric: data.fabric?.trim() || '100% combed cotton.',
      fit: data.fit ?? 'Classic',
      active: data.active ?? true,
      createdAt: now,
      updatedAt: now,
    })
  }

  if (explicitConflicts.size > 0) {
    throw HttpError.conflict(`Already exists in catalog (slug conflict): ${[...explicitConflicts].join(', ')}`)
  }

  const result = await col.insertMany(preparedDocs, { ordered: true })
  return preparedDocs.map((doc, idx) => toProduct({ ...doc, _id: result.insertedIds[idx] }))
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

  const nextSizes = data.sizes !== undefined ? normalizeSizes(data.sizes) : undefined

  const updateFields: Partial<ProductDocument> = {
    ...(data.name !== undefined ? { name: data.name.trim() } : {}),
    ...(data.slug !== undefined ? { slug: nextSlug } : {}),
    ...(data.category !== undefined ? { category: data.category.trim() } : {}),
    ...(data.colour !== undefined ? { colour: data.colour.trim() } : {}),
    ...(data.price !== undefined ? { price: data.price } : {}),
    ...(data.mrp !== undefined ? { mrp: data.mrp } : {}),
    ...(data.images !== undefined || data.image !== undefined ? { image: nextImages[0], images: nextImages } : {}),
    ...(data.swatches !== undefined ? { swatches: data.swatches } : {}),
    ...(nextSizes !== undefined ? { sizes: nextSizes } : {}),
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
