/**
 * @file secureDownload.ts
 * Issue #965 — Protected download authorization checks.
 *
 * ## Problem
 * A download URL copied from a medical document or export flow can outlive
 * the UI authorization that created it.  Permanent storage credentials must
 * never be exposed in the browser, and the client must verify resource
 * ownership/context before requesting a download.
 *
 * ## This module provides
 * - `requestScopedToken` — obtains a short-lived, scoped download token from
 *   the API.  The token is scoped to a specific resource and owner and expires
 *   after `TOKEN_TTL_MS`.  The raw storage URL is never returned to the browser.
 * - `verifyOwnership` — checks that the requesting user owns the resource
 *   before a download token is requested.  Cross-account access is rejected.
 * - `downloadWithAuth` — orchestrates the full flow: verify ownership →
 *   request token → fetch the resource → trigger browser download.
 * - `handleExpiredLink` — recovery path presented to the user when a token has
 *   expired or been revoked.
 * - `downloadTextFile` — Issue #1359: securely downloads in-memory text content
 *   (e.g. 2FA backup codes) as a file without exposing any URL.  The content is
 *   written to a Blob and released through a short-lived object URL that is
 *   always revoked after the download is triggered.
 *
 * ## Security invariants
 * 1. No permanent storage credentials (S3 keys, signed-URL query params) are
 *    ever surfaced to the frontend.  The backend issues short-lived, scoped
 *    tokens; the browser sends the token as an Authorization header, not as a
 *    URL parameter.
 * 2. Ownership is verified client-side before the token request.  The backend
 *    also enforces ownership, so this is defence-in-depth.
 * 3. Token TTL is enforced both at creation and on use.  An expired token
 *    returns a `token_expired` failure that the UI can recover from gracefully.
 * 4. Revoked tokens surface a `token_revoked` failure with the same recovery
 *    path as expiry.
 * 5. Browser download interruptions (the user navigates away mid-download) are
 *    handled via an `AbortController`; the allocated blob URL is always revoked
 *    on completion, error, or abort.
 */

// ─── Types ────────────────────────────────────────────────────────────────────

/** Supported resource types that can be downloaded through this service. */
export type DownloadResourceType =
  | 'medical-record'
  | 'lab-result'
  | 'surgery-report'
  | 'pet-export'
  | 'dental-record';

export interface DownloadRequest {
  /** ID of the resource to download. */
  resourceId: string;
  /** Type of resource (determines the API endpoint used). */
  resourceType: DownloadResourceType;
  /** ID of the authenticated user requesting the download. */
  requestingUserId: string;
  /** Filename suggested to the browser's save dialog. */
  filename: string;
  /** Optional MIME type override. */
  mimeType?: string;
}

export interface ScopedDownloadToken {
  /** Opaque token string. */
  token: string;
  /** ISO timestamp when the token expires. */
  expiresAt: string;
  /** The resource this token grants access to. */
  resourceId: string;
  /** The user this token was issued to. */
  userId: string;
}

export type DownloadFailureReason =
  | 'ownership_denied'   // user does not own the resource
  | 'token_expired'      // token has expired; retry with a fresh one
  | 'token_revoked'      // token was explicitly revoked server-side
  | 'token_request_failed' // API error while requesting token
  | 'fetch_failed'       // HTTP error while fetching the resource
  | 'aborted'            // AbortSignal fired
  | 'network_error';     // no connectivity or CORS failure

export interface DownloadSuccess {
  ok: true;
  filename: string;
  byteSize: number;
}

export interface DownloadFailure {
  ok: false;
  reason: DownloadFailureReason;
  message: string;
  /** For token_expired or token_revoked: a user-visible recovery suggestion. */
  recovery?: string;
}

export type DownloadResult = DownloadSuccess | DownloadFailure;

/** HTTP client interface — injected so the service is testable. */
export interface DownloadHttpClient {
  /**
   * Request a short-lived download token from the API.
   * Throws on HTTP error.
   */
  requestToken(
    resourceId: string,
    resourceType: DownloadResourceType,
    userId: string,
    signal?: AbortSignal
  ): Promise<ScopedDownloadToken>;

  /**
   * Fetch the resource bytes using the scoped token.
   * The token is sent as `Authorization: Bearer <token>`.
   * Throws on HTTP error; the raw storage URL is resolved by the backend.
   */
  fetchResource(
    resourceId: string,
    resourceType: DownloadResourceType,
    token: string,
    signal?: AbortSignal
  ): Promise<Response>;

