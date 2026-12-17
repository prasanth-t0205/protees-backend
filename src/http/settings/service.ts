import { HttpError } from 'exisjs/error'
import { deleteUnreferencedMediaUploads } from '../../common/utils/media-cleanup'
import { getCollection } from '../../database/db'
import type { Products } from '../../models/Products'
import type { HeroSlideSetting, StoreSettings, WhatsAppTemplates } from '../../models/Settings'
import { DEFAULT_WHATSAPP_TEMPLATES } from '../orders/whatsapp'
import type { UpdateSettingsDto } from './schema'

type SettingsDocument = StoreSettings & {
  key: 'store'
}

const DEFAULT_HERO_SLIDES: HeroSlideSetting[] = [
  {
    word: 'Oversized',
    title: 'The Heavyweight',
    text: '240 GSM drop-shoulder cotton with a structured drape that holds its shape.',
    productSlug: 'heavyweight-oversized-tee',
    cutout: '/placeholder/onyx.webp',
  },
  {
    word: 'Acid Wash',
    title: 'One of One',
    text: 'Hand bio-washed so every piece carries its own pattern. No two alike.',
    productSlug: 'acid-wash-oversized-tee',
    cutout: '/placeholder/acid.webp',
  },
  {
    word: 'Essential',
    title: 'The Everyday Crew',
    text: 'A clean classic fit in combed cotton — the tee you reach for first.',
    productSlug: 'classic-crew-tee',
    cutout: '/placeholder/sand.webp',
  },
  {
    word: 'Fleece',
    title: 'The Pullover',
    text: '380 GSM brushed fleece, soft inside and built for cooler evenings.',
    productSlug: 'signature-fleece-hoodie',
    cutout: '/placeholder/olive.webp',
  },
]

const DEFAULT_SETTINGS: StoreSettings = {
  brandName: 'Protees Premium Polo',
  tagline: 'Premium polos and heavyweight essentials, made properly and priced honestly.',
  whatsappNumber: '919080899255',
  supportEmail: 'care@protees.in',
  supportHours: 'Mon–Sat, 10–7 IST',
  location: 'Chennai, Tamil Nadu, India',
  instagramHandle: '@proteespremiumpolo',
  freeShippingAt: 999,
  shippingFee: 79,
  codEnabled: true,
  upiOnWhatsAppEnabled: true,
  exchangeWindowDays: 7,
  taxInclusive: true,
  heroEyebrow: 'Season ’26 Collection',
  heroSlides: DEFAULT_HERO_SLIDES,
  whatsappTemplates: DEFAULT_WHATSAPP_TEMPLATES,
  updatedAt: new Date(),
}

const settingsCol = () => getCollection<SettingsDocument>('settings')
const productsCol = () => getCollection<Products>('products')

function normalizeTemplates(raw?: Partial<WhatsAppTemplates>): WhatsAppTemplates {
  return {
    orderCheckout: raw?.orderCheckout?.trim() ? raw.orderCheckout : DEFAULT_WHATSAPP_TEMPLATES.orderCheckout,
    returnRequest: raw?.returnRequest?.trim() ? raw.returnRequest : DEFAULT_WHATSAPP_TEMPLATES.returnRequest,
    exchangeInquiry: raw?.exchangeInquiry?.trim() ? raw.exchangeInquiry : DEFAULT_WHATSAPP_TEMPLATES.exchangeInquiry,
    orderInquiry: raw?.orderInquiry?.trim() ? raw.orderInquiry : DEFAULT_WHATSAPP_TEMPLATES.orderInquiry,
    supportInquiry: raw?.supportInquiry?.trim() ? raw.supportInquiry : DEFAULT_WHATSAPP_TEMPLATES.supportInquiry,
    adminOrderReply: raw?.adminOrderReply?.trim() ? raw.adminOrderReply : DEFAULT_WHATSAPP_TEMPLATES.adminOrderReply,
  }
}

