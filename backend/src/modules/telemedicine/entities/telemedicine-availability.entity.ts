import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/**
 * A weekly video-consultation window for a vet (#1646). Kept separate from
 * clinic schedules so telemedicine slots never mix with in-clinic availability.
 * Times are UTC "HH:mm".
 */
@Entity('telemedicine_availability')
@Index(['vetId', 'dayOfWeek'])
export class TelemedicineAvailability {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid', name: 'vet_id' })
  vetId: string;

  /** 0 = Sunday … 6 = Saturday (UTC). */
  @Column({ type: 'smallint', name: 'day_of_week' })
  dayOfWeek: number;

  @Column({ type: 'varchar', length: 5, name: 'start_time' })
  startTime: string;

  @Column({ type: 'varchar', length: 5, name: 'end_time' })
  endTime: string;

  @Column({ type: 'smallint', name: 'slot_minutes', default: 30 })
  slotMinutes: number;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
