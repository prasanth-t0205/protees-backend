import { getPaginationSkip, paginate } from 'exisjs'
import { HttpError } from 'exisjs/error'

import { getCollection } from '../../database/db'
import { escapeRegex } from '../../common/utils/strings'
import {
  toPublicOrder,
  type OrderDocument,
  type OrderStatus,
  type OrdersSummary,
  type PublicOrder,
} from '../../models/Orders'
import type { AdminOrdersQuery, UpdateOrderStatusDto } from './schema'

const ALLOWED_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  'Pending Chat': ['Confirmed', 'Cancelled', 'Expired'],
  Confirmed: ['Dispatched', 'Delivered', 'Cancelled'],
  Dispatched: ['Delivered', 'Cancelled'],
  Delivered: [],
  Cancelled: ['Confirmed'],
  Expired: ['Confirmed', 'Cancelled'],
}

const ordersCol = () => getCollection<OrderDocument>('orders')

export async function listOrdersForAdmin(query: Partial<AdminOrdersQuery> = {}) {
  const { skip, limit, page } = getPaginationSkip(query)
  const filter: Record<string, unknown> = {}
  if (query.status) {
    filter.status = query.status
  }
  if (query.search?.trim()) {
    const safeRegex = new RegExp(escapeRegex(query.search.trim()), 'i')
    filter.$or = [
      { orderId: safeRegex },
      { 'customer.name': safeRegex },
      { 'customer.phone': safeRegex },
    ]
  }

  const [docs, total] = await Promise.all([
    ordersCol().find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).toArray(),
    ordersCol().countDocuments(filter),
  ])

  return paginate(docs.map(toPublicOrder), total, { page, limit })
}

export async function getOrdersSummary(): Promise<OrdersSummary> {
  const rows = await ordersCol()
    .aggregate<{ _id: OrderStatus; count: number; volume: number }>([
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 },
          volume: { $sum: '$total' },
        },
      },
    ])
    .toArray()

  const countsByStatus: Record<OrderStatus, number> = {
    'Pending Chat': 0,
    Confirmed: 0,
    Dispatched: 0,
    Delivered: 0,
    Cancelled: 0,
    Expired: 0,
  }

  let totalOrders = 0
  let confirmedRevenue = 0
  let confirmedCount = 0
  let pendingChatVolume = 0

  for (const row of rows) {
    if (row._id in countsByStatus) {
      countsByStatus[row._id] = row.count
    }
    totalOrders += row.count

    if (row._id === 'Confirmed' || row._id === 'Dispatched' || row._id === 'Delivered') {
      confirmedRevenue += row.volume
      confirmedCount += row.count
    } else if (row._id === 'Pending Chat') {
      pendingChatVolume += row.volume
    }
  }

  return {
    totalOrders,
    confirmedRevenue,
    pendingChatVolume,
    averageConfirmedOrderValue:
      confirmedCount > 0 ? Math.round(confirmedRevenue / confirmedCount) : 0,
    countsByStatus,
  }
}

export async function updateOrderByAdmin(
  orderId: string,
  dto: UpdateOrderStatusDto,
  adminEmail: string
): Promise<PublicOrder> {
  if (dto.status === undefined && dto.note === undefined && dto.tracking === undefined) {
    throw HttpError.badRequest('Provide at least one field (status, tracking, or note) to update')
  }

  const normalizedId = orderId.trim().toUpperCase()
  const existing = await ordersCol().findOne({ orderId: normalizedId })
  if (!existing) {
    throw HttpError.notFound(`Order '${normalizedId}' not found`)
  }

  const now = new Date()
  const nextStatus = dto.status ?? existing.status

  if (dto.status !== undefined && dto.status !== existing.status) {
    const allowed = ALLOWED_TRANSITIONS[existing.status] ?? []
    if (!allowed.includes(dto.status)) {
      throw HttpError.badRequest(
        `Cannot transition order from '${existing.status}' to '${dto.status}'`
      )
    }
  }

  if (dto.tracking?.trackingUrl) {
    try {
      const parsed = new URL(dto.tracking.trackingUrl)
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        throw new Error('Invalid scheme')
      }
    } catch {
      throw HttpError.badRequest('Tracking URL must be a valid http(s) URL')
    }
  }

  const mergedTracking = dto.tracking
    ? {
        ...(existing.tracking ?? {}),
        ...(dto.tracking.courier !== undefined ? { courier: dto.tracking.courier.trim() } : {}),
        ...(dto.tracking.trackingNumber !== undefined
          ? { trackingNumber: dto.tracking.trackingNumber.trim() }
          : {}),
        ...(dto.tracking.trackingUrl !== undefined
          ? { trackingUrl: dto.tracking.trackingUrl.trim() }
          : {}),
      }
    : existing.tracking

  const shouldAppendHistory =
    (dto.status !== undefined && dto.status !== existing.status) || Boolean(dto.note?.trim())

  const historyEntry = {
    status: nextStatus,
    at: now,
    ...(dto.note?.trim() ? { note: dto.note.trim() } : {}),
    updatedBy: adminEmail,
  }

  const isConfirmedState =
    nextStatus === 'Confirmed' || nextStatus === 'Dispatched' || nextStatus === 'Delivered'

  const updateOps: Record<string, unknown> = {
    $set: {
      status: nextStatus,
      updatedAt: now,
      ...(mergedTracking ? { tracking: mergedTracking } : {}),
      ...(isConfirmedState && !existing.confirmedAt ? { confirmedAt: now } : {}),
    },
  }

  if (shouldAppendHistory) {
    updateOps.$push = { statusHistory: historyEntry }
  }

  const updated = await ordersCol().findOneAndUpdate(
    { orderId: normalizedId },
    updateOps,
    { returnDocument: 'after' }
  )

  if (!updated) {
    throw HttpError.notFound(`Order '${normalizedId}' not found`)
  }
  return toPublicOrder(updated)
}

/**
 * Transitions stale `Pending Chat` intents past `expiresAt` to `Expired`.
 * Safe to call repeatedly from cron jobs and integration tests.
 */
export async function expireStalePendingOrders(now: Date = new Date()): Promise<number> {
  const result = await ordersCol().updateMany(
    {
      status: 'Pending Chat',
      expiresAt: { $lte: now },
    },
    {
      $set: {
        status: 'Expired',
        updatedAt: now,
      },
      $push: {
        statusHistory: {
          status: 'Expired',
          at: now,
          note: 'Automatically expired after 48h without WhatsApp confirmation',
        },
      },
    }
  )
  return result.modifiedCount
}
