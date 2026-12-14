import { controller, route } from 'exisjs/router'

export default controller({
  welcome: route.get('/', {
    public: true,
    handle() {
      return { message: 'Welcome to Exis JS!' }
    }
  })
})
