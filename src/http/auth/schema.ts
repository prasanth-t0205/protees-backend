import { tex } from 'exisjs/validator'
import type { ResolveSchema } from 'exisjs/validator'

export const RegisterSchema = tex.object({
  name: tex.string({ min: 1, max: 100 }),
  email: tex.email(),
  password: tex.string({ min: 8, max: 128 }),
  phone: tex.string({ min: 10, max: 20, optional: true }),
})

export const LoginSchema = tex.object({
  email: tex.email(),
  password: tex.string({ min: 1, max: 128 }),
})

export const UpdateCredentialsSchema = tex.object({
  currentPassword: tex.string({ min: 1, max: 128 }),
  name: tex.string({ min: 1, max: 100, optional: true }),
  email: tex.email({ optional: true }),
  newPassword: tex.string({ min: 8, max: 128, optional: true }),
})

export const ForgotPasswordSchema = tex.object({
  email: tex.email(),
})

export const ResetPasswordSchema = tex.object({
  token: tex.string({ min: 16, max: 200 }),
  newPassword: tex.string({ min: 8, max: 128 }),
})

export type RegisterDto = ResolveSchema<typeof RegisterSchema>
export type LoginDto = ResolveSchema<typeof LoginSchema>
export type UpdateCredentialsDto = ResolveSchema<typeof UpdateCredentialsSchema>
export type ForgotPasswordDto = ResolveSchema<typeof ForgotPasswordSchema>
export type ResetPasswordDto = ResolveSchema<typeof ResetPasswordSchema>
