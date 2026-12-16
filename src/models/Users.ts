import type { ObjectId } from 'mongodb'
import type { UserRole } from '../common/auth/user'

export type AddressLabel = 'Home' | 'Work' | 'Other'

export interface SavedAddress {
  id: string
  label: AddressLabel
  recipient: string
  phone: string
  line1: string
  landmark: string
  city: string
  state: string
  pincode: string
  isDefault: boolean
}

export interface PublicUser {
  id: string
  name: string
  email: string
  phone?: string
  whatsappUpdates: boolean
  addresses: SavedAddress[]
  role: UserRole
  createdAt: Date
  updatedAt: Date
  lastLoginAt?: Date
}

export interface UserDocument {
  _id?: ObjectId
  name: string
  email: string
  phone?: string
  whatsappUpdates?: boolean
  addresses?: SavedAddress[]
  passwordHash: string
  role: UserRole
  createdAt: Date
  updatedAt: Date
  lastLoginAt?: Date
}

export function toPublicUser(doc: UserDocument & { _id: ObjectId }): PublicUser {
  return {
    id: doc._id.toHexString(),
    name: doc.name,
    email: doc.email,
    ...(doc.phone ? { phone: doc.phone } : {}),
    whatsappUpdates: doc.whatsappUpdates ?? true,
    addresses: doc.addresses ?? [],
    role: doc.role,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
    ...(doc.lastLoginAt ? { lastLoginAt: doc.lastLoginAt } : {}),
  }
}
