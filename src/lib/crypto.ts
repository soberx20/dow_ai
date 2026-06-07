import crypto from 'crypto';

// Get secrets from environment variables (with development fallbacks)
const PII_HASH_KEY = process.env.PII_HASH_KEY || 'default-fallback-hash-key-at-least-32-chars-long';

/**
 * Normalizes a phone number to standard format (digits only, keeping leading + if present)
 */
export function normalizePhoneNumber(phone: string): string {
  if (!phone) return '';
  // Keep only digits and the '+' character
  let cleaned = phone.trim().replace(/[^\d+]/g, '');
  
  // If number starts with 03 and has 11 digits, normalize to standard format (e.g. +923...)
  // This is typical for Pakistani phone numbers
  if (cleaned.startsWith('03') && cleaned.length === 11) {
    cleaned = '+92' + cleaned.substring(1);
  } else if (cleaned.startsWith('3') && cleaned.length === 10) {
    cleaned = '+92' + cleaned;
  }
  
  return cleaned;
}

/**
 * Normalizes a Pakistani CNIC to digits only (13 digits)
 */
export function normalizeCNIC(cnic: string): string {
  if (!cnic) return '';
  // Keep only digits
  return cnic.trim().replace(/\D/g, '');
}

/**
 * Generates a deterministic SHA256 HMAC hash of a string.
 * This is used as a "Blind Index" to query encrypted data in O(1) time
 * without ever exposing or decrypting the raw value in query conditions.
 */
export function generateBlindHash(value: string): string {
  return crypto
    .createHmac('sha256', PII_HASH_KEY)
    .update(value)
    .digest('hex');
}

/**
 * Generates a random 6-character alphanumeric token (uppercase letters and digits).
 * Prevents visually ambiguous characters (like 0, O, 1, I) if needed, but standard alpha-numeric is requested.
 */
export function generateToken(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // Custom set avoiding ambiguous chars (O, 0, I, 1)
  let result = '';
  const bytes = crypto.randomBytes(6);
  for (let i = 0; i < 6; i++) {
    result += chars[bytes[i] % chars.length];
  }
  return result;
}
