/**
 * Simple in-memory rate limiter for Next.js App Router API Routes.
 * In production, this can be swapped with Upstash Redis or similar distributed cache.
 */

interface LimitEntry {
  count: number;
  resetTime: number;
}

const rateLimitCache = new Map<string, LimitEntry>();

// Limit: 60 requests per minute
const LIMIT = 60;
const WINDOW_MS = 60 * 1000;

export function rateLimiter(ip: string) {
  const now = Date.now();
  const record = rateLimitCache.get(ip);

  if (!record || now > record.resetTime) {
    const newRecord = {
      count: 1,
      resetTime: now + WINDOW_MS,
    };
    rateLimitCache.set(ip, newRecord);
    return {
      success: true,
      limit: LIMIT,
      remaining: LIMIT - 1,
      reset: Math.ceil((newRecord.resetTime - now) / 1000), // seconds remaining
    };
  }

  if (record.count >= LIMIT) {
    return {
      success: false,
      limit: LIMIT,
      remaining: 0,
      reset: Math.ceil((record.resetTime - now) / 1000), // seconds remaining
    };
  }

  record.count += 1;
  return {
    success: true,
    limit: LIMIT,
    remaining: LIMIT - record.count,
    reset: Math.ceil((record.resetTime - now) / 1000),
  };
}