function toPublicSettings(doc: Partial<SettingsDocument>): StoreSettings {
  return {
    brandName: doc.brandName ?? DEFAULT_SETTINGS.brandName,
    tagline: doc.tagline ?? DEFAULT_SETTINGS.tagline,
    whatsappNumber: doc.whatsappNumber ?? DEFAULT_SETTINGS.whatsappNumber,
    supportEmail: doc.supportEmail ?? DEFAULT_SETTINGS.supportEmail,
    supportHours: doc.supportHours ?? DEFAULT_SETTINGS.supportHours,
    location: doc.location ?? DEFAULT_SETTINGS.location,
    instagramHandle: doc.instagramHandle ?? DEFAULT_SETTINGS.instagramHandle,
    freeShippingAt: doc.freeShippingAt ?? DEFAULT_SETTINGS.freeShippingAt,
    shippingFee: doc.shippingFee ?? DEFAULT_SETTINGS.shippingFee,
    codEnabled: doc.codEnabled ?? DEFAULT_SETTINGS.codEnabled,
    upiOnWhatsAppEnabled: doc.upiOnWhatsAppEnabled ?? DEFAULT_SETTINGS.upiOnWhatsAppEnabled,
    exchangeWindowDays: doc.exchangeWindowDays ?? DEFAULT_SETTINGS.exchangeWindowDays,
    taxInclusive: doc.taxInclusive ?? DEFAULT_SETTINGS.taxInclusive,
    ...(doc.productOfTheWeekSlug ? { productOfTheWeekSlug: doc.productOfTheWeekSlug } : {}),
    heroEyebrow: doc.heroEyebrow ?? DEFAULT_SETTINGS.heroEyebrow,
    heroSlides: doc.heroSlides?.length ? doc.heroSlides : DEFAULT_HERO_SLIDES,
    whatsappTemplates: normalizeTemplates(doc.whatsappTemplates),
    updatedAt: doc.updatedAt ?? new Date(),
  }
}

export async function getSettings(): Promise<StoreSettings> {
  const doc = await settingsCol().findOne({ key: 'store' })
  return doc ? toPublicSettings(doc) : DEFAULT_SETTINGS
}

