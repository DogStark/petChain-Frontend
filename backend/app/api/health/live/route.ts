import { NextResponse } from 'next/server';

/**
 * Liveness probe endpoint for Kubernetes.
 *
 * Returns 200 when the process is alive and able to serve requests.
 * Returns 503 if the event loop is deadlocked or the process is unhealthy.
 *
 * Kubernetes probe configuration (see k8s deployment manifest):
 *   livenessProbe:
 *     httpGet:
 *       path: /health/live
 *       port: 3000
 *     initialDelaySeconds: 10
 *     periodSeconds: 15
 *     timeoutSeconds: 3
 *     failureThreshold: 3
 *     successThreshold: 1
 */
export const dynamic = 'force-dynamic';

const LIVENESS_TIMEOUT_MS = 2000;

async function checkEventLoop(): Promise<boolean> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), LIVENESS_TIMEOUT_MS);
    setImmediate(() => {
      clearTimeout(timer);
      resolve(true);
    });
  });
}

export async function GET(): Promise<NextResponse> {
  const alive = await checkEventLoop();

  if (!alive) {
    return NextResponse.json(
      { status: 'unhealthy', reason: 'event loop blocked' },
      { status: 503 }
    );
  }

  return NextResponse.json(
    { status: 'alive', timestamp: new Date().toISOString() },
    { status: 200 }
  );
}
