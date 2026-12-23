import { render, screen, waitFor } from '@testing-library/react';
import React from 'react';

const PET_ID = '0b9a3c4e-1d2f-4a5b-8c6d-7e8f9a0b1c2d';

jest.mock('next/head', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
jest.mock('next/router', () => ({
  useRouter: () => ({ query: { id: '0b9a3c4e-1d2f-4a5b-8c6d-7e8f9a0b1c2d' }, push: jest.fn(), back: jest.fn() }),
}));
jest.mock('@/lib/api/qrcodeAPI', () => ({
  qrcodeAPI: {
    getOne: jest.fn(),
    getActiveForPet: jest.fn(),
    recordScan: jest.fn().mockResolvedValue(undefined),
    getGallery: jest.fn().mockResolvedValue([]),
  },
}));
jest.mock('@/lib/api/petAPI', () => ({
  petAPI: { getPetEmergencyInfoProjection: jest.fn() },
}));

import { qrcodeAPI } from '@/lib/api/qrcodeAPI';
import { petAPI } from '@/lib/api/petAPI';
import ScanPage from '@/pages/scan/[id]';

describe('Stable /scan/[pet-id] URL (#1649)', () => {
  beforeEach(() => jest.clearAllMocks());

  it("resolves the pet's active tag and shows its current emergency data", async () => {
    (qrcodeAPI.getActiveForPet as jest.Mock).mockResolvedValue({
      qrCodeId: 'QR-CURRENT',
      petId: PET_ID,
      isActive: true,
      customMessage: 'Updated message after profile edit',
    });
    (petAPI.getPetEmergencyInfoProjection as jest.Mock).mockResolvedValue({
      petId: PET_ID,
      contacts: [],
      medicalNotes: 'Now allergic to chicken',
    });

    render(<ScanPage profile={null} error={null} />);

    await waitFor(() => expect(screen.getByText('Updated message after profile edit')).toBeInTheDocument());
    expect(screen.getByText('Now allergic to chicken')).toBeInTheDocument();
    expect(qrcodeAPI.getActiveForPet).toHaveBeenCalledWith(PET_ID);
    expect(qrcodeAPI.getOne).not.toHaveBeenCalled();
    // The scan is recorded against the resolved tag.
    expect(qrcodeAPI.recordScan).toHaveBeenCalledWith('QR-CURRENT', expect.objectContaining({ locationConsent: false }));
  });

  it('shows not-found when every tag for the pet has been revoked', async () => {
    (qrcodeAPI.getActiveForPet as jest.Mock).mockRejectedValue({ response: { status: 404 } });

    render(<ScanPage profile={null} error={null} />);

    await waitFor(() => expect(petAPI.getPetEmergencyInfoProjection).not.toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByText('Updated message after profile edit')).not.toBeInTheDocument());
  });
});
