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

const HEALTH_CHECK_TIMEOUT_MS = 400;

/**
 * @swagger
 * /api/health:
 *   get:
 *     tags:
 *       - Health
 *     summary: Detailed dependency health check
 *     description: >-
 *       Returns the health status of all backend dependencies (PostgreSQL, Redis,
 *       Elasticsearch, Stellar RPC, and S3). Requires an API key via the
 *       `x-api-key` header or `Authorization: Bearer <key>`.
 *     security:
 *       - ApiKeyAuth: []
 *       - BearerAuth: []
 *     responses:
 *       200:
 *         description: All or some dependencies are reachable (status up or degraded).
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/DetailedHealthResponse'
 *       400:
 *         description: Bad request.
 *       401:
 *         description: Unauthorized - missing or invalid API key.
 *       403:
 *         description: Forbidden.
 *       404:
 *         description: Not found.
 *       500:
 *         description: Internal server error.
 *       503:
 *         description: All dependencies are down.
 *         content:
 *           application/json:
 *             schema:
 *               $ref: '#/components/schemas/DetailedHealthResponse'
 */
function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timed out after ${ms}ms`)), ms);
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
    await withTimeout(check(), HEALTH_CHECK_TIMEOUT_MS);
    return [
      name,
      {
        status: 'up',
        latency_ms: Date.now() - start,
        last_checked: lastChecked,
      },
    ];
  } catch (err) {
    return [
      name,
      {
        status: 'down',
        latency_ms: Date.now() - start,
        last_checked: lastChecked,
        error: err instanceof Error ? err.message : 'Unknown error',
      },
    ];
  }
}

async function checkPostgres(): Promise<void> {
  const client = new Client({
    connectionString: process.env.DATABASE_URL,
    connectionTimeoutMillis: HEALTH_CHECK_TIMEOUT_MS,
  });
  await client.connect();
  try {
    await client.query('SELECT 1');
  } finally {
    await client.end().catch(() => undefined);
  }
}

async function checkRedis(): Promise<void> {
  const redis = new Redis(process.env.REDIS_URL ?? 'redis://localhost:6379', {
    connectTimeout: HEALTH_CHECK_TIMEOUT_MS,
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
  const url = process.env.ELASTICSEARCH_URL ?? 'http://localhost:9200';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), HEALTH_CHECK_TIMEOUT_MS);
  try {
    const res = await fetch(`${url}/_cluster/health`, { signal: controller.signal });
    if (!res.ok) {
      throw new Error(`Elasticsearch responded with ${res.status}`);
    }
  } finally {
    clearTimeout(timer);
  }
}

async function checkStellarRpc(): Promise<void> {
  const url = process.env.STELLAR_RPC_URL ?? 'https://soroban-testnet.stellar.org';
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), HEALTH_CHECK_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getHealth' }),
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`Stellar RPC responded with ${res.status}`);
    }
  } finally {
    clearTimeout(timer);
  }
}

async function checkS3(): Promise<void> {
  const bucket = process.env.S3_BUCKET;
  if (!bucket) {
    throw new Error('S3_BUCKET is not configured');
  }
  const client = new S3Client({
    region: process.env.AWS_REGION ?? 'us-east-1',
    endpoint: process.env.S3_ENDPOINT,
    forcePathStyle: Boolean(process.env.S3_ENDPOINT),
  });
  await client.send(new HeadBucketCommand({ Bucket: bucket }));
}

function isAuthorized(req: NextRequest): boolean {
  const expectedKey = process.env.HEALTH_CHECK_API_KEY;
  if (!expectedKey) {
    return false;
  }
  const providedKey =
    req.headers.get('x-api-key') ??
    req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  return providedKey === expectedKey;
}

export async function GET(req: NextRequest) {
  if (!isAuthorized(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const results = await Promise.all([
    checkDependency('postgresql', checkPostgres),
    checkDependency('redis', checkRedis),
    checkDependency('elasticsearch', checkElasticsearch),
    checkDependency('stellar_rpc', checkStellarRpc),
    checkDependency('s3', checkS3),
  ]);

  const dependencies = Object.fromEntries(results);
  const statuses = Object.values(dependencies).map((d) => d.status);
  const overallStatus: DependencyStatus = statuses.every((s) => s === 'up')
    ? 'up'
    : statuses.some((s) => s === 'up')
      ? 'degraded'
      : 'down';

  const body: DetailedHealthResponse = {
    status: overallStatus,
    timestamp: new Date().toISOString(),
    dependencies,
  };

  return NextResponse.json(body, {
    status: overallStatus === 'down' ? 503 : 200,
  });
}
