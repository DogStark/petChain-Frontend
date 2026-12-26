import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../../../auth/guards/roles.guard';
import { Roles } from '../../../auth/decorators/roles.decorator';
import { RoleName } from '../../../auth/constants/roles.enum';
import { VetClinicsService } from '../vet-clinics.service';
import { ClinicWebhooksService } from './clinic-webhooks.service';
import { CreateClinicWebhookDto, UpdateClinicWebhookDto } from './clinic-webhooks.dto';
import { CLINIC_WEBHOOK_EVENTS } from './clinic-webhook-events';

/** Clinic admin: manage webhook integrations and view the delivery log (#1648). */
@Controller('vet-clinics/:clinicId/webhooks')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(RoleName.Veterinarian, RoleName.Admin)
export class ClinicWebhooksController {
  constructor(
    private readonly clinicWebhooks: ClinicWebhooksService,
    private readonly vetClinics: VetClinicsService,
  ) {}

  @Get('events')
  events() {
    return CLINIC_WEBHOOK_EVENTS;
  }

  @Get()
  async list(@Param('clinicId', ParseUUIDPipe) clinicId: string) {
    await this.vetClinics.findOne(clinicId);
    return this.clinicWebhooks.list(clinicId);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async register(@Param('clinicId', ParseUUIDPipe) clinicId: string, @Body() dto: CreateClinicWebhookDto) {
    await this.vetClinics.findOne(clinicId);
    return this.clinicWebhooks.register(clinicId, dto);
  }

  @Patch(':id')
  update(
    @Param('clinicId', ParseUUIDPipe) clinicId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateClinicWebhookDto,
  ) {
    return this.clinicWebhooks.update(clinicId, id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('clinicId', ParseUUIDPipe) clinicId: string, @Param('id', ParseUUIDPipe) id: string) {
    return this.clinicWebhooks.remove(clinicId, id);
  }

  /** Delivery log: status, timestamp and response code per delivery. */
  @Get('deliveries')
  deliveries(@Param('clinicId', ParseUUIDPipe) clinicId: string, @Query('webhookId') webhookId?: string) {
    return this.clinicWebhooks.listDeliveries(clinicId, webhookId);
  }
}
