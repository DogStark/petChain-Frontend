import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Between, In, LessThan, MoreThan, Not, Repository } from 'typeorm';
import { Appointment, AppointmentStatus, AppointmentType } from '../entities/appointment.entity';
import { AppointmentTypeDuration, SlotBlock, VetSlotTemplate } from './slot.entities';
import { CreateSlotBlockDto, SetVetTemplateDto, TypeDurationDto } from './slot.dto';

/** Default slot lengths, e.g. 15 min check-up, 45 min surgery consult (#1655). */
export const DEFAULT_TYPE_DURATIONS: Record<AppointmentType, number> = {
  [AppointmentType.CHECKUP]: 15,
  [AppointmentType.VACCINATION]: 15,
  [AppointmentType.GROOMING]: 30,
  [AppointmentType.EMERGENCY]: 30,
  [AppointmentType.SURGERY_CONSULT]: 45,
  [AppointmentType.OTHER]: 30,
};

const DAY_MS = 24 * 60 * 60 * 1000;

function toMinutes(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}

/** Local midnight for a YYYY-MM-DD date (matches clinic schedule handling). */
function dayStart(date: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new BadRequestException('date must be YYYY-MM-DD');
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d, 0, 0, 0, 0);
}

function atMinutes(day: Date, minutes: number): Date {
  const result = new Date(day);
  result.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0);
  return result;
}

function overlaps(aStart: Date, aEnd: Date, bStart: Date, bEnd: Date): boolean {
  return aStart < bEnd && bStart < aEnd;
}

export interface AvailableSlot {
  start: string;
  end: string;
  vetId: string;
  vetName: string;
}

export interface VetOccupancy {
  vetId: string;
  vetName: string;
  days: Array<{ date: string; availableMinutes: number; bookedMinutes: number; occupancy: number }>;
  totalAvailableMinutes: number;
  totalBookedMinutes: number;
  occupancy: number;
}

/**
 * Clinic appointment slot management (#1655): weekly templates per vet,
 * blocked periods, per-type durations, computed availability (which the
 * booking calendar uses) and a weekly occupancy overview.
 */
@Injectable()
export class SlotManagementService {
  constructor(
    @InjectRepository(VetSlotTemplate)
    private readonly templates: Repository<VetSlotTemplate>,
    @InjectRepository(SlotBlock)
    private readonly blocks: Repository<SlotBlock>,
    @InjectRepository(AppointmentTypeDuration)
    private readonly durations: Repository<AppointmentTypeDuration>,
    @InjectRepository(Appointment)
    private readonly appointments: Repository<Appointment>,
  ) {}

  // ── Templates ─────────────────────────────────────────────────────────────

  listTemplates(vetClinicId: string): Promise<VetSlotTemplate[]> {
    return this.templates.find({ where: { vetClinicId }, order: { vetName: 'ASC', dayOfWeek: 'ASC', startTime: 'ASC' } });
  }

  async setVetTemplate(vetClinicId: string, vetId: string, dto: SetVetTemplateDto): Promise<VetSlotTemplate[]> {
    for (const w of dto.windows) {
      if (toMinutes(w.endTime) <= toMinutes(w.startTime)) {
        throw new BadRequestException(`Window on day ${w.dayOfWeek} must end after it starts`);
      }
    }
    await this.templates.delete({ vetClinicId, vetId });
    if (dto.windows.length) {
      await this.templates.save(
        dto.windows.map((w) => this.templates.create({ vetClinicId, vetId, vetName: dto.vetName.trim(), ...w })),
      );
    }
    return this.templates.find({ where: { vetClinicId, vetId }, order: { dayOfWeek: 'ASC', startTime: 'ASC' } });
  }

  // ── Blocks ────────────────────────────────────────────────────────────────

  listBlocks(vetClinicId: string, from?: Date, to?: Date): Promise<SlotBlock[]> {
    const where = from && to ? { vetClinicId, startsAt: LessThan(to), endsAt: MoreThan(from) } : { vetClinicId };
    return this.blocks.find({ where, order: { startsAt: 'ASC' } });
  }

  async createBlock(vetClinicId: string, dto: CreateSlotBlockDto): Promise<SlotBlock> {
    const startsAt = new Date(dto.startsAt);
    const endsAt = new Date(dto.endsAt);
    if (!(endsAt > startsAt)) throw new BadRequestException('endsAt must be after startsAt');
    return this.blocks.save(
      this.blocks.create({
        vetClinicId,
        vetId: dto.vetId ?? null,
        startsAt,
        endsAt,
        reason: dto.reason,
        note: dto.note?.trim() || null,
      }),
    );
  }

  async removeBlock(vetClinicId: string, blockId: string): Promise<void> {
    const block = await this.blocks.findOne({ where: { id: blockId, vetClinicId } });
    if (!block) throw new NotFoundException('Blocked slot not found');
    await this.blocks.remove(block);
  }

  // ── Durations ─────────────────────────────────────────────────────────────

  async getDurations(vetClinicId: string): Promise<Record<AppointmentType, number>> {
    const rows = await this.durations.find({ where: { vetClinicId } });
    const result = { ...DEFAULT_TYPE_DURATIONS };
    for (const row of rows) result[row.appointmentType] = row.durationMinutes;
    return result;
  }

  async setDurations(vetClinicId: string, items: TypeDurationDto[]): Promise<Record<AppointmentType, number>> {
    for (const item of items) {
      const existing = await this.durations.findOne({ where: { vetClinicId, appointmentType: item.appointmentType } });
      await this.durations.save(
        existing
          ? Object.assign(existing, { durationMinutes: item.durationMinutes })
          : this.durations.create({ vetClinicId, ...item }),
      );
    }
    return this.getDurations(vetClinicId);
  }

