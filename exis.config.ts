import type { ExisConfig } from 'exisjs/config'

const config: ExisConfig = {
  port: Number(process.env.PORT) || 4000,
  host: '0.0.0.0',

  // Browsers only accept credentialed requests from explicit origins, so list
  // them in CORS_ORIGIN (comma-separated). Without it, any origin may call
  // the API, but without cookies.
  cors: process.env.CORS_ORIGIN
    ? { origin: process.env.CORS_ORIGIN.split(','), credentials: true }
    : false,

  logger: {
    level: process.env.NODE_ENV === 'production' ? 'info' : 'debug',
    pretty: process.env.NODE_ENV !== 'production',
  },

  helmet: { enabled: true },
  asyncContext: true,
  compression: true,

  // Deny by default: a route needs a signed-in req.user unless it is marked
  // public, so a forgotten check closes a route instead of opening it
  authorization: { defaultPolicy: 'authenticated' },

  // /_health (liveness, for Docker) and /_ready (readiness, for load balancers)
  healthcheck: { enabled: true },

  // Swagger UI at /docs, development only: published API docs help attackers
  docs: { enabled: process.env.NODE_ENV !== 'production' },

  test: {
    include: ['tests/**/*.test.ts'],
  },
}

export default config
