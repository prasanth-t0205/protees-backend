import { controller, route } from 'exisjs/router'
import * as userService from './service'
import { createUserSchema, userParamsSchema } from './schema'

// Example only: public so it works before sign-in exists. Remove the
// `public: true` lines once req.user is set
export default controller({
  getUsers: route.get('/', {
    public: true,
    async handle() {
      return userService.getUsers()
    }
  }),

  getUserById: route.get('/:id', {
    public: true,
    params: userParamsSchema,
    async handle({ params }) {
      return userService.getUserById(params.id)
    }
  }),

  createUser: route.post('/', {
    public: true,
    body: createUserSchema,
    async handle({ body }) {
      return userService.createUser(body)
    }
  })
})
