import '../database/db'
import { exis } from 'exisjs'

export default exis({
  async onStart(_app) {
    // Runs once before the server accepts requests: register providers,
    // warm caches, start background workers.
    // Databases: call registerDatabase() (see src/database/db) and ExisJS
    // connects them right after this and disconnects them on shutdown.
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
