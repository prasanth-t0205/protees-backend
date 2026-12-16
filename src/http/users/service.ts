import { ObjectId } from 'mongodb'
import { HttpError } from 'exisjs/error'
import { getCollection } from '../../database/db'
import { hashPassword } from '../../common/auth/password'
import { toPublicUser, type PublicUser, type UserDocument } from '../../models/Users'
import type { CreateUserDto } from './schema'

const usersCol = () => getCollection<UserDocument>('users')

export async function createUser(userDto: CreateUserDto): Promise<PublicUser> {
  const email = userDto.email.trim().toLowerCase()
  const col = usersCol()

  const existing = await col.findOne({ email })
  if (existing) {
    throw HttpError.conflict('A user with this email already exists')
  }

  const now = new Date()
  const passwordHash = await hashPassword(userDto.password)
  const doc: UserDocument = {
    name: userDto.name.trim(),
    email,
    passwordHash,
    role: 'customer',
    createdAt: now,
    updatedAt: now,
  }

  const result = await col.insertOne(doc)
  return toPublicUser({ ...doc, _id: result.insertedId })
}

export async function getUsers(): Promise<PublicUser[]> {
  const docs = await usersCol().find().sort({ createdAt: -1 }).toArray()
  return docs.map(toPublicUser)
}

export async function getUserById(id: string): Promise<PublicUser> {
  if (!ObjectId.isValid(id)) {
    throw HttpError.notFound('User')
  }
  const user = await usersCol().findOne({ _id: new ObjectId(id) })
  if (!user) throw HttpError.notFound('User')
  return toPublicUser(user)
}
