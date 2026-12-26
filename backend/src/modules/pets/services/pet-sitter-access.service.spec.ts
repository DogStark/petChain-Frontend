import { BadRequestException, ForbiddenException, GoneException, NotFoundException } from '@nestjs/common';
import { PetSitterAccess } from '../entities/pet-sitter-access.entity';
import { hashSitterToken, PetSitterAccessService } from './pet-sitter-access.service';

const DAY = 24 * 60 * 60 * 1000;

function makeLink(overrides: Partial<PetSitterAccess> = {}): PetSitterAccess {
  return Object.assign(new PetSitterAccess(), {
    id: 'link-1',
    petId: 'pet-1',
    ownerId: 'owner-1',
    tokenHash: hashSitterToken('secret-token'),
    sitterName: 'Sam',
    careInstructions: 'Walk twice a day',
    feedingSchedule: [{ time: '07:30', food: 'Kibble', amount: '1 cup' }],
    emergencyContacts: [{ name: 'Alex', phone: '+15550100' }],
    vetDetails: { clinicName: 'Happy Paws', phone: '+15550111' },
    expiresAt: new Date(Date.now() + DAY),
    revokedAt: null,
    viewCount: 0,
    lastViewedAt: null,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  });
}

describe('PetSitterAccessService (#1641)', () => {
  let service: PetSitterAccessService;
  let links: { create: jest.Mock; save: jest.Mock; find: jest.Mock; findOne: jest.Mock };
  let events: { create: jest.Mock; save: jest.Mock; find: jest.Mock };
  let pets: { findOne: jest.Mock };

  const pet = { id: 'pet-1', ownerId: 'owner-1', name: 'Rex', species: 'dog', deletedAt: null };

  beforeEach(() => {
    links = {
      create: jest.fn((v) => Object.assign(new PetSitterAccess(), { id: 'link-1', createdAt: new Date(), ...v })),
      save: jest.fn(async (v) => v),
      find: jest.fn(),
      findOne: jest.fn(),
    };
    events = { create: jest.fn((v) => v), save: jest.fn(async (v) => v), find: jest.fn() };
    pets = { findOne: jest.fn(async () => pet) };
    service = new PetSitterAccessService(links as any, events as any, pets as any);
  });

  describe('create', () => {
    it('creates a time-limited link, returns the token once and stores only its hash', async () => {
      const expiresAt = new Date(Date.now() + 3 * DAY).toISOString();
      const result = await service.create('pet-1', 'owner-1', {
        expiresAt,
        sitterName: ' Sam ',
        careInstructions: 'Walk twice a day',
        feedingSchedule: [{ time: '07:30', food: 'Kibble' }],
      });

      expect(result.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(result.status).toBe('active');
      const saved = links.save.mock.calls[0][0];
      expect(saved.tokenHash).toBe(hashSitterToken(result.token));
      expect(saved).not.toHaveProperty('token');
      expect(saved.sitterName).toBe('Sam');
      expect(saved.expiresAt.toISOString()).toBe(expiresAt);
    });

    it('rejects an expiry in the past or more than 90 days ahead', async () => {
      await expect(
        service.create('pet-1', 'owner-1', { expiresAt: new Date(Date.now() - 1000).toISOString() }),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        service.create('pet-1', 'owner-1', { expiresAt: new Date(Date.now() + 91 * DAY).toISOString() }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('only lets the owner create links', async () => {
      await expect(
        service.create('pet-1', 'someone-else', { expiresAt: new Date(Date.now() + DAY).toISOString() }),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(links.save).not.toHaveBeenCalled();
    });
  });

  describe('view (public)', () => {
    it('returns care instructions, feeding schedule, emergency contacts and vet details and logs the view', async () => {
      const link = makeLink();
      links.findOne.mockResolvedValue(link);

      const view = await service.view('secret-token', 'Mozilla/5.0');

      expect(links.findOne).toHaveBeenCalledWith({ where: { tokenHash: hashSitterToken('secret-token') } });
      expect(view).toEqual(
        expect.objectContaining({
          petName: 'Rex',
          careInstructions: 'Walk twice a day',
          feedingSchedule: link.feedingSchedule,
          emergencyContacts: link.emergencyContacts,
          vetDetails: link.vetDetails,
        }),
      );
      expect(view).not.toHaveProperty('ownerId');
      expect(events.save).toHaveBeenCalledWith(
        expect.objectContaining({ accessLinkId: 'link-1', petId: 'pet-1', userAgent: 'Mozilla/5.0' }),
      );
      expect(link.viewCount).toBe(1);
      expect(link.lastViewedAt).toBeInstanceOf(Date);
    });

    it('rejects unknown tokens with 404', async () => {
      links.findOne.mockResolvedValue(null);
      await expect(service.view('nope')).rejects.toBeInstanceOf(NotFoundException);
    });

    it('rejects expired links with 410 and does not log a view', async () => {
      links.findOne.mockResolvedValue(makeLink({ expiresAt: new Date(Date.now() - 1000) }));
      await expect(service.view('secret-token')).rejects.toBeInstanceOf(GoneException);
      expect(events.save).not.toHaveBeenCalled();
    });

    it('rejects revoked links with 410', async () => {
      links.findOne.mockResolvedValue(makeLink({ revokedAt: new Date() }));
      await expect(service.view('secret-token')).rejects.toBeInstanceOf(GoneException);
    });
  });

  describe('revoke', () => {
    it('lets the owner revoke a link at any time', async () => {
      const link = makeLink();
      links.findOne.mockResolvedValue(link);

      const result = await service.revoke('pet-1', 'link-1', 'owner-1');

      expect(result.status).toBe('revoked');
      expect(links.save).toHaveBeenCalledWith(expect.objectContaining({ revokedAt: expect.any(Date) }));
    });

    it('does not let another user revoke the link', async () => {
      await expect(service.revoke('pet-1', 'link-1', 'intruder')).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  it('lists the logged access events for the owner', async () => {
    links.findOne.mockResolvedValue(makeLink());
    const viewedAt = new Date();
    events.find.mockResolvedValue([{ id: 'e1', viewedAt, userAgent: 'UA', accessLinkId: 'link-1', petId: 'pet-1' }]);

    await expect(service.listEvents('pet-1', 'link-1', 'owner-1')).resolves.toEqual([
      { id: 'e1', viewedAt, userAgent: 'UA' },
    ]);
  });
});
