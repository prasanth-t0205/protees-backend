import type { ObjectId } from 'mongodb'
import type { AddressLabel } from './Users'

export type OrderSize = 'S' | 'M' | 'L' | 'XL' | 'XXL' | '3XL'

export type OrderStatus = 'Enquiry' | 'Confirmed' | 'Delivered' | 'Cancelled'

/** Maps legacy 6-state values in existing DB rows cleanly into the 4 current statuses. */
export function normalizeOrderStatus(raw: string): OrderStatus {
  if (raw === 'Confirmed' || raw === 'Dispatched') return 'Confirmed'
  if (raw === 'Delivered') return 'Delivered'
  if (raw === 'Cancelled' || raw === 'Expired') return 'Cancelled'
  return 'Enquiry'
}

export interface OrderItem {
  slug: string
  productId: string
  name: string
  colour: string
  size: OrderSize
  qty: number
  price: number
  lineTotal: number
  image: string
}

export interface OrderCustomerInfo {
  name: string
  phone: string
  phoneLastTen: string
  email?: string
}

export interface OrderAddressSnapshot {
  label: AddressLabel
  recipient: string
  phone: string
  line1: string
  landmark: string
  city: string
  state: string
  pincode: string
  summary: string
}

export interface OrderStatusHistoryEntry {
  status: OrderStatus
  at: Date
  note?: string
  updatedBy?: string
}

export interface OrderTrackingInfo {
  courier?: string
  trackingNumber?: string
  trackingUrl?: string
}

export interface OrderDocument {
  _id?: ObjectId
  orderId: string
  userId?: string
  customer: OrderCustomerInfo
  address: OrderAddressSnapshot
  items: OrderItem[]
  subtotal: number
  shipping: number
  total: number
  note?: string
  status: OrderStatus
  statusHistory: OrderStatusHistoryEntry[]
  tracking?: OrderTrackingInfo
  whatsappUrl: string
  idempotencyKey?: string
  enquiryFingerprint?: string
  expiresAt: Date
  confirmedAt?: Date
  createdAt: Date
  updatedAt: Date
}

export interface PublicOrder {
  orderId: string
  userId?: string
  customer: {
    name: string
    phone: string
    email?: string
  }
  address: OrderAddressSnapshot
  items: OrderItem[]
  subtotal: number
  shipping: number
  total: number
  note?: string
  status: OrderStatus
  statusHistory: OrderStatusHistoryEntry[]
  tracking?: OrderTrackingInfo
  whatsappUrl: string
  expiresAt: Date
  confirmedAt?: Date
  createdAt: Date
  updatedAt: Date
}

export interface GuestTrackedOrder {
  orderId: string
  customerName: string
  addressSummary: string
  items: OrderItem[]
  subtotal: number
  shipping: number
  total: number
  status: OrderStatus
  statusHistory: Array<{ status: OrderStatus; at: Date; note?: string }>
  tracking?: OrderTrackingInfo
  whatsappUrl: string
  expiresAt: Date
  createdAt: Date
  updatedAt: Date
}

export interface OrdersSummary {
  totalOrders: number
  confirmedRevenue: number
  pendingChatVolume: number
  averageConfirmedOrderValue: number
  countsByStatus: Record<OrderStatus, number>
}

export function toPublicOrder(doc: OrderDocument): PublicOrder {
  return {
    orderId: doc.orderId,
    ...(doc.userId ? { userId: doc.userId } : {}),
    customer: {
      name: doc.customer.name,
      phone: doc.customer.phone,
      ...(doc.customer.email ? { email: doc.customer.email } : {}),
    },
    address: doc.address,
    items: doc.items,
    subtotal: doc.subtotal,
    shipping: doc.shipping,
    total: doc.total,
    ...(doc.note ? { note: doc.note } : {}),
    status: normalizeOrderStatus(doc.status),
    statusHistory: doc.statusHistory.map((entry) => ({
      ...entry,
      status: normalizeOrderStatus(entry.status),
    })),
    ...(doc.tracking ? { tracking: doc.tracking } : {}),
    whatsappUrl: doc.whatsappUrl,
    expiresAt: doc.expiresAt,
    ...(doc.confirmedAt ? { confirmedAt: doc.confirmedAt } : {}),
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  }
}

export function toGuestTrackedOrder(doc: OrderDocument): GuestTrackedOrder {
  return {
    orderId: doc.orderId,
    customerName: doc.customer.name,
    addressSummary: doc.address.summary,
    items: doc.items,
    subtotal: doc.subtotal,
    shipping: doc.shipping,
    total: doc.total,
    status: normalizeOrderStatus(doc.status),
    statusHistory: doc.statusHistory.map(({ status, at, note }) => ({
      status: normalizeOrderStatus(status),
      at,
      ...(note ? { note } : {}),
    })),
    ...(doc.tracking ? { tracking: doc.tracking } : {}),
    whatsappUrl: doc.whatsappUrl,
    expiresAt: doc.expiresAt,
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  }
}
