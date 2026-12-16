export type UserRole = 'admin' | 'customer'

declare module 'exisjs' {
  interface ExisUser {
    id: string
    email: string
    name: string
    role: UserRole
  }
}

export {}
