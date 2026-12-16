import { tex } from 'exisjs/validator'

export const env = tex
  .env({
    PORT: tex.number({ default: 4000 }),
    NODE_ENV: tex.enum(['development', 'production', 'test'] as const, {
      default: 'development',
    }),
    MONGODB_URI: tex.string({ default: 'mongodb://localhost:27017' }),
    MONGODB_DB: tex.string({ default: 'protees' }),
    JWT_SECRET: tex.string({ min: 32 }),
    ADMIN_EMAIL: tex.email({ optional: true }),
    ADMIN_PASSWORD: tex.string({ min: 8, optional: true }),
    CORS_ORIGIN: tex.string({ optional: true }),
  })
  .parse(process.env)
