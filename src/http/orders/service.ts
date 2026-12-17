import type { ObjectId } from 'mongodb'
import { getPaginationSkip, paginate } from 'exisjs'
import { HttpError } from 'exisjs/error'

import { getCollection } from '../../database/db'
import { isValidPhoneNumber, lastTenPhoneDigits } from '../../common/utils/phone'
import { getSettings } from '../settings/service'
import { buildWhatsAppOrderUrl, formatAddressSummary, generateOrderCode } from './whatsapp'
import type { Products } from '../../models/Products'
import {
  toGuestTrackedOrder,
  toPublicOrder,
  type GuestTrackedOrder,
  type OrderAddressSnapshot,
  type OrderDocument,
  type OrderItem,
  type PublicOrder,
} from '../../models/Orders'
import type { CreateOrderDto, CustomerOrdersQuery } from './schema'

const PENDING_CHAT_TTL_MS = 48 * 60 * 60 * 1000

type ProductDbDoc = Omit<Products, 'id'> & { _id: ObjectId }

const ordersCol = () => getCollection<OrderDocument>('orders')
const productsCol = () => getCollection<ProductDbDoc>('products')

function resolveCanonicalColour(product: ProductDbDoc, requestedColour: string): string {
  const normalized = requestedColour.trim().toLowerCase()
  if (!normalized) {
    throw HttpError.badRequest(`Colour is required for '${product.name}'`)
  }

  const swatches = product.swatches ?? []
  const matchedSwatch = swatches.find((s) => s.name.trim().toLowerCase() === normalized)
  if (matchedSwatch) return matchedSwatch.name

  if (product.colour.trim().toLowerCase() === normalized) {
    return product.colour.trim()
  }

  throw HttpError.badRequest(
    `Colour '${requestedColour}' is not available for '${product.name}'`
  )
}

function isDuplicateKeyError(err: unknown): boolean {
  return Boolean(
    err && typeof err === 'object' && 'code' in err && (err as { code?: number }).code === 11000
  )
}

