import { HttpError } from 'exisjs/error'
import { getCollection } from '../../database/db'
import type { StoreSettings } from '../../models/Settings'
import type { UpdateSettingsDto } from './schema'

type SettingsDocument = StoreSettings & {
  key: 'store'
}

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
  updatedAt: new Date(),
}

const settingsCol = () => getCollection<SettingsDocument>('settings')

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
    updatedAt: doc.updatedAt ?? new Date(),
  }
}

export async function getSettings(): Promise<StoreSettings> {
  const doc = await settingsCol().findOne({ key: 'store' })
  return doc ? toPublicSettings(doc) : DEFAULT_SETTINGS
}

export async function updateSettings(dto: UpdateSettingsDto): Promise<StoreSettings> {
  let cleanWhatsApp: string | undefined
  if (dto.whatsappNumber !== undefined) {
    cleanWhatsApp = dto.whatsappNumber.replace(/\D/g, '')
    if (cleanWhatsApp.length < 10 || cleanWhatsApp.length > 15) {
      throw HttpError.badRequest('WhatsApp number must contain 10 to 15 digits with country code')
    }
  }

  const current = await getSettings()
  const next: StoreSettings = {
    brandName: dto.brandName?.trim() || current.brandName,
    tagline: dto.tagline?.trim() || current.tagline,
    whatsappNumber: cleanWhatsApp ?? current.whatsappNumber,
    supportEmail: dto.supportEmail?.trim().toLowerCase() || current.supportEmail,
    supportHours: dto.supportHours?.trim() || current.supportHours,
    location: dto.location?.trim() || current.location,
    instagramHandle: dto.instagramHandle?.trim() || current.instagramHandle,
    freeShippingAt: dto.freeShippingAt ?? current.freeShippingAt,
    shippingFee: dto.shippingFee ?? current.shippingFee,
    codEnabled: dto.codEnabled ?? current.codEnabled,
    upiOnWhatsAppEnabled: dto.upiOnWhatsAppEnabled ?? current.upiOnWhatsAppEnabled,
    exchangeWindowDays: dto.exchangeWindowDays ?? current.exchangeWindowDays,
    taxInclusive: dto.taxInclusive ?? current.taxInclusive,
    updatedAt: new Date(),
  }

  const updated = await settingsCol().findOneAndUpdate(
    { key: 'store' },
    { $set: { key: 'store', ...next } },
    { upsert: true, returnDocument: 'after' }
  )

  return updated ? toPublicSettings(updated) : next
}
