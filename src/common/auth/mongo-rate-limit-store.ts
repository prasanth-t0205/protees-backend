import type { RateLimitHit, RateLimitStore } from 'exisjs/middleware'
import { getCollection } from '../../database/db'

interface RateLimitDocument {
  key: string
  count: number
  resetTime: number
  expiresAt: Date
}

const rateLimitsCol = () => getCollection<RateLimitDocument>('rate_limits')

function isDuplicateKeyError(err: unknown): boolean {
  return Boolean(
    err && typeof err === 'object' && 'code' in err && (err as { code?: number }).code === 11000
  )
}

/**
 * MongoDB-backed fixed-window rate-limit store shared across instances and restarts.
 * Uses a TTL index on `expiresAt` so expired counters are automatically purged by MongoDB.
 */
export class MongoRateLimitStore implements RateLimitStore {
  constructor(private readonly namespace: string) {}

  private scopedKey(key: string): string {
    return `${this.namespace}:${key}`
  }

  async increment(key: string, windowMs: number): Promise<RateLimitHit> {
    const col = rateLimitsCol()
    const fullKey = this.scopedKey(key)
    const now = Date.now()
    const windowEnds = now + windowMs
    const expiresAt = new Date(windowEnds)

    for (let attempt = 0; attempt < 3; attempt += 1) {
      // Roll over expired windows before incrementing the active counter.
      await col.updateOne(
        { key: fullKey, resetTime: { $lte: now } },
        { $set: { count: 0, resetTime: windowEnds, expiresAt } }
      )

      try {
        const doc = await col.findOneAndUpdate(
          { key: fullKey },
          {
            $inc: { count: 1 },
            $setOnInsert: {
              key: fullKey,
              resetTime: windowEnds,
              expiresAt,
            },
          },
          { upsert: true, returnDocument: 'after' }
        )

        if (doc) {
          return { count: doc.count, resetTime: doc.resetTime }
        }
      } catch (err) {
        if (!isDuplicateKeyError(err) || attempt === 2) throw err
      }
    }

    return { count: 1, resetTime: windowEnds }
  }

  async get(key: string): Promise<RateLimitHit | undefined> {
    const doc = await rateLimitsCol().findOne({ key: this.scopedKey(key) })
    if (!doc || doc.resetTime <= Date.now()) return undefined
    return { count: doc.count, resetTime: doc.resetTime }
  }

  async reset(key: string): Promise<void> {
    await rateLimitsCol().deleteOne({ key: this.scopedKey(key) })
  }
}
