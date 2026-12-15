// Run by `npx exisjs db sync` in the release phase, once per deploy, not on
// every instance: create or update indexes here.
import type { DatabaseTaskContext } from 'exisjs/database'
import { collections } from './db'

export default async function sync({ log }: DatabaseTaskContext): Promise<void> {
  await Promise.all([
    collections.users.createIndex({ email: 1 }, { unique: true }),
    collections.categories.createIndex({ handle: 1 }, { unique: true }),
    collections.categories.createIndex({ title: 1 }, { unique: true }),
    collections.shades.createIndex({ name: 1 }, { unique: true }),
    collections.products.createIndex({ slug: 1 }, { unique: true }),
    collections.products.createIndex({ category: 1, active: 1 }),
    collections.orders.createIndex({ orderId: 1 }, { unique: true }),
    collections.orders.createIndex({ createdAt: -1 }),
    collections.settings.createIndex({ key: 1 }, { unique: true }),
  ])

  log.info('MongoDB indexes in sync')
}
