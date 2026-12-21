import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import PublicPhotoGallery from '../PublicPhotoGallery';
import { qrcodeAPI } from '@/lib/api/qrcodeAPI';

jest.mock('@/lib/api/qrcodeAPI', () => ({
  qrcodeAPI: { getGallery: jest.fn() },
}));

const gallery = [
  {
    id: 'p1',
    photoUrl: 'https://cdn.test/p1.jpg',
    thumbnailUrl: 'https://cdn.test/p1-t.jpg',
    takenAt: '2026-01-01',
    caption: 'Before surgery',
    healthCategory: 'wound',
    createdAt: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'p2',
    photoUrl: 'https://cdn.test/p2.jpg',
    thumbnailUrl: 'https://cdn.test/p2-t.jpg',
    takenAt: '2026-01-20',
    caption: 'After surgery',
    healthCategory: 'wound',
    createdAt: '2026-01-20T00:00:00.000Z',
  },
];

describe('PublicPhotoGallery on the QR scan view (#1644)', () => {
  it('lists the pet photos and compares two of them', async () => {
    (qrcodeAPI.getGallery as jest.Mock).mockResolvedValue(gallery);
    render(<PublicPhotoGallery qrCodeId="qr-1" />);

    expect(await screen.findByText('Before surgery')).toBeInTheDocument();
    expect(qrcodeAPI.getGallery).toHaveBeenCalledWith('qr-1');

    await userEvent.click(screen.getByRole('button', { name: /select before surgery/i }));
    await userEvent.click(screen.getByRole('button', { name: /select after surgery/i }));
    await userEvent.click(screen.getByRole('button', { name: /compare selected \(2\/2\)/i }));

    expect(screen.getByRole('dialog', { name: /compare photos/i })).toBeInTheDocument();
  });

  it('renders nothing when the gallery cannot be loaded', async () => {
    (qrcodeAPI.getGallery as jest.Mock).mockRejectedValue(new Error('404'));
    const { container } = render(<PublicPhotoGallery qrCodeId="qr-1" />);

    await waitFor(() => expect(qrcodeAPI.getGallery).toHaveBeenCalled());
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });
});
