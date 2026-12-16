import { randomInt } from 'node:crypto'
import type { OrderItem } from '../../models/Orders'
import type { CreateOrderDto } from './schema'

const ORDER_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'

export function generateOrderCode(): string {
  let suffix = ''
  for (let i = 0; i < 5; i += 1) {
    suffix += ORDER_CODE_ALPHABET[randomInt(ORDER_CODE_ALPHABET.length)]
  }
  return `PRO-${suffix}`
}

export function formatRupee(amount: number): string {
  return `₹${amount.toLocaleString('en-IN')}`
}

export function formatAddressSummary(addr: CreateOrderDto['address']): string {
  return [
    `${addr.recipient.trim()} (${addr.phone.trim()})`,
    addr.line1.trim(),
    addr.landmark.trim() ? `Near ${addr.landmark.trim()}` : '',
    `${addr.city.trim()}, ${addr.state.trim()} - ${addr.pincode.trim()}`,
  ]
    .filter(Boolean)
    .join('\n')
}

function formatOrderTimestamp(value: Date | string): string {
  const date = typeof value === 'string' ? new Date(value) : value
  if (Number.isNaN(date.getTime())) return ''
  return `${date.toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  })} IST`
}

export function buildWhatsAppOrderUrl(opts: {
  whatsappNumber: string
  brandName?: string
  orderId: string
  items: OrderItem[]
  subtotal: number
  shipping: number
  total: number
  customerName: string
  customerPhone: string
  customerEmail?: string
  addressLabel?: string
  addressSummary: string
  note?: string
  createdAt?: Date | string
  upiOnWhatsAppEnabled?: boolean
  codEnabled?: boolean
}): string {
  const totalUnits = opts.items.reduce((sum, item) => sum + item.qty, 0)
  const itemLines = opts.items.flatMap((item, idx) => [
    `${idx + 1}. *${item.name}*`,
    `   Variant: ${item.colour} | Size: ${item.size}`,
    `   Qty: ${item.qty} × ${formatRupee(item.price)} = *${formatRupee(item.lineTotal)}*`,
  ])

  const placedAt = opts.createdAt ? formatOrderTimestamp(opts.createdAt) : ''
  const customerLines = [
    opts.customerName ? `Name: ${opts.customerName}` : '',
    opts.customerPhone ? `Phone: ${opts.customerPhone}` : '',
    opts.customerEmail ? `Email: ${opts.customerEmail}` : '',
  ].filter(Boolean)

  const addressHeading = opts.addressLabel?.trim()
    ? `*DELIVERY ADDRESS (${opts.addressLabel.trim()})*`
    : '*DELIVERY ADDRESS*'

  const paymentMethods = [
    opts.upiOnWhatsAppEnabled !== false ? 'UPI on WhatsApp' : '',
    opts.codEnabled !== false ? 'Cash on Delivery' : '',
  ].filter(Boolean)
  const paymentSummary =
    paymentMethods.length > 0
      ? `${paymentMethods.join(' / ')} confirmation on WhatsApp`
      : 'Manual payment confirmation on WhatsApp'

  const storeHeading = (opts.brandName?.trim() || 'Protees').toUpperCase()

  const lines = [
    `*${storeHeading} — NEW ORDER REQUEST*`,
    '----------------------------------------',
    `*Order Ref:* ${opts.orderId}`,
    ...(placedAt ? [`*Placed:* ${placedAt}`] : []),
    '',
    `*ITEMIZED BAG (${totalUnits} ${totalUnits === 1 ? 'item' : 'items'})*`,
    ...itemLines,
    '',
    '*PRICING SUMMARY*',
    `Subtotal: ${formatRupee(opts.subtotal)}`,
    `Shipping: ${opts.shipping === 0 ? 'Complimentary' : formatRupee(opts.shipping)}`,
    `*Total Payable:* *${formatRupee(opts.total)}*`,
  ]

  if (customerLines.length > 0) {
    lines.push('', '*CUSTOMER DETAILS*', ...customerLines)
  }

  lines.push('', addressHeading, opts.addressSummary)

  if (opts.note?.trim()) {
    lines.push('', '*ORDER NOTE*', opts.note.trim())
  }

  lines.push(
    '----------------------------------------',
    `_Payment:_ ${paymentSummary}`,
    'Please confirm stock availability and share payment/dispatch details.',
  )

  const cleanNumber = opts.whatsappNumber.replace(/[^\d]/g, '') || opts.whatsappNumber
  return `https://wa.me/${cleanNumber}?text=${encodeURIComponent(lines.join('\n'))}`
}
