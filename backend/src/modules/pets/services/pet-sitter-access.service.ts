import {
  BadRequestException,
  ForbiddenException,
  GoneException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { createHash, randomBytes } from 'crypto';
import { Repository } from 'typeorm';
import { Pet } from '../entities/pet.entity';
import { PetSitterAccess } from '../entities/pet-sitter-access.entity';
import { PetSitterAccessEvent } from '../entities/pet-sitter-access-event.entity';
import {
  CreateSitterAccessDto,
  CreatedSitterAccess,
  SitterAccessEventView,
  SitterAccessSummary,
  SitterCareView,
} from '../dto/sitter-access.dto';

/** Longest an owner can keep a sitter link open. */
export const MAX_SITTER_ACCESS_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

export function hashSitterToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/**
 * Time-limited, read-only sitter access to one pet's care information (#1641).
 * Owners create, list and revoke links; anyone holding a valid link can view
 * the care data without an account, and every view is logged.
 */
@Injectable()
export class PetSitterAccessService {
  constructor(
    @InjectRepository(PetSitterAccess)
    private readonly links: Repository<PetSitterAccess>,
    @InjectRepository(PetSitterAccessEvent)
    private readonly events: Repository<PetSitterAccessEvent>,
    @InjectRepository(Pet)
    private readonly pets: Repository<Pet>,
  ) {}

  async create(petId: string, ownerId: string, dto: CreateSitterAccessDto): Promise<CreatedSitterAccess> {
    await this.assertOwner(petId, ownerId);

    const expiresAt = new Date(dto.expiresAt);
    const now = Date.now();
    if (Number.isNaN(expiresAt.getTime()) || expiresAt.getTime() <= now) {
      throw new BadRequestException('expiresAt must be in the future');
    }
    if (expiresAt.getTime() > now + MAX_SITTER_ACCESS_DAYS * DAY_MS) {
      throw new BadRequestException(`Sitter access can last at most ${MAX_SITTER_ACCESS_DAYS} days`);
    }

    const token = randomBytes(32).toString('base64url');
    const link = await this.links.save(
      this.links.create({
        petId,
        ownerId,
        tokenHash: hashSitterToken(token),
        sitterName: dto.sitterName?.trim() || null,
        careInstructions: dto.careInstructions?.trim() || null,
        feedingSchedule: dto.feedingSchedule ?? [],
        emergencyContacts: dto.emergencyContacts ?? [],
        vetDetails: dto.vetDetails ?? null,
        expiresAt,
        revokedAt: null,
        viewCount: 0,
        lastViewedAt: null,
      }),
    );

    return { ...this.toSummary(link), token };
  }

  async list(petId: string, ownerId: string): Promise<SitterAccessSummary[]> {
    await this.assertOwner(petId, ownerId);
    const links = await this.links.find({ where: { petId }, order: { createdAt: 'DESC' } });
    return links.map((link) => this.toSummary(link));
  }

  async revoke(petId: string, linkId: string, ownerId: string): Promise<SitterAccessSummary> {
    await this.assertOwner(petId, ownerId);
    const link = await this.links.findOne({ where: { id: linkId, petId } });
    if (!link) throw new NotFoundException('Sitter access link not found');
    if (!link.revokedAt) {
      link.revokedAt = new Date();
      await this.links.save(link);
    }
    return this.toSummary(link);
  }

  async listEvents(petId: string, linkId: string, ownerId: string): Promise<SitterAccessEventView[]> {
    await this.assertOwner(petId, ownerId);
    const link = await this.links.findOne({ where: { id: linkId, petId } });
    if (!link) throw new NotFoundException('Sitter access link not found');
    const events = await this.events.find({
      where: { accessLinkId: link.id },
      order: { viewedAt: 'DESC' },
      take: 200,
    });
    return events.map(({ id, viewedAt, userAgent }) => ({ id, viewedAt, userAgent }));
  }

  /** Public: resolve a sitter token to the care view and log the access. */
  async view(token: string, userAgent?: string): Promise<SitterCareView> {
    if (!token || token.length > 128) throw new NotFoundException('Sitter access link not found');

    const link = await this.links.findOne({ where: { tokenHash: hashSitterToken(token) } });
    if (!link) throw new NotFoundException('Sitter access link not found');
    if (link.revokedAt) throw new GoneException('This sitter access link has been revoked by the owner');
    if (!link.isActive()) throw new GoneException('This sitter access link has expired');

    const pet = await this.pets.findOne({ where: { id: link.petId } });
    if (!pet || pet.deletedAt) throw new NotFoundException('Sitter access link not found');

    await this.events.save(
      this.events.create({
        accessLinkId: link.id,
        petId: link.petId,
        userAgent: userAgent ? userAgent.slice(0, 255) : null,
      }),
    );
    link.viewCount += 1;
    link.lastViewedAt = new Date();
    await this.links.save(link);

    return {
      petName: pet.name,
      species: pet.species,
      sitterName: link.sitterName,
      careInstructions: link.careInstructions,
      feedingSchedule: link.feedingSchedule ?? [],
      emergencyContacts: link.emergencyContacts ?? [],
      vetDetails: link.vetDetails,
      expiresAt: link.expiresAt,
    };
  }

  private async assertOwner(petId: string, ownerId: string): Promise<Pet> {
    const pet = await this.pets.findOne({ where: { id: petId } });
    if (!pet || pet.deletedAt) throw new NotFoundException(`Pet with ID ${petId} not found`);
    if (pet.ownerId !== ownerId) {
      throw new ForbiddenException('Only the pet owner can manage sitter access');
    }
    return pet;
  }

  private toSummary(link: PetSitterAccess): SitterAccessSummary {
    const now = new Date();
    return {
      id: link.id,
      petId: link.petId,
      sitterName: link.sitterName,
      expiresAt: link.expiresAt,
      revokedAt: link.revokedAt,
      status: link.revokedAt ? 'revoked' : now < link.expiresAt ? 'active' : 'expired',
      viewCount: link.viewCount,
      lastViewedAt: link.lastViewedAt,
      createdAt: link.createdAt,
    };
  }
}
