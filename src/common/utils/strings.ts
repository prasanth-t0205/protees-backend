export const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/

export function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

export function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

export function normalizeHex(hex: string): string {
  return hex.trim().toUpperCase()
}

export function stripDocumentId<T extends { _id: { toHexString(): string } }>(
  doc: T
): Omit<T, '_id'> & { id: string } {
  const { _id, ...rest } = doc
  return {
    id: _id.toHexString(),
    ...rest,
  }
}
