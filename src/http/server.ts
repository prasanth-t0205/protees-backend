import '../database/db'
import '../common/auth/user'
import { exis } from 'exisjs'
import { blockSuspiciousProbes, mongoSanitize, rateLimit } from 'exisjs/middleware'

export default exis({
  async onStart(app) {
    // Strip `$` and `.` keys before handlers to protect MongoDB queries from operator injection
    app.use(mongoSanitize({ allowDots: false }))
    app.use(blockSuspiciousProbes({ blackhole: true, silent: true }))
    app.use(
      rateLimit({
        windowMs: 60_000,
        max: 200,
        message: 'Too many requests, please slow down',
        keyGenerator: (req) => req.ip,
      })
    )
  },

  async onReady(_app) {
    // Runs on every instance after the databases connect, before the port
    // opens: per-instance work that needs a connected database, such as
    // warming a cache. Indexes and seed data do not belong here: put them in
    // src/database/sync.ts and seed.ts (run by exisjs db sync / db seed).
  },

  async onListen(_app) {
    // Runs after the port is bound and the banner is printed: start jobs
    // and log here, after the banner.
  },

  async onClose(_app) {
    // Runs during graceful shutdown: release what ExisJS does not manage
    // (queues, browser sessions, workers). Registered databases are
    // disconnected automatically; do not disconnect them here.
  }
})
