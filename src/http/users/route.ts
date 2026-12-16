import { controller, route } from 'exisjs/router'
import * as userService from './service'
import { createUserSchema, userParamsSchema } from './schema'

export default controller({
  getUsers: route.get('/', {
    roles: ['admin'],
    tags: ['Users'],
    summary: 'List all users (admin only)',
    async handle() {
      return userService.getUsers()
    },
  }),

  getUserById: route.get('/:id', {
    roles: ['admin'],
    tags: ['Users'],
    summary: 'Get user by ID (admin only)',
    params: userParamsSchema,
    async handle({ params }) {
      return userService.getUserById(params.id)
    },
  }),

  createUser: route.post('/', {
    roles: ['admin'],
    httpCode: 201,
    tags: ['Users'],
    summary: 'Create user (admin only)',
    body: createUserSchema,
    async handle({ body }) {
      return userService.createUser(body)
    },
  }),
})