  async durationFor(vetClinicId: string, type?: AppointmentType): Promise<number> {
    const all = await this.getDurations(vetClinicId);
    return all[type ?? AppointmentType.CHECKUP] ?? DEFAULT_TYPE_DURATIONS[AppointmentType.CHECKUP];
  }

  async hasTemplates(vetClinicId: string): Promise<boolean> {
    return (await this.templates.count({ where: { vetClinicId } })) > 0;
  }

  // ── Availability (booking calendar) ───────────────────────────────────────

  /**
   * Free slots on a day for an appointment type: each vet's template windows,
   * stepped by the type's duration, minus blocked periods and minus existing
   * non-cancelled appointments. Template, block or duration changes are
   * reflected immediately because nothing is precomputed.
   */
  async getAvailableSlots(
    vetClinicId: string,
    date: string,
    type?: AppointmentType,
    vetId?: string,
  ): Promise<AvailableSlot[]> {
    const day = dayStart(date);
    const nextDay = new Date(day.getTime() + DAY_MS);
    const duration = await this.durationFor(vetClinicId, type);
    const [windows, blocks, booked] = await Promise.all([
      this.templates.find({ where: { vetClinicId, dayOfWeek: day.getDay(), ...(vetId ? { vetId } : {}) } }),
      this.listBlocks(vetClinicId, day, nextDay),
      this.bookedOn(vetClinicId, day, nextDay),
    ]);

    const slots: AvailableSlot[] = [];
    for (const w of windows) {
      for (let m = toMinutes(w.startTime); m + duration <= toMinutes(w.endTime); m += duration) {
        const start = atMinutes(day, m);
        const end = new Date(start.getTime() + duration * 60_000);
        const blocked = blocks.some((b) => (b.vetId === null || b.vetId === w.vetId) && overlaps(start, end, b.startsAt, b.endsAt));
        if (blocked) continue;
        const taken = booked.some(
          (a) =>
            (!a.veterinarianName || a.veterinarianName === w.vetName) &&
            overlaps(start, end, a.start, a.end),
        );
        if (taken) continue;
        slots.push({ start: start.toISOString(), end: end.toISOString(), vetId: w.vetId, vetName: w.vetName });
      }
    }
    return slots.sort((a, b) => a.start.localeCompare(b.start) || a.vetName.localeCompare(b.vetName));
  }

  // ── Weekly occupancy ──────────────────────────────────────────────────────

  /** Available vs booked minutes per vet for the 7 days starting at weekStart. */
  async getWeeklyOccupancy(vetClinicId: string, weekStart: string): Promise<VetOccupancy[]> {
    const start = dayStart(weekStart);
    const end = new Date(start.getTime() + 7 * DAY_MS);
    const [windows, blocks, booked] = await Promise.all([
      this.templates.find({ where: { vetClinicId } }),
      this.listBlocks(vetClinicId, start, end),
      this.bookedOn(vetClinicId, start, end),
    ]);

    const vets = new Map<string, string>();
    for (const w of windows) vets.set(w.vetId, w.vetName);

    const result: VetOccupancy[] = [];
    for (const [vetId, vetName] of vets) {
      const days: VetOccupancy['days'] = [];
      for (let i = 0; i < 7; i++) {
        const day = new Date(start.getTime() + i * DAY_MS);
        let available = 0;
        let bookedMinutes = 0;
        for (const w of windows.filter((x) => x.vetId === vetId && x.dayOfWeek === day.getDay())) {
          const ws = atMinutes(day, toMinutes(w.startTime));
          const we = atMinutes(day, toMinutes(w.endTime));
          // Minute-level accounting keeps overlapping blocks/bookings simple and exact.
          for (let t = ws.getTime(); t < we.getTime(); t += 60_000) {
            const s = new Date(t);
            const e = new Date(t + 60_000);
            if (blocks.some((b) => (b.vetId === null || b.vetId === vetId) && overlaps(s, e, b.startsAt, b.endsAt))) continue;
            available++;
            if (booked.some((a) => (!a.veterinarianName || a.veterinarianName === vetName) && overlaps(s, e, a.start, a.end))) {
              bookedMinutes++;
            }
          }
        }
        const y = day.getFullYear();
        const mo = String(day.getMonth() + 1).padStart(2, '0');
        const d = String(day.getDate()).padStart(2, '0');
        days.push({
          date: `${y}-${mo}-${d}`,
          availableMinutes: available,
          bookedMinutes,
          occupancy: available ? Math.round((bookedMinutes / available) * 100) : 0,
        });
      }
      const totalAvailable = days.reduce((s, d) => s + d.availableMinutes, 0);
      const totalBooked = days.reduce((s, d) => s + d.bookedMinutes, 0);
      result.push({
        vetId,
        vetName,
        days,
        totalAvailableMinutes: totalAvailable,
        totalBookedMinutes: totalBooked,
        occupancy: totalAvailable ? Math.round((totalBooked / totalAvailable) * 100) : 0,
      });
    }
    return result.sort((a, b) => a.vetName.localeCompare(b.vetName));
  }

  private async bookedOn(vetClinicId: string, from: Date, to: Date) {
    const rows = await this.appointments.find({
      where: {
        vetClinicId,
        scheduledDate: Between(new Date(from.getTime() - DAY_MS), to),
        status: Not(In([AppointmentStatus.CANCELLED])),
      },
    });
    return rows.map((a) => {
      const start = new Date(a.scheduledDate);
      return {
        veterinarianName: a.veterinarianName || null,
        start,
        end: new Date(start.getTime() + (a.duration || DEFAULT_TYPE_DURATIONS[a.type] || 30) * 60_000),
      };
    });
  }
}
