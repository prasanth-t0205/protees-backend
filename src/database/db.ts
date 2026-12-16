import { MongoClient, type Document } from 'mongodb'
import { mongoPoolOptions, registerDatabase } from 'exisjs/database'
import { env } from '../config/env'

const { autoIndex: _autoIndex, ...poolOptions } = mongoPoolOptions()

export const mongoClient = new MongoClient(env.MONGODB_URI, poolOptions)
export const db = mongoClient.db(env.MONGODB_DB)

export function getCollection<TSchema extends Document = Document>(name: string) {
  return db.collection<TSchema>(name)
}

export const collections = {
  users: getCollection('users'),
  categories: getCollection('categories'),
  shades: getCollection('shades'),
  products: getCollection('products'),
  orders: getCollection('orders'),
  settings: getCollection('settings'),
  rateLimits: getCollection('rate_limits'),
  passwordResets: getCollection('password_resets'),
}

registerDatabase({
  name: 'mongodb',
  connect: async () => {
    await mongoClient.connect()
    await db.command({ ping: 1 })
  },
  disconnect: async () => {
    await mongoClient.close()
  },
  isHealthy: async () => {
    const res = await db.command({ ping: 1 })
    return res.ok === 1
  },
})
