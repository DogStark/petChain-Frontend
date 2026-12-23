import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { TelemedicineService } from './telemedicine.service';
import { VideoConsultationStatus } from './entities/video-consultation.entity';

const VET = { id: 'vet-1', vetName: 'Ada Vet', clinicName: 'Happy Paws', email: 'ada@clinic.test', offersTelemedicine: true };
const OWNER = { id: 'owner-1', email: 'owner@test.dev', firstName: 'Pat' };
const PET = { id: 'pet-1', ownerId: OWNER.id, name: 'Rex' };
// 2099-01-05 is a Monday (UTC day 1).
const MONDAY = '2099-01-05';

describe('TelemedicineService (#1646)', () => {
  let service: TelemedicineService;
  let consultations: any[];
  let availabilityRows: any[];
  let email: { queueEmail: jest.Mock };
  let medicalRecords: { create: jest.Mock };
  let vetRow: any;

  beforeEach(() => {
    consultations = [];
    vetRow = { ...VET };
    availabilityRows = [{ vetId: VET.id, dayOfWeek: 1, startTime: '09:00', endTime: '10:30', slotMinutes: 30 }];
    const availability = {
      find: jest.fn(async ({ where }: any) =>
        availabilityRows.filter((a) => a.vetId === where.vetId && (where.dayOfWeek === undefined || a.dayOfWeek === where.dayOfWeek)),
      ),
      delete: jest.fn(async () => {
        availabilityRows = [];
      }),
      save: jest.fn(async (rows: any[]) => {
        availabilityRows.push(...rows);
        return rows;
      }),
      create: jest.fn((v) => v),
    };
    const consultationRepo = {
      find: jest.fn(async ({ where }: any) =>
        consultations.filter((c) => c.vetId === where.vetId && c.status === where.status),
      ),
      findOne: jest.fn(async ({ where }: any) => consultations.find((c) => c.id === where.id) ?? null),
      create: jest.fn((v) => v),
      save: jest.fn(async (c: any) => {
        if (!c.id) {
          c.id = `c-${consultations.length + 1}`;
          consultations.push(c);
        }
        return c;
      }),
    };
    const vets = {
      findOne: jest.fn(async ({ where }: any) => (where.id === VET.id ? vetRow : null)),
      find: jest.fn(async () => (vetRow.offersTelemedicine ? [vetRow] : [])),
      save: jest.fn(async (v: any) => Object.assign(vetRow, v)),
      createQueryBuilder: jest.fn(() => {
        let email = '';
        const qb: any = {
          where: (_: string, params: { email: string }) => {
            email = params.email;
            return qb;
          },
          getOne: async () => (email.toLowerCase() === VET.email ? vetRow : null),
        };
        return qb;
      }),
    };
    const pets = { findOne: jest.fn(async ({ where }: any) => (where.id === PET.id ? PET : null)) };
    email = { queueEmail: jest.fn().mockResolvedValue({}) };
    medicalRecords = { create: jest.fn(async (dto: any) => ({ id: 'record-1', ...dto })) };
    service = new TelemedicineService(
      availability as any,
      consultationRepo as any,
      vets as any,
      pets as any,
      medicalRecords as any,
      email as any,
      { get: jest.fn() } as any,
    );
  });

  describe('vet availability', () => {
    it('lets a vet mark themselves available with weekly video slots', async () => {
      vetRow.offersTelemedicine = false;
      const result = await service.setMyAvailability({ email: 'ADA@clinic.test' } as any, {
        offersTelemedicine: true,
        slots: [{ dayOfWeek: 3, startTime: '14:00', endTime: '16:00' }],
      });

      expect(result.offersTelemedicine).toBe(true);
      expect(result.slots).toEqual([expect.objectContaining({ dayOfWeek: 3, startTime: '14:00', slotMinutes: 30 })]);
    });

    it('rejects a slot that ends before it starts', async () => {
      await expect(
        service.setMyAvailability({ email: VET.email } as any, {
          offersTelemedicine: true,
          slots: [{ dayOfWeek: 1, startTime: '10:00', endTime: '09:00' }],
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('requires a linked vet profile', async () => {
      await expect(service.getMyAvailability({ email: 'nobody@test.dev' } as any)).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('slots', () => {
    it('lists telemedicine slots from the vet video schedule only', async () => {
      const slots = await service.getSlots(VET.id, MONDAY, new Date('2099-01-01T00:00:00Z'));
      expect(slots.map((s) => s.start)).toEqual([
        '2099-01-05T09:00:00.000Z',
        '2099-01-05T09:30:00.000Z',
        '2099-01-05T10:00:00.000Z',
      ]);
    });

    it('hides vets who do not offer video consultations', async () => {
      vetRow.offersTelemedicine = false;
      await expect(service.getSlots(VET.id, MONDAY)).rejects.toBeInstanceOf(NotFoundException);
      await expect(service.listVets()).resolves.toEqual([]);
    });
  });

  describe('booking', () => {
    it('books a video-only consultation and emails the call link to owner and vet', async () => {
      const booked = await service.book(OWNER as any, {
        petId: PET.id,
        vetId: VET.id,
        scheduledAt: '2099-01-05T09:30:00.000Z',
        reason: 'Itchy skin',
      });

      expect(booked.status).toBe(VideoConsultationStatus.SCHEDULED);
      expect(booked.videoUrl).toMatch(/^https:\/\/meet\.jit\.si\/petchain-[0-9a-f]{32}$/);
      expect(booked.durationMinutes).toBe(30);
      expect(booked.linkSentAt).toBeInstanceOf(Date);
      const recipients = email.queueEmail.mock.calls.map(([dto]) => dto.recipientEmail);
      expect(recipients).toEqual([OWNER.email, VET.email]);
      for (const [dto] of email.queueEmail.mock.calls) expect(dto.data.actionUrl).toBe(booked.videoUrl);
    });

    it('does not double-book a slot', async () => {
      await service.book(OWNER as any, { petId: PET.id, vetId: VET.id, scheduledAt: '2099-01-05T09:00:00.000Z' });
      await expect(
        service.book(OWNER as any, { petId: PET.id, vetId: VET.id, scheduledAt: '2099-01-05T09:00:00.000Z' }),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('rejects times outside the video schedule', async () => {
      await expect(
        service.book(OWNER as any, { petId: PET.id, vetId: VET.id, scheduledAt: '2099-01-05T12:00:00.000Z' }),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it("rejects booking for someone else's pet", async () => {
      await expect(
        service.book({ ...OWNER, id: 'stranger' } as any, { petId: PET.id, vetId: VET.id, scheduledAt: '2099-01-05T09:00:00.000Z' }),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('consultation notes', () => {
    async function bookOne() {
      return service.book(OWNER as any, { petId: PET.id, vetId: VET.id, scheduledAt: '2099-01-05T09:00:00.000Z', reason: 'Limping' });
    }

    it('adds the notes to the pet medical record after the call', async () => {
      const booked = await bookOne();

      const result = await service.addNotes(
        { id: 'vet-user', email: VET.email } as any,
        booked.id,
        { diagnosis: 'Sprain', treatment: 'Rest', notes: 'Recheck in a week' },
        new Date('2099-01-05T09:40:00Z'),
      );

      expect(medicalRecords.create).toHaveBeenCalledWith(
        expect.objectContaining({ petId: PET.id, vetId: VET.id, diagnosis: 'Sprain', treatment: 'Rest' }),
        'vet-user',
      );
      expect(medicalRecords.create.mock.calls[0][0].notes).toContain('Video consultation');
      expect(result.medicalRecordId).toBe('record-1');
      expect(booked.status).toBe(VideoConsultationStatus.COMPLETED);
    });

    it('does not allow notes before the call starts', async () => {
      const booked = await bookOne();
      await expect(
        service.addNotes({ email: VET.email } as any, booked.id, { diagnosis: 'x', treatment: 'y' }, new Date('2099-01-05T08:00:00Z')),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('only lets the consulting vet add notes', async () => {
      const booked = await bookOne();
      vetRow = { ...vetRow, id: 'other-vet' };
      await expect(
        service.addNotes({ email: VET.email } as any, booked.id, { diagnosis: 'x', treatment: 'y' }, new Date('2099-01-05T09:40:00Z')),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });
});
