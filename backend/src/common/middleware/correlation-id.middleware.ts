import { randomUUID } from 'crypto';
import { NextFunction, Request, Response } from 'express';

const CORRELATION_ID_HEADER = 'x-correlation-id';

export interface CorrelationRequest extends Request {
  correlationId: string;
}

/**
 * Extracts an incoming X-Correlation-Id header (set by the frontend) or
 * generates a new one, stores it on the request, echoes it back on the
 * response, and exposes it to the structured logger for the request lifetime.
 */
export function correlationIdMiddleware(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  const incoming = req.headers[CORRELATION_ID_HEADER];
  const correlationId =
    (Array.isArray(incoming) ? incoming[0] : incoming)?.trim() || randomUUID();

  (req as CorrelationRequest).correlationId = correlationId;
  res.setHeader('X-Correlation-Id', correlationId);

  // Attach to the request-scoped logger if one is present so every log entry
  // emitted while handling this request carries the correlationId.
  const logger = (req as Request & { log?: { child?: (bindings: Record<string, unknown>) => unknown } }).log;
  if (logger && typeof logger.child === 'function') {
    (req as Request & { log?: unknown }).log = logger.child({ correlationId });
  }

  next();
}

export default correlationIdMiddleware;
