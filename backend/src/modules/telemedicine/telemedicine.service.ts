import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { randomBytes } from 'crypto';
import { Between, Repository } from 'typeorm';
import { Vet } from '../vets/entities/vet.entity';
import { Pet } from '../pets/entities/pet.entity';
import { User } from '../users/entities/user.entity';
import { EmailService } from '../email/email.service';
import { EmailType } from '../email/entities/email-log.entity';
import { MedicalRecordsService } from '../medical-records/medical-records.service';
import { RecordType } from '../medical-records/entities/medical-record.entity';
import { TelemedicineAvailability } from './entities/telemedicine-availability.entity';
import { VideoConsultation, VideoConsultationStatus } from './entities/video-consultation.entity';
import {
  BookVideoConsultationDto,
  ConsultationNotesDto,
  UpdateTelemedicineAvailabilityDto,
} from './dto/telemedicine.dto';

const DEFAULT_VIDEO_BASE_URL = 'https://meet.jit.si';
const DAY_MS = 24 * 60 * 60 * 1000;

function toMinutes(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}

export interface TelemedicineSlot {
  start: string;
  end: string;
}

/**
 * Telemedicine / video consultation booking (#1646).
 * - Vets mark themselves available and define weekly video slots, separate
 *   from in-clinic clinic schedules.
 * - Owners book a free slot; a video call link is generated and emailed to
 *   both the owner and the vet at booking time, before the session.
 * - After the call the vet adds notes, which become a medical record.
 */
@Injectable()
export class TelemedicineService {
  private readonly logger = new Logger(TelemedicineService.name);

  constructor(
    @InjectRepository(TelemedicineAvailability)
    private readonly availability: Repository<TelemedicineAvailability>,
    @InjectRepository(VideoConsultation)
    private readonly consultations: Repository<VideoConsultation>,
    @InjectRepository(Vet)
    private readonly vets: Repository<Vet>,
    @InjectRepository(Pet)
    private readonly pets: Repository<Pet>,
    private readonly medicalRecords: MedicalRecordsService,
    @Optional() private readonly email?: EmailService,
    @Optional() private readonly config?: ConfigService,
  ) {}

  // ── Vet side ────────────────────────────────────────────────────────────

  /** The vet profile of the signed-in veterinarian (matched by email). */
  async getMyVetProfile(user: Pick<User, 'email'>): Promise<Vet> {
    const vet = user.email
      ? await this.vets
          .createQueryBuilder('vet')
          .where('LOWER(vet.email) = LOWER(:email)', { email: user.email })
          .getOne()
      : null;
    if (!vet) throw new NotFoundException('No vet profile is linked to your account');
    return vet;
  }

  async getMyAvailability(user: Pick<User, 'email'>) {
    const vet = await this.getMyVetProfile(user);
    const slots = await this.availability.find({ where: { vetId: vet.id }, order: { dayOfWeek: 'ASC', startTime: 'ASC' } });
    return { vetId: vet.id, offersTelemedicine: !!vet.offersTelemedicine, slots };
  }

  /** Replaces the vet's weekly telemedicine windows and on/off flag. */
  async setMyAvailability(user: Pick<User, 'email'>, dto: UpdateTelemedicineAvailabilityDto) {
    const vet = await this.getMyVetProfile(user);
    for (const slot of dto.slots ?? []) {
      if (toMinutes(slot.endTime) <= toMinutes(slot.startTime)) {
        throw new BadRequestException(`Slot on day ${slot.dayOfWeek} must end after it starts`);
      }
    }
    vet.offersTelemedicine = dto.offersTelemedicine;
    await this.vets.save(vet);
    if (dto.slots) {
      await this.availability.delete({ vetId: vet.id });
      if (dto.slots.length) {
        await this.availability.save(
          dto.slots.map((slot) =>
            this.availability.create({ vetId: vet.id, ...slot, slotMinutes: slot.slotMinutes ?? 30 }),
          ),
        );
      }
    }
    return this.getMyAvailability(user);
  }

  // ── Owner side ──────────────────────────────────────────────────────────

