import * as crypto from 'crypto';

export interface DeviceFingerprintData {
  userAgent: string;
  ipAddress: string;
  acceptLanguage?: string;
  acceptEncoding?: string;
  /** Approximate location from CDN/edge geo headers; not part of the fingerprint. */
  city?: string;
  country?: string;
}

function header(req: any, ...names: string[]): string | undefined {
  for (const name of names) {
    const value = req?.headers?.[name];
    if (typeof value === 'string' && value.trim()) {
      try {
        return decodeURIComponent(value.trim()).slice(0, 120);
      } catch {
        return value.trim().slice(0, 120);
      }
    }
  }
  return undefined;
}

export class DeviceFingerprintUtil {
  /**
   * Create a device fingerprint hash from request data
   */
  static createFingerprint(data: DeviceFingerprintData): string {
    const fingerprintString = [
      data.userAgent || '',
      data.ipAddress || '',
      data.acceptLanguage || '',
      data.acceptEncoding || '',
    ].join('|');

    return crypto.createHash('sha256').update(fingerprintString).digest('hex');
  }

  /**
   * Extract device fingerprint data from Express request
   */
  static extractFromRequest(req: any): DeviceFingerprintData {
    return {
      userAgent: req.headers['user-agent'] || '',
      ipAddress: req.ip || req.connection?.remoteAddress || '',
      acceptLanguage: req.headers['accept-language'] || '',
      acceptEncoding: req.headers['accept-encoding'] || '',
      city: header(req, 'cf-ipcity', 'x-vercel-ip-city', 'cloudfront-viewer-city', 'x-geo-city'),
      country: header(req, 'cf-ipcountry', 'x-vercel-ip-country', 'cloudfront-viewer-country', 'x-geo-country'),
    };
  }
}
