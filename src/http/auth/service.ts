import crypto from 'node:crypto'
import { ObjectId } from 'mongodb'
import { HttpError } from 'exisjs/error'
import { assertNotLimited, consume } from 'exisjs/middleware'
import { env } from '../../config/env'
import { getCollection } from '../../database/db'
import { hashPassword, verifyPassword } from '../../common/auth/password'
import { signAuthToken } from '../../common/auth/jwt'
import { MongoRateLimitStore } from '../../common/auth/mongo-rate-limit-store'
import { toPublicUser, type PublicUser, type UserDocument } from '../../models/Users'
import type {
  ForgotPasswordDto,
  LoginDto,
  RegisterDto,
  ResetPasswordDto,
  UpdateCredentialsDto,
} from './schema'

interface PasswordResetDocument {
  tokenHash: string
  userId: string
  email: string
  expiresAt: Date
  createdAt: Date
}

const usersCol = () => getCollection<UserDocument>('users')
const passwordResetsCol = () => getCollection<PasswordResetDocument>('password_resets')

// Persistent MongoDB-backed lockouts survive restarts and share limits across instances.
export const loginLockouts = new MongoRateLimitStore('login_lockout')
const resetRequestLimits = new MongoRateLimitStore('reset_request')
const LOCKOUT_LIMIT = { max: 5, windowMs: 15 * 60_000 }
const RESET_REQUEST_LIMIT = { max: 5, windowMs: 15 * 60_000 }
const RESET_TOKEN_TTL_MS = 15 * 60_000

function sha256Hex(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex')
}

// Precomputed dummy hash ensures constant-time work even when an email does not exist
const DUMMY_HASH =
  '00000000000000000000000000000000:' +
  '0000000000000000000000000000000000000000000000000000000000000000' +
  '0000000000000000000000000000000000000000000000000000000000000000'

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase()
}

export interface AuthResult {
  user: PublicUser
  token: string
}

export async function registerCustomer(dto: RegisterDto): Promise<AuthResult> {
  const email = normalizeEmail(dto.email)
  const col = usersCol()

  const existing = await col.findOne({ email })
  if (existing) {
    throw HttpError.conflict('An account with this email already exists')
  }

  const now = new Date()
  const passwordHash = await hashPassword(dto.password)

  const doc: UserDocument = {
    name: dto.name.trim(),
    email,
    ...(dto.phone?.trim() ? { phone: dto.phone.trim() } : {}),
    passwordHash,
    // Public registration always creates customer accounts; never accept client-supplied roles
    role: 'customer',
    createdAt: now,
    updatedAt: now,
    lastLoginAt: now,
  }

  const res = await col.insertOne(doc)
  const user = toPublicUser({ ...doc, _id: res.insertedId })
  const token = await signAuthToken({
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
  })

  return { user, token }
}

export async function loginUser(dto: LoginDto): Promise<AuthResult> {
  const email = normalizeEmail(dto.email)
  const lockoutKey = `login:${email}`

  await assertNotLimited(loginLockouts, lockoutKey, LOCKOUT_LIMIT)

  const col = usersCol()
  const doc = await col.findOne({ email })
  const valid = await verifyPassword(dto.password, doc?.passwordHash ?? DUMMY_HASH)

  if (!doc || !valid) {
    await consume(loginLockouts, lockoutKey, LOCKOUT_LIMIT)
    throw HttpError.unauthorized('Invalid email or password')
  }

  await loginLockouts.reset(lockoutKey)

  const now = new Date()
  await col.updateOne({ _id: doc._id }, { $set: { lastLoginAt: now } })

  const user = toPublicUser({ ...doc, _id: doc._id!, lastLoginAt: now })
  const token = await signAuthToken({
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
  })

  return { user, token }
}

