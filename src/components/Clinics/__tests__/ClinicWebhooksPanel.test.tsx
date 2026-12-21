import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';

import ClinicWebhooksPanel from '../ClinicWebhooksPanel';
import { clinicWebhooksAPI } from '@/lib/api/clinicWebhooksAPI';

jest.mock('@/lib/api/clinicWebhooksAPI', () => ({
  CLINIC_WEBHOOK_EVENTS: ['appointment.created', 'appointment.cancelled', 'medical_record.created', 'pet.shared'],
  clinicWebhooksAPI: {
    list: jest.fn(),
    deliveries: jest.fn(),
    register: jest.fn(),
    update: jest.fn(),
    remove: jest.fn(),
  },
}));

const api = clinicWebhooksAPI as jest.Mocked<typeof clinicWebhooksAPI>;
const hook = {
  id: 'h1',
  vetClinicId: 'clinic-1',
  url: 'https://pms.example/hook',
  events: ['appointment.created' as const],
  isActive: true,
  createdAt: '2099-01-01T00:00:00.000Z',
};

describe('ClinicWebhooksPanel (#1648)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    api.list.mockResolvedValue([hook]);
    api.deliveries.mockResolvedValue([
      {
        id: 'd1',
        webhookId: 'h1',
        event: 'appointment.created',
        status: 'failed',
        attempts: 4,
        responseCode: 503,
        error: 'HTTP 503',
        createdAt: '2099-01-02T10:00:00.000Z',
        lastAttemptAt: '2099-01-02T10:00:07.000Z',
        deliveredAt: null,
      },
    ]);
  });

  it('shows registered webhooks and the delivery log with status, timestamp and response code', async () => {
    render(<ClinicWebhooksPanel clinicId="clinic-1" />);

    const list = await screen.findByRole('list', { name: 'Registered webhooks' });
    expect(within(list).getByText('https://pms.example/hook')).toBeInTheDocument();
    const row = screen.getAllByRole('row')[1];
    expect(row).toHaveTextContent('appointment.created');
    expect(row).toHaveTextContent('failed');
    expect(row).toHaveTextContent('503');
    expect(row).toHaveTextContent('4');
  });

  it('registers a webhook for chosen event types and shows the signing secret once', async () => {
    api.register.mockResolvedValue({ ...hook, events: ['appointment.created', 'pet.shared'], secret: 'abc123' });
    render(<ClinicWebhooksPanel clinicId="clinic-1" />);

    await userEvent.type(screen.getByLabelText('Webhook URL'), 'https://pms.example/new');
    await userEvent.click(screen.getByLabelText('pet.shared'));
    await userEvent.click(screen.getByRole('button', { name: 'Register webhook' }));

    await waitFor(() =>
      expect(api.register).toHaveBeenCalledWith('clinic-1', {
        url: 'https://pms.example/new',
        events: ['appointment.created', 'pet.shared'],
      }),
    );
    expect(await screen.findByRole('status')).toHaveTextContent('abc123');
  });

  it('requires an https URL', async () => {
    render(<ClinicWebhooksPanel clinicId="clinic-1" />);
    await userEvent.type(screen.getByLabelText('Webhook URL'), 'http://insecure.example');
    await userEvent.click(screen.getByRole('button', { name: 'Register webhook' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/https/);
    expect(api.register).not.toHaveBeenCalled();
  });
});
