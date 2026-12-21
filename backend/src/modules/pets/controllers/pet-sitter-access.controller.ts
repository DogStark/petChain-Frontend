import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../../../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../../../auth/decorators/current-user.decorator';
import { User } from '../../users/entities/user.entity';
import { CreateSitterAccessDto } from '../dto/sitter-access.dto';
import { PetSitterAccessService } from '../services/pet-sitter-access.service';

/** Owner endpoints for managing sitter / temporary caregiver links (#1641). */
@Controller('pets/:petId/sitter-access')
@UseGuards(JwtAuthGuard)
export class PetSitterAccessController {
  constructor(private readonly sitterAccess: PetSitterAccessService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  create(
    @Param('petId', ParseUUIDPipe) petId: string,
    @Body() dto: CreateSitterAccessDto,
    @CurrentUser() user: User,
  ) {
    return this.sitterAccess.create(petId, user.id, dto);
  }

  @Get()
  list(@Param('petId', ParseUUIDPipe) petId: string, @CurrentUser() user: User) {
    return this.sitterAccess.list(petId, user.id);
  }

  @Delete(':linkId')
  revoke(
    @Param('petId', ParseUUIDPipe) petId: string,
    @Param('linkId', ParseUUIDPipe) linkId: string,
    @CurrentUser() user: User,
  ) {
    return this.sitterAccess.revoke(petId, linkId, user.id);
  }

  @Get(':linkId/events')
  listEvents(
    @Param('petId', ParseUUIDPipe) petId: string,
    @Param('linkId', ParseUUIDPipe) linkId: string,
    @CurrentUser() user: User,
  ) {
    return this.sitterAccess.listEvents(petId, linkId, user.id);
  }
}

/** Public, unauthenticated view used by sitters who have the link (#1641). */
@Controller('sitter-access')
export class PublicSitterAccessController {
  constructor(private readonly sitterAccess: PetSitterAccessService) {}

  @Get(':token')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  view(@Param('token') token: string, @Headers('user-agent') userAgent?: string) {
    return this.sitterAccess.view(token, userAgent);
  }
}
