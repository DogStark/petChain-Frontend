import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { InjectRepository } from '@nestjs/typeorm';
import { createHmac, randomBytes, randomUUID } from 'crypto';
import { In, Not, Repository } from 'typeorm';
import { Appointment, AppointmentStatus } from '../entities/appointment.entity';
import { ClinicWebhook, ClinicWebhookDelivery } from './clinic-webhook.entity';
import {
  AppointmentEventPayload,
  ClinicDomainEvent,
  ClinicWebhookEvent,
  MedicalRecordEventPayload,
  PetSharedEventPayload,
} from './clinic-webhook-events';
import { CreateClinicWebhookDto, UpdateClinicWebhookDto } from './clinic-webhooks.dto';

/** Retries after the first failed attempt (#1648). */
export const WEBHOOK_MAX_RETRIES = 3;
/** First retry delay; doubles each retry (1s, 2s, 4s). */
export const WEBHOOK_BASE_DELAY_MS = 1000;
const REQUEST_TIMEOUT_MS = 10_000;

export const SIGNATURE_HEADER = 'X-PetChain-Signature';
export const TIMESTAMP_HEADER = 'X-PetChain-Timestamp';

/** HMAC-SHA256 of `${timestamp}.${body}` with the webhook secret, hex encoded. */
export function signWebhookPayload(secret: string, timestamp: string, body: string): string {
  return createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex');
}

/**
 * Clinic integrations (#1648): clinics register https endpoints for
 * appointment.created, appointment.cancelled, medical_record.created and
 * pet.shared. Each delivery is signed (HMAC-SHA256), retried 3 times with
 * exponential backoff on failure, and recorded in a delivery log.
 */
@Injectable()
export class ClinicWebhooksService {
  private readonly logger = new Logger(ClinicWebhooksService.name);

  /** Overridable in tests. */
  sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
  fetchImpl: typeof fetch = (...args) => fetch(...args);

  constructor(
    @InjectRepository(ClinicWebhook)
    private readonly webhooks: Repository<ClinicWebhook>,
    @InjectRepository(ClinicWebhookDelivery)
    private readonly deliveries: Repository<ClinicWebhookDelivery>,
    @InjectRepository(Appointment)
    private readonly appointments: Repository<Appointment>,
  ) {}

  // ── Clinic admin ────────────────────────────────────────────────────────

  async register(vetClinicId: string, dto: CreateClinicWebhookDto) {
    const secret = randomBytes(32).toString('hex');
    const saved = await this.webhooks.save(
      this.webhooks.create({ vetClinicId, url: dto.url, events: dto.events, secret, isActive: true }),
    );
    // The secret is only ever returned here so the clinic can verify signatures.
    return { ...this.toView(saved), secret };
  }

  async list(vetClinicId: string) {
    const hooks = await this.webhooks.find({ where: { vetClinicId }, order: { createdAt: 'DESC' } });
    return hooks.map((hook) => this.toView(hook));
  }

  async update(vetClinicId: string, id: string, dto: UpdateClinicWebhookDto) {
    const hook = await this.findOwned(vetClinicId, id);
    Object.assign(hook, {
      ...(dto.url !== undefined && { url: dto.url }),
      ...(dto.events !== undefined && { events: dto.events }),
      ...(dto.isActive !== undefined && { isActive: dto.isActive }),
    });
    return this.toView(await this.webhooks.save(hook));
  }

  async remove(vetClinicId: string, id: string): Promise<void> {
    const hook = await this.findOwned(vetClinicId, id);
    await this.webhooks.remove(hook);
  }

  /** Delivery log for the clinic admin panel: status, timestamp, response code. */
  async listDeliveries(vetClinicId: string, webhookId?: string) {
    const rows = await this.deliveries.find({
      where: webhookId ? { vetClinicId, webhookId } : { vetClinicId },
      order: { createdAt: 'DESC' },
      take: 100,
    });
    return rows.map(({ id, webhookId: hookId, event, status, attempts, responseCode, error, createdAt, lastAttemptAt, deliveredAt }) => ({
      id,
      webhookId: hookId,
      event,
      status,
      attempts,
      responseCode,
      error,
      createdAt,
      lastAttemptAt,
      deliveredAt,
    }));
  }

  // ── Domain events ───────────────────────────────────────────────────────

  @OnEvent(ClinicDomainEvent.APPOINTMENT_CREATED, { async: true })
  async onAppointmentCreated(payload: AppointmentEventPayload): Promise<void> {
    await this.dispatch([payload.vetClinicId], 'appointment.created', payload as unknown as Record<string, unknown>);
  }

  @OnEvent(ClinicDomainEvent.APPOINTMENT_CANCELLED, { async: true })
  async onAppointmentCancelled(payload: AppointmentEventPayload): Promise<void> {
    await this.dispatch([payload.vetClinicId], 'appointment.cancelled', payload as unknown as Record<string, unknown>);
  }

