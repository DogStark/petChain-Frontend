import { NextRequest, NextResponse } from 'next/server';
import { Redis } from '@upstash/redis';

const redis = Redis.fromEnv();

const LOGIN_WINDOW_SECONDS = Number(process.env.LOGIN_RATE_LIMIT_WINDOW_SECONDS ?? 15 * 60);
const LOGIN_MAX_ATTEMPTS = Number(process.env.LOGIN_RATE_LIMIT_MAX_ATTEMPTS ?? 10);
const LOGIN_BACKOFF_THRESHOLD = Number(process.env.LOGIN_BACKOFF_THRESHOLD ?? 5);
const LOGIN_BACKOFF_BASE_SECONDS = Number(process.env.LOGIN_BACKOFF_BASE_SECONDS ?? 30);
const LOGIN_BACKOFF_MAX_SECONDS = Number(process.env.LOGIN_BACKOFF_MAX_SECONDS ?? 15 * 60);

function getClientIp(req: NextRequest): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) {
    return forwarded.split(',')[0].trim();
  }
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

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const attemptKey = `auth:login:attempts:${ip}`;
  const backoffKey = `auth:login:backoff:${ip}`;

  const backoffUntil = await redis.get<number>(backoffKey);
  if (backoffUntil && Date.now() < backoffUntil) {
    const retryAfter = (backoffUntil - Date.now()) / 1000;
    return rateLimitResponse(retryAfter, 'Too many failed login attempts. Please try again later.');
  }

  const attempts = await redis.incr(attemptKey);
  if (attempts === 1) {
    await redis.expire(attemptKey, LOGIN_WINDOW_SECONDS);
  }

  if (attempts > LOGIN_MAX_ATTEMPTS) {
    const ttl = await redis.ttl(attemptKey);
    return rateLimitResponse(ttl > 0 ? ttl : LOGIN_WINDOW_SECONDS, 'Too many login attempts. Please try again later.');
  }

  let body: { email?: string; password?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }

  const { email, password } = body;
  if (!email || !password) {
    return NextResponse.json({ error: 'Email and password are required' }, { status: 400 });
  }

  const authResult = await authenticateUser(email, password);

  if (!authResult) {
    const failures = await redis.incr(attemptKey);
    if (failures === 1) {
      await redis.expire(attemptKey, LOGIN_WINDOW_SECONDS);
    }

    if (failures > LOGIN_BACKOFF_THRESHOLD) {
      const exponent = failures - LOGIN_BACKOFF_THRESHOLD;
      const backoffSeconds = Math.min(
        LOGIN_BACKOFF_BASE_SECONDS * Math.pow(2, exponent - 1),
        LOGIN_BACKOFF_MAX_SECONDS
      );
      await redis.set(backoffKey, Date.now() + backoffSeconds * 1000, { ex: backoffSeconds });
      return rateLimitResponse(backoffSeconds, 'Too many failed login attempts. Please try again later.');
    }

    return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 });
  }

  await redis.del(attemptKey, backoffKey);

  return NextResponse.json({ user: authResult });
}

async function authenticateUser(email: string, password: string) {
  // Existing authentication logic is expected to be provided by the application.
  // This placeholder preserves the route contract while rate limiting is enforced.
  const { verifyCredentials } = await import('@/lib/auth');
  return verifyCredentials(email, password);
}
