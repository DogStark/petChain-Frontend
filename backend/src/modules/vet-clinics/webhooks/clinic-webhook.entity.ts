import { Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn, UpdateDateColumn } from 'typeorm';

/** A clinic's registered webhook endpoint (#1648). */
@Entity('clinic_webhooks')
export class ClinicWebhook {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Index()
  @Column({ type: 'uuid', name: 'vet_clinic_id' })
  vetClinicId: string;

  @Column({ type: 'varchar', length: 2048 })
  url: string;

  /** Subscribed event types, e.g. ["appointment.created"]. */
  @Column({ type: 'jsonb' })
  events: string[];

  /** HMAC-SHA256 signing secret, shown to the clinic once on creation. */
  @Column({ type: 'varchar', length: 128, select: false })
  secret: string;

  @Column({ name: 'is_active', default: true })
  isActive: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}

export type WebhookDeliveryStatus = 'pending' | 'success' | 'failed';

/** One event delivery to a clinic webhook, with its retry outcome (#1648). */
@Entity('clinic_webhook_deliveries')
@Index(['webhookId', 'createdAt'])
export class ClinicWebhookDelivery {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid', name: 'webhook_id' })
  webhookId: string;

  @Column({ type: 'uuid', name: 'vet_clinic_id' })
  vetClinicId: string;

  @Column({ type: 'varchar', length: 64 })
  event: string;

  @Column({ type: 'jsonb' })
  payload: Record<string, unknown>;

  @Column({ type: 'varchar', length: 16, default: 'pending' })
  status: WebhookDeliveryStatus;

  @Column({ type: 'smallint', default: 0 })
  attempts: number;

  @Column({ type: 'smallint', name: 'response_code', nullable: true })
  responseCode: number | null;

  @Column({ type: 'varchar', length: 500, nullable: true })
  error: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @Column({ type: 'timestamptz', name: 'last_attempt_at', nullable: true })
  lastAttemptAt: Date | null;

  @Column({ type: 'timestamptz', name: 'delivered_at', nullable: true })
  deliveredAt: Date | null;
}
