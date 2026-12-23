import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { of, lastValueFrom } from 'rxjs';
import { RoleName } from '../constants/roles.enum';
import { ImpersonationSession } from '../entities/impersonation-session.entity';
import { IMPERSONATION_TTL_SECONDS, ImpersonationService } from './impersonation.service';
import { AuditInterceptor } from '../../audit/audit.interceptor';

const SUPER = { id: '11111111-1111-4111-8111-111111111111', email: 'super@petchain.test', isActive: true };
const ADMIN = { id: '22222222-2222-4222-8222-222222222222', email: 'admin@petchain.test', isActive: true };
const OWNER = { id: '33333333-3333-4333-8333-333333333333', email: 'owner@petchain.test', firstName: 'Pat', lastName: 'Owner', isActive: true };
const OTHER_ADMIN = { id: '44444444-4444-4444-8444-444444444444', email: 'admin2@petchain.test', isActive: true };

const ROLES: Record<string, string[]> = {
  [SUPER.id]: [RoleName.SuperAdmin],
  [ADMIN.id]: [RoleName.Admin],
  [OWNER.id]: [RoleName.PetOwner],
  [OTHER_ADMIN.id]: [RoleName.Admin],
};
const USERS = [SUPER, ADMIN, OWNER, OTHER_ADMIN];

