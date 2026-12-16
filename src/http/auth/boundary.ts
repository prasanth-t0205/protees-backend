import { defineBoundary } from 'exisjs/router'
import { rateLimit } from 'exisjs/middleware'
import { env } from '../../config/env'
import { MongoRateLimitStore } from '../../common/auth/mongo-rate-limit-store'

const authRateLimit = rateLimit({
  windowMs: 15 * 60_000,
  max: 60,
  message: 'Too many authentication attempts, please try again later',
  keyGenerator: (req) => req.ip,
  store: env.NODE_ENV === 'test' ? undefined : new MongoRateLimitStore('auth_ip'),
})

export const config = defineBoundary({
  middleware: [authRateLimit],
})
