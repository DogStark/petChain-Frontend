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
import { ClinicWebhook, ClinicWebhookDelivery } from './webhooks/clinic-webhook.entity';
import { ClinicWebhooksService } from './webhooks/clinic-webhooks.service';
import { ClinicWebhooksController } from './webhooks/clinic-webhooks.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([VetClinic, Appointment, ClinicSchedule, ClinicWebhook, ClinicWebhookDelivery]),
    forwardRef(() => AppointmentWaitlistModule),
  ],
  controllers: [VetClinicsController, AppointmentsController, ClinicWebhooksController],
  providers: [VetClinicsService, AppointmentsService, ClinicWebhooksService],
  exports: [VetClinicsService, AppointmentsService, ClinicWebhooksService],
})
export class VetClinicsModule {}
