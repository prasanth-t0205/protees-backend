import type { ObjectId } from 'mongodb'
import { HttpError } from 'exisjs/error'
import { getCollection } from '../../database/db'
import { escapeRegex, normalizeHex, stripDocumentId } from '../../common/utils/strings'
import type { FabricShade } from '../../models/Shades'
import type { CreateShadeDto } from './schema'

type ShadeDocument = {
  _id?: ObjectId
  name: string
  hex: string
  createdAt: Date
  updatedAt?: Date
}

type ProductSwatchRef = {
  _id: ObjectId
  colour: string
  swatches: Array<{ name: string; hex: string }>
}

const shadesCol = () => getCollection<ShadeDocument>('shades')
const productsCol = () => getCollection<ProductSwatchRef>('products')

export async function getShades(): Promise<FabricShade[]> {
  const docs = await shadesCol().find().sort({ createdAt: 1 }).toArray()
  return docs.map((doc) => stripDocumentId(doc))
}

export async function createShade(dto: CreateShadeDto): Promise<FabricShade> {
  const name = dto.name.trim()
  const hex = normalizeHex(dto.hex)
  const col = shadesCol()

  const conflict = await col.findOne({ name: new RegExp(`^${escapeRegex(name)}$`, 'i') })
  if (conflict) {
    throw HttpError.conflict(`Shade "${name}" already exists`)
  }

  const now = new Date()
  const doc: ShadeDocument = {
    name,
    hex,
    createdAt: now,
    updatedAt: now,
  }

  const res = await col.insertOne(doc)
  return stripDocumentId({ ...doc, _id: res.insertedId })
}

export async function deleteShade(rawName: string): Promise<boolean> {
  const cleanName = rawName.trim()
  const col = shadesCol()

  const total = await col.countDocuments()
  if (total <= 1) {
    throw HttpError.badRequest('At least one fabric shade must remain in the palette')
  }

  const target = await col.findOne({ name: new RegExp(`^${escapeRegex(cleanName)}$`, 'i') })
  if (!target) throw HttpError.notFound('Shade')

  await col.deleteOne({ _id: target._id })

  const fallback = await col.find().sort({ createdAt: 1 }).limit(1).next()
  if (fallback) {
    const pCol = productsCol()
    const affected = await pCol
      .find({ $or: [{ colour: target.name }, { 'swatches.name': target.name }] })
      .toArray()

    const now = new Date()
    await Promise.all(
      affected.map((p) => {
        const filtered = p.swatches.filter((s) => s.name !== target.name)
        const nextSwatches = filtered.length > 0 ? filtered : [{ name: fallback.name, hex: fallback.hex }]
        const nextColour = p.colour === target.name ? nextSwatches[0].name : p.colour
        return pCol.updateOne(
          { _id: p._id },
          { $set: { swatches: nextSwatches, colour: nextColour, updatedAt: now } }
        )
      })
    )
  }

  return true
}