describe('ImpersonationService (#1645)', () => {
  let service: ImpersonationService;
  let sessions: Map<string, ImpersonationSession>;
  let jwt: { sign: jest.Mock };

  beforeEach(() => {
    sessions = new Map();
    const repo = {
      create: jest.fn((v) => Object.assign(new ImpersonationSession(), v)),
      save: jest.fn(async (s: ImpersonationSession) => {
        s.id ??= `session-${sessions.size + 1}`;
        s.startedAt ??= new Date();
        sessions.set(s.id, s);
        return s;
      }),
      findOne: jest.fn(async ({ where }: { where: { id: string } }) => sessions.get(where.id) ?? null),
    };
    const usersService = {
      findOne: jest.fn(async (id: string) => USERS.find((u) => u.id === id) ?? null),
      findByEmail: jest.fn(async (email: string) => USERS.find((u) => u.email === email) ?? null),
    };
    const rolesService = {
      getUserRoles: jest.fn(async (id: string) => (ROLES[id] ?? []).map((name) => ({ name }))),
    };
    jwt = { sign: jest.fn(() => 'imp-token') };
    service = new ImpersonationService(repo as any, usersService as any, rolesService as any, jwt as any);
  });

  it('lets a super-admin impersonate a user by email with a 30-minute token', async () => {
    const before = Date.now();
    const result = await service.start(SUPER as any, 'OWNER@petchain.test', 'Ticket #42');

    expect(result.accessToken).toBe('imp-token');
    expect(result.session.targetUser).toEqual({ id: OWNER.id, email: OWNER.email, name: 'Pat Owner' });
    const [payload, options] = jwt.sign.mock.calls[0];
    expect(payload).toEqual({ sub: OWNER.id, email: OWNER.email, imp: { sid: result.session.id, adminId: SUPER.id } });
    expect(options).toEqual({ expiresIn: 30 * 60 });
    expect(IMPERSONATION_TTL_SECONDS).toBe(1800);
    const ttl = result.session.expiresAt.getTime() - before;
    expect(ttl).toBeGreaterThanOrEqual(30 * 60 * 1000 - 1000);
    expect(ttl).toBeLessThanOrEqual(30 * 60 * 1000 + 1000);
  });

  it('lets a super-admin impersonate a regular admin', async () => {
    await expect(service.start(SUPER as any, ADMIN.id)).resolves.toBeDefined();
  });

  it('does not let regular admins impersonate other admins', async () => {
    await expect(service.start(ADMIN as any, OTHER_ADMIN.id)).rejects.toThrow(
      new ForbiddenException('Regular admins cannot impersonate other admins'),
    );
    await expect(service.start(ADMIN as any, SUPER.id)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('does not let non-admins impersonate anyone', async () => {
    await expect(service.start(OWNER as any, ADMIN.id)).rejects.toThrow('Only admins can impersonate users');
  });

  it('refuses nested impersonation and unknown users', async () => {
    const impersonating = { ...OWNER, impersonation: { sessionId: 's', adminId: SUPER.id, expiresAt: new Date() } };
    await expect(service.start(impersonating as any, ADMIN.id)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.start(SUPER as any, 'nobody@petchain.test')).rejects.toBeInstanceOf(NotFoundException);
  });

  it('resolves the token only while the session is active', async () => {
    const { session } = await service.start(SUPER as any, OWNER.id);
    const claim = { sid: session.id, adminId: SUPER.id };

    await expect(service.resolveClaim(claim, OWNER.id)).resolves.toEqual(
      expect.objectContaining({ sessionId: session.id, adminId: SUPER.id }),
    );
    // A token bound to another admin or user is rejected.
    await expect(service.resolveClaim({ ...claim, adminId: ADMIN.id }, OWNER.id)).resolves.toBeNull();
    await expect(service.resolveClaim(claim, ADMIN.id)).resolves.toBeNull();

    // Automatic expiry after 30 minutes.
    sessions.get(session.id)!.expiresAt = new Date(Date.now() - 1);
    await expect(service.resolveClaim(claim, OWNER.id)).resolves.toBeNull();
  });

  it('lets the admin end the session at any time, from the impersonation token too', async () => {
    const { session } = await service.start(SUPER as any, OWNER.id);
    const asImpersonated = { ...OWNER, impersonation: { sessionId: session.id, adminId: SUPER.id, expiresAt: session.expiresAt } };

    const ended = await service.end(session.id, asImpersonated as any);

    expect(ended.endedAt).toBeInstanceOf(Date);
    expect(sessions.get(session.id)!.endedBy).toBe(SUPER.id);
    await expect(service.resolveClaim({ sid: session.id, adminId: SUPER.id }, OWNER.id)).resolves.toBeNull();
  });

  it('does not let another admin end the session', async () => {
    const { session } = await service.start(SUPER as any, OWNER.id);
    await expect(service.end(session.id, ADMIN as any)).rejects.toBeInstanceOf(ForbiddenException);
  });
});

describe('AuditInterceptor during impersonation (#1645)', () => {
  it("logs actions under the admin's identity, not the user's", async () => {
    const auditService = { logAction: jest.fn().mockResolvedValue(undefined) };
    const interceptor = new AuditInterceptor(auditService as any);
    const request = {
      method: 'PATCH',
      url: '/pets/1',
      body: { name: 'Rex' },
      user: { id: OWNER.id, impersonation: { sessionId: 's1', adminId: SUPER.id, expiresAt: new Date() } },
    };
    const context = { switchToHttp: () => ({ getRequest: () => request }) } as any;

    await lastValueFrom(interceptor.intercept(context, { handle: () => of({ ok: true }) }));
    await new Promise((resolve) => setImmediate(resolve));

    expect(auditService.logAction).toHaveBeenCalledWith(
      expect.objectContaining({ userId: SUPER.id, impersonatedUserId: OWNER.id }),
    );
  });

  it('logs normal requests under the user', async () => {
    const auditService = { logAction: jest.fn().mockResolvedValue(undefined) };
    const interceptor = new AuditInterceptor(auditService as any);
    const request = { method: 'GET', url: '/pets', body: {}, user: { id: OWNER.id } };
    const context = { switchToHttp: () => ({ getRequest: () => request }) } as any;

    await lastValueFrom(interceptor.intercept(context, { handle: () => of([]) }));
    await new Promise((resolve) => setImmediate(resolve));

    expect(auditService.logAction).toHaveBeenCalledWith(expect.objectContaining({ userId: OWNER.id, impersonatedUserId: null }));
  });
});
