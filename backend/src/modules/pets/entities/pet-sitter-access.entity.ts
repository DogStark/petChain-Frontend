import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Pet } from './pet.entity';

export interface SitterFeedingScheduleEntry {
  time: string;
  food: string;
  amount?: string;
  notes?: string;
}

export interface SitterEmergencyContact {
  name: string;
  phone: string;
  relationship?: string;
}

export interface SitterVetDetails {
  clinicName: string;
  phone: string;
  address?: string;
  notes?: string;
}

/**
 * Time-limited, read-only access link a pet owner gives a sitter or temporary
 * caregiver (#1641). The sitter needs no PetChain account: the raw token in the
 * link is the credential, and only its SHA-256 hash is stored here.
 */
@Entity('pet_sitter_access_links')
export class PetSitterAccess {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid', name: 'pet_id' })
  @Index()
  petId: string;

  @ManyToOne(() => Pet, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'pet_id' })
  pet: Pet;

  @Column({ type: 'uuid', name: 'owner_id' })
  @Index()
  ownerId: string;

  @Column({ name: 'token_hash', length: 64, unique: true })
  tokenHash: string;

  @Column({ name: 'sitter_name', type: 'varchar', length: 120, nullable: true })
  sitterName: string | null;

  @Column({ name: 'care_instructions', type: 'text', nullable: true })
  careInstructions: string | null;

  @Column({ name: 'feeding_schedule', type: 'jsonb', default: () => "'[]'" })
  feedingSchedule: SitterFeedingScheduleEntry[];

  @Column({ name: 'emergency_contacts', type: 'jsonb', default: () => "'[]'" })
  emergencyContacts: SitterEmergencyContact[];

  @Column({ name: 'vet_details', type: 'jsonb', nullable: true })
  vetDetails: SitterVetDetails | null;

  @Column({ name: 'expires_at', type: 'timestamptz' })
  expiresAt: Date;

  @Column({ name: 'revoked_at', type: 'timestamptz', nullable: true })
  revokedAt: Date | null;

  @Column({ name: 'view_count', type: 'int', default: 0 })
  viewCount: number;

  @Column({ name: 'last_viewed_at', type: 'timestamptz', nullable: true })
  lastViewedAt: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;

  isActive(now: Date = new Date()): boolean {
    return !this.revokedAt && now < this.expiresAt;
  }
}
