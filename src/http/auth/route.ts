import { controller, requireUser, route } from 'exisjs/router'
import { clearAuthCookie, setAuthCookie } from '../../common/auth/jwt'
import {
  ForgotPasswordSchema,
  LoginSchema,
  RegisterSchema,
  ResetPasswordSchema,
  UpdateCredentialsSchema,
} from './schema'
import * as authService from './service'

export default controller({
  register: route.post('/register', {
    public: true,
    httpCode: 201,
    tags: ['Auth'],
    summary: 'Register a new customer account',
    body: RegisterSchema,
    handle: async ({ body, req, res }) => {
      const { user, token } = await authService.registerCustomer(body)
      setAuthCookie(res, token, req.secure)
      return { success: true, token, user }
    },
  }),

  login: route.post('/login', {
    public: true,
    tags: ['Auth'],
    summary: 'Sign in as customer or admin and receive an HttpOnly cookie + JWT',
    body: LoginSchema,
    handle: async ({ body, req, res }) => {
      const { user, token } = await authService.loginUser(body)
      setAuthCookie(res, token, req.secure)
      return { success: true, token, user }
    },
  }),

  logout: route.post('/logout', {
    public: true,
    tags: ['Auth'],
    summary: 'Sign out and clear auth cookie',
    handle: async ({ req, res }) => {
      clearAuthCookie(res, req.secure)
      return { success: true, message: 'Signed out' }
    },
  }),

  me: route.get('/me', {
    tags: ['Auth'],
    summary: 'Get the currently signed-in user profile',
    handle: async ({ req }) => {
      const session = requireUser(req)
      const user = await authService.getCurrentUser(session.id)
      return { success: true, user }
    },
  }),

  updateCredentials: route.patch('/credentials', {
    tags: ['Auth'],
    summary: 'Update signed-in user email, name, or password',
    body: UpdateCredentialsSchema,
    handle: async ({ body, req, res }) => {
      const session = requireUser(req)
      const { user, token } = await authService.updateUserCredentials(session.id, body)
      setAuthCookie(res, token, req.secure)
      return { success: true, token, user }
    },
  }),

  forgotPassword: route.post('/forgot-password', {
    public: true,
    tags: ['Auth'],
    summary: 'Request a time-limited single-use password reset token',
    body: ForgotPasswordSchema,
    handle: async ({ body }) => {
      const result = await authService.requestPasswordReset(body)
      return {
        success: true,
        message: 'If an account exists for this email, password reset instructions have been sent.',
        ...result,
      }
    },
  }),

  resetPassword: route.post('/reset-password', {
    public: true,
    tags: ['Auth'],
    summary: 'Reset account password using a valid reset token',
    body: ResetPasswordSchema,
    handle: async ({ body }) => {
      await authService.resetPasswordWithToken(body)
      return { success: true, message: 'Password has been reset cleanly. Please sign in.' }
    },
  }),
})
