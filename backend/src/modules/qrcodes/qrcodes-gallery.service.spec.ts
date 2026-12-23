import { NotFoundException } from '@nestjs/common';
import { QRCodesService } from './qrcodes.service';

describe('QRCodesService.getGallery (#1644)', () => {
  const env = process['env'];
  const originalKey = env.QR_ENCRYPTION_KEY;
  let qrRepo: { findOne: jest.Mock };
  let photoRepo: { find: jest.Mock };
  let service: QRCodesService;

  beforeEach(() => {
    env.QR_ENCRYPTION_KEY = 'test-key-test-key-test-key-12345';
    qrRepo = { findOne: jest.fn() };
    photoRepo = { find: jest.fn() };
    service = new QRCodesService(qrRepo as any, {} as any, photoRepo as any);
  });

  afterEach(() => {
    env.QR_ENCRYPTION_KEY = originalKey;
  });

  it('returns the pet gallery for an active QR code with only public fields', async () => {
    qrRepo.findOne.mockResolvedValue({ qrCodeId: 'qr-1', petId: 'pet-1', isActive: true });
    photoRepo.find.mockResolvedValue([
      {
        id: 'p1',
        petId: 'pet-1',
        photoUrl: 'https://cdn.test/p1.jpg',
        thumbnailUrl: 'https://cdn.test/p1-thumb.jpg',
        storageKey: 'uploads/secret-key',
        takenAt: '2026-02-01',
        caption: 'Before',
        healthCategory: 'wound',
        createdAt: new Date('2026-02-01'),
      },
    ]);

    const gallery = await service.getGallery('qr-1');

    expect(photoRepo.find).toHaveBeenCalledWith(expect.objectContaining({ where: { petId: 'pet-1' } }));
    expect(gallery).toEqual([
      expect.objectContaining({ id: 'p1', caption: 'Before', healthCategory: 'wound', takenAt: '2026-02-01' }),
    ]);
    expect(gallery[0]).not.toHaveProperty('storageKey');
  });

  it('does not expose photos through a revoked QR code', async () => {
    qrRepo.findOne.mockResolvedValue({ qrCodeId: 'qr-1', petId: 'pet-1', isActive: false });

    await expect(service.getGallery('qr-1')).rejects.toBeInstanceOf(NotFoundException);
    expect(photoRepo.find).not.toHaveBeenCalled();
  });
});
