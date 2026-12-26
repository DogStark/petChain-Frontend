import { Injectable, Optional, UnauthorizedException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Session } from '../entities/session.entity';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { UsersService } from '../../modules/users/users.service';
import { ImpersonationService } from '../services/impersonation.service';
import { ImpersonationClaim } from '../interfaces/impersonation.interface';

export interface JwtPayload {
  sub: string; // User ID
  email: string;
  /** Device session this token belongs to (#1651). */
  sid?: string;
  /** Present on impersonation tokens (#1645). */
  imp?: ImpersonationClaim;
  iat?: number;
  exp?: number;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    private readonly configService: ConfigService,
    private readonly usersService: UsersService,
    @Optional()
    @InjectRepository(Session)
    private readonly sessionRepository?: Repository<Session>,
    @Optional() private readonly impersonationService?: ImpersonationService,
  ) {
    const secret = configService.get<string>('auth.jwtSecret');
    if (!secret) {
      throw new Error(
        'JWT secret is not configured. Set auth.jwtSecret in your configuration.',
      );
    }
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: secret,
    });
  }

  async validate(payload: JwtPayload) {
    const user = await this.usersService.findOne(payload.sub);
    if (!user || !user.isActive) {
      throw new UnauthorizedException('User not found or inactive');
    }

    if (
      user.passwordChangedAt &&
      payload.iat !== undefined &&
      payload.iat * 1000 < user.passwordChangedAt.getTime()
    ) {
      throw new UnauthorizedException(
        'Session invalidated due to password change',
      );
    }

    if (payload.imp) {
      // Impersonation tokens only work while their session is active, so
      // ending the session (or its 30-minute expiry) revokes the token at once.
      const context = this.impersonationService
        ? await this.impersonationService.resolveClaim(payload.imp, user.id)
        : null;
      if (!context) {
        throw new UnauthorizedException('Impersonation session has ended');
      }
      return Object.assign(user, { impersonation: context });
    }

    if (payload.sid && this.sessionRepository) {
      // A revoked device session invalidates its access tokens at once (#1651).
      const session = await this.sessionRepository.findOne({ where: { id: payload.sid, userId: user.id } });
      if (!session) {
        throw new UnauthorizedException('Session has been revoked');
      }
      return Object.assign(user, { sessionId: payload.sid });
    }

    return user;
  }
}