  @OnEvent(ClinicDomainEvent.MEDICAL_RECORD_CREATED, { async: true })
  async onMedicalRecordCreated(payload: MedicalRecordEventPayload): Promise<void> {
    await this.dispatch(await this.clinicsForPet(payload.petId), 'medical_record.created', payload as unknown as Record<string, unknown>);
  }

  @OnEvent(ClinicDomainEvent.PET_SHARED, { async: true })
  async onPetShared(payload: PetSharedEventPayload): Promise<void> {
    await this.dispatch(await this.clinicsForPet(payload.petId), 'pet.shared', payload as unknown as Record<string, unknown>);
  }

  /**
   * Sends an event to every active webhook of the given clinics subscribed to
   * it. Deliveries run in the background so the caller is never blocked.
   */
  async dispatch(vetClinicIds: string[], event: ClinicWebhookEvent, data: Record<string, unknown>): Promise<ClinicWebhookDelivery[]> {
    const clinicIds = [...new Set(vetClinicIds.filter(Boolean))];
    if (!clinicIds.length) return [];
    const hooks = await this.webhooks
      .createQueryBuilder('hook')
      .addSelect('hook.secret')
      .where('hook.vetClinicId IN (:...clinicIds)', { clinicIds })
      .andWhere('hook.isActive = true')
      .getMany();

    const created: ClinicWebhookDelivery[] = [];
    for (const hook of hooks.filter((h) => h.events.includes(event))) {
      const delivery = await this.deliveries.save(
        this.deliveries.create({
          webhookId: hook.id,
          vetClinicId: hook.vetClinicId,
          event,
          payload: { id: randomUUID(), event, createdAt: new Date().toISOString(), clinicId: hook.vetClinicId, data },
          status: 'pending',
          attempts: 0,
          responseCode: null,
          error: null,
          lastAttemptAt: null,
          deliveredAt: null,
        }),
      );
      created.push(delivery);
      void this.deliver(hook, delivery).catch((err) =>
        this.logger.error(`Webhook delivery ${delivery.id} crashed: ${(err as Error).message}`),
      );
    }
    return created;
  }

  /** One initial attempt plus up to 3 retries with exponential backoff. */
  async deliver(hook: ClinicWebhook, delivery: ClinicWebhookDelivery): Promise<ClinicWebhookDelivery> {
    const body = JSON.stringify(delivery.payload);
    for (let attempt = 0; attempt <= WEBHOOK_MAX_RETRIES; attempt++) {
      if (attempt > 0) await this.sleep(WEBHOOK_BASE_DELAY_MS * 2 ** (attempt - 1));

      const timestamp = Math.floor(Date.now() / 1000).toString();
      delivery.attempts = attempt + 1;
      delivery.lastAttemptAt = new Date();
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
      try {
        const response = await this.fetchImpl(hook.url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'User-Agent': 'PetChain-Webhooks/1.0',
            'X-PetChain-Event': delivery.event,
            'X-PetChain-Delivery': delivery.id,
            [TIMESTAMP_HEADER]: timestamp,
            [SIGNATURE_HEADER]: `sha256=${signWebhookPayload(hook.secret, timestamp, body)}`,
          },
          body,
          signal: controller.signal,
          redirect: 'manual',
        });
        delivery.responseCode = response.status;
        if (response.ok) {
          delivery.status = 'success';
          delivery.error = null;
          delivery.deliveredAt = new Date();
          return this.deliveries.save(delivery);
        }
        delivery.error = `HTTP ${response.status}`;
      } catch (err) {
        delivery.responseCode = null;
        delivery.error = ((err as Error).name === 'AbortError' ? 'Timed out' : (err as Error).message).slice(0, 500);
      } finally {
        clearTimeout(timer);
      }
      delivery.status = attempt < WEBHOOK_MAX_RETRIES ? 'pending' : 'failed';
      await this.deliveries.save(delivery);
    }
    return delivery;
  }

  // ── Internals ───────────────────────────────────────────────────────────

  /** Clinics a pet has (non-cancelled) appointments with, for pet-level events. */
  private async clinicsForPet(petId: string): Promise<string[]> {
    const rows = await this.appointments.find({
      where: { petId, status: Not(In([AppointmentStatus.CANCELLED])) },
      select: ['vetClinicId'],
    });
    return rows.map((row) => row.vetClinicId);
  }

  private async findOwned(vetClinicId: string, id: string): Promise<ClinicWebhook> {
    const hook = await this.webhooks.findOne({ where: { id, vetClinicId } });
    if (!hook) throw new NotFoundException('Webhook not found');
    return hook;
  }

  private toView(hook: ClinicWebhook) {
    return { id: hook.id, vetClinicId: hook.vetClinicId, url: hook.url, events: hook.events, isActive: hook.isActive, createdAt: hook.createdAt };
  }
}
