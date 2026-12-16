export interface SniffedImage {
  ext: 'png' | 'jpg' | 'webp' | 'gif' | 'bmp' | 'ico' | 'tiff' | 'avif' | 'heic' | 'svg'
  mime: string
  buffer: Buffer
}

const ISOBMFF_AVIF = new Set(['avif', 'avis'])
const ISOBMFF_HEIC = new Set(['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'mif1', 'msf1'])

function hasAscii(buf: Buffer, offset: number, text: string): boolean {
  if (buf.length < offset + text.length) return false
  return buf.subarray(offset, offset + text.length).toString('ascii') === text
}

/**
 * Strips potentially dangerous script/event/embed elements from uploaded SVGs
 * so uploaded vector graphics cannot execute JavaScript.
 */
export function sanitizeSvg(rawSvg: string): string {
  return rawSvg
    .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, '')
    .replace(/<foreignObject[\s\S]*?>[\s\S]*?<\/foreignObject>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\s(?:href|xlink:href)\s*=\s*(?:"\s*javascript:[^"]*"|'\s*javascript:[^']*')/gi, '')
}

/**
 * Verifies real image file headers (magic bytes) rather than trusting client MIME types or extensions.
 */
export function sniffAndSanitizeImage(buffer: Buffer): SniffedImage | null {
  if (!buffer || buffer.length < 4) return null

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { ext: 'png', mime: 'image/png', buffer }
  }

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg', buffer }
  }

  // GIF87a / GIF89a
  if (hasAscii(buffer, 0, 'GIF87a') || hasAscii(buffer, 0, 'GIF89a')) {
    return { ext: 'gif', mime: 'image/gif', buffer }
  }

  // WebP: RIFF....WEBP
  if (buffer.length >= 12 && hasAscii(buffer, 0, 'RIFF') && hasAscii(buffer, 8, 'WEBP')) {
    return { ext: 'webp', mime: 'image/webp', buffer }
  }

  // BMP: BM
  if (buffer[0] === 0x42 && buffer[1] === 0x4d) {
    return { ext: 'bmp', mime: 'image/bmp', buffer }
  }

  // ICO: 00 00 01 00
  if (buffer[0] === 0x00 && buffer[1] === 0x00 && buffer[2] === 0x01 && buffer[3] === 0x00) {
    return { ext: 'ico', mime: 'image/x-icon', buffer }
  }

  // TIFF: II*\0 or MM\0*
  if (
    (buffer[0] === 0x49 && buffer[1] === 0x49 && buffer[2] === 0x2a && buffer[3] === 0x00) ||
    (buffer[0] === 0x4d && buffer[1] === 0x4d && buffer[2] === 0x00 && buffer[3] === 0x2a)
  ) {
    return { ext: 'tiff', mime: 'image/tiff', buffer }
  }

  // AVIF / HEIC / HEIF (ISO Base Media File Format: ....ftyp<brand>)
  if (buffer.length >= 12 && hasAscii(buffer, 4, 'ftyp')) {
    const brand = buffer.subarray(8, 12).toString('ascii')
    if (ISOBMFF_AVIF.has(brand)) {
      return { ext: 'avif', mime: 'image/avif', buffer }
    }
    if (ISOBMFF_HEIC.has(brand)) {
      return { ext: 'heic', mime: 'image/heic', buffer }
    }
  }

  // SVG: XML text beginning with <svg or <?xml ... <svg
  const head = buffer.subarray(0, 512).toString('utf8').trimStart()
  if (head.startsWith('<svg') || (head.startsWith('<?xml') && /<svg[\s>]/i.test(head))) {
    const sanitized = sanitizeSvg(buffer.toString('utf8'))
    if (!/<svg[\s>]/i.test(sanitized)) return null
    return { ext: 'svg', mime: 'image/svg+xml', buffer: Buffer.from(sanitized, 'utf8') }
  }

  return null
}
