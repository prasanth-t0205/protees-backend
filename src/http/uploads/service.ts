import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { HttpError } from 'exisjs/error'
import {
  sniffAndSanitizeImage,
  type SniffedImage,
} from '../../common/utils/image-sniff'

export const UPLOADS_DIR = path.resolve(process.cwd(), 'storage')
export const MAX_UPLOAD_FILES = 4

const SAFE_FILENAME_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|webp|gif|bmp|ico|tiff|avif|heic|svg)$/i

const EXT_TO_MIME: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  bmp: 'image/bmp',
  ico: 'image/x-icon',
  tiff: 'image/tiff',
  avif: 'image/avif',
  heic: 'image/heic',
  svg: 'image/svg+xml',
}

function resolveSafeUploadPath(rawFilename: string): {
  resolved: string
  ext: string
  mime: string
} {
  const clean = rawFilename.trim()
  const match = clean.match(SAFE_FILENAME_RE)
  if (!match) {
    throw HttpError.badRequest('Invalid uploaded filename')
  }

  const ext = match[1].toLowerCase()
  const resolved = path.resolve(UPLOADS_DIR, clean)
  if (!resolved.startsWith(UPLOADS_DIR + path.sep)) {
    throw HttpError.badRequest('Invalid uploaded file path')
  }

  return { resolved, ext, mime: EXT_TO_MIME[ext] ?? 'application/octet-stream' }
}

export interface RawUploadedFile {
  filename: string
  mimetype: string
  size: number
  buffer?: Buffer
  data?: Buffer
}

export interface UploadedImageInfo {
  filename: string
  url: string
  mime: string
  size: number
}

export async function saveUploadedImages(
  files: RawUploadedFile[]
): Promise<UploadedImageInfo[]> {
  if (files.length === 0) {
    throw HttpError.badRequest(
      'Please attach at least one image file in field "images" or "image"'
    )
  }
  if (files.length > MAX_UPLOAD_FILES) {
    throw HttpError.badRequest(
      `A maximum of ${MAX_UPLOAD_FILES} images may be uploaded at once`
    )
  }

  // Verify every file's actual magic bytes before writing anything to disk
  const validated: Array<{ filename: string; sniffed: SniffedImage }> = []
  for (const file of files) {
    const rawBuffer = file.buffer ?? file.data
    const sniffed = rawBuffer ? sniffAndSanitizeImage(rawBuffer) : null
    if (!sniffed) {
      throw HttpError.badRequest(
        `File "${file.filename}" is not a recognized image format (PNG, JPG, WebP, GIF, AVIF, HEIC, BMP, TIFF, ICO, or SVG)`
      )
    }
    validated.push({
      filename: `${crypto.randomUUID()}.${sniffed.ext}`,
      sniffed,
    })
  }

  await fs.mkdir(UPLOADS_DIR, { recursive: true })

  const saved: UploadedImageInfo[] = []
  for (const item of validated) {
    const destPath = path.join(UPLOADS_DIR, item.filename)
    await fs.writeFile(destPath, item.sniffed.buffer)
    saved.push({
      filename: item.filename,
      url: `/uploads/${item.filename}`,
      mime: item.sniffed.mime,
      size: item.sniffed.buffer.length,
    })
  }

  return saved
}

export async function readUploadedImage(
  rawFilename: string
): Promise<{ buffer: Buffer; mime: string; ext: string }> {
  const { resolved, ext, mime } = resolveSafeUploadPath(rawFilename)
  try {
    const buffer = await fs.readFile(resolved)
    return { buffer, mime, ext }
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      throw HttpError.notFound('Uploaded image')
    }
    throw err
  }
}

export async function deleteUploadedImage(
  rawFilename: string
): Promise<boolean> {
  const { resolved } = resolveSafeUploadPath(rawFilename)

  try {
    await fs.unlink(resolved)
    return true
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code
    if (code === 'ENOENT') {
      throw HttpError.notFound('Uploaded image')
    }
    throw err
  }
}

/**
 * Extracts a safe UUID filename when `rawUrl` points to `/uploads/<filename>` (relative or absolute).
 * Returns `null` for external CDN URLs or malformed paths.
 */
export function extractUploadFilename(rawUrl: string): string | null {
  const trimmed = rawUrl.trim()
  if (!trimmed) return null

  let pathname = trimmed
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      pathname = new URL(trimmed).pathname
    } catch {
      return null
    }
  }

  const match = pathname.match(/^\/uploads\/([^/?#]+)$/)
  if (!match) return null

  const candidate = decodeURIComponent(match[1])
  return SAFE_FILENAME_RE.test(candidate) ? candidate : null
}

/**
 * Best-effort unlink for a list of managed upload filenames (ignores missing files).
 */
export async function tryDeleteUploadedFiles(
  filenames: string[]
): Promise<number> {
  const unique = [
    ...new Set(filenames.filter((name) => SAFE_FILENAME_RE.test(name))),
  ]
  let removed = 0

  for (const filename of unique) {
    const { resolved } = resolveSafeUploadPath(filename)
    try {
      await fs.unlink(resolved)
      removed += 1
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err
    }
  }

  return removed
}

/**
 * Deletes local files in `storage/` that are no longer referenced by any catalog item
 * and are older than `minAgeMs` (default 24h grace period so in-progress uploads aren't removed).
 */
export async function cleanupOrphanUploads(
  referencedUrls: string[],
  options: { minAgeMs?: number; now?: Date } = {}
): Promise<number> {
  const minAgeMs = options.minAgeMs ?? 24 * 60 * 60 * 1000
  const cutoffMs = (options.now ?? new Date()).getTime() - minAgeMs

  const referencedFilenames = new Set(
    referencedUrls
      .map((url) => extractUploadFilename(url))
      .filter((name): name is string => name !== null)
  )

  let entries: string[]
  try {
    entries = await fs.readdir(UPLOADS_DIR)
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return 0
    throw err
  }

  const staleOrphans: string[] = []
  for (const entry of entries) {
    if (!SAFE_FILENAME_RE.test(entry) || referencedFilenames.has(entry))
      continue
    try {
      const stats = await fs.stat(path.join(UPLOADS_DIR, entry))
      if (stats.isFile() && stats.mtimeMs <= cutoffMs) {
        staleOrphans.push(entry)
      }
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') throw err
    }
  }

  return tryDeleteUploadedFiles(staleOrphans)
}