export async function updateSettings(dto: UpdateSettingsDto): Promise<StoreSettings> {
  const setFields: Record<string, unknown> = {
    key: 'store',
    updatedAt: new Date(),
  }
  const unsetFields: Record<string, 1> = {}

  if (dto.brandName !== undefined && dto.brandName.trim()) {
    setFields.brandName = dto.brandName.trim()
  }
  if (dto.tagline !== undefined && dto.tagline.trim()) {
    setFields.tagline = dto.tagline.trim()
  }
  if (dto.whatsappNumber !== undefined) {
    const cleanWhatsApp = dto.whatsappNumber.replace(/\D/g, '')
    if (cleanWhatsApp.length < 10 || cleanWhatsApp.length > 15) {
      throw HttpError.badRequest('WhatsApp number must contain 10 to 15 digits with country code')
    }
    setFields.whatsappNumber = cleanWhatsApp
  }
  if (dto.supportEmail !== undefined && dto.supportEmail.trim()) {
    setFields.supportEmail = dto.supportEmail.trim().toLowerCase()
  }
  if (dto.supportHours !== undefined && dto.supportHours.trim()) {
    setFields.supportHours = dto.supportHours.trim()
  }
  if (dto.location !== undefined && dto.location.trim()) {
    setFields.location = dto.location.trim()
  }
  if (dto.instagramHandle !== undefined && dto.instagramHandle.trim()) {
    setFields.instagramHandle = dto.instagramHandle.trim()
  }
  if (dto.freeShippingAt !== undefined) setFields.freeShippingAt = dto.freeShippingAt
  if (dto.shippingFee !== undefined) setFields.shippingFee = dto.shippingFee
  if (dto.codEnabled !== undefined) setFields.codEnabled = dto.codEnabled
  if (dto.upiOnWhatsAppEnabled !== undefined) setFields.upiOnWhatsAppEnabled = dto.upiOnWhatsAppEnabled
  if (dto.exchangeWindowDays !== undefined) setFields.exchangeWindowDays = dto.exchangeWindowDays
  if (dto.taxInclusive !== undefined) setFields.taxInclusive = dto.taxInclusive

  if (dto.productOfTheWeekSlug !== undefined) {
    const requestedSlug = dto.productOfTheWeekSlug.trim()
    if (!requestedSlug) {
      unsetFields.productOfTheWeekSlug = 1
    } else {
      const product = await productsCol().findOne({ slug: requestedSlug })
      if (!product) {
        throw HttpError.badRequest('Selected product of the week was not found')
      }
      if (!product.active) {
        throw HttpError.badRequest('Product of the week must be active on the storefront')
      }
      setFields.productOfTheWeekSlug = product.slug
    }
  }

  if (dto.heroEyebrow !== undefined && dto.heroEyebrow.trim()) {
    setFields.heroEyebrow = dto.heroEyebrow.trim()
  }

  let prevCutouts: string[] = []
  let nextHeroSlides: HeroSlideSetting[] | undefined
  if (dto.heroSlides !== undefined) {
    const existingDoc = await settingsCol().findOne({ key: 'store' }, { projection: { heroSlides: 1 } })
    prevCutouts = (existingDoc?.heroSlides ?? []).map((s) => s.cutout).filter(Boolean)

    const uniqueSlugs = [...new Set(dto.heroSlides.map((s) => s.productSlug.trim()))]
    const matchedProducts = await productsCol()
      .find({ slug: { $in: uniqueSlugs } }, { projection: { slug: 1, active: 1 } })
      .toArray()
    const productBySlug = new Map(matchedProducts.map((p) => [p.slug, p]))

    nextHeroSlides = dto.heroSlides.map((slide, idx) => {
      const word = slide.word.trim()
      const title = slide.title.trim()
      const text = slide.text.trim()
      const productSlug = slide.productSlug.trim()
      const cutout = slide.cutout.trim()
      if (!word || !title || !text || !productSlug) {
        throw HttpError.badRequest(`Hero slide ${idx + 1} is missing required fields`)
      }
      const linked = productBySlug.get(productSlug)
      if (!linked) {
        throw HttpError.badRequest(`Hero slide ${idx + 1} references an unknown product`)
      }
      if (!linked.active) {
        throw HttpError.badRequest(`Hero slide ${idx + 1} product must be active on the storefront`)
      }
      return { word, title, text, productSlug: linked.slug, cutout }
    })
    setFields.heroSlides = nextHeroSlides
  }

  if (dto.whatsappTemplates !== undefined) {
    const existingDoc = await settingsCol().findOne(
      { key: 'store' },
      { projection: { whatsappTemplates: 1 } }
    )
    const mergedTemplates = normalizeTemplates(existingDoc?.whatsappTemplates)
    const keys: Array<keyof WhatsAppTemplates> = [
      'orderCheckout',
      'returnRequest',
      'exchangeInquiry',
      'orderInquiry',
      'supportInquiry',
      'adminOrderReply',
    ]
    for (const key of keys) {
      const value = dto.whatsappTemplates[key]
      if (value !== undefined) {
        if (!value.trim()) {
          throw HttpError.badRequest(`WhatsApp template "${key}" cannot be empty`)
        }
        mergedTemplates[key] =
          key === 'adminOrderReply'
            ? value.replace(/\r\n/g, '\n')
            : value.replace(/\r\n/g, '\n').trim()
      }
    }
    setFields.whatsappTemplates = mergedTemplates
  }

  const setOnInsertFields: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    if (key !== 'updatedAt' && !(key in setFields) && !(key in unsetFields)) {
      setOnInsertFields[key] = value
    }
  }

  const updateDoc: Record<string, unknown> = { $set: setFields }
  if (Object.keys(setOnInsertFields).length > 0) {
    updateDoc.$setOnInsert = setOnInsertFields
  }
  if (Object.keys(unsetFields).length > 0) {
    updateDoc.$unset = unsetFields
  }

  const updated = await settingsCol().findOneAndUpdate(
    { key: 'store' },
    updateDoc,
    { upsert: true, returnDocument: 'after' }
  )

  if (nextHeroSlides !== undefined) {
    const nextCutoutSet = new Set(nextHeroSlides.map((s) => s.cutout).filter(Boolean))
    const removedCutouts = prevCutouts.filter((url) => !nextCutoutSet.has(url))
    if (removedCutouts.length > 0) {
      await deleteUnreferencedMediaUploads(removedCutouts)
    }
  }

  return updated ? toPublicSettings(updated) : DEFAULT_SETTINGS
}
