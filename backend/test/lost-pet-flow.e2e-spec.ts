/**
 * #1647 End-to-end coverage for the lost pet lifecycle, through the real HTTP
 * routes, controllers, validation and LostPetsService:
 *   owner reports lost (location + description)
 *   → community alert dispatched to nearby users
 *   → another user submits a sighting (owner is notified)
 *   → owner marks the pet found and the report is closed.
 *
 * Persistence is an in-memory store and authentication is a header-based stub,
 * so the suite needs no database or network and runs in CI on every PR.
 */
import { CanActivate, ExecutionContext, INestApplication, UnauthorizedException, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import request from 'supertest';
import { JwtAuthGuard } from '../src/auth/guards/jwt-auth.guard';
import { LostPetsController } from '../src/modules/lost-pets/lost-pets.controller';
import { LostPetsService } from '../src/modules/lost-pets/lost-pets.service';
import { LostPetReport, LostPetStatus } from '../src/modules/lost-pets/entities/lost-pet-report.entity';
import { PetSighting } from '../src/modules/lost-pets/entities/pet-sighting.entity';
import { NotificationsService } from '../src/modules/notifications/notifications.service';
import { NotificationCategory } from '../src/modules/notifications/entities/notification.entity';
import { PetsController } from '../src/modules/pets/pets.controller';
import { PetsService } from '../src/modules/pets/pets.service';
import { QRCodesService } from '../src/modules/qrcodes/qrcodes.service';
import { UserLocation } from '../src/modules/users/entities/user-location.entity';

const OWNER = { id: '11111111-1111-4111-8111-111111111111', email: 'owner@example.test' };
const NEIGHBOUR = { id: '22222222-2222-4222-8222-222222222222', email: 'neighbour@example.test' };
const FAR_AWAY = { id: '33333333-3333-4333-8333-333333333333', email: 'far@example.test' };
const OPTED_OUT = { id: '44444444-4444-4444-8444-444444444444', email: 'quiet@example.test' };
const USERS = [OWNER, NEIGHBOUR, FAR_AWAY, OPTED_OUT];
const PET = { id: '55555555-5555-4555-8555-555555555555', name: 'Biscuit', ownerId: OWNER.id };
const LAST_SEEN = { lat: 51.5007, lng: -0.1246 };

/** Authenticates requests from an `x-test-user` header instead of a JWT. */
class HeaderAuthGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest();
    const user = USERS.find((u) => u.id === req.headers['x-test-user']);
    if (!user) throw new UnauthorizedException();
    req.user = user;
    return true;
  }
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const a =
    Math.sin(rad(lat2 - lat1) / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lng2 - lng1) / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function matches(row: Record<string, any>, where: Record<string, any>): boolean {
  return Object.entries(where).every(([key, value]) => row[key] === value);
}

