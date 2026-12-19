import { NextRequest, NextResponse } from 'next/server';
import { Redis } from '@upstash/redis';

const redis = Redis.fromEnv();

const MAX_REQUESTS = Number(process.env.PASSWORD_RESET_RATE_LIMIT_MAX ?? 5);
const WINDOW_SECONDS = Number(process.env.PASSWORD_RESET_RATE_LIMIT_WINDOW_SECONDS ?? 3600);

function getClientIp(req: NextRequest): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) return forwarded.split(',')[0].trim();
  return req.headers.get('x-real-ip') ?? 'unknown';
}

function rateLimitResponse(retryAfter: number): NextResponse {
  return NextResponse.json(
    { error: 'Too many password reset requests. Please try again later.' },
    { status: 429, headers: { 'Retry-After': String(retryAfter) } }
  );
}

export async function POST(req: NextRequest) {
  let body: { email?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }

  const email = body.email?.trim().toLowerCase();
  if (!email) {
    return NextResponse.json({ error: 'Email is required' }, { status: 400 });
  }

  const key = `rate_limit:password_reset:${email}`;

  try {
    const count = await redis.incr(key);
    if (count === 1) {
      await redis.expire(key, WINDOW_SECONDS);
    }

    if (count > MAX_REQUESTS) {
      const ttl = await redis.ttl(key);
      const retryAfter = ttl > 0 ? ttl : WINDOW_SECONDS;
      return rateLimitResponse(retryAfter);
    }
  } catch (err) {
    console.error('Password reset rate limit check failed:', err);
  }

  // TODO: trigger password reset email flow for the given email.
  return NextResponse.json(
    { message: 'If an account exists for that email, a reset link has been sent.' },
    { status: 200 }
  );
}
