import { randomInt } from 'node:crypto'
import type { OrderItem } from '../../models/Orders'
import type { WhatsAppTemplates } from '../../models/Settings'
import type { CreateOrderDto } from './schema'

export const DEFAULT_WHATSAPP_TEMPLATES: WhatsAppTemplates = {
  orderCheckout: [
    '*{{brand}} — NEW ORDER REQUEST*',
    '----------------------------------------',
    '*Order Ref:* {{orderId}}',
    '{{placedLine}}',
    '',
    '*ITEMIZED BAG ({{totalUnits}} {{unitLabel}})*',
    '{{itemsList}}',
    '',
    '*PRICING SUMMARY*',
    'Subtotal: {{subtotal}}',
    'Shipping: {{shipping}}',
    '*Total Payable:* *{{total}}*',
    '',
    '{{customerSection}}',
    '',
    '{{addressSection}}',
    '',
    '{{noteSection}}',
    '----------------------------------------',
    '_Payment:_ {{paymentSummary}}',
    'Please confirm stock availability and share payment/dispatch details.',
  ].join('\n'),
  returnRequest: [
    '*{{brand}} — {{requestTypeUpper}} REQUEST*',
    '----------------------------------------',
    '*Order Ref:* {{orderId}}',
    '*Request Type:* {{requestType}}',
    '*Item:* {{itemName}}',
    '{{sizeLines}}',
    '',
    '*CUSTOMER & PICKUP DETAILS*',
    'Name: {{customerName}}',
    'Phone: {{phone}}',
    'Pickup Address: {{pickupAddress}}',
    '',
    '{{notesSection}}',
    '----------------------------------------',
    'Please confirm pickup scheduling and next steps for this request.',
  ].join('\n'),
  exchangeInquiry: [
    '*{{brand}} — {{exchangeDays}}-DAY SIZE EXCHANGE*',
    '----------------------------------------',
    '*Order Ref:* {{orderId}}',
    '',
    'Hi {{brandName}} team, I would like to request a size exchange under the {{exchangeDays}}-day exchange policy.',
    'Please share the pickup and replacement availability details.',
  ].join('\n'),
  orderInquiry: [
    '*{{brand}} — ORDER STATUS INQUIRY*',
    '----------------------------------------',
    '*Order Ref:* {{orderId}}',
    '',
    'Hi {{brandName}} team, I am following up on my order status and dispatch timeline.',
  ].join('\n'),
  supportInquiry: [
    '*{{brand}} — CUSTOMER SUPPORT*',
    '----------------------------------------',
    'Hi {{brandName}} team, I would like assistance with sizing, product details, or an order.',
  ].join('\n'),
  adminOrderReply:
    'Hi {{customerName}}, regarding your {{brandName}} order {{orderId}} ({{itemsSummary}}): ',
}

export function renderWhatsAppTemplate(
  template: string,
  variables: Record<string, string | number | undefined>,
  options?: { preserveTrailingSpace?: boolean }
): string {
  const rendered = template
    .replace(/\r\n/g, '\n')
    .replace(/\{\{([a-zA-Z0-9_]+)\}\}/g, (_, key: string) => {
      const value = variables[key]
      return value === undefined ? '' : String(value)
    })
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/^\n+/, '')

  return options?.preserveTrailingSpace ? rendered : rendered.trim()
}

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
  template?: string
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

  const brandName = opts.brandName?.trim() || 'Protees'
  const storeHeading = brandName.toUpperCase()
  const customerSection =
    customerLines.length > 0 ? ['*CUSTOMER DETAILS*', ...customerLines].join('\n') : ''
  const addressSection = `${addressHeading}\n${opts.addressSummary}`
  const noteSection = opts.note?.trim() ? `*ORDER NOTE*\n${opts.note.trim()}` : ''

  const body = renderWhatsAppTemplate(
    opts.template?.trim() ? opts.template : DEFAULT_WHATSAPP_TEMPLATES.orderCheckout,
    {
      brand: storeHeading,
      brandName,
      orderId: opts.orderId,
      placedAt,
      placedLine: placedAt ? `*Placed:* ${placedAt}` : '',
      totalUnits,
      unitLabel: totalUnits === 1 ? 'item' : 'items',
      itemsList: itemLines.join('\n'),
      subtotal: formatRupee(opts.subtotal),
      shipping: opts.shipping === 0 ? 'Complimentary' : formatRupee(opts.shipping),
      total: formatRupee(opts.total),
      customerName: opts.customerName,
      customerPhone: opts.customerPhone,
      customerEmail: opts.customerEmail ?? '',
      customerSection,
      addressSection,
      noteSection,
      paymentSummary,
    }
  )

  const cleanNumber = opts.whatsappNumber.replace(/[^\d]/g, '') || opts.whatsappNumber
  return `https://wa.me/${cleanNumber}?text=${encodeURIComponent(body)}`
}