describe('Lost pet report → alert → sighting → found (e2e, #1647)', () => {
  let app: INestApplication;
  let reports: LostPetReport[];
  let sightings: PetSighting[];
  let notifications: { create: jest.Mock };
  let qrcodes: { findByPetId: jest.Mock; update: jest.Mock };

  const userLocations = [
    { userId: NEIGHBOUR.id, latitude: 51.5033, longitude: -0.1195, receiveLostPetAlerts: true }, // ~0.5 km
    { userId: FAR_AWAY.id, latitude: 53.4808, longitude: -2.2426, receiveLostPetAlerts: true }, // Manchester
    { userId: OPTED_OUT.id, latitude: 51.501, longitude: -0.125, receiveLostPetAlerts: false },
    { userId: OWNER.id, latitude: 51.5007, longitude: -0.1246, receiveLostPetAlerts: true },
  ];

  const withRelations = (report: LostPetReport) => ({ ...report, pet: { ...PET, owner: OWNER, photos: [], breed: null } });

  beforeEach(async () => {
    reports = [];
    sightings = [];
    notifications = { create: jest.fn().mockResolvedValue({}) };
    qrcodes = {
      findByPetId: jest.fn().mockResolvedValue([{ qrCodeId: 'qr-1', isActive: true }]),
      update: jest.fn().mockResolvedValue({}),
    };

    const reportRepo = {
      create: jest.fn((data) => ({ ...data })),
      save: jest.fn(async (report: LostPetReport) => {
        if (!report.id) {
          report.id = `66666666-6666-4666-8666-${String(reports.length + 1).padStart(12, '0')}`;
          reports.push(report);
        }
        return report;
      }),
      findOne: jest.fn(async ({ where, relations }: { where: Record<string, any>; relations?: string[] }) => {
        const found = reports.find((r) => matches(r, where));
        if (!found) return null;
        return relations?.length ? withRelations(found) : found;
      }),
      find: jest.fn(async ({ where }: { where: Record<string, any> }) => reports.filter((r) => matches(r, where)).map(withRelations)),
    };
    const sightingRepo = {
      create: jest.fn((data) => ({ ...data })),
      save: jest.fn(async (s: PetSighting) => {
        s.id = `77777777-7777-4777-8777-${String(sightings.length + 1).padStart(12, '0')}`;
        sightings.push(s);
        return s;
      }),
    };
    // Mirrors the SQL radius filter in LostPetsService.findUserIdsWithinRadius.
    const locationRepo = {
      createQueryBuilder: jest.fn(() => {
        const params: Record<string, any> = {};
        const qb: any = {
          select: () => qb,
          where: (_: string, p: Record<string, any>) => (Object.assign(params, p), qb),
          andWhere: (_: string, p: Record<string, any>) => (Object.assign(params, p), qb),
          getRawMany: async () =>
            userLocations
              .filter((l) => l.receiveLostPetAlerts === params.enabled)
              .filter((l) => l.userId !== params.excludeUserId)
              .filter((l) => haversineKm(params.lat, params.lng, l.latitude, l.longitude) <= params.radius)
              .map((l) => ({ userId: l.userId })),
        };
        return qb;
      }),
    };
    const petsService = {
      verifyOwnership: jest.fn(async (petId: string, userId: string) => petId === PET.id && userId === PET.ownerId),
      findOne: jest.fn(async () => PET),
    };

    const moduleRef = await Test.createTestingModule({
      controllers: [PetsController, LostPetsController],
      providers: [
        LostPetsService,
        { provide: getRepositoryToken(LostPetReport), useValue: reportRepo },
        { provide: getRepositoryToken(PetSighting), useValue: sightingRepo },
        { provide: getRepositoryToken(UserLocation), useValue: locationRepo },
        { provide: PetsService, useValue: petsService },
        { provide: QRCodesService, useValue: qrcodes },
        { provide: NotificationsService, useValue: notifications },
      ],
    })
      .overrideGuard(JwtAuthGuard)
      .useValue(new HeaderAuthGuard())
      .compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  const as = (user: { id: string }) => ({ 'x-test-user': user.id });

  it('runs the full report-to-resolution lifecycle', async () => {
    // 1. Owner reports the pet lost with a location and description.
    const reported = await request(app.getHttpServer())
      .post(`/pets/${PET.id}/report-lost`)
      .set(as(OWNER))
      .send({
        lastSeenLatitude: LAST_SEEN.lat,
        lastSeenLongitude: LAST_SEEN.lng,
        lastSeenDate: '2026-12-20T18:30:00.000Z',
        customMessage: 'Small brown terrier with a red collar, last seen by the river.',
        contactInfo: '+44 7700 900000',
      })
      .expect(201);

    expect(reported.body).toEqual(
      expect.objectContaining({
        petId: PET.id,
        status: LostPetStatus.LOST,
        customMessage: 'Small brown terrier with a red collar, last seen by the river.',
      }),
    );
    const reportId: string = reported.body.id;
    expect(Number(reported.body.lastSeenLatitude)).toBeCloseTo(LAST_SEEN.lat);
    // The QR tag shows the lost message to anyone who scans it.
    expect(qrcodes.update).toHaveBeenCalledWith('qr-1', {
      customMessage: 'Small brown terrier with a red collar, last seen by the river. Contact: +44 7700 900000',
    });

    // 2. The community alert reaches nearby opted-in users only.
    const alertRecipients = notifications.create.mock.calls.map(([n]) => n.userId);
    expect(alertRecipients).toEqual([NEIGHBOUR.id]);
    expect(notifications.create).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: NEIGHBOUR.id,
        title: `Lost Pet Alert: ${PET.name}`,
        category: NotificationCategory.LOST_PET,
        actionUrl: expect.stringContaining(`/lost-pets/${reportId}`),
        metadata: expect.objectContaining({ reportId, petId: PET.id }),
      }),
    );

    // The report is visible to the community.
    const open = await request(app.getHttpServer()).get('/lost-pets').set(as(NEIGHBOUR)).expect(200);
    expect(open.body.map((r: { id: string }) => r.id)).toEqual([reportId]);

    // 3. Another user submits a sighting; the owner is notified.
    notifications.create.mockClear();
    const sighting = await request(app.getHttpServer())
      .post(`/lost-pets/${reportId}/sightings`)
      .set(as(NEIGHBOUR))
      .send({ lat: 51.5045, lng: -0.1179, description: 'Saw a terrier with a red collar near the bridge' })
      .expect(201);

    expect(sighting.body).toEqual(
      expect.objectContaining({ lostPetReportId: reportId, reportedByUserId: NEIGHBOUR.id }),
    );
    expect(notifications.create).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: OWNER.id,
        title: `Sighting reported for ${PET.name}`,
        metadata: expect.objectContaining({ reportId, sightingId: sighting.body.id }),
      }),
    );

    // Only the owner can resolve the report.
    await request(app.getHttpServer())
      .post(`/pets/${PET.id}/report-found`)
      .set(as(NEIGHBOUR))
      .send({ foundLocation: 'Bridge' })
      .expect(404);

    // 4. The owner marks the pet as found and the report is closed.
    const found = await request(app.getHttpServer())
      .post(`/pets/${PET.id}/report-found`)
      .set(as(OWNER))
      .send({ foundLocation: 'Westminster Bridge', foundDetails: 'Reunited thanks to a neighbour' })
      .expect(201);

    expect(found.body).toEqual(
      expect.objectContaining({ id: reportId, status: LostPetStatus.FOUND, foundLocation: 'Westminster Bridge' }),
    );
    expect(found.body.foundDate).toBeTruthy();
    expect(qrcodes.update).toHaveBeenLastCalledWith('qr-1', { customMessage: '' });

    const afterClose = await request(app.getHttpServer()).get('/lost-pets').set(as(NEIGHBOUR)).expect(200);
    expect(afterClose.body).toEqual([]);

    // A closed report cannot be resolved again, and the pet can be reported lost anew.
    await request(app.getHttpServer()).post(`/pets/${PET.id}/report-found`).set(as(OWNER)).send({}).expect(404);
    await request(app.getHttpServer())
      .post(`/pets/${PET.id}/report-lost`)
      .set(as(OWNER))
      .send({ lastSeenLatitude: LAST_SEEN.lat, lastSeenLongitude: LAST_SEEN.lng })
      .expect(201);
  });

  it('rejects a second lost report while one is open', async () => {
    const body = { lastSeenLatitude: LAST_SEEN.lat, lastSeenLongitude: LAST_SEEN.lng, customMessage: 'Missing' };
    await request(app.getHttpServer()).post(`/pets/${PET.id}/report-lost`).set(as(OWNER)).send(body).expect(201);
    await request(app.getHttpServer()).post(`/pets/${PET.id}/report-lost`).set(as(OWNER)).send(body).expect(400);
  });

  it('validates the sighting location', async () => {
    const reported = await request(app.getHttpServer())
      .post(`/pets/${PET.id}/report-lost`)
      .set(as(OWNER))
      .send({ lastSeenLatitude: LAST_SEEN.lat, lastSeenLongitude: LAST_SEEN.lng })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/lost-pets/${reported.body.id}/sightings`)
      .set(as(NEIGHBOUR))
      .send({ lat: 123, lng: 0 })
      .expect(400);
  });

  it('requires authentication', async () => {
    await request(app.getHttpServer()).post(`/pets/${PET.id}/report-lost`).send({}).expect(401);
    await request(app.getHttpServer()).get('/lost-pets').expect(401);
  });
});
