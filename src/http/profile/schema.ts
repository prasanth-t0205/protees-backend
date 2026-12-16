import { tex } from 'exisjs/validator'
import type { ResolveSchema } from 'exisjs/validator'

export const AddressLabelEnum = ['Home', 'Work', 'Other'] as const

export const UpdateProfileSchema = tex.object({
  name: tex.string({ min: 1, max: 80, optional: true }),
  phone: tex.string({ max: 20, optional: true }),
  whatsappUpdates: tex.boolean({ optional: true }),
})

export const AddressParamsSchema = tex.object({
  id: tex.string({ min: 1, max: 64 }),
})

export const CreateAddressSchema = tex.object({
  label: tex.enum(AddressLabelEnum, { default: 'Home' }),
  recipient: tex.string({ min: 1, max: 80 }),
  phone: tex.string({ min: 10, max: 20 }),
  line1: tex.string({ min: 3, max: 200 }),
  landmark: tex.string({ max: 120, default: '' }),
  city: tex.string({ min: 2, max: 80 }),
  state: tex.string({ min: 2, max: 80 }),
  pincode: tex.string({ pattern: /^\d{6}$/ }),
  isDefault: tex.boolean({ default: false }),
})

export const UpdateAddressSchema = tex.object({
  label: tex.enum(AddressLabelEnum, { optional: true }),
  recipient: tex.string({ min: 1, max: 80, optional: true }),
  phone: tex.string({ min: 10, max: 20, optional: true }),
  line1: tex.string({ min: 3, max: 200, optional: true }),
  landmark: tex.string({ max: 120, optional: true }),
  city: tex.string({ min: 2, max: 80, optional: true }),
  state: tex.string({ min: 2, max: 80, optional: true }),
  pincode: tex.string({ pattern: /^\d{6}$/, optional: true }),
  isDefault: tex.boolean({ optional: true }),
})

export type UpdateProfileDto = ResolveSchema<typeof UpdateProfileSchema>
export type CreateAddressDto = ResolveSchema<typeof CreateAddressSchema>
export type UpdateAddressDto = ResolveSchema<typeof UpdateAddressSchema>
