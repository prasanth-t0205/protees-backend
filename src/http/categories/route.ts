import { controller, route } from 'exisjs/router'
import * as service from './service'
import { CategoryParamsSchema, CreateCategorySchema, UpdateCategorySchema } from './schema'

export default controller({
  list: route.get('/', {
    public: true,
    tags: ['Categories'],
    summary: 'List all storefront cloth categories',
    handle: async () => {
      const data = await service.getCategories()
      return { success: true, data }
    },
  }),

  getByHandle: route.get('/:handle', {
    public: true,
    tags: ['Categories'],
    summary: 'Get a category by URL handle',
    params: CategoryParamsSchema,
    handle: async ({ params }) => {
      const data = await service.getCategoryByHandle(params.handle)
      return { success: true, data }
    },
  }),

  create: route.post('/', {
    roles: ['admin'],
    httpCode: 201,
    tags: ['Categories'],
    summary: 'Create a cloth category (admin only)',
    body: CreateCategorySchema,
    handle: async ({ body }) => {
      const data = await service.createCategory(body)
      return { success: true, data }
    },
  }),

  update: route.patch('/:handle', {
    roles: ['admin'],
    tags: ['Categories'],
    summary: 'Rename or update a category and sync matching products (admin only)',
    params: CategoryParamsSchema,
    body: UpdateCategorySchema,
    handle: async ({ params, body }) => {
      const data = await service.updateCategory(params.handle, body)
      return { success: true, data }
    },
  }),

  remove: route.delete('/:handle', {
    roles: ['admin'],
    tags: ['Categories'],
    summary: 'Delete an empty category (admin only)',
    params: CategoryParamsSchema,
    handle: async ({ params }) => {
      await service.deleteCategory(params.handle)
      return { success: true, message: 'Deleted successfully' }
    },
  }),
})
