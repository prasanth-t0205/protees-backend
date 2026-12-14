// Run by `exisjs db seed` in the release phase: insert starter data here.
// Make it safe to run twice (upsert, or check first).
import type { DatabaseTaskContext } from 'exisjs/database'

export default async function seed({ log }: DatabaseTaskContext): Promise<void> {
  // await users.updateOne({ email: 'admin@example.com' }, { $setOnInsert: { role: 'admin' } }, { upsert: true })
  log.info('seed data in place')
}
