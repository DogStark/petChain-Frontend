import {
  Injectable,
  NestInterceptor,
  ExecutionContext,
  CallHandler,
} from '@nestjs/common';
import { tap } from 'rxjs';
import { AuditService } from './audit.service';
import { actingUserId } from '../auth/interfaces/impersonation.interface';

@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(private readonly auditService: AuditService) {}

  intercept(context: ExecutionContext, next: CallHandler) {
    const request = context.switchToHttp().getRequest();

    const { method, url, body, user } = request;

    return next.handle().pipe(
      tap(async (responseData) => {
        try {
          await this.auditService.logAction({
            action: method,
            entity: url,
            // During impersonation the request runs as the user, but the
            // action is recorded under the admin's identity (#1645).
            userId: actingUserId(user) || 'anonymous',
            impersonatedUserId: user?.impersonation ? user.id : null,
            newData: body,
          });
        } catch (err) {
          console.error('Audit log failed:', err);
        }
      }),
    );
  }
}
