import { randomUUID } from 'node:crypto'
import { ObjectId } from 'mongodb'
import { HttpError } from 'exisjs/error'

import { getCollection } from '../../database/db'
import { isValidPhoneNumber } from '../../common/utils/phone'
import {
  toPublicUser,
  type PublicUser,
  type SavedAddress,
  type UserDocument,
} from '../../models/Users'
import type { CreateAddressDto, UpdateAddressDto, UpdateProfileDto } from './schema'

const MAX_SAVED_ADDRESSES = 10

const usersCol = () => getCollection<UserDocument>('users')

function toObjectId(userId: string): ObjectId {
  if (!ObjectId.isValid(userId)) {
    throw HttpError.unauthorized('Invalid session user')
  }
  return new ObjectId(userId)
}

async function findUserOrThrow(userId: string): Promise<UserDocument & { _id: ObjectId }> {
  const user = await usersCol().findOne({ _id: toObjectId(userId) })
  if (!user || !user._id) {
    throw HttpError.notFound('User profile not found')
  }
  return user as UserDocument & { _id: ObjectId }
}

/** Ensures at most one default address when promoting an entry, or falls back to the first entry. */
function normalizeDefaults(addresses: SavedAddress[], promotedId?: string): SavedAddress[] {
  if (addresses.length === 0) return []
  const targetId = promotedId ?? addresses.find((a) => a.isDefault)?.id ?? addresses[0].id
  return addresses.map((addr) => ({ ...addr, isDefault: addr.id === targetId }))
}

export async function getProfile(userId: string): Promise<PublicUser> {
  const user = await findUserOrThrow(userId)
  return toPublicUser(user)
}

export async function updateProfile(userId: string, dto: UpdateProfileDto): Promise<PublicUser> {
  const $set: Partial<UserDocument> = { updatedAt: new Date() }
  const $unset: Record<string, ''> = {}

  if (dto.name !== undefined) {
    const trimmed = dto.name.trim()
    if (!trimmed) throw HttpError.badRequest('Name cannot be empty')
    $set.name = trimmed
  }

  if (dto.phone !== undefined) {
    const trimmed = dto.phone.trim()
    if (!trimmed) {
      $unset.phone = ''
    } else {
      if (!isValidPhoneNumber(trimmed)) {
        throw HttpError.badRequest('Phone number must contain 10 to 15 digits')
      }
      $set.phone = trimmed
    }
  }

  if (dto.whatsappUpdates !== undefined) {
    $set.whatsappUpdates = dto.whatsappUpdates
  }

  const updateOp: Record<string, unknown> = { $set }
  if (Object.keys($unset).length > 0) updateOp.$unset = $unset

  const updated = await usersCol().findOneAndUpdate(
    { _id: toObjectId(userId) },
    updateOp,
    { returnDocument: 'after' }
  )

  if (!updated || !updated._id) {
    throw HttpError.notFound('User profile not found')
  }
  return toPublicUser(updated as UserDocument & { _id: ObjectId })
}

export async function addAddress(userId: string, dto: CreateAddressDto): Promise<PublicUser> {
  if (!isValidPhoneNumber(dto.phone)) {
    throw HttpError.badRequest('Delivery phone must contain 10 to 15 digits')
  }

  const user = await findUserOrThrow(userId)
  const existing = user.addresses ?? []
  if (existing.length >= MAX_SAVED_ADDRESSES) {
    throw HttpError.badRequest(`You can save up to ${MAX_SAVED_ADDRESSES} delivery addresses`)
  }

  const shouldBeDefault = dto.isDefault || existing.length === 0
  const nextAddress: SavedAddress = {
    id: randomUUID(),
    label: dto.label,
    recipient: dto.recipient.trim(),
    phone: dto.phone.trim(),
    line1: dto.line1.trim(),
    landmark: dto.landmark.trim(),
    city: dto.city.trim(),
    state: dto.state.trim(),
    pincode: dto.pincode.trim(),
    isDefault: shouldBeDefault,
  }

  const nextAddresses = normalizeDefaults(
    [...existing, nextAddress],
    shouldBeDefault ? nextAddress.id : undefined
  )

  const updated = await usersCol().findOneAndUpdate(
    { _id: user._id },
    { $set: { addresses: nextAddresses, updatedAt: new Date() } },
    { returnDocument: 'after' }
  )
  return toPublicUser(updated as UserDocument & { _id: ObjectId })
}

export async function updateAddress(
  userId: string,
  addressId: string,
  dto: UpdateAddressDto
): Promise<PublicUser> {
  if (dto.phone !== undefined && !isValidPhoneNumber(dto.phone)) {
    throw HttpError.badRequest('Delivery phone must contain 10 to 15 digits')
  }

  const user = await findUserOrThrow(userId)
  const existing = user.addresses ?? []
  const index = existing.findIndex((a) => a.id === addressId)
  if (index === -1) {
    throw HttpError.notFound(`Address '${addressId}' not found`)
  }

  const current = existing[index]
  const patched: SavedAddress = {
    ...current,
    ...(dto.label !== undefined ? { label: dto.label } : {}),
    ...(dto.recipient !== undefined ? { recipient: dto.recipient.trim() } : {}),
    ...(dto.phone !== undefined ? { phone: dto.phone.trim() } : {}),
    ...(dto.line1 !== undefined ? { line1: dto.line1.trim() } : {}),
    ...(dto.landmark !== undefined ? { landmark: dto.landmark.trim() } : {}),
    ...(dto.city !== undefined ? { city: dto.city.trim() } : {}),
    ...(dto.state !== undefined ? { state: dto.state.trim() } : {}),
    ...(dto.pincode !== undefined ? { pincode: dto.pincode.trim() } : {}),
    ...(dto.isDefault !== undefined ? { isDefault: dto.isDefault } : {}),
  }

  const updatedList = existing.map((addr, idx) => (idx === index ? patched : addr))
  const nextAddresses = normalizeDefaults(
    updatedList,
    dto.isDefault === true ? addressId : undefined
  )

  const updated = await usersCol().findOneAndUpdate(
    { _id: user._id },
    { $set: { addresses: nextAddresses, updatedAt: new Date() } },
    { returnDocument: 'after' }
  )
  return toPublicUser(updated as UserDocument & { _id: ObjectId })
}

export async function removeAddress(userId: string, addressId: string): Promise<PublicUser> {
  const user = await findUserOrThrow(userId)
  const existing = user.addresses ?? []
  if (!existing.some((a) => a.id === addressId)) {
    throw HttpError.notFound(`Address '${addressId}' not found`)
  }

  const remaining = normalizeDefaults(existing.filter((a) => a.id !== addressId))
  const updated = await usersCol().findOneAndUpdate(
    { _id: user._id },
    { $set: { addresses: remaining, updatedAt: new Date() } },
    { returnDocument: 'after' }
  )
  return toPublicUser(updated as UserDocument & { _id: ObjectId })
}
