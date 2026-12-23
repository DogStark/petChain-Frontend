import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/** One logged view of a sitter access link (#1641). */
@Entity('pet_sitter_access_events')
@Index(['accessLinkId', 'viewedAt'])
export class PetSitterAccessEvent {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid', name: 'access_link_id' })
  accessLinkId: string;

  @Column({ type: 'uuid', name: 'pet_id' })
  petId: string;

  @Column({ name: 'user_agent', type: 'varchar', length: 255, nullable: true })
  userAgent: string | null;

  @CreateDateColumn({ name: 'viewed_at', type: 'timestamptz' })
  viewedAt: Date;
}