  /**
   * Verify that the given user owns the given resource.
   * Returns the owner user-id; throws with `403` status on denial.
   */
  verifyOwnership(
    resourceId: string,
    resourceType: DownloadResourceType,
    userId: string,
    signal?: AbortSignal
  ): Promise<{ ownerId: string }>;
}

// ─── Token expiry helpers ──────────────────────────────────────────────────────

/** Default token TTL: 5 minutes. */
export const TOKEN_TTL_MS = 5 * 60 * 1000;

/**
 * Returns `true` when the token has passed its `expiresAt` timestamp.
 * Adds a 10-second clock-skew buffer to account for slight server/client drift.
 */
export function isTokenExpired(token: ScopedDownloadToken, nowMs = Date.now()): boolean {
  const expiresMs = new Date(token.expiresAt).getTime();
  const SKEW_BUFFER_MS = 10_000;
  return nowMs >= expiresMs - SKEW_BUFFER_MS;
}

// ─── Recovery path ────────────────────────────────────────────────────────────

export interface ExpiredLinkRecovery {
  /** User-visible message. */
  message: string;
  /** Action the UI should offer to the user. */
  action: 'retry' | 'contact_support' | 're_authenticate';
}

/**
 * Produce a typed recovery suggestion when a link has expired or been revoked.
 *
 * Callers render this as an error banner with a "Try again" / "Contact support"
 * button rather than crashing or showing a bare HTTP status.
 */
export function handleExpiredLink(reason: 'token_expired' | 'token_revoked'): ExpiredLinkRecovery {
  if (reason === 'token_expired') {
    return {
      message:
        'This download link has expired. Download links are valid for 5 minutes. ' +
        'Please request a new download.',
      action: 'retry',
    };
  }

  return {
    message:
      'This download link has been revoked and can no longer be used. ' +
      'If you believe this is an error, please contact support.',
    action: 'contact_support',
  };
}

// ─── Secure in-memory text download (Issue #1359) ─────────────────────────────

export interface TextDownloadOptions {
  /** Text content to write to the file. */
  content: string;
  /** Filename suggested to the browser's save dialog. */
  filename: string;
  /** MIME type; defaults to `text/plain;charset=utf-8`. */
  mimeType?: string;
}

/**
 * Trigger a browser download for in-memory text content without exposing a URL.
 *
 * The content is written to a `Blob` and released through a short-lived object
 * URL that is revoked immediately after the download is triggered, so no
 * persistent or shareable URL is ever surfaced.  Returns the number of bytes
 * written.
 */
export function downloadTextFile(options: TextDownloadOptions): number {
  const { content, filename, mimeType = 'text/plain;charset=utf-8' } = options;
  const blob = new Blob([content], { type: mimeType });
  const objectUrl = URL.createObjectURL(blob);

  try {
    const anchor = document.createElement('a');
    anchor.href = objectUrl;
    anchor.download = filename;
    anchor.rel = 'noopener';
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
  } finally {
    // Release the object URL so it cannot be reused or leaked.
    URL.revokeObjectURL(objectUrl);
  }

  return blob.size;
}

// ─── Ownership verification ───────────────────────────────────────────────────

/**
 * Client-side ownership check — defence-in-depth layer before token request.
 *
 * The backend enforces ownership authoritatively.  This pre-flight check lets
 * the UI surface a clear "Access Denied" message before any token is requested,
 * preventing unnecessary API round-trips for cross-account URLs.
 *
 * @returns `null` on success; a `DownloadFailure` if denied or the request failed.
 */
export async function verifyOwnership(
  request: DownloadRequest,
  client: DownloadHttpClient,
  signal?: AbortSignal
): Promise<DownloadFailure | null> {
  if (signal?.aborted) {
    return { ok: false, reason: 'aborted', message: 'Ownership check cancelled.' };
  }

  try {
    const { ownerId } = await client.verifyOwnership(
      request.resourceId,
      request.resourceType,
      request.requestingUserId,
      signal
    );

    if (ownerId !== request.requestingUserId) {
      return {
        ok: false,
        reason: 'ownership_denied',
        message:
          'You do not have permission to download this resource. ' +
          'Ensure you are logged in as the correct account.',
      };
    }

    return null; // ownership verified
  } catch (err: unknown) {
    if (signal?.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
      return { ok: false, reason: 'aborted', message: 'Ownership check cancelled.' };
    }

    const status = (err as { status?: number })?.status;
    if (status === 403) {
      return {
        ok: false,
        reason: 'ownership_den

/* … truncated 7227 chars — edit only what you need near the top … */