export async function createWhatsAppOrder(
  dto: CreateOrderDto,
  options: { userId?: string; headerIdempotencyKey?: string } = {}
): Promise<PublicOrder> {
  if (!isValidPhoneNumber(dto.customer.phone)) {
    throw HttpError.badRequest('Customer phone must contain 10 to 15 digits')
  }
  if (!isValidPhoneNumber(dto.address.phone)) {
    throw HttpError.badRequest('Delivery phone must contain 10 to 15 digits')
  }

  const customerPhoneLastTen = lastTenPhoneDigits(dto.customer.phone)
  const rawKey = (options.headerIdempotencyKey ?? dto.idempotencyKey)?.trim()
  if (rawKey && (rawKey.length < 8 || rawKey.length > 120)) {
    throw HttpError.badRequest('Idempotency key must be between 8 and 120 characters')
  }

  // Scope idempotency keys by authenticated user or customer phone so keys never cross accounts.
  const scopedKey = rawKey ? `${options.userId ?? customerPhoneLastTen}:${rawKey}` : undefined

  if (scopedKey) {
    const existing = await ordersCol().findOne({ idempotencyKey: scopedKey })
    if (existing) {
      return toPublicOrder(existing)
    }
  }

  // Resolve and price every line item strictly from active MongoDB catalog records.
  const uniqueSlugs = [...new Set(dto.items.map((item) => item.slug.trim()))]
  const dbProducts = await productsCol()
    .find({ slug: { $in: uniqueSlugs }, active: true })
    .toArray()
  const productBySlug = new Map(dbProducts.map((p) => [p.slug, p]))

  const pricedItems: OrderItem[] = dto.items.map((item) => {
    const slug = item.slug.trim()
    const product = productBySlug.get(slug)
    if (!product) {
      throw HttpError.badRequest(`Product '${slug}' is unavailable or inactive`)
    }
    const colour = resolveCanonicalColour(product, item.colour)
    const price = product.price
    const lineTotal = price * item.qty
    return {
      slug: product.slug,
      productId: product._id.toHexString(),
      name: product.name,
      colour,
      size: item.size,
      qty: item.qty,
      price,
      lineTotal,
      image: product.image,
    }
  })

  const settings = await getSettings()
  const subtotal = pricedItems.reduce((sum, item) => sum + item.lineTotal, 0)
  const shipping = subtotal >= settings.freeShippingAt ? 0 : settings.shippingFee
  const total = subtotal + shipping
  const addressSummary = formatAddressSummary(dto.address)
  const addressSnapshot: OrderAddressSnapshot = {
    label: dto.address.label,
    recipient: dto.address.recipient.trim(),
    phone: dto.address.phone.trim(),
    line1: dto.address.line1.trim(),
    landmark: dto.address.landmark.trim(),
    city: dto.address.city.trim(),
    state: dto.address.state.trim(),
    pincode: dto.address.pincode.trim(),
    summary: addressSummary,
  }

  const customerName = dto.customer.name.trim()
  const customerPhone = dto.customer.phone.trim()
  const note = dto.note?.trim() || undefined
  const now = new Date()
  const expiresAt = new Date(now.getTime() + PENDING_CHAT_TTL_MS)

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const orderId = generateOrderCode()
    const whatsappUrl = buildWhatsAppOrderUrl({
      whatsappNumber: settings.whatsappNumber,
      brandName: settings.brandName,
      orderId,
      items: pricedItems,
      subtotal,
      shipping,
      total,
      customerName,
      customerPhone,
      customerEmail: dto.customer.email?.trim().toLowerCase(),
      addressLabel: dto.address.label,
      addressSummary,
      note,
      createdAt: now,
      upiOnWhatsAppEnabled: settings.upiOnWhatsAppEnabled,
      codEnabled: settings.codEnabled,
      template: settings.whatsappTemplates.orderCheckout,
    })

    const doc: OrderDocument = {
      orderId,
      ...(options.userId ? { userId: options.userId } : {}),
      customer: {
        name: customerName,
        phone: customerPhone,
        phoneLastTen: customerPhoneLastTen,
        ...(dto.customer.email ? { email: dto.customer.email.trim().toLowerCase() } : {}),
      },
      address: addressSnapshot,
      items: pricedItems,
      subtotal,
      shipping,
      total,
      ...(note ? { note } : {}),
      status: 'Pending Chat',
      statusHistory: [
        {
          status: 'Pending Chat',
          at: now,
          note: 'Order intent created for WhatsApp checkout',
        },
      ],
      whatsappUrl,
      ...(scopedKey ? { idempotencyKey: scopedKey } : {}),
      expiresAt,
      createdAt: now,
      updatedAt: now,
    }

    try {
      await ordersCol().insertOne(doc)
      return toPublicOrder(doc)
    } catch (err) {
      if (!isDuplicateKeyError(err)) throw err
      // If a concurrent duplicate request hit the same idempotencyKey first, return that order.
      if (scopedKey) {
        const raced = await ordersCol().findOne({ idempotencyKey: scopedKey })
        if (raced) return toPublicOrder(raced)
      }
    }
  }

  throw HttpError.internal('Could not allocate a unique order reference, please retry')
}

export async function getCustomerOrders(
  userId: string,
  query: Partial<CustomerOrdersQuery> = {}
) {
  const { skip, limit, page } = getPaginationSkip(query)
  const filter: Record<string, unknown> = { userId }
  if (query.status) {
    filter.status = query.status
  }

  const [docs, total] = await Promise.all([
    ordersCol().find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).toArray(),
    ordersCol().countDocuments(filter),
  ])

  return paginate(docs.map(toPublicOrder), total, { page, limit })
}

export async function trackOrderForGuest(
  orderId: string,
  phone: string
): Promise<GuestTrackedOrder> {
  if (!isValidPhoneNumber(phone)) {
    throw HttpError.badRequest('Phone number must contain 10 to 15 digits')
  }

  const normalizedId = orderId.trim().toUpperCase()
  const phoneLastTen = lastTenPhoneDigits(phone)

  const doc = await ordersCol().findOne({
    orderId: normalizedId,
    'customer.phoneLastTen': phoneLastTen,
  })

  if (!doc) {
    throw HttpError.notFound('Order not found or phone number does not match')
  }

  return toGuestTrackedOrder(doc)
}
