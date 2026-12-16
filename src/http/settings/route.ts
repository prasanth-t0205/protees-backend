import { controller, route } from 'exisjs/router'
import * as service from './service'
import { UpdateSettingsSchema } from './schema'

export default controller({
  get: route.get('/', {
    public: true,
    tags: ['Settings'],
    summary: 'Get storefront brand and WhatsApp contact settings',
    handle: async () => {
      const data = await service.getSettings()
      return { success: true, data }
    },
  }),

  update: route.patch('/', {
    roles: ['admin'],
    tags: ['Settings'],
    summary: 'Update store settings (admin only)',
    body: UpdateSettingsSchema,
    handle: async ({ body }) => {
      const data = await service.updateSettings(body)
      return { success: true, data }
    },
  }),
})
