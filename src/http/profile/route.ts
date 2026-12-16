import { controller, requireUser, route } from 'exisjs/router'
import * as service from './service'
import {
  AddressParamsSchema,
  CreateAddressSchema,
  UpdateAddressSchema,
  UpdateProfileSchema,
} from './schema'

export default controller({
  getProfile: route.get('/', {
    tags: ['Profile'],
    summary: 'Get authenticated user profile details and saved addresses',
    handle: async ({ req }) => {
      const user = requireUser(req)
      const data = await service.getProfile(user.id)
      return { success: true, data }
    },
  }),

  updateProfile: route.patch('/', {
    tags: ['Profile'],
    summary: 'Update authenticated user name, phone, and WhatsApp notification preference',
    body: UpdateProfileSchema,
    handle: async ({ req, body }) => {
      const user = requireUser(req)
      const data = await service.updateProfile(user.id, body)
      return { success: true, data }
    },
  }),

  addAddress: route.post('/addresses', {
    httpCode: 201,
    tags: ['Profile'],
    summary: 'Add a delivery address to the authenticated user profile',
    body: CreateAddressSchema,
    handle: async ({ req, body }) => {
      const user = requireUser(req)
      const data = await service.addAddress(user.id, body)
      return { success: true, data }
    },
  }),

  updateAddress: route.patch('/addresses/:id', {
    tags: ['Profile'],
    summary: 'Update or promote default status of a saved delivery address',
    params: AddressParamsSchema,
    body: UpdateAddressSchema,
    handle: async ({ req, params, body }) => {
      const user = requireUser(req)
      const data = await service.updateAddress(user.id, params.id, body)
      return { success: true, data }
    },
  }),

  removeAddress: route.delete('/addresses/:id', {
    tags: ['Profile'],
    summary: 'Delete a saved delivery address',
    params: AddressParamsSchema,
    handle: async ({ req, params }) => {
      const user = requireUser(req)
      const data = await service.removeAddress(user.id, params.id)
      return { success: true, data }
    },
  }),
})
