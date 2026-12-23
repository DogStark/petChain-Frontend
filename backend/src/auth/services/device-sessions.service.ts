import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Session } from '../entities/session.entity';
import { RefreshToken } from '../entities/refresh-token.entity';
import { EmailNotificationService } from './email-notification.service';

export interface DeviceSessionView {
  id: string;
  userId: string;
  deviceId: string;
  deviceName?: string;
  ipAddress: string;
  userAgent: string;
  location?: { city?: string; country?: string };
  lastActivityAt: Date;
  createdAt: Date;
  expiresAt?: Date;
  isActive: true;
  isCurrentSession: boolean;
}

interface RequestingUser {
  id: string;
  email?: string;
  /** Session id from the access token (JwtStrategy). */
  sessionId?: string;
}

function describeDevice(userAgent: string): string {
  const ua = userAgent || '';
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /Firefox\//.test(ua)
      ? 'Firefox'
      : /Chrome\/|CriOS\//.test(ua)
        ? 'Chrome'
        : /Safari\//.test(ua)
          ? 'Safari'
          : 'Unknown browser';
  const os = /Windows NT/.test(ua)
    ? 'Windows'
    : /Android/.test(ua)
      ? 'Android'
      : /iPhone|iPad|iPod/.test(ua)
        ? 'iOS'
        : /Mac OS X/.test(ua)
          ? 'macOS'
          : /Linux/.test(ua)
            ? 'Linux'
            : 'Unknown OS';
  return `${browser} on ${os}`;
}

/**
 * Device management for active login sessions (#1651). Sessions are the
 * device rows created at sign-in; access tokens carry the session id, so
 * removing a row (plus its refresh tokens) signs that device out immediately.
 */
@Injectable()
export class DeviceSessionsService {
  private readonly logger = new Logger(DeviceSessionsService.name);

  constructor(
    @InjectRepository(Session)
    private readonly sessions: Repository<Session>,
    @InjectRepository(RefreshToken)
    private readonly refreshTokens: Repository<RefreshToken>,
    private readonly emails: EmailNotificationService,
  ) {}

  async list(user: RequestingUser): Promise<DeviceSessionView[]> {
    const rows = await this.sessions.find({ where: { userId: user.id }, order: { lastActivityAt: 'DESC' } });
    return rows.map((session) => this.toView(session, user.sessionId));
  }

  /** Revokes one of the caller's sessions and emails a security notice. */
  async revoke(user: RequestingUser, sessionId: string): Promise<void> {
    const session = await this.sessions.findOne({ where: { id: sessionId, userId: user.id } });
    if (!session) throw new NotFoundException('Session not found');
    await this.invalidate([session]);
    await this.notify(user, [session]);
  }

  /** Revokes every session except the caller's current one. */
  async revokeOthers(user: RequestingUser, currentSessionId?: string): Promise<number> {
    const keep = user.sessionId ?? currentSessionId;
    const rows = await this.sessions.find({ where: { userId: user.id } });
    const others = rows.filter((session) => session.id !== keep);
    if (!others.length) return 0;
    await this.invalidate(others);
    await this.notify(user, others);
    return others.length;
  }

  private async invalidate(sessions: Session[]): Promise<void> {
    for (const session of sessions) {
      // Refresh tokens are issued per device fingerprint; delete them so the
      // device cannot mint new access tokens, and the session row so existing
      // access tokens fail JwtStrategy's session check.
      await this.refreshTokens.delete({ userId: session.userId, deviceFingerprint: session.deviceFingerprint });
    }
    await this.sessions.remove(sessions);
  }

  private async notify(user: RequestingUser, sessions: Session[]): Promise<void> {
    if (!user.email) return;
    try {
      await this.emails.sendSessionsRevokedEmail(
        user.email,
        sessions.map((s) => ({
          device: describeDevice(s.userAgent),
          ipAddress: s.ipAddress,
          location: [s.city, s.country].filter(Boolean).join(', ') || 'Unknown location',
        })),
        new Date(),
      );
    } catch (err) {
      this.logger.warn(`Session revocation email failed for user ${user.id}: ${(err as Error).message}`);
    }
  }

  private toView(session: Session, currentSessionId?: string): DeviceSessionView {
    return {
      id: session.id,
      userId: session.userId,
      deviceId: session.deviceFingerprint.slice(0, 12),
      deviceName: describeDevice(session.userAgent),
      ipAddress: session.ipAddress,
      userAgent: session.userAgent,
      location: session.city || session.country ? { city: session.city ?? undefined, country: session.country ?? undefined } : undefined,
      lastActivityAt: session.lastActivityAt,
      createdAt: session.createdAt,
      isActive: true,
      isCurrentSession: !!currentSessionId && session.id === currentSessionId,
    };
  }
}
