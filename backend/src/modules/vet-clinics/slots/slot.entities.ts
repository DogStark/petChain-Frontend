import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, Unique, UpdateDateColumn } from 'typeorm';
import { AppointmentType } from '../entities/appointment.entity';

/** Weekly recurring working window for one vet at a clinic (#1655). */
@Entity('vet_slot_templates')
@Index(['vetClinicId', 'vetId', 'dayOfWeek'])
export class VetSlotTemplate {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid', name: 'vet_clinic_id' })
  vetClinicId: string;

  @Column({ type: 'uuid', name: 'vet_id' })
  vetId: string;

  /** Display name; also matched against appointments.veterinarianName. */
  @Column({ type: 'varchar', length: 200, name: 'vet_name' })
  vetName: string;

  /** 0 = Sunday … 6 = Saturday. */
  @Column({ type: 'smallint', name: 'day_of_week' })
  dayOfWeek: number;

  /** "HH:mm", clinic local time (same convention as clinic schedules). */
  @Column({ type: 'varchar', length: 5, name: 'start_time' })
  startTime: string;

  @Column({ type: 'varchar', length: 5, name: 'end_time' })
  endTime: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}

export enum SlotBlockReason {
  HOLIDAY = 'holiday',
  TRAINING = 'training',
  SURGERY = 'surgery',
  OTHER = 'other',
}

/** A blocked period for one vet, or the whole clinic when vetId is null (#1655). */
@Entity('slot_blocks')
@Index(['vetClinicId', 'startsAt'])
export class SlotBlock {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid', name: 'vet_clinic_id' })
  vetClinicId: string;

  @Column({ type: 'uuid', name: 'vet_id', nullable: true })
  vetId: string | null;

  @Column({ type: 'timestamp', name: 'starts_at' })
  startsAt: Date;

  @Column({ type: 'timestamp', name: 'ends_at' })
  endsAt: Date;

  @Column({ type: 'varchar', length: 20, default: SlotBlockReason.OTHER })
  reason: SlotBlockReason;

  @Column({ type: 'varchar', length: 300, nullable: true })
  note: string | null;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}

/** Slot length per appointment type at a clinic (#1655). */
@Entity('appointment_type_durations')
@Unique(['vetClinicId', 'appointmentType'])
export class AppointmentTypeDuration {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid', name: 'vet_clinic_id' })
  vetClinicId: string;

  @Column({ type: 'varchar', length: 30, name: 'appointment_type' })
  appointmentType: AppointmentType;

  @Column({ type: 'smallint', name: 'duration_minutes' })
  durationMinutes: number;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;
}
