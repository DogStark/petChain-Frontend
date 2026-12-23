import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { UsersService } from '../../modules/users/users.service';
import { User } from '../../modules/users/entities/user.entity';
import { RoleName } from '../constants/roles.enum';
import { ImpersonationSession } from '../entities/impersonation-session.entity';
import { ImpersonationClaim, ImpersonationContext } from '../interfaces/impersonation.interface';
import { RolesService } from './roles.service';

/** Impersonation sessions end automatically after this long. */
export const IMPERSONATION_TTL_SECONDS = 30 * 60;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ADMIN_ROLES: string[] = [RoleName.Admin, RoleName.SuperAdmin];

type RequestUser = User & { impersonation?: ImpersonationContext };

export interface ImpersonationSessionView {
  id: string;
  adminId: string;
  targetUser: { id: string; email: string; name: string };
  reason: string | null;
  startedAt: Date;
  expiresAt: Date;
  endedAt: Date | null;
}

/**
 * Support impersonation (#1645). Admins act as a user through a short-lived
 * access token bound to a session record:
 * - super-admins can impersonate anyone except another super-admin;
 * - regular admins can impersonate only non-admin users;
 * - sessions expire after 30 minutes and can be ended at any time;
 * - requests made with the token are attributed to the admin (see AuditInterceptor).
 */
@Injectable()
export class ImpersonationService {
  constructor(
    @InjectRepository(ImpersonationSession)
    private readonly sessions: Repository<ImpersonationSession>,
    private readonly usersService: UsersService,
    private readonly rolesService: RolesService,
    private readonly jwtService: JwtService,
  ) {}

  async start(
    actor: RequestUser,
    target: string,
    reason?: string,
  ): Promise<{ accessToken: string; session: ImpersonationSessionView }> {
    if (actor.impersonation) {
      throw new ForbiddenException('End the current impersonation session before starting another');
    }
    const actorRoles = await this.roleNames(actor.id);
    const isSuperAdmin = actorRoles.includes(RoleName.SuperAdmin);
    if (!isSuperAdmin && !actorRoles.includes(RoleName.Admin)) {
      throw new ForbiddenException('Only admins can impersonate users');
    }

    const targetUser = await this.findTarget(target);
    if (targetUser.id === actor.id) throw new BadRequestException('You cannot impersonate yourself');
    if (!targetUser.isActive) throw new BadRequestException('Cannot impersonate an inactive user');

    const targetRoles = await this.roleNames(targetUser.id);
    if (targetRoles.includes(RoleName.SuperAdmin)) {
      throw new ForbiddenException('Super-admins cannot be impersonated');
    }
    if (!isSuperAdmin && targetRoles.some((role) => ADMIN_ROLES.includes(role))) {
      throw new ForbiddenException('Regular admins cannot impersonate other admins');
    }

    const session = await this.sessions.save(
      this.sessions.create({
        adminId: actor.id,
        targetUserId: targetUser.id,
        reason: reason?.trim() || null,
        expiresAt: new Date(Date.now() + IMPERSONATION_TTL_SECONDS * 1000),
        endedAt: null,
        endedBy: null,
      }),
    );

    const claim: ImpersonationClaim = { sid: session.id, adminId: actor.id };
    const accessToken = this.jwtService.sign(
      { sub: targetUser.id, email: targetUser.email, imp: claim } as object,
      { expiresIn: IMPERSONATION_TTL_SECONDS },
    );

    return { accessToken, session: this.toView(session, targetUser) };
  }

  /** Ends a session. Allowed for the admin who started it, from either their own or the impersonation token. */
  async end(sessionId: string, requester: RequestUser): Promise<ImpersonationSessionView> {
    const session = await this.sessions.findOne({ where: { id: sessionId } });
    if (!session) throw new NotFoundException('Impersonation session not found');

    const actingAdminId = requester.impersonation?.adminId ?? requester.id;
    if (session.adminId !== actingAdminId) {
      throw new ForbiddenException('Only the admin who started this session can end it');
    }
    if (!session.endedAt) {
      session.endedAt = new Date();
      session.endedBy = actingAdminId;
      await this.sessions.save(session);
    }
    const target = await this.usersService.findOne(session.targetUserId).catch(() => null);
    return this.toView(session, target);
  }

  /** The session behind the current impersonation token, for the UI banner. */
  async current(requester: RequestUser): Promise<ImpersonationSessionView | null> {
    if (!requester.impersonation) return null;
    const session = await this.sessions.findOne({ where: { id: requester.impersonation.sessionId } });
    if (!session || !session.isActive()) return null;
    return this.toView(session, requester);
  }

  /**
   * Used by JwtStrategy: returns the context for an impersonation claim, or
   * null when the session has ended, expired or does not match the token.
   */
  async resolveClaim(claim: ImpersonationClaim, targetUserId: string): Promise<ImpersonationContext | null> {
    const session = await this.sessions.findOne({ where: { id: claim.sid } });
    if (!session || !session.isActive()) return null;
    if (session.adminId !== claim.adminId || session.targetUserId !== targetUserId) return null;
    return { sessionId: session.id, adminId: session.adminId, expiresAt: session.expiresAt };
  }

  private async findTarget(target: string): Promise<User> {
    const value = target?.trim();
    if (!value) throw new BadRequestException('Provide a user ID or email');
    const user = UUID_RE.test(value)
      ? await this.usersService.findOne(value).catch(() => null)
      : await this.usersService.findByEmail(value.toLowerCase());
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  private async roleNames(userId: string): Promise<string[]> {
    const roles = await this.rolesService.getUserRoles(userId);
    return roles.map((role) => role.name);
  }

  private toView(session: ImpersonationSession, target: User | null): ImpersonationSessionView {
    const name = target ? [target.firstName, target.lastName].filter(Boolean).join(' ') : '';
    return {
      id: session.id,
      adminId: session.adminId,
      targetUser: { id: session.targetUserId, email: target?.email ?? '', name },
      reason: session.reason,
      startedAt: session.startedAt,
      expiresAt: session.expiresAt,
      endedAt: session.endedAt,
    };
  }
}
