import { tex } from 'exisjs/validator'
import type { ResolveSchema } from 'exisjs/validator'

export const UpdateSettingsSchema = tex.object({
  brandName: tex.string({ min: 1, max: 100, optional: true }),
  tagline: tex.string({ min: 1, max: 240, optional: true }),
  whatsappNumber: tex.string({ min: 10, max: 20, optional: true }),
  supportEmail: tex.email({ optional: true }),
  supportHours: tex.string({ min: 1, max: 80, optional: true }),
  location: tex.string({ min: 1, max: 120, optional: true }),
  instagramHandle: tex.string({ min: 1, max: 80, optional: true }),
  freeShippingAt: tex.number({ min: 0, max: 50000, optional: true }),
  shippingFee: tex.number({ min: 0, max: 5000, optional: true }),
  codEnabled: tex.boolean({ optional: true }),
  upiOnWhatsAppEnabled: tex.boolean({ optional: true }),
  exchangeWindowDays: tex.number({ min: 0, max: 60, int: true, optional: true }),
  taxInclusive: tex.boolean({ optional: true }),
})

export type UpdateSettingsDto = ResolveSchema<typeof UpdateSettingsSchema>
