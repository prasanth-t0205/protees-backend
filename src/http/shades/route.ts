import { controller, route } from 'exisjs/router'
import * as service from './service'
import { CreateShadeSchema, ShadeParamsSchema } from './schema'

export default controller({
  list: route.get('/', {
    public: true,
    tags: ['Shades'],
    summary: 'List all available fabric shades',
    handle: async () => {
      const data = await service.getShades()
      return { success: true, data }
    },
  }),

  create: route.post('/', {
    roles: ['admin'],
    httpCode: 201,
    tags: ['Shades'],
    summary: 'Add a custom RGB/hex fabric shade (admin only)',
    body: CreateShadeSchema,
    handle: async ({ body }) => {
      const data = await service.createShade(body)
      return { success: true, data }
    },
  }),

  remove: route.delete('/:name', {
    roles: ['admin'],
    tags: ['Shades'],
    summary: 'Remove a fabric shade and update referencing products (admin only)',
    params: ShadeParamsSchema,
    handle: async ({ params }) => {
      await service.deleteShade(params.name)
      return { success: true, message: 'Deleted successfully' }
    },
  }),
})
