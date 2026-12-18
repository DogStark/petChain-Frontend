import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { redis } from '@/lib/redis';

/**
 * Kubernetes readiness probe endpoint.
 *
 * Returns 200 only when the application is ready to serve traffic, i.e. both
 * the database and Redis are reachable. Returns 503 otherwise so Kubernetes
 * stops routing traffic to this pod until dependencies recover.
 *
 * Probe configuration (see k8s deployment manifest):
 *   readinessProbe:
 *     httpGet: { path: /health/ready, port: 3000 }
 *     initialDelaySeconds: 10
 *     periodSeconds: 10
 *     timeoutSeconds: 3
 *     failureThreshold: 3
 *     successThreshold: 1
 */
export const dynamic = 'force-dynamic';

export async function GET() {
  const checks: Record<string, 'ok' | 'error'> = {};
  let ready = true;

  try {
    await prisma.$queryRaw`SELECT 1`;
    checks.database = 'ok';
  } catch {
    checks.database = 'error';
    ready = false;
  }

  try {
    const pong = await redis.ping();
    if (pong !== 'PONG') {
      throw new Error('unexpected redis response');
    }
    checks.redis = 'ok';
  } catch {
    checks.redis = 'error';
    ready = false;
  }

  return NextResponse.json(
    { status: ready ? 'ready' : 'not_ready', checks },
    { status: ready ? 200 : 503 }
  );
}
