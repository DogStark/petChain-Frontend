import { NotFoundException } from '@nestjs/common';
import { DeviceSessionsService } from './device-sessions.service';

const USER = { id: 'user-1', email: 'owner@example.test', sessionId: 'sess-current' };
const CHROME_MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';
const SAFARI_IOS =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

function makeSessions() {
  return [
    { id: 'sess-current', userId: 'user-1', deviceFingerprint: 'fp-current-abcdef', ipAddress: '10.0.0.1', userAgent: CHROME_MAC, city: 'Lagos', country: 'NG', lastActivityAt: new Date(), createdAt: new Date() },
    { id: 'sess-phone', userId: 'user-1', deviceFingerprint: 'fp-phone-123456', ipAddress: '10.0.0.2', userAgent: SAFARI_IOS, city: null, country: 'GB', lastActivityAt: new Date(), createdAt: new Date() },
    { id: 'sess-old', userId: 'user-1', deviceFingerprint: 'fp-old-999999', ipAddress: '10.0.0.3', userAgent: '', city: null, country: null, lastActivityAt: new Date(), createdAt: new Date() },
  ];
}

describe('DeviceSessionsService (#1651)', () => {
  let rows: any[];
  let sessions: { find: jest.Mock; findOne: jest.Mock; remove: jest.Mock };
  let refreshTokens: { delete: jest.Mock };
  let emails: { sendSessionsRevokedEmail: jest.Mock };
  let service: DeviceSessionsService;

  beforeEach(() => {
    rows = makeSessions();
    sessions = {
      find: jest.fn(async ({ where }: any) => rows.filter((r) => r.userId === where.userId)),
      findOne: jest.fn(async ({ where }: any) => rows.find((r) => r.id === where.id && r.userId === where.userId) ?? null),
      remove: jest.fn(async (removed: any[]) => {
        rows = rows.filter((r) => !removed.includes(r));
      }),
    };
    refreshTokens = { delete: jest.fn().mockResolvedValue({}) };
    emails = { sendSessionsRevokedEmail: jest.fn().mockResolvedValue(undefined) };
    service = new DeviceSessionsService(sessions as any, refreshTokens as any, emails as any);
  });

  it('lists sessions with device, browser/OS, IP, location and the current session flagged', async () => {
    const list = await service.list(USER);

    expect(list).toHaveLength(3);
    expect(list[0]).toEqual(
      expect.objectContaining({
        id: 'sess-current',
        deviceName: 'Chrome on macOS',
        ipAddress: '10.0.0.1',
        location: { city: 'Lagos', country: 'NG' },
        isCurrentSession: true,
      }),
    );
    expect(list[1]).toEqual(expect.objectContaining({ deviceName: 'Safari on iOS', isCurrentSession: false }));
    expect(list[2].location).toBeUndefined();
  });

  it("revokes a session, deletes that device's refresh tokens and emails a security notice", async () => {
    await service.revoke(USER, 'sess-phone');

    expect(rows.map((r) => r.id)).toEqual(['sess-current', 'sess-old']);
    expect(refreshTokens.delete).toHaveBeenCalledWith({ userId: 'user-1', deviceFingerprint: 'fp-phone-123456' });
    expect(emails.sendSessionsRevokedEmail).toHaveBeenCalledWith(
      'owner@example.test',
      [{ device: 'Safari on iOS', ipAddress: '10.0.0.2', location: 'GB' }],
      expect.any(Date),
    );
  });

  it("cannot revoke another user's session", async () => {
    await expect(service.revoke({ id: 'intruder', email: 'x@example.test' }, 'sess-phone')).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(rows).toHaveLength(3);
  });

  it('revokes all other sessions and keeps the current one', async () => {
    const count = await service.revokeOthers(USER);

    expect(count).toBe(2);
    expect(rows.map((r) => r.id)).toEqual(['sess-current']);
    expect(refreshTokens.delete).toHaveBeenCalledTimes(2);
    expect(emails.sendSessionsRevokedEmail.mock.calls[0][1]).toHaveLength(2);
  });

  it('still revokes when the email cannot be sent', async () => {
    emails.sendSessionsRevokedEmail.mockRejectedValue(new Error('smtp'));
    await expect(service.revoke(USER, 'sess-old')).resolves.toBeUndefined();
    expect(rows.find((r) => r.id === 'sess-old')).toBeUndefined();
  });
});
