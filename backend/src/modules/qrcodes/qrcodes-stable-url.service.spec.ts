import { NotFoundException } from '@nestjs/common';
import * as QRCodeLib from 'qrcode';
import { QRCodesService, stableScanUrl } from './qrcodes.service';

jest.mock('qrcode', () => ({ toDataURL: jest.fn().mockResolvedValue('data:image/png;base64,x'), toBuffer: jest.fn() }));

const PET_ID = '0b9a3c4e-1d2f-4a5b-8c6d-7e8f9a0b1c2d';

describe('QR codes use a stable pet URL (#1649)', () => {
  const env = process['env'];
  const originalKey = env.QR_ENCRYPTION_KEY;
  let qrRepo: { findOne: jest.Mock; save: jest.Mock };
  let petRepo: { findOne: jest.Mock };
  let notifications: { create: jest.Mock };
  let service: QRCodesService;

  beforeEach(() => {
    env.QR_ENCRYPTION_KEY = 'test-key-test-key-test-key-12345';
    qrRepo = { findOne: jest.fn(), save: jest.fn(async (q) => q) };
    petRepo = { findOne: jest.fn().mockResolvedValue({ id: PET_ID, name: 'Rex', ownerId: 'owner-1' }) };
    notifications = { create: jest.fn().mockResolvedValue({}) };
    service = new QRCodesService(qrRepo as any, {} as any, petRepo as any, notifications as any);
  });

  afterEach(() => {
    env.QR_ENCRYPTION_KEY = originalKey;
  });

  it('encodes /scan/<pet-id> rather than the tag code, so profile edits never need a new QR', async () => {
    qrRepo.findOne.mockResolvedValue({ qrCodeId: 'QR-ABC', petId: PET_ID, isActive: true });

    await service.generateQRCodeImage('QR-ABC');

    const [encoded] = (QRCodeLib.toDataURL as jest.Mock).mock.calls[0];
    expect(encoded).toBe(stableScanUrl(PET_ID));
    expect(encoded).toMatch(new RegExp(`/scan/${PET_ID}$`));
    expect(encoded).not.toContain('QR-ABC');
  });

  it('resolves the active tag for a pet and 404s when every tag is revoked', async () => {
    qrRepo.findOne.mockResolvedValueOnce({ qrCodeId: 'QR-NEW', petId: PET_ID, isActive: true });
    await expect(service.findActiveByPetId(PET_ID)).resolves.toEqual(expect.objectContaining({ qrCodeId: 'QR-NEW' }));
    expect(qrRepo.findOne).toHaveBeenCalledWith(expect.objectContaining({ where: { petId: PET_ID, isActive: true } }));

    qrRepo.findOne.mockResolvedValueOnce(null);
    await expect(service.findActiveByPetId(PET_ID)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('notifies the owner when regeneration invalidates the old code', async () => {
    qrRepo.findOne.mockResolvedValue({ qrCodeId: 'QR-OLD', petId: PET_ID, isActive: true, scanCount: 4 });

    const updated = await service.regenerate('QR-OLD');

    expect(updated.qrCodeId).not.toBe('QR-OLD');
    expect(notifications.create).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'owner-1',
        title: 'QR tag regenerated for Rex',
        message: expect.stringContaining('QR-OLD'),
        metadata: expect.objectContaining({ oldQrCodeId: 'QR-OLD', newQrCodeId: updated.qrCodeId }),
      }),
    );
  });

  it('still regenerates when the notification fails', async () => {
    qrRepo.findOne.mockResolvedValue({ qrCodeId: 'QR-OLD', petId: PET_ID, isActive: true });
    notifications.create.mockRejectedValue(new Error('push down'));

    await expect(service.regenerate('QR-OLD')).resolves.toEqual(expect.objectContaining({ petId: PET_ID }));
  });
});
