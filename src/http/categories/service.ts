import type { ObjectId } from 'mongodb'
import { HttpError } from 'exisjs/error'
import { getCollection } from '../../database/db'
import { deleteUnreferencedMediaUploads } from '../../common/utils/media-cleanup'
import { escapeRegex, slugify, stripDocumentId } from '../../common/utils/strings'
import type { Category } from '../../models/Categories'
import type { CreateCategoryDto, UpdateCategoryDto } from './schema'

type CategoryDocument = {
  _id?: ObjectId
  handle: string
  title: string
  note: string
  image?: string
  createdAt: Date
  updatedAt?: Date
}

const categoriesCol = () => getCollection<CategoryDocument>('categories')
const productsCol = () => getCollection('products')

async function findByTitleCaseInsensitive(title: string, excludeId?: ObjectId) {
  return categoriesCol().findOne({
    title: new RegExp(`^${escapeRegex(title)}$`, 'i'),
    ...(excludeId ? { _id: { $ne: excludeId } } : {}),
  })
}

export async function getCategories(): Promise<Category[]> {
  const docs = await categoriesCol().find().sort({ createdAt: 1 }).toArray()
  return docs.map((doc) => stripDocumentId(doc))
}

export async function getCategoryByHandle(handle: string): Promise<Category> {
  const cleanHandle = slugify(handle)
  const doc = await categoriesCol().findOne({ handle: cleanHandle })
  if (!doc) throw HttpError.notFound('Category')
  return stripDocumentId(doc)
}

export async function createCategory(dto: CreateCategoryDto): Promise<Category> {
  const title = dto.title.trim()
  const handle = slugify(dto.handle || title)
  if (!handle) {
    throw HttpError.badRequest('A valid category name or handle is required')
  }

  const col = categoriesCol()
  const [byHandle, byTitle] = await Promise.all([
    col.findOne({ handle }),
    findByTitleCaseInsensitive(title),
  ])
  if (byHandle || byTitle) {
    throw HttpError.conflict(`Category "${title}" already exists`)
  }

  const cleanImage = dto.image?.trim() || undefined
  const now = new Date()
  const doc: CategoryDocument = {
    handle,
    title,
    note: dto.note?.trim() || 'Custom collection',
    ...(cleanImage ? { image: cleanImage } : {}),
    createdAt: now,
    updatedAt: now,
  }

  const res = await col.insertOne(doc)
  return stripDocumentId({ ...doc, _id: res.insertedId })
}

export async function updateCategory(handle: string, dto: UpdateCategoryDto): Promise<Category> {
  const cleanHandle = slugify(handle)
  const col = categoriesCol()
  const current = await col.findOne({ handle: cleanHandle })
  if (!current) throw HttpError.notFound('Category')

  const nextTitle = dto.title?.trim() || current.title
  if (nextTitle.toLowerCase() !== current.title.toLowerCase()) {
    const conflict = await findByTitleCaseInsensitive(nextTitle, current._id)
    if (conflict) {
      throw HttpError.conflict(`Category "${nextTitle}" already exists`)
    }
  }

  const nextNote = dto.note !== undefined ? dto.note.trim() || 'Custom collection' : current.note
  const now = new Date()
  const $set: Partial<CategoryDocument> = {
    title: nextTitle,
    note: nextNote,
    updatedAt: now,
  }
  const $unset: Record<string, ''> = {}

  if (dto.image !== undefined) {
    const cleanImage = dto.image.trim()
    if (cleanImage) {
      $set.image = cleanImage
    } else {
      $unset.image = ''
    }
  }

  const updateOp: Record<string, unknown> = { $set }
  if (Object.keys($unset).length > 0) updateOp.$unset = $unset

  const updated = await col.findOneAndUpdate(
    { _id: current._id },
    updateOp,
    { returnDocument: 'after' }
  )
  if (!updated) throw HttpError.notFound('Category')

  if (nextTitle !== current.title) {
    await productsCol().updateMany(
      { category: current.title },
      { $set: { category: nextTitle, updatedAt: now } }
    )
  }

  if (current.image && dto.image !== undefined && current.image !== dto.image.trim()) {
    await deleteUnreferencedMediaUploads([current.image], { categoryId: current._id })
  }

  return stripDocumentId(updated)
}

export async function deleteCategory(handle: string): Promise<boolean> {
  const cleanHandle = slugify(handle)
  const col = categoriesCol()
  const current = await col.findOne({ handle: cleanHandle })
  if (!current) throw HttpError.notFound('Category')

  const assignedCount = await productsCol().countDocuments({ category: current.title })
  if (assignedCount > 0) {
    throw HttpError.conflict(
      `Cannot delete "${current.title}" while ${assignedCount} product${assignedCount === 1 ? ' is' : 's are'} assigned to it`
    )
  }

  await col.deleteOne({ _id: current._id })
  if (current.image) {
    await deleteUnreferencedMediaUploads([current.image])
  }
  return true
}
