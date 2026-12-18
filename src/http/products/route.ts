import { controller, route } from 'exisjs/router'
import * as service from './service'
import {
  BulkCreateProductsSchema,
  CreateProductsSchema,
  UpdateProductsSchema,
  ProductsParamsSchema,
  ProductsQuerySchema,
} from './schema'

export default controller({
  list: route.get('/', {
    public: true,
    tags: ['Products'],
    summary: 'List products with pagination and filters',
    query: ProductsQuerySchema,
    handle: async ({ query, req }) => {
      const isAdmin = req.user?.role === 'admin'
      return service.getProducts(isAdmin ? query : { ...query, active: true })
    },
  }),

  getById: route.get('/:id', {
    public: true,
    tags: ['Products'],
    summary: 'Get a single product by ID or slug',
    params: ProductsParamsSchema,
    handle: async ({ params, req }) => {
      const isAdmin = req.user?.role === 'admin'
      const item = await service.getProductById(params.id, { includeInactive: isAdmin })
      return { success: true, data: item }
    },
  }),

  create: route.post('/', {
    roles: ['admin'],
    httpCode: 201,
    tags: ['Products'],
    summary: 'Create a new product (admin only)',
    body: CreateProductsSchema,
    handle: async ({ body }) => {
      const item = await service.createProduct(body)
      return { success: true, data: item }
    },
  }),

  bulkCreate: route.post('/bulk', {
    roles: ['admin'],
    httpCode: 201,
    tags: ['Products'],
    summary: 'Bulk import validated products atomically (admin only)',
    body: BulkCreateProductsSchema,
    handle: async ({ body }) => {
      const items = await service.bulkCreateProducts(body.items)
      return { success: true, count: items.length, data: items }
    },
  }),

  update: route.patch('/:id', {
    roles: ['admin'],
    tags: ['Products'],
    summary: 'Update an existing product by ID or slug (admin only)',
    params: ProductsParamsSchema,
    body: UpdateProductsSchema,
    handle: async ({ params, body }) => {
      const item = await service.updateProduct(params.id, body)
      return { success: true, data: item }
    },
  }),

  remove: route.delete('/:id', {
    roles: ['admin'],
    tags: ['Products'],
    summary: 'Delete a product by ID or slug (admin only)',
    params: ProductsParamsSchema,
    handle: async ({ params }) => {
      await service.deleteProduct(params.id)
      return { success: true, message: 'Deleted successfully' }
    },
  }),
})