  async listVets() {
    const vets = await this.vets.find({ where: { offersTelemedicine: true }, order: { vetName: 'ASC' } });
    return vets.map((v) => ({ id: v.id, vetName: v.vetName, clinicName: v.clinicName, specializations: v.specializations ?? [] }));
  }

  /** Free video slots for a vet on a UTC calendar day (YYYY-MM-DD). */
  async getSlots(vetId: string, date: string, now: Date = new Date()): Promise<TelemedicineSlot[]> {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new BadRequestException('date must be YYYY-MM-DD');
    const vet = await this.vets.findOne({ where: { id: vetId } });
    if (!vet || !vet.offersTelemedicine) throw new NotFoundException('This vet does not offer video consultations');

    const dayStart = new Date(`${date}T00:00:00.000Z`);
    if (Number.isNaN(dayStart.getTime())) throw new BadRequestException('Invalid date');
    const windows = await this.availability.find({ where: { vetId, dayOfWeek: dayStart.getUTCDay() } });

    const booked = await this.consultations.find({
      where: {
        vetId,
        status: VideoConsultationStatus.SCHEDULED,
        scheduledAt: Between(dayStart, new Date(dayStart.getTime() + DAY_MS)),
      },
    });
    const taken = new Set(booked.map((c) => new Date(c.scheduledAt).getTime()));

    const slots: TelemedicineSlot[] = [];
    for (const window of windows) {
      const step = window.slotMinutes || 30;
      for (let m = toMinutes(window.startTime); m + step <= toMinutes(window.endTime); m += step) {
        const start = new Date(dayStart.getTime() + m * 60_000);
        if (start <= now || taken.has(start.getTime())) continue;
        slots.push({ start: start.toISOString(), end: new Date(start.getTime() + step * 60_000).toISOString() });
      }
    }
    return slots.sort((a, b) => a.start.localeCompare(b.start));
  }

  async book(user: Pick<User, 'id' | 'email' | 'firstName'>, dto: BookVideoConsultationDto): Promise<VideoConsultation> {
    const pet = await this.pets.findOne({ where: { id: dto.petId } });
    if (!pet || pet.ownerId !== user.id) throw new NotFoundException('Pet not found');

    const start = new Date(dto.scheduledAt);
    const date = start.toISOString().slice(0, 10);
    const free = await this.getSlots(dto.vetId, date);
    const slot = free.find((s) => new Date(s.start).getTime() === start.getTime());
    if (!slot) throw new ConflictException('That video slot is not available. Pick another time.');

    const vet = (await this.vets.findOne({ where: { id: dto.vetId } }))!;
    const consultation = await this.consultations.save(
      this.consultations.create({
        petId: pet.id,
        ownerId: user.id,
        vetId: vet.id,
        scheduledAt: start,
        durationMinutes: Math.round((new Date(slot.end).getTime() - start.getTime()) / 60_000),
        status: VideoConsultationStatus.SCHEDULED,
        reason: dto.reason?.trim() || null,
        videoUrl: this.generateVideoUrl(),
        linkSentAt: null,
        notes: null,
        medicalRecordId: null,
      }),
    );

    const sent = await this.sendCallLinks(consultation, pet, vet, user);
    if (sent) {
      consultation.linkSentAt = new Date();
      await this.consultations.save(consultation);
    }
    return consultation;
  }

  async cancel(user: Pick<User, 'id' | 'email'>, id: string): Promise<VideoConsultation> {
    const consultation = await this.findForParticipant(user, id);
    if (consultation.status !== VideoConsultationStatus.SCHEDULED) {
      throw new BadRequestException('Only scheduled consultations can be cancelled');
    }
    consultation.status = VideoConsultationStatus.CANCELLED;
    return this.consultations.save(consultation);
  }

  async listMine(user: Pick<User, 'id' | 'email'>): Promise<VideoConsultation[]> {
    const vet = await this.getMyVetProfile(user).catch(() => null);
    const where = vet ? [{ ownerId: user.id }, { vetId: vet.id }] : [{ ownerId: user.id }];
    return this.consultations.find({ where, order: { scheduledAt: 'DESC' } });
  }

