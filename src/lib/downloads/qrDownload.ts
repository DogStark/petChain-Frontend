/**
 * @file qrDownload.ts
 * Offline download of a pet's QR code as PNG or SVG.
 *
 * Everything runs in the browser: the SVG markup is serialized from the
 * rendered element, and PNG output is rasterized through a canvas from a
 * data URL. No network request is made, so downloads work offline.
 *
 * The file is named `<pet-name>-<pet-id>-emergency-qr.<format>`.
 */

// ─── Types ────────────────────────────────────────────────────────────────────

export type QRDownloadFormat = 'png' | 'svg';

export interface QRDownloadOptions {
  /** Rendered QR `<svg>` element to export. */
  svgElement: SVGSVGElement;
  /** Pet display name, used in the filename. */
  petName: string;
  /** Pet ID, used in the filename. */
  petId: string;
  /** Output format. */
  format: QRDownloadFormat;
  /** Edge length in pixels for PNG output. Defaults to 1024. */
  pngSize?: number;
}

export interface QRDownloadResult {
  filename: string;
  byteSize: number;
}

// ─── Filename ─────────────────────────────────────────────────────────────────

/**
 * Build a safe filename from the pet name and ID.
 * Path separators, control characters, whitespace and other filesystem-unsafe
 * characters become hyphens. Non-ASCII letters are kept.
 */
export function buildQRFilename(petName: string, petId: string, format: QRDownloadFormat): string {
  const safeName =
    petName
      .trim()
      .toLowerCase()
      .replace(/[\\/:*?"<>|\x00-\x1f\s]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'pet';
  const safeId = petId.replace(/[^A-Za-z0-9_-]+/g, '') || 'unknown';
  return `${safeName}-${safeId}-emergency-qr.${format}`;
}

// ─── Serialization helpers ────────────────────────────────────────────────────

/** Serialize a rendered SVG element to a standalone SVG document string. */
export function serializeQRSvg(svgElement: SVGSVGElement): string {
  const markup = new XMLSerializer().serializeToString(svgElement);
  return `<?xml version="1.0" encoding="UTF-8"?>\n${markup}`;
}

/**
 * Rasterize SVG markup to a PNG blob via a canvas.
 * Uses a data URL (not a blob URL or network fetch), so it works offline.
 */
export function svgMarkupToPngBlob(svgMarkup: string, size: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const img = new Image();

    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Canvas 2D context is unavailable.'));
        return;
      }
      ctx.drawImage(img, 0, 0, size, size);
      canvas.toBlob((blob) => {
        if (blob) resolve(blob);
        else reject(new Error('PNG encoding failed.'));
      }, 'image/png');
    };

    img.onerror = () => reject(new Error('QR code could not be rendered as an image.'));
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgMarkup)}`;
  });
}

// ─── Download ─────────────────────────────────────────────────────────────────

/** Trigger a browser download for a blob, then release its object URL. */
function triggerQRBlobDownload(blob: Blob, filename: string): void {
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
    // Defer revocation so the browser has time to start the download.
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

/**
 * Export a pet's QR code as a PNG or SVG file and trigger a download.
 * Rejects if PNG rasterization fails; the caller should surface the error.
 */
export async function downloadQRCode(options: QRDownloadOptions): Promise<QRDownloadResult> {
  const { svgElement, petName, petId, format, pngSize = 1024 } = options;
  const filename = buildQRFilename(petName, petId, format);
  const svgMarkup = serializeQRSvg(svgElement);

  const blob =
    format === 'svg'
      ? new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' })
      : await svgMarkupToPngBlob(svgMarkup, pngSize);

  triggerQRBlobDownload(blob, filename);
  return { filename, byteSize: blob.size };
}
