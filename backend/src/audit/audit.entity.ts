import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
} from 'typeorm';

@Entity('audit_logs')
export class AuditLog {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  action: string;

  @Column({ nullable: true })
  entity: string;

  @Column({ nullable: true })
  entityId: string;

  @Column({ type: 'json', nullable: true })
  oldData: any;

  @Column({ type: 'json', nullable: true })
  newData: any;

  /** Who performed the action. While impersonating this is the admin, never the user. */
  @Column()
  userId: string;

  /** The user being impersonated when the action happened (#1645). */
  @Column({ type: 'uuid', nullable: true })
  impersonatedUserId: string | null;

  @Column()
  hash: string;

  @CreateDateColumn()
  createdAt: Date;
}
