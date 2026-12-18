import { controller, requireUser, route } from 'exisjs/router'
import * as service from './service'
import * as fulfillment from './fulfillment.service'
import {
  AdminOrdersQuerySchema,
  CreateOrderSchema,
  CustomerOrdersQuerySchema,
  OrderParamsSchema,
  OrderTrackQuerySchema,
  UpdateOrderStatusSchema,
} from './schema'

export default controller({
  create: route.post('/', {
    httpCode: 201,
    tags: ['Orders'],
    summary: 'Create a WhatsApp enquiry with server-verified pricing (authenticated)',
    body: CreateOrderSchema,
    handle: async ({ body, req }) => {
      const user = requireUser(req)
      const headerVal = req.headers['idempotency-key']
      const headerIdempotencyKey = Array.isArray(headerVal) ? headerVal[0] : headerVal
      const data = await service.createWhatsAppOrder(body, {
        userId: user.id,
        headerIdempotencyKey,
      })
      return { success: true, data }
    },
  }),

  mine: route.get('/mine', {
    tags: ['Orders'],
    summary: 'List orders placed by the authenticated customer',
    query: CustomerOrdersQuerySchema,
    handle: async ({ req, query }) => {
      const user = requireUser(req)
      return service.getCustomerOrders(user.id, query)
    },
  }),

  track: route.get('/track', {
    public: true,
    tags: ['Orders'],
    summary: 'Track an order securely using orderId and customer phone number',
    query: OrderTrackQuerySchema,
    handle: async ({ query }) => {
      const data = await service.trackOrderForGuest(query.orderId, query.phone)
      return { success: true, data }
    },
  }),

  summary: route.get('/summary', {
    roles: ['admin'],
    tags: ['Orders'],
    summary: 'Get WhatsApp order funnel counts and confirmed revenue summary (admin only)',
    handle: async () => {
      const data = await fulfillment.getOrdersSummary()
      return { success: true, data }
    },
  }),

  list: route.get('/', {
    roles: ['admin'],
    tags: ['Orders'],
    summary: 'List all WhatsApp orders for fulfillment desk (admin only)',
    query: AdminOrdersQuerySchema,
    handle: async ({ query }) => {
      return fulfillment.listOrdersForAdmin(query)
    },
  }),

  updateStatus: route.patch('/:orderId', {
    roles: ['admin'],
    tags: ['Orders'],
    summary: 'Update order status or courier tracking info (admin only)',
    params: OrderParamsSchema,
    body: UpdateOrderStatusSchema,
    handle: async ({ params, body, req }) => {
      const admin = requireUser(req)
      const data = await fulfillment.updateOrderByAdmin(params.orderId, body, admin.email)
      return { success: true, data }
    },
  }),
})
