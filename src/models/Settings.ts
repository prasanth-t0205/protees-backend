export interface HeroSlideSetting {
  word: string
  title: string
  text: string
  productSlug: string
  cutout: string
}

export interface WhatsAppTemplates {
  orderCheckout: string
  returnRequest: string
  exchangeInquiry: string
  orderInquiry: string
  supportInquiry: string
  adminOrderReply: string
}

export interface StoreSettings {
  brandName: string
  tagline: string
  whatsappNumber: string
  supportEmail: string
  supportHours: string
  location: string
  instagramHandle: string
  freeShippingAt: number
  shippingFee: number
  codEnabled: boolean
  upiOnWhatsAppEnabled: boolean
  exchangeWindowDays: number
  taxInclusive: boolean
  productOfTheWeekSlug?: string
  heroEyebrow: string
  heroSlides: HeroSlideSetting[]
  whatsappTemplates: WhatsAppTemplates
  updatedAt: Date
}
