import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

export enum VideoConsultationStatus {
  SCHEDULED = 'scheduled',
  COMPLETED = 'completed',
  CANCELLED = 'cancelled',
}

/** A video-only (telemedicine) appointment between a pet owner and a vet (#1646). */
@Entity('video_consultations')
@Index(['vetId', 'scheduledAt'])
export class VideoConsultation {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid', name: 'pet_id' })
  petId: string;

  @Index()
  @Column({ type: 'uuid', name: 'owner_id' })
  ownerId: string;

  @Column({ type: 'uuid', name: 'vet_id' })
  vetId: string;

  @Column({ type: 'timestamptz', name: 'scheduled_at' })
  scheduledAt: Date;

  @Column({ type: 'smallint', name: 'duration_minutes', default: 30 })
  durationMinutes: number;

  @Column({ type: 'enum', enum: VideoConsultationStatus, default: VideoConsultationStatus.SCHEDULED })
  status: VideoConsultationStatus;

  @Column({ type: 'varchar', length: 500, nullable: true })
  reason: string | null;

  /** Video call link shared with both parties (Jitsi by default). */
  @Column({ type: 'varchar', length: 300, name: 'video_url' })
  videoUrl: string;

  @Column({ type: 'timestamptz', name: 'link_sent_at', nullable: true })
  linkSentAt: Date | null;

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  /** Medical record created from the consultation notes after the call. */
  @Column({ type: 'uuid', name: 'medical_record_id', nullable: true })
  medicalRecordId: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