  /** After the call, the consulting vet records notes on the pet's medical record. */
  async addNotes(user: Pick<User, 'id' | 'email'>, id: string, dto: ConsultationNotesDto, now: Date = new Date()) {
    const vet = await this.getMyVetProfile(user);
    const consultation = await this.consultations.findOne({ where: { id } });
    if (!consultation) throw new NotFoundException('Consultation not found');
    if (consultation.vetId !== vet.id) throw new ForbiddenException('Only the consulting vet can add notes');
    if (consultation.status === VideoConsultationStatus.CANCELLED) {
      throw new BadRequestException('This consultation was cancelled');
    }
    if (consultation.medicalRecordId) throw new ConflictException('Notes were already added to the medical record');
    if (now < consultation.scheduledAt) throw new BadRequestException('Notes can be added once the call has started');

    const record = await this.medicalRecords.create(
      {
        petId: consultation.petId,
        vetId: vet.id,
        recordType: RecordType.OTHER,
        visitDate: consultation.scheduledAt.toISOString(),
        diagnosis: dto.diagnosis,
        treatment: dto.treatment,
        notes: ['Video consultation', consultation.reason ? `Reason: ${consultation.reason}` : null, dto.notes]
          .filter(Boolean)
          .join('\n\n'),
      } as any,
      user.id,
    );

    consultation.status = VideoConsultationStatus.COMPLETED;
    consultation.notes = dto.notes ?? null;
    consultation.medicalRecordId = record.id;
    await this.consultations.save(consultation);
    return { consultation, medicalRecordId: record.id };
  }

  // ── Internals ───────────────────────────────────────────────────────────

  /** Unguessable room on the configured video service (Jitsi by default). */
  generateVideoUrl(): string {
    const base = (this.config?.get<string>('TELEMEDICINE_VIDEO_BASE_URL') || DEFAULT_VIDEO_BASE_URL).replace(/\/+$/, '');
    return `${base}/petchain-${randomBytes(16).toString('hex')}`;
  }

  private async findForParticipant(user: Pick<User, 'id' | 'email'>, id: string): Promise<VideoConsultation> {
    const consultation = await this.consultations.findOne({ where: { id } });
    if (!consultation) throw new NotFoundException('Consultation not found');
    if (consultation.ownerId === user.id) return consultation;
    const vet = await this.getMyVetProfile(user).catch(() => null);
    if (vet && consultation.vetId === vet.id) return consultation;
    throw new NotFoundException('Consultation not found');
  }

  /** Emails the call link to the owner and the vet. Returns true when both were queued. */
  private async sendCallLinks(
    consultation: VideoConsultation,
    pet: Pet,
    vet: Vet,
    owner: Pick<User, 'id' | 'email' | 'firstName'>,
  ): Promise<boolean> {
    if (!this.email) return false;
    const when = consultation.scheduledAt.toUTCString();
    const recipients = [
      { email: owner.email, userId: owner.id, name: owner.firstName || 'there', who: `Dr. ${vet.vetName}` },
      { email: vet.email, userId: undefined, name: `Dr. ${vet.vetName}`, who: `${pet.name}'s owner` },
    ];
    let allSent = true;
    for (const r of recipients) {
      if (!r.email) {
        allSent = false;
        continue;
      }
      try {
        await this.email.queueEmail({
          recipientEmail: r.email,
          recipientUserId: r.userId,
          type: EmailType.SYSTEM_NOTIFICATION,
          metadata: { videoConsultationId: consultation.id },
          data: {
            recipientName: r.name,
            title: `Video consultation for ${pet.name}`,
            message: `Your video consultation with ${r.who} is booked for ${when} (${consultation.durationMinutes} minutes). Join with the link below at the scheduled time.`,
            severity: 'info',
            actionLabel: 'Join video call',
            actionUrl: consultation.videoUrl,
          },
        } as any);
      } catch (err) {
        allSent = false;
        this.logger.error(`Failed to send video link for consultation ${consultation.id}: ${(err as Error).message}`);
      }
    }
    return allSent;
  }
}
