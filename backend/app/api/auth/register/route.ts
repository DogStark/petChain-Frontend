import { NextRequest, NextResponse } from 'next/server';
import { Redis } from '@upstash/redis';

const redis = Redis.fromEnv();

const LOGIN_LIMIT = Number(process.env.AUTH_LOGIN_RATE_LIMIT ?? 10);
const LOGIN_WINDOW_SECONDS = Number(process.env.AUTH_LOGIN_RATE_WINDOW_SECONDS ?? 900);
const LOGIN_BACKOFF_THRESHOLD = Number(process.env.AUTH_LOGIN_BACKOFF_THRESHOLD ?? 5);
const LOGIN_BACKOFF_BASE_SECONDS = Number(process.env.AUTH_LOGIN_BACKOFF_BASE_SECONDS ?? 30);
const LOGIN_BACKOFF_MAX_SECONDS = Number(process.env.AUTH_LOGIN_BACKOFF_MAX_SECONDS ?? 900);

const RESET_LIMIT = Number(process.env.AUTH_PASSWORD_RESET_RATE_LIMIT ?? 5);
const RESET_WINDOW_SECONDS = Number(process.env.AUTH_PASSWORD_RESET_RATE_WINDOW_SECONDS ?? 3600);

function getClientIp(req: NextRequest): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim();
  return req.headers.get('x-real-ip') ?? 'unknown';
}

function rateLimitResponse(retryAfterSeconds: number, message: string) {
  return NextResponse.json(
    { error: message },
    {
      status: 429,
      headers: { 'Retry-After': String(Math.max(1, Math.ceil(retryAfterSeconds))) },
    }
  );
}

async function checkLoginRateLimit(ip: string): Promise<NextResponse | null> {
  const key = `ratelimit:login:${ip}`;
  const count = await redis.incr(key);
  if (count === 1) {
    await redis.expire(key, LOGIN_WINDOW_SECONDS);
  }
  const ttl = await redis.ttl(key);
  const retryAfter = ttl > 0 ? ttl : LOGIN_WINDOW_SECONDS;

  if (count > LOGIN_LIMIT) {
    return rateLimitResponse(retryAfter, 'Too many login attempts. Please try again later.');
  }

  if (count > LOGIN_BACKOFF_THRESHOLD) {
    const failures = count - LOGIN_BACKOFF_THRESHOLD;
    const backoff = Math.min(
      LOGIN_BACKOFF_BASE_SECONDS * Math.pow(2, failures - 1),
      LOGIN_BACKOFF_MAX_SECONDS
    );
    const backoffKey = `ratelimit:login:backoff:${ip}`;
    const existing = await redis.get<number>(backoffKey);
    if (existing && existing > 0) {
      return rateLimitResponse(existing, 'Too many failed login attempts. Please wait before retrying.');
    }
    await redis.set(backoffKey, backoff, { ex: backoff });
  }

  return null;
}

async function checkPasswordResetRateLimit(email: string): Promise<NextResponse | null> {
  const key = `ratelimit:password-reset:${email.toLowerCase()}`;
  const count = await redis.incr(key);
  if (count === 1) {
    await redis.expire(key, RESET_WINDOW_SECONDS);
  }
  const ttl = await redis.ttl(key);
  const retryAfter = ttl > 0 ? ttl : RESET_WINDOW_SECONDS;

  if (count > RESET_LIMIT) {
    return rateLimitResponse(retryAfter, 'Too many password reset requests. Please try again later.');
  }

  return null;
}

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const loginLimited = await checkLoginRateLimit(ip);
  if (loginLimited) return loginLimited;

  let body: { email?: string; password?: string; name?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }

  const { email, password, name } = body;
  if (!email || !password) {
    return NextResponse.json({ error: 'Email and password are required' }, { status: 400 });
  }

  const resetLimited = await checkPasswordResetRateLimit(email);
  if (resetLimited) return resetLimited;

  // Registration logic would be handled here.
  return NextResponse.json({ message: 'Registration successful', user: { email, name } }, { status: 201 });
}
