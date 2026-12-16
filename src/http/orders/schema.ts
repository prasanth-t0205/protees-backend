import { tex } from 'exisjs/validator'
import type { ResolveSchema } from 'exisjs/validator'
import { AddressLabelEnum } from '../profile/schema'

export const OrderSizeEnum = ['S', 'M', 'L', 'XL', 'XXL', '3XL'] as const

export const OrderStatusEnum = [
  'Pending Chat',
  'Confirmed',
  'Dispatched',
  'Delivered',
  'Cancelled',
  'Expired',
] as const

export const OrderItemInputSchema = tex.object({
  slug: tex.string({ min: 1, max: 120 }),
  colour: tex.string({ min: 1, max: 60 }),
  size: tex.enum(OrderSizeEnum),
  qty: tex.number({ min: 1, max: 20, int: true }),
})

export const OrderCustomerInputSchema = tex.object({
  name: tex.string({ min: 1, max: 80 }),
  phone: tex.string({ min: 10, max: 20 }),
  email: tex.email({ optional: true }),
})

export const OrderAddressInputSchema = tex.object({
  label: tex.enum(AddressLabelEnum, { default: 'Home' }),
  recipient: tex.string({ min: 1, max: 80 }),
  phone: tex.string({ min: 10, max: 20 }),
  line1: tex.string({ min: 3, max: 200 }),
  landmark: tex.string({ max: 120, default: '' }),
  city: tex.string({ min: 2, max: 80 }),
  state: tex.string({ min: 2, max: 80 }),
  pincode: tex.string({ pattern: /^\d{6}$/ }),
})

export const CreateOrderSchema = tex.object({
  items: tex.array(OrderItemInputSchema, { min: 1, max: 20 }),
  customer: OrderCustomerInputSchema,
  address: OrderAddressInputSchema,
  note: tex.string({ max: 500, optional: true }),
  idempotencyKey: tex.string({ min: 8, max: 120, optional: true }),
})

export const OrderParamsSchema = tex.object({
  orderId: tex.string({ min: 4, max: 32 }),
})

export const OrderTrackQuerySchema = tex.object({
  orderId: tex.string({ min: 4, max: 32 }),
  phone: tex.string({ min: 10, max: 20 }),
})

export const OrdersPaginationSchema = tex.pagination({
  defaultLimit: 20,
  maxLimit: 100,
})

export const CustomerOrdersQuerySchema = OrdersPaginationSchema.extend({
  status: tex.enum(OrderStatusEnum, { optional: true }),
})

export const AdminOrdersQuerySchema = OrdersPaginationSchema.extend({
  status: tex.enum(OrderStatusEnum, { optional: true }),
  search: tex.string({ max: 100, optional: true }),
})

export const UpdateOrderStatusSchema = tex.object({
  status: tex.enum(OrderStatusEnum, { optional: true }),
  note: tex.string({ max: 300, optional: true }),
  tracking: tex.object(
    {
      courier: tex.string({ min: 1, max: 80, optional: true }),
      trackingNumber: tex.string({ min: 1, max: 80, optional: true }),
      trackingUrl: tex.string({ min: 8, max: 300, optional: true }),
    },
    { optional: true }
  ),
})

export type CreateOrderDto = ResolveSchema<typeof CreateOrderSchema>
export type OrderTrackQuery = ResolveSchema<typeof OrderTrackQuerySchema>
export type CustomerOrdersQuery = ResolveSchema<typeof CustomerOrdersQuerySchema>
export type AdminOrdersQuery = ResolveSchema<typeof AdminOrdersQuerySchema>
export type UpdateOrderStatusDto = ResolveSchema<typeof UpdateOrderStatusSchema>
