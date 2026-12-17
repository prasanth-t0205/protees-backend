import { tex } from 'exisjs/validator'
import type { ResolveSchema } from 'exisjs/validator'

export const HeroSlideSchema = tex.object({
  word: tex.string({ min: 1, max: 40 }),
  title: tex.string({ min: 1, max: 80 }),
  text: tex.string({ min: 1, max: 240 }),
  productSlug: tex.string({ min: 1, max: 140 }),
  cutout: tex.string({ max: 500 }),
})

export const WhatsAppTemplatesSchema = tex.object(
  {
    orderCheckout: tex.string({ min: 1, max: 2000, optional: true }),
    returnRequest: tex.string({ min: 1, max: 2000, optional: true }),
    exchangeInquiry: tex.string({ min: 1, max: 1500, optional: true }),
    orderInquiry: tex.string({ min: 1, max: 1500, optional: true }),
    supportInquiry: tex.string({ min: 1, max: 1500, optional: true }),
    adminOrderReply: tex.string({ min: 1, max: 1500, optional: true }),
  },
  { optional: true }
)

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
  productOfTheWeekSlug: tex.string({ max: 140, optional: true }),
  heroEyebrow: tex.string({ min: 1, max: 80, optional: true }),
  heroSlides: tex.array(HeroSlideSchema, { min: 1, max: 6, optional: true }),
  whatsappTemplates: WhatsAppTemplatesSchema,
})

export type UpdateSettingsDto = ResolveSchema<typeof UpdateSettingsSchema>
