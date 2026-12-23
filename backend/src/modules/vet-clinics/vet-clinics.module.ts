import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { VetClinic } from './entities/vet-clinic.entity';
import { Appointment } from './entities/appointment.entity';
import { ClinicSchedule } from './entities/clinic-schedule.entity';
import { VetClinicsService } from './vet-clinics.service';
import { AppointmentsService } from './appointments.service';
import { VetClinicsController } from './vet-clinics.controller';
import { AppointmentsController } from './appointments.controller';
import { AppointmentWaitlistModule } from '../appointment-waitlist/appointment-waitlist.module';
import { AppointmentTypeDuration, SlotBlock, VetSlotTemplate } from './slots/slot.entities';
import { SlotManagementService } from './slots/slot-management.service';
import { SlotManagementController } from './slots/slot-management.controller';
import { ClinicWebhook, ClinicWebhookDelivery } from './webhooks/clinic-webhook.entity';
import { ClinicWebhooksService } from './webhooks/clinic-webhooks.service';
import { ClinicWebhooksController } from './webhooks/clinic-webhooks.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([VetClinic, Appointment, ClinicSchedule, VetSlotTemplate, SlotBlock, AppointmentTypeDuration, ClinicWebhook, ClinicWebhookDelivery]),
    forwardRef(() => AppointmentWaitlistModule),
  ],
  controllers: [VetClinicsController, AppointmentsController, SlotManagementController, ClinicWebhooksController],
  providers: [VetClinicsService, AppointmentsService, SlotManagementService, ClinicWebhooksService],
  exports: [VetClinicsService, AppointmentsService, SlotManagementService, ClinicWebhooksService],
})
export class VetClinicsModule {}