export async function getCurrentUser(userId: string): Promise<PublicUser> {
  if (!ObjectId.isValid(userId)) {
    throw HttpError.unauthorized('Invalid user session')
  }

  const doc = await usersCol().findOne({ _id: new ObjectId(userId) })
  if (!doc) {
    throw HttpError.unauthorized('User account no longer exists')
  }

  return toPublicUser(doc)
}

export async function updateUserCredentials(userId: string, dto: UpdateCredentialsDto): Promise<AuthResult> {
  if (!ObjectId.isValid(userId)) {
    throw HttpError.unauthorized('Invalid user session')
  }

  const col = usersCol()
  const current = await col.findOne({ _id: new ObjectId(userId) })
  if (!current) {
    throw HttpError.unauthorized('User account no longer exists')
  }

  const valid = await verifyPassword(dto.currentPassword, current.passwordHash)
  if (!valid) {
    throw HttpError.forbidden('Current password is incorrect')
  }

  const nextEmail = dto.email ? normalizeEmail(dto.email) : current.email
  if (nextEmail !== current.email) {
    const conflict = await col.findOne({ email: nextEmail, _id: { $ne: current._id } })
    if (conflict) {
      throw HttpError.conflict('An account with this email already exists')
    }
  }

  const nextPasswordHash = dto.newPassword ? await hashPassword(dto.newPassword) : current.passwordHash
  const nextName = dto.name?.trim() || current.name

  const updated = await col.findOneAndUpdate(
    { _id: current._id },
    {
      $set: {
        email: nextEmail,
        name: nextName,
        passwordHash: nextPasswordHash,
        updatedAt: new Date(),
      },
    },
    { returnDocument: 'after' }
  )

  if (!updated) throw HttpError.notFound('User')

  const user = toPublicUser(updated)
  const token = await signAuthToken({
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
  })

  return { user, token }
}

export async function requestPasswordReset(
  dto: ForgotPasswordDto
): Promise<{ resetToken?: string }> {
  const email = normalizeEmail(dto.email)
  await consume(resetRequestLimits, `reset:${email}`, RESET_REQUEST_LIMIT)

  const user = await usersCol().findOne({ email })
  if (!user || !user._id) {
    // Perform uniform hash work so timing doesn't leak whether an account exists.
    sha256Hex(email)
    return {}
  }

  const rawToken = crypto.randomBytes(32).toString('base64url')
  const tokenHash = sha256Hex(rawToken)
  const now = new Date()
  const expiresAt = new Date(now.getTime() + RESET_TOKEN_TTL_MS)
  const userId = user._id.toHexString()

  const col = passwordResetsCol()
  await col.deleteMany({ userId })
  await col.insertOne({
    tokenHash,
    userId,
    email: user.email,
    expiresAt,
    createdAt: now,
  })

  if (env.NODE_ENV === 'development') {
    console.info(`[Auth] Password reset token generated for ${user.email}: ${rawToken}`)
  }

  return env.NODE_ENV === 'test' ? { resetToken: rawToken } : {}
}

export async function resetPasswordWithToken(dto: ResetPasswordDto): Promise<void> {
  const tokenHash = sha256Hex(dto.token.trim())
  const now = new Date()

  const record = await passwordResetsCol().findOneAndDelete({
    tokenHash,
    expiresAt: { $gt: now },
  })

  if (!record || !ObjectId.isValid(record.userId)) {
    throw HttpError.badRequest('Password reset token is invalid or has expired')
  }

  const nextPasswordHash = await hashPassword(dto.newPassword)
  const updateResult = await usersCol().updateOne(
    { _id: new ObjectId(record.userId) },
    { $set: { passwordHash: nextPasswordHash, updatedAt: now } }
  )

  if (updateResult.matchedCount === 0) {
    throw HttpError.notFound('User account no longer exists')
  }

  await loginLockouts.reset(`login:${record.email}`)
}

export async function resetAuthLockout(email: string) {
  const clean = normalizeEmail(email)
  await Promise.all([
    loginLockouts.reset(`login:${clean}`),
    resetRequestLimits.reset(`reset:${clean}`),
  ])
}
