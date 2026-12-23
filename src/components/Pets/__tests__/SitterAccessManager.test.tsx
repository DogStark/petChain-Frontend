import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError } from 'axios';
import React from 'react';

import SitterAccessManager from '../SitterAccessManager';
import { petAPI } from '@/lib/api/petAPI';
import { sitterAccessAPI } from '@/lib/api/sitterAccessAPI';

jest.mock('@/lib/api/petAPI', () => ({
  petAPI: { getPetEmergencyInfo: jest.fn() },
}));

jest.mock('@/lib/api/sitterAccessAPI', () => {
  const actual = jest.requireActual('@/lib/api/sitterAccessAPI');
  return {
    ...actual,
    sitterAccessAPI: {
      list: jest.fn(),
      create: jest.fn(),
      revoke: jest.fn(),
      listEvents: jest.fn(),
    },
  };
});

const activeLink = {
  id: 'link-1',
  petId: 'pet-1',
  sitterName: 'Sam',
  expiresAt: '2099-01-01T00:00:00.000Z',
  revokedAt: null,
  status: 'active' as const,
  viewCount: 2,
  lastViewedAt: null,
  createdAt: '2026-01-01T00:00:00.000Z',
};

describe('SitterAccessManager (#1641)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (sitterAccessAPI.list as jest.Mock).mockResolvedValue([activeLink]);
    (petAPI.getPetEmergencyInfo as jest.Mock).mockResolvedValue({
      petId: 'pet-1',
      contacts: [{ id: 'c1', name: 'Alex', relationship: 'Owner', phone: '+15550100', priority: 1 }],
      emergencyVet: { name: 'Happy Paws', phone: '+15550111', address: '1 Main St', is24Hours: true },
    });
  });

  it('lists existing links with their status and view count', async () => {
    render(<SitterAccessManager petId="pet-1" petName="Rex" />);

    const list = await screen.findByRole('list', { name: /sitter access links/i });
    expect(within(list).getByText('Sam')).toBeInTheDocument();
    expect(within(list).getByText(/active until/i)).toHaveTextContent('2 views');
  });

  it('creates a link with prefilled contacts and vet, and shows the URL once', async () => {
    (sitterAccessAPI.create as jest.Mock).mockResolvedValue({ ...activeLink, token: 'tok123' });
    render(<SitterAccessManager petId="pet-1" petName="Rex" />);

    await userEvent.click(await screen.findByRole('button', { name: /new sitter link/i }));
    await waitFor(() => expect(screen.getByLabelText('Contact 1 name')).toHaveValue('Alex'));
    expect(screen.getByLabelText('Vet clinic')).toHaveValue('Happy Paws');

    await userEvent.type(screen.getByLabelText(/care instructions/i), 'Walk twice a day');
    await userEvent.type(screen.getByLabelText('Feeding 1 food'), 'Kibble');
    await userEvent.click(screen.getByRole('button', { name: /create link/i }));

    await waitFor(() => expect(sitterAccessAPI.create).toHaveBeenCalled());
    const [petId, input] = (sitterAccessAPI.create as jest.Mock).mock.calls[0];
    expect(petId).toBe('pet-1');
    expect(input).toEqual(
      expect.objectContaining({
        careInstructions: 'Walk twice a day',
        feedingSchedule: [expect.objectContaining({ food: 'Kibble', time: '08:00' })],
        emergencyContacts: [expect.objectContaining({ name: 'Alex', phone: '+15550100' })],
        vetDetails: expect.objectContaining({ clinicName: 'Happy Paws', phone: '+15550111' }),
      }),
    );
    expect(new Date(input.expiresAt).getTime()).toBeGreaterThan(Date.now());
    expect(await screen.findByText(/\/sitter\/tok123$/)).toBeInTheDocument();
  });

  it('revokes a link', async () => {
    (sitterAccessAPI.revoke as jest.Mock).mockResolvedValue({ ...activeLink, status: 'revoked', revokedAt: '2026-02-01T00:00:00.000Z' });
    render(<SitterAccessManager petId="pet-1" petName="Rex" />);

    await userEvent.click(await screen.findByRole('button', { name: /revoke sam link/i }));

    expect(sitterAccessAPI.revoke).toHaveBeenCalledWith('pet-1', 'link-1');
    expect(await screen.findByText(/^Revoked/)).toBeInTheDocument();
  });

  it('shows the access log for a link', async () => {
    (sitterAccessAPI.listEvents as jest.Mock).mockResolvedValue([
      { id: 'e1', viewedAt: '2026-02-01T10:00:00.000Z', userAgent: 'Safari' },
    ]);
    render(<SitterAccessManager petId="pet-1" petName="Rex" />);

    await userEvent.click(await screen.findByRole('button', { name: /access log/i }));

    const log = await screen.findByRole('list', { name: 'Access log' });
    expect(log).toHaveTextContent('Safari');
  });

  it('hides itself for users who are not the owner', async () => {
    (sitterAccessAPI.list as jest.Mock).mockRejectedValue(
      new AxiosError('Forbidden', 'ERR_BAD_REQUEST', undefined, undefined, {
        status: 403,
        statusText: 'Forbidden',
        headers: {},
        config: {} as never,
        data: {},
      }),
    );
    const { container } = render(<SitterAccessManager petId="pet-1" petName="Rex" />);

    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });
});
