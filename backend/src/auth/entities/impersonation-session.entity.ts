import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';

/** A support impersonation session started by an admin (#1645). */
@Entity('impersonation_sessions')
export class ImpersonationSession {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  /** The admin who started the session; all actions are attributed to them. */
  @Index()
  @Column({ type: 'uuid', name: 'admin_id' })
  adminId: string;

  @Index()
  @Column({ type: 'uuid', name: 'target_user_id' })
  targetUserId: string;

  @Column({ type: 'varchar', length: 500, nullable: true })
  reason: string | null;

  @CreateDateColumn({ name: 'started_at', type: 'timestamptz' })
  startedAt: Date;

  /** Sessions end automatically 30 minutes after they start. */
  @Column({ name: 'expires_at', type: 'timestamptz' })
  expiresAt: Date;

  @Column({ name: 'ended_at', type: 'timestamptz', nullable: true })
  endedAt: Date | null;

  @Column({ name: 'ended_by', type: 'uuid', nullable: true })
  endedBy: string | null;

  isActive(now: Date = new Date()): boolean {
    return !this.endedAt && now < this.expiresAt;
  }
}
