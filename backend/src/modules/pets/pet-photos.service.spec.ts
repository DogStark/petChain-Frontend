import { BadRequestException, NotFoundException } from '@nestjs/common';
import { PetPhotosService, MAX_PHOTOS_PER_PET } from './pet-photos.service';
import { PhotoHealthCategory } from './entities/pet-photo.entity';

describe('PetPhotosService gallery (#1644)', () => {
  let service: PetPhotosService;
  let photoRepository: { findOne: jest.Mock; save: jest.Mock; count: jest.Mock };
  let cdn: { isEnabled: jest.Mock; getPublicUrl: jest.Mock };

  beforeEach(() => {
    photoRepository = {
      findOne: jest.fn(),
      save: jest.fn(async (p) => p),
      count: jest.fn(),
    };
    const petRepository = { findOne: jest.fn(async () => ({ id: 'pet-1' })) };
    cdn = { isEnabled: jest.fn(() => true), getPublicUrl: jest.fn((key: string) => `https://cdn.test/${key}`) };
    service = new PetPhotosService(
      photoRepository as any,
      petRepository as any,
      {} as any,
      {} as any,
      cdn as any,
    );
  });

  it('allows up to 50 photos per pet', async () => {
    expect(MAX_PHOTOS_PER_PET).toBe(50);
    photoRepository.count.mockResolvedValue(49);
    const file = { mimetype: 'image/jpeg', buffer: Buffer.from([0xff, 0xd8, 0xff, 0x00]) } as any;

    await expect(service.uploadPhotos('pet-1', [file, file])).rejects.toThrow(
      new BadRequestException('Cannot exceed 50 photos per pet. Currently 49, trying to add 2.'),
    );
  });

  it('sets date, caption and health category on a photo', async () => {
    photoRepository.findOne.mockResolvedValue({ id: 'photo-1', petId: 'pet-1', caption: null });

    const updated = await service.updateMetadata('pet-1', 'photo-1', {
      takenAt: '2026-03-04T10:00:00.000Z',
      caption: '  Day 3 of healing  ',
      healthCategory: PhotoHealthCategory.WOUND,
    });

    expect(updated).toEqual(
      expect.objectContaining({ takenAt: '2026-03-04', caption: 'Day 3 of healing', healthCategory: 'wound' }),
    );
  });

  it('clears fields sent as null and leaves omitted fields alone', async () => {
    photoRepository.findOne.mockResolvedValue({
      id: 'photo-1',
      petId: 'pet-1',
      takenAt: '2026-01-01',
      caption: 'old',
      healthCategory: PhotoHealthCategory.SKIN,
    });

    const updated = await service.updateMetadata('pet-1', 'photo-1', { caption: null });

    expect(updated.caption).toBeNull();
    expect(updated.takenAt).toBe('2026-01-01');
    expect(updated.healthCategory).toBe(PhotoHealthCategory.SKIN);
  });

  it('404s for a photo of another pet', async () => {
    photoRepository.findOne.mockResolvedValue(null);
    await expect(service.updateMetadata('pet-1', 'photo-x', { caption: 'x' })).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
