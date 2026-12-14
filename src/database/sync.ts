// Run by `exisjs db sync` in the release phase, once per deploy, not on
// every instance: create or update indexes here.
import type { DatabaseTaskContext } from 'exisjs/database'

export default async function sync({ log }: DatabaseTaskContext): Promise<void> {
  // await users.createIndex({ email: 1 }, { unique: true })
  log.info('indexes in sync')
}
