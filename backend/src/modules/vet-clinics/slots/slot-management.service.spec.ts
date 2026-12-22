import { BadRequestException } from '@nestjs/common';
import { AppointmentStatus, AppointmentType } from '../entities/appointment.entity';
import { SlotBlockReason } from './slot.entities';
import { DEFAULT_TYPE_DURATIONS, SlotManagementService } from './slot-management.service';

const CLINIC = 'clinic-1';
const ADA = '11111111-1111-4111-8111-111111111111';
const BEN = '22222222-2222-4222-8222-222222222222';
// 2099-01-05 is a Monday (getDay() === 1).
const MONDAY = '2099-01-05';
const at = (h: number, m = 0) => new Date(2099, 0, 5, h, m, 0, 0);

function makeService(state: { templates?: any[]; blocks?: any[]; durations?: any[]; appointments?: any[] } = {}) {
  const templates = state.templates ?? [];
  const blocks = state.blocks ?? [];
  const durations = state.durations ?? [];
  const appointments = state.appointments ?? [];
  const match = (row: any, where: any) =>
    Object.entries(where).every(([k, v]) => typeof v !== 'object' || v === null ? row[k] === v : true);
  const templateRepo = {
    find: jest.fn(async ({ where }: any) => templates.filter((t) => match(t, where))),
    count: jest.fn(async ({ where }: any) => templates.filter((t) => match(t, where)).length),
    delete: jest.fn(async (where: any) => {
      for (let i = templates.length - 1; i >= 0; i--) if (match(templates[i], where)) templates.splice(i, 1);
    }),
    save: jest.fn(async (rows: any[]) => {
      templates.push(...rows);
      return rows;
    }),
    create: jest.fn((v) => v),
  };
  const blockRepo = {
    find: jest.fn(async () => blocks),
    save: jest.fn(async (b: any) => ({ id: 'block-1', ...b })),
    create: jest.fn((v) => v),
    findOne: jest.fn(),
    remove: jest.fn(),
  };
  const durationRepo = {
    find: jest.fn(async () => durations),
    findOne: jest.fn(async ({ where }: any) => durations.find((d) => d.appointmentType === where.appointmentType) ?? null),
    save: jest.fn(async (d: any) => {
      if (!durations.includes(d)) durations.push(d);
      return d;
    }),
    create: jest.fn((v) => v),
  };
  const appointmentRepo = { find: jest.fn(async () => appointments) };
  return new SlotManagementService(templateRepo as any, blockRepo as any, durationRepo as any, appointmentRepo as any);
}

const adaMonday = { vetClinicId: CLINIC, vetId: ADA, vetName: 'Dr. Ada', dayOfWeek: 1, startTime: '09:00', endTime: '10:00' };
const benMonday = { vetClinicId: CLINIC, vetId: BEN, vetName: 'Dr. Ben', dayOfWeek: 1, startTime: '09:00', endTime: '10:00' };

describe('SlotManagementService (#1655)', () => {
  it('generates slots from the weekly template using the duration for the appointment type', async () => {
    const service = makeService({ templates: [adaMonday] });

    const checkups = await service.getAvailableSlots(CLINIC, MONDAY, AppointmentType.CHECKUP);
    const surgery = await service.getAvailableSlots(CLINIC, MONDAY, AppointmentType.SURGERY_CONSULT);

    expect(DEFAULT_TYPE_DURATIONS.CHECKUP).toBe(15);
    expect(DEFAULT_TYPE_DURATIONS.SURGERY_CONSULT).toBe(45);
    expect(checkups.map((s) => new Date(s.start).getHours() * 60 + new Date(s.start).getMinutes())).toEqual([540, 555, 570, 585]);
    expect(surgery).toHaveLength(1);
    expect(new Date(surgery[0].end).getTime() - new Date(surgery[0].start).getTime()).toBe(45 * 60_000);
  });

  it('uses durations configured for the clinic', async () => {
    const service = makeService({
      templates: [adaMonday],
      durations: [{ vetClinicId: CLINIC, appointmentType: AppointmentType.CHECKUP, durationMinutes: 30 }],
    });
    expect(await service.getAvailableSlots(CLINIC, MONDAY, AppointmentType.CHECKUP)).toHaveLength(2);
  });

  it('removes blocked periods for that vet and clinic-wide blocks for everyone', async () => {
    const service = makeService({
      templates: [adaMonday, benMonday],
      blocks: [
        { vetClinicId: CLINIC, vetId: ADA, startsAt: at(9), endsAt: at(10), reason: SlotBlockReason.TRAINING },
        { vetClinicId: CLINIC, vetId: null, startsAt: at(9, 45), endsAt: at(10), reason: SlotBlockReason.HOLIDAY },
      ],
    });

    const slots = await service.getAvailableSlots(CLINIC, MONDAY, AppointmentType.CHECKUP);

    expect(slots.every((s) => s.vetName === 'Dr. Ben')).toBe(true);
    expect(slots).toHaveLength(3);
  });

  it('removes slots that are already booked', async () => {
    const service = makeService({
      templates: [adaMonday],
      appointments: [
        { vetClinicId: CLINIC, scheduledDate: at(9, 15), duration: 30, type: AppointmentType.CHECKUP, status: AppointmentStatus.CONFIRMED, veterinarianName: 'Dr. Ada' },
      ],
    });
    const starts = (await service.getAvailableSlots(CLINIC, MONDAY, AppointmentType.CHECKUP)).map((s) => new Date(s.start).getMinutes());
    expect(starts).toEqual([0, 45]);
  });

  it('replaces a vet template and validates windows', async () => {
    const service = makeService({ templates: [adaMonday] });
    const saved = await service.setVetTemplate(CLINIC, ADA, {
      vetName: 'Dr. Ada',
      windows: [{ dayOfWeek: 2, startTime: '13:00', endTime: '17:00' }],
    });
    expect(saved).toEqual([expect.objectContaining({ dayOfWeek: 2, startTime: '13:00' })]);
    await expect(
      service.setVetTemplate(CLINIC, ADA, { vetName: 'Dr. Ada', windows: [{ dayOfWeek: 2, startTime: '17:00', endTime: '13:00' }] }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('reports weekly occupancy per vet', async () => {
    const service = makeService({
      templates: [adaMonday, benMonday],
      appointments: [
        { vetClinicId: CLINIC, scheduledDate: at(9), duration: 30, type: AppointmentType.CHECKUP, status: AppointmentStatus.SCHEDULED, veterinarianName: 'Dr. Ada' },
      ],
    });

    const overview = await service.getWeeklyOccupancy(CLINIC, MONDAY);

    const ada = overview.find((v) => v.vetName === 'Dr. Ada')!;
    const ben = overview.find((v) => v.vetName === 'Dr. Ben')!;
    expect(ada.days[0]).toEqual(expect.objectContaining({ date: MONDAY, availableMinutes: 60, bookedMinutes: 30, occupancy: 50 }));
    expect(ada.occupancy).toBe(50);
    expect(ben.occupancy).toBe(0);
    expect(ada.days).toHaveLength(7);
  });
});
