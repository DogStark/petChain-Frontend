import { render, screen } from '@testing-library/react';
import { AxiosError } from 'axios';
import React from 'react';

import { sitterAccessAPI } from '@/lib/api/sitterAccessAPI';
import SitterAccessPage from '@/pages/sitter/[token]';

jest.mock('next/head', () => ({
  __esModule: true,
  default: ({ children }: { children: React.ReactNode }) => <div data-testid="mock-head">{children}</div>,
}));

jest.mock('next/router', () => ({
  useRouter: () => ({ query: { token: 'tok123' }, isReady: true }),
}));

jest.mock('@/lib/api/sitterAccessAPI', () => ({
  sitterAccessAPI: { view: jest.fn() },
}));

function httpError(status: number) {
  return new AxiosError('fail', 'ERR_BAD_REQUEST', undefined, undefined, {
    status,
    statusText: '',
    headers: {},
    config: {} as never,
    data: {},
  });
}

describe('Public sitter page (#1641)', () => {
  beforeEach(() => jest.clearAllMocks());

  it('shows care instructions, feeding schedule, emergency contacts and vet details', async () => {
    (sitterAccessAPI.view as jest.Mock).mockResolvedValue({
      petName: 'Rex',
      species: 'dog',
      sitterName: 'Sam',
      careInstructions: 'Walk twice a day',
      feedingSchedule: [
        { time: '18:00', food: 'Wet food' },
        { time: '07:30', food: 'Kibble', amount: '1 cup' },
      ],
      emergencyContacts: [{ name: 'Alex', phone: '+15550100', relationship: 'Owner' }],
      vetDetails: { clinicName: 'Happy Paws', phone: '+15550111', address: '1 Main St' },
      expiresAt: '2099-01-01T00:00:00.000Z',
    });

    render(<SitterAccessPage />);

    expect(await screen.findByRole('heading', { name: 'Caring for Rex' })).toBeInTheDocument();
    expect(sitterAccessAPI.view).toHaveBeenCalledWith('tok123');
    expect(screen.getByText('Walk twice a day')).toBeInTheDocument();
    expect(screen.getByText(/Kibble — 1 cup/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /\+15550100/ })).toHaveAttribute('href', 'tel:+15550100');
    expect(screen.getByText('Happy Paws')).toBeInTheDocument();
    // Feeding times are listed in clock order.
    const times = screen.getAllByText(/^\d\d:\d\d$/).map((el) => el.textContent);
    expect(times).toEqual(['07:30', '18:00']);
  });

  it('explains when the link has expired or been revoked', async () => {
    (sitterAccessAPI.view as jest.Mock).mockRejectedValue(httpError(410));
    render(<SitterAccessPage />);
    expect(await screen.findByRole('alert')).toHaveTextContent(/expired or was revoked/i);
  });

  it('explains when the link is invalid', async () => {
    (sitterAccessAPI.view as jest.Mock).mockRejectedValue(httpError(404));
    render(<SitterAccessPage />);
    expect(await screen.findByRole('alert')).toHaveTextContent(/not valid/i);
  });
});
