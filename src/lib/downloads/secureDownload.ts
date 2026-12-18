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
  | 'dental-record'
  | 'activity-log-pdf';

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

// ─── Activity log PDF export ──────────────────────────────────────────────────

/** A single activity log entry rendered into the exported PDF. */
export interface ActivityLogExportEntry {
  /** ISO timestamp of the activity. */
  timestamp: string;
  /** Short action label, e.g. "Login" or "Record updated". */
  action: string;
  /** Optional human-readable detail for the entry. */
  detail?: string;
}

/** Inclusive date range applied to an activity log export. */
export interface ActivityLogDateRange {
  /** ISO date (YYYY-MM-DD) lower bound, inclusive. */
  from?: string;
  /** ISO date (YYYY-MM-DD) upper bound, inclusive. */
  to?: string;
}

/** Options for generating an activity log PDF. */
export interface ActivityLogPdfOptions {
  /** Entries to include — callers pass the currently visible/filtered entries. */
  entries: ActivityLogExportEntry[];
  /** Date range filter applied to the export. */
  dateRange?: ActivityLogDateRange;
  /** Optional display name for the account owner. */
  ownerName?: string;
  /** Suggested filename; defaults to `activity-log-<date>.pdf`. */
  filename?: string;
}

/**
 * Filter activity log entries by an inclusive date range.
 * Entries without a parseable timestamp are excluded when a range is set.
 */
export function filterActivityLogByDateRange(
  entries: ActivityLogExportEntry[],
  dateRange?: ActivityLogDateRange
): ActivityLogExportEntry[] {
  if (!dateRange || (!dateRange.from && !dateRange.to)) {
    return entries;
  }

  const fromMs = dateRange.from ? new Date(`${dateRange.from}T00:00:00`).getTime() : -Infinity;
  const toMs = dateRange.to ? new Date(`${dateRange.to}T23:59:59.999`).getTime() : Infinity;

  return entries.filter((entry) => {
    const ts = new Date(entry.timestamp).getTime();
    if (Number.isNaN(ts)) return false;
    return ts >= fromMs && ts <= toMs;
  });
}

/** Escape text for safe inclusion in a PDF string literal. */
function escapePdfText(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

/**
 * Build a minimal, valid PDF document containing the given activity log
 * entries.  Uses the built-in Helvetica font so no external assets are needed.
 */
export function buildActivityLogPdf(options: ActivityLogPdfOptions): Blob {
  const { entries, dateRange, ownerName } = options;
  const filtered = filterActivityLogByDateRange(entries, dateRange);

  const lines: string[] = [];
  lines.push('Activity Log Export');
  if (ownerName) lines.push(`Account: ${ownerName}`);
  if (dateRange?.from || dateRange?.to) {
    lines.push(
      `Date range: ${dateRange.from ?? 'start'} to ${dateRange.to ?? 'present'}`
    );
  }
  lines.push(`Generated: ${new Date().toISOString()}`);
  lines.push('');

  if (filtered.length === 0) {
    lines.push('No activity log entries in the selected range.');
  } else {
    for (const entry of filtered) {
      const detail = entry.detail ? ` — ${entry.detail}` : '';
      lines.push(`${entry.timestamp}  ${entry.action}${detail}`);
    }
  }

  const contentLines = lines.map(
    (line, index) =>
      `BT /F1 ${index === 0 ? 16 : 10} Tf 40 ${780 - index * 16} Td (${escapePdfText(line)}) Tj ET`
  );
  const content = contentLines.join('\n');

  const objects: string[] = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((obj, i) => {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${obj}\nendobj\n`;
  });

  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  offsets.forEach((offset) => {
    pdf += `${String(offset).padStart(10, '0')} 00000 n \n`;
  });
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`;

  return new Blob([pdf], { type: 'application/pdf' });
}

/**
 * Trigger a browser download for an in-memory blob, revoking the object URL
 * once the download has been handed off.  Returns the suggested filename.
 */
export function triggerBlobDownload(blob: Blob, filename: string): string {
  const url = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    anchor.rel = 'noopener';
    anchor.style.display = 'none';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
  } finally {
    // Defer revocation so the browser has a chance to start the download.
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return filename;
}

/**
 * Generate and download an activity log PDF for the current user.
 * Applies the supplied date range filter and includes all provided entries.
 */
export function exportActivityLogToPdf(options: ActivityLogPdfOptions): DownloadSuccess {
  const blob = buildActivityLogPdf(options);
  const filename =
    options.filename ??
    `activity-log-${new Date().toISOString().slice(0, 10)}.pdf`;
  triggerBlobDownload(blob, filename);
  return { ok: true, filename, byteSize: blob.size };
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
