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

@Module({
  imports: [
    TypeOrmModule.forFeature([VetClinic, Appointment, ClinicSchedule, VetSlotTemplate, SlotBlock, AppointmentTypeDuration]),
    forwardRef(() => AppointmentWaitlistModule),
  ],
  controllers: [VetClinicsController, AppointmentsController, SlotManagementController],
  providers: [VetClinicsService, AppointmentsService, SlotManagementService],
  exports: [VetClinicsService, AppointmentsService, SlotManagementService],
})
export class VetClinicsModule {}
