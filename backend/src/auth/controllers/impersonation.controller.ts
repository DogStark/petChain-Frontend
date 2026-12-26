import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { JwtAuthGuard } from '../guards/jwt-auth.guard';
import { CurrentUser } from '../decorators/current-user.decorator';
import { User } from '../../modules/users/entities/user.entity';
import { ImpersonationContext } from '../interfaces/impersonation.interface';
import { ImpersonationService } from '../services/impersonation.service';

export class StartImpersonationDto {
  /** Target user's ID or email. */
  @IsString()
  @IsNotEmpty()
  @MaxLength(320)
  user: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

type RequestUser = User & { impersonation?: ImpersonationContext };

/** Support impersonation endpoints (#1645). Role checks live in ImpersonationService. */
@Controller('admin/impersonation')
@UseGuards(JwtAuthGuard)
export class ImpersonationController {
  constructor(private readonly impersonation: ImpersonationService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  start(@Body() dto: StartImpersonationDto, @CurrentUser() user: RequestUser) {
    return this.impersonation.start(user, dto.user, dto.reason);
  }

  @Get('current')
  current(@CurrentUser() user: RequestUser) {
    return this.impersonation.current(user);
  }

  @Post(':id/end')
  end(@Param('id', ParseUUIDPipe) id: string, @CurrentUser() user: RequestUser) {
    return this.impersonation.end(id, user);
  }
}
