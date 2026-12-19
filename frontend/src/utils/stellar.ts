/**
 * Stellar transaction simulation expiry handling.
 *
 * Detects when a simulated transaction XDR has expired based on its
 * `timeBounds` field, clears stale simulation state from the wallet store,
 * and surfaces a user-facing message prompting a re-simulation.
 */

export const EXPIRED_SIMULATION_MESSAGE = 'Transaction expired — please try again';

export interface TimeBounds {
  minTime?: string | number;
  maxTime?: string | number;
}

export interface SimulationState {
  xdr?: string;
  timeBounds?: TimeBounds;
  [key: string]: unknown;
}

export interface WalletStoreLike {
  simulation?: SimulationState | null;
  clearSimulation?: () => void;
  setSimulation?: (state: SimulationState | null) => void;
  [key: string]: unknown;
}

export interface ExpiryCheckResult {
  expired: boolean;
  message?: string;
}

/**
 * Parse the `timeBounds` field out of a transaction XDR string.
 *
 * Supports both the base64-encoded XDR envelope (best-effort decode of the
 * embedded time bounds) and a JSON-encoded envelope that already exposes a
 * `timeBounds` object. Returns `null` when no time bounds can be determined.
 */
export function extractTimeBounds(xdr?: string | null): TimeBounds | null {
  if (!xdr || typeof xdr !== 'string') {
    return null;
  }

  // JSON-encoded envelope with an explicit timeBounds field.
  try {
    const parsed = JSON.parse(xdr);
    if (parsed && typeof parsed === 'object' && parsed.timeBounds) {
      return parsed.timeBounds as TimeBounds;
    }
  } catch {
    // Not JSON — fall through to base64 XDR handling.
  }

  // Base64-encoded XDR: decode and scan for the timeBounds maxTime value.
  try {
    const decoded = decodeBase64(xdr);
    const bounds = parseTimeBoundsFromXdr(decoded);
    if (bounds) {
      return bounds;
    }
  } catch {
    // Malformed XDR — treat as having no determinable time bounds.
  }

  return null;
}

/**
 * Determine whether a simulated transaction has expired.
 *
 * A transaction is considered expired when its `timeBounds.maxTime` is set
 * and is in the past relative to `now` (defaults to the current time).
 */
export function isSimulationExpired(
  xdr?: string | null,
  now: number = Date.now(),
): boolean {
  const bounds = extractTimeBounds(xdr);
  if (!bounds || bounds.maxTime === undefined || bounds.maxTime === null) {
    return false;
  }

  const maxTime = Number(bounds.maxTime);
  if (!Number.isFinite(maxTime) || maxTime <= 0) {
    return false;
  }

  // Stellar time bounds are expressed in Unix seconds.
  const maxTimeMs = maxTime < 1e12 ? maxTime * 1000 : maxTime;
  return now > maxTimeMs;
}

/**
 * Check a simulation for expiry and, when expired, clear stale simulation
 * state from the wallet store and log a warning for observability.
 */
export function handleSimulationExpiry(
  store: WalletStoreLike,
  now: number = Date.now(),
): ExpiryCheckResult {
  const xdr = store?.simulation?.xdr;
  const bounds = store?.simulation?.timeBounds ?? extractTimeBounds(xdr);

  const expired = bounds
    ? isTimeBoundsExpired(bounds, now)
    : isSimulationExpired(xdr, now);

  if (!expired) {
    return { expired: false };
  }

  // Clear stale simulation state from the wallet store.
  if (typeof store.clearSimulation === 'function') {
    store.clearSimulation();
  } else if (typeof store.setSimulation === 'function') {
    store.setSimulation(null);
  } else if ('simulation' in store) {
    store.simulation = null;
  }

  // Log a warning for observability.
  console.warn('[wallet] Simulated transaction expired; clearing stale simulation state.', {
    maxTime: bounds?.maxTime,
  });

  return { expired: true, message: EXPIRED_SIMULATION_MESSAGE };
}

function isTimeBoundsExpired(bounds: TimeBounds, now: number): boolean {
  if (bounds.maxTime === undefined || bounds.maxTime === null) {
    return false;
  }
  const maxTime = Number(bounds.maxTime);
  if (!Number.isFinite(maxTime) || maxTime <= 0) {
    return false;
  }
  const maxTimeMs = maxTime < 1e12 ? maxTime * 1000 : maxTime;
  return now > maxTimeMs;
}

function decodeBase64(input: string): Uint8Array {
  if (typeof atob === 'function') {
    const binary = atob(input);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }
  // Node.js fallback.
  const buffer = (globalThis as { Buffer?: { from: (s: string, enc: string) => Uint8Array } }).Buffer;
  if (buffer) {
    return buffer.from(input, 'base64');
  }
  throw new Error('Base64 decoding is not available in this environment');
}

/**
 * Best-effort scan of decoded XDR bytes for a timeBounds maxTime value.
 *
 * The Stellar XDR `TimeBounds` struct is `{ TimePoint minTime; TimePoint maxTime; }`
 * where each `TimePoint` is a 64-bit unsigned integer. We scan for a plausible
 * Unix-seconds timestamp in the trailing portion of the envelope.
 */
function parseTimeBoundsFromXdr(bytes: Uint8Array): TimeBounds | null {
  if (!bytes || bytes.length < 8) {
    return null;
  }

  // Scan 8-byte aligned windows for a plausible Unix timestamp (seconds).
  for (let offset = bytes.length - 8; offset >= 0; offset -= 4) {
    const value = readUint64(bytes, offset);
    if (value > 0 && value < 1e12) {
      // Heuristic: timestamps after 2001 and before year ~33658.
      if (value >= 1_000_000_000) {
        return { maxTime: value };
      }
    }
  }

  return null;
}

function readUint64(bytes: Uint8Array, offset: number): number {
  let value = 0;
  for (let i = 0; i < 8; i += 1) {
    value = value * 256 + (bytes[offset + i] ?? 0);
  }
  return value;
}
