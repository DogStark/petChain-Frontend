/**
 * Validation for dental record photos (X-rays, before/after images).
 *
 * Checks, in order: MIME allowlist, size limit, filename safety, and finally
 * the file's leading magic bytes so a spoofed MIME type is rejected.
 */

import { sanitizeFilename } from '@/utils/attachmentValidation';

export const DENTAL_PHOTO_MIME_TYPES: readonly string[] = ['image/jpeg', 'image/png', 'image/webp'];

export const DENTAL_PHOTO_MAX_BYTES = 10 * 1024 * 1024; // 10 MB

const DENTAL_PHOTO_LABEL = 'JPEG, PNG or WebP';

/** Synchronous checks on the metadata the browser provides. Returns an error message or null. */
export function validateDentalPhotoMeta(file: Pick<File, 'name' | 'size' | 'type'>): string | null {
  if (!DENTAL_PHOTO_MIME_TYPES.includes(file.type)) {
    return `Only ${DENTAL_PHOTO_LABEL} images are accepted. "${file.name}" is not an allowed type.`;
  }

  if (file.size <= 0) {
    return `"${file.name}" is empty.`;
  }

  if (file.size > DENTAL_PHOTO_MAX_BYTES) {
    const fileMB = (file.size / (1024 * 1024)).toFixed(1);
    const limitMB = DENTAL_PHOTO_MAX_BYTES / (1024 * 1024);
    return `"${file.name}" is too large (${fileMB} MB). The maximum allowed size is ${limitMB} MB.`;
  }

  if (sanitizeFilename(file.name) === null) {
    return `Invalid filename "${file.name}". Filenames must not contain path separators or HTML characters.`;
  }

  return null;
}

function matchesSignature(bytes: Uint8Array, mimeType: string): boolean {
  const startsWith = (sig: number[], offset = 0) =>
    bytes.length >= offset + sig.length && sig.every((b, i) => bytes[offset + i] === b);
  const ascii = (s: string) => Array.from(s, (c) => c.charCodeAt(0));

  switch (mimeType) {
    case 'image/jpeg':
      return startsWith([0xff, 0xd8, 0xff]);
    case 'image/png':
      return startsWith([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    case 'image/webp':
      return startsWith(ascii('RIFF')) && startsWith(ascii('WEBP'), 8);
    default:
      return false;
  }
}

/** Full validation including magic-byte verification. Returns an error message or null. */
export async function validateDentalPhoto(file: File): Promise<string | null> {
  const metaError = validateDentalPhotoMeta(file);
  if (metaError) return metaError;

  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  if (!matchesSignature(head, file.type)) {
    return `"${file.name}" does not match its declared type. Only real ${DENTAL_PHOTO_LABEL} images are accepted.`;
  }

  return null;
}
