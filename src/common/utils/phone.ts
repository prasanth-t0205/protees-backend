/**
 * Strips non-digit characters from a phone string.
 */
export function normalizePhoneDigits(phone: string): string {
  return phone.replace(/\D/g, '')
}

/**
 * Extracts the trailing 10 digits for canonical phone matching across formats
 * such as `+91 90808 99255`, `09080899255`, and `9080899255`.
 */
export function lastTenPhoneDigits(phone: string): string {
  const digits = normalizePhoneDigits(phone)
  return digits.length > 10 ? digits.slice(-10) : digits
}

/**
 * Validates that a phone string contains between 10 and 15 digits.
 */
export function isValidPhoneNumber(phone: string): boolean {
  const digits = normalizePhoneDigits(phone)
  return digits.length >= 10 && digits.length <= 15
}
