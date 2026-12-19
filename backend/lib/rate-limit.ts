import type { NextApiRequest, NextApiResponse } from "next";
import Redis from "ioredis";

/**
 * Redis-backed rate limiting for authentication endpoints.
 *
 * Environment variables (all optional, sensible defaults applied):
 *   REDIS_URL                       - Redis connection string
 *   RATE_LIMIT_LOGIN_MAX            - max login attempts per IP per window (default 10)
 *   RATE_LIMIT_LOGIN_WINDOW_SECONDS - login window in seconds (default 900 = 15 min)
 *   RATE_LIMIT_LOGIN_BACKOFF_AFTER  - failures before exponential backoff kicks in (default 5)
 *   RATE_LIMIT_RESET_MAX            - max password-reset requests per email per window (default 5)
 *   RATE_LIMIT_RESET_WINDOW_SECONDS - password-reset window in seconds (default 3600 = 1 hour)
 */

const LOGIN_MAX = parseInt(process.env.RATE_LIMIT_LOGIN_MAX ?? "10", 10);
const LOGIN_WINDOW_SECONDS = parseInt(
  process.env.RATE_LIMIT_LOGIN_WINDOW_SECONDS ?? "900",
  10
);
const LOGIN_BACKOFF_AFTER = parseInt(
  process.env.RATE_LIMIT_LOGIN_BACKOFF_AFTER ?? "5",
  10
);
const RESET_MAX = parseInt(process.env.RATE_LIMIT_RESET_MAX ?? "5", 10);
const RESET_WINDOW_SECONDS = parseInt(
  process.env.RATE_LIMIT_RESET_WINDOW_SECONDS ?? "3600",
  10
);

let redis: Redis | null = null;

function getRedis(): Redis {
  if (!redis) {
    redis = new Redis(process.env.REDIS_URL ?? "redis://localhost:6379", {
      maxRetriesPerRequest: 1,
      lazyConnect: false,
    });
  }
  return redis;
}

export function getClientIp(req: NextApiRequest): string {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.length > 0) {
    return forwarded.split(",")[0].trim();
  }
  if (Array.isArray(forwarded) && forwarded.length > 0) {
    return forwarded[0].split(",")[0].trim();
  }
  return req.socket?.remoteAddress ?? "unknown";
}

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
  remaining: number;
}

/**
 * Fixed-window counter in Redis. Returns whether the request is allowed and,
 * when blocked, how many seconds until the window resets.
 */
async function consume(
  key: string,
  max: number,
  windowSeconds: number
): Promise<RateLimitResult> {
  const client = getRedis();
  const count = await client.incr(key);
  if (count === 1) {
    await client.expire(key, windowSeconds);
  }
  const ttl = await client.ttl(key);
  const retryAfterSeconds = ttl > 0 ? ttl : windowSeconds;
  return {
    allowed: count <= max,
    retryAfterSeconds,
    remaining: Math.max(0, max - count),
  };
}

/**
 * Login rate limit: max attempts per IP per window, with exponential backoff
 * applied after a configurable number of failures.
 */
export async function checkLoginRateLimit(
  req: NextApiRequest
): Promise<RateLimitResult> {
  const ip = getClientIp(req);
  const key = `ratelimit:login:${ip}`;
  const result = await consume(key, LOGIN_MAX, LOGIN_WINDOW_SECONDS);

  if (!result.allowed) {
    return result;
  }

  // Exponential backoff after N failures: 2^(failures - threshold) seconds.
  const failures = await getRedis().get(`ratelimit:login:failures:${ip}`);
  const failureCount = failures ? parseInt(failures, 10) : 0;
  if (failureCount >= LOGIN_BACKOFF_AFTER) {
    const backoffSeconds = Math.min(
      2 ** (failureCount - LOGIN_BACKOFF_AFTER),
      LOGIN_WINDOW_SECONDS
    );
    const lastFailure = await getRedis().get(
      `ratelimit:login:lastfailure:${ip}`
    );
    const elapsed = lastFailure
      ? Math.floor((Date.now() - parseInt(lastFailure, 10)) / 1000)
      : backoffSeconds;
    if (elapsed < backoffSeconds) {
      return {
        allowed: false,
        retryAfterSeconds: backoffSeconds - elapsed,
        remaining: 0,
      };
    }
  }

  return result;
}

/** Record a failed login attempt to drive exponential backoff. */
export async function recordLoginFailure(req: NextApiRequest): Promise<void> {
  const ip = getClientIp(req);
  const client = getRedis();
  const failuresKey = `ratelimit:login:failures:${ip}`;
  const lastFailureKey = `ratelimit:login:lastfailure:${ip}`;
  await client.incr(failuresKey);
  await client.expire(failuresKey, LOGIN_WINDOW_SECONDS);
  await client.set(lastFailureKey, String(Date.now()), "EX", LOGIN_WINDOW_SECONDS);
}

/** Clear failure state after a successful login. */
export async function clearLoginFailures(req: NextApiRequest): Promise<void> {
  const ip = getClientIp(req);
  const client = getRedis();
  await client.del(`ratelimit:login:failures:${ip}`);
  await client.del(`ratelimit:login:lastfailure:${ip}`);
}

/**
 * Password-reset rate limit: max requests per email per window.
 */
export async function checkPasswordResetRateLimit(
  email: string
): Promise<RateLimitResult> {
  const normalized = email.trim().toLowerCase();
  const key = `ratelimit:reset:${normalized}`;
  return consume(key, RESET_MAX, RESET_WINDOW_SECONDS);
}

/**
 * Send a 429 response with a Retry-After header when a limit is exceeded.
 */
export function sendRateLimitResponse(
  res: NextApiResponse,
  result: RateLimitResult
): void {
  res.setHeader("Retry-After", String(result.retryAfterSeconds));
  res.status(429).json({
    error: "Too many requests. Please try again later.",
    retryAfter: result.retryAfterSeconds,
  });
}
