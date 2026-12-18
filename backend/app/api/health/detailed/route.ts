import { NextRequest, NextResponse } from 'next/server';
import { Client } from 'pg';
import Redis from 'ioredis';
import { S3Client, HeadBucketCommand } from '@aws-sdk/client-s3';

type DependencyStatus = 'up' | 'down' | 'degraded';

interface DependencyHealth {
  status: DependencyStatus;
  latency_ms: number;
  last_checked: string;
  error?: string;
}

interface DetailedHealthResponse {
  status: DependencyStatus;
  timestamp: string;
  dependencies: Record<string, DependencyHealth>;
}

const CHECK_TIMEOUT_MS = 400;

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

async function checkDependency(
  name: string,
  check: () => Promise<void>
): Promise<[string, DependencyHealth]> {
  const start = Date.now();
  const lastChecked = new Date().toISOString();
  try {
    await withTimeout(check(), CHECK_TIMEOUT_MS);
    return [
      name,
      {
        status: 'up',
        latency_ms: Date.now() - start,
        last_checked: lastChecked,
      },
    ];
  } catch (err) {
    const message = err instanceof Error ? err.message : 'unknown error';
    return [
      name,
      {
        status: message === 'timeout' ? 'degraded' : 'down',
        latency_ms: Date.now() - start,
        last_checked: lastChecked,
        error: message,
      },
    ];
  }
}

async function checkPostgres(): Promise<void> {
  const client = new Client({
    connectionString: process.env.DATABASE_URL,
    connectionTimeoutMillis: CHECK_TIMEOUT_MS,
  });
  await client.connect();
  try {
    await client.query('SELECT 1');
  } finally {
    await client.end().catch(() => undefined);
  }
}

async function checkRedis(): Promise<void> {
  const redis = new Redis(process.env.REDIS_URL || 'redis://localhost:6379', {
    connectTimeout: CHECK_TIMEOUT_MS,
    maxRetriesPerRequest: 1,
    lazyConnect: true,
  });
  try {
    await redis.connect();
    await redis.ping();
  } finally {
    redis.disconnect();
  }
}

async function checkElasticsearch(): Promise<void> {
  const url = process.env.ELASTICSEARCH_URL || 'http://localhost:9200';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CHECK_TIMEOUT_MS);
  try {
    const res = await fetch(`${url}/_cluster/health`, {
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`elasticsearch responded ${res.status}`);
    }
  } finally {
    clearTimeout(timer);
  }
}

async function checkStellarRpc(): Promise<void> {
  const url = process.env.STELLAR_RPC_URL || 'https://soroban-testnet.stellar.org';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CHECK_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getHealth' }),
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`stellar rpc responded ${res.status}`);
    }
  } finally {
    clearTimeout(timer);
  }
}

async function checkS3(): Promise<void> {
  const bucket = process.env.S3_BUCKET;
  if (!bucket) {
    throw new Error('S3_BUCKET not configured');
  }
  const client = new S3Client({
    region: process.env.AWS_REGION || 'us-east-1',
    endpoint: process.env.S3_ENDPOINT,
    forcePathStyle: Boolean(process.env.S3_ENDPOINT),
  });
  await client.send(new HeadBucketCommand({ Bucket: bucket }));
}

function isAuthorized(req: NextRequest): boolean {
  const expected = process.env.HEALTH_CHECK_API_KEY;
  if (!expected) {
    return false;
  }
  const provided =
    req.headers.get('x-api-key') ||
    req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  return provided === expected;
}

export async function GET(req: NextRequest) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const checks = await Promise.all([
    checkDependency('postgresql', checkPostgres),
    checkDependency('redis', checkRedis),
    checkDependency('elasticsearch', checkElasticsearch),
    checkDependency('stellar_rpc', checkStellarRpc),
    checkDependency('s3', checkS3),
  ]);

  const dependencies = Object.fromEntries(checks);
  const values = Object.values(dependencies);
  const anyDown = values.some((d) => d.status === 'down');
  const anyDegraded = values.some((d) => d.status === 'degraded');
  const overall: DependencyStatus = anyDown
    ? 'down'
    : anyDegraded
      ? 'degraded'
      : 'up';

  const body: DetailedHealthResponse = {
    status: overall,
    timestamp: new Date().toISOString(),
    dependencies,
  };

  return NextResponse.json(body, {
    status: overall === 'down' ? 503 : 200,
  });
}
