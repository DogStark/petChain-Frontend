import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';

import ClinicSlotManager from '../ClinicSlotManager';
import { clinicSlotsAPI } from '@/lib/api/clinicSlotsAPI';

jest.mock('@/lib/api/clinicSlotsAPI', () => ({
  clinicSlotsAPI: {
    templates: jest.fn(),
    setTemplate: jest.fn(),
    blocks: jest.fn(),
    createBlock: jest.fn(),
    removeBlock: jest.fn(),
    durations: jest.fn(),
    setDurations: jest.fn(),
    occupancy: jest.fn(),
  },
}));

const api = clinicSlotsAPI as jest.Mocked<typeof clinicSlotsAPI>;
const VET = '11111111-1111-4111-8111-111111111111';
const DURATIONS = { CHECKUP: 15, VACCINATION: 15, GROOMING: 30, EMERGENCY: 30, SURGERY_CONSULT: 45, OTHER: 30 };

describe('ClinicSlotManager (#1655)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    api.templates.mockResolvedValue([
      { id: 't1', vetClinicId: 'c1', vetId: VET, vetName: 'Dr. Ada', dayOfWeek: 1, startTime: '09:00', endTime: '12:00' },
    ]);
    api.blocks.mockResolvedValue([]);
    api.durations.mockResolvedValue(DURATIONS);
    api.occupancy.mockResolvedValue([
      {
        vetId: VET,
        vetName: 'Dr. Ada',
        days: Array.from({ length: 7 }, (_, i) => ({
          date: `2099-01-${String(5 + i).padStart(2, '0')}`,
          availableMinutes: i === 0 ? 180 : 0,
          bookedMinutes: i === 0 ? 90 : 0,
          occupancy: i === 0 ? 50 : 0,
        })),
        totalAvailableMinutes: 180,
        totalBookedMinutes: 90,
        occupancy: 50,
      },
    ]);
    api.setTemplate.mockResolvedValue([]);
    api.createBlock.mockResolvedValue({} as any);
    api.setDurations.mockResolvedValue(DURATIONS);
  });

  it('shows the weekly occupancy overview across vets', async () => {
    render(<ClinicSlotManager clinicId="c1" />);
    const table = await screen.findByRole('table', { name: 'Weekly occupancy' });
    const row = within(table).getAllByRole('row')[1];
    expect(row).toHaveTextContent('Dr. Ada');
    expect(row).toHaveTextContent('50%');
  });

  it('saves a weekly recurring template for a vet', async () => {
    render(<ClinicSlotManager clinicId="c1" />);
    await userEvent.click(await screen.findByRole('button', { name: 'Edit Dr. Ada' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save template' }));

    await waitFor(() =>
      expect(api.setTemplate).toHaveBeenCalledWith('c1', VET, 'Dr. Ada', [{ dayOfWeek: 1, startTime: '09:00', endTime: '12:00' }]),
    );
  });

  it('blocks slots for a holiday, training or surgery', async () => {
    render(<ClinicSlotManager clinicId="c1" />);
    const form = await screen.findByRole('form', { name: 'Block slots' });
    await userEvent.selectOptions(within(form).getByLabelText('Vet'), VET);
    await userEvent.type(within(form).getByLabelText('From'), '2099-01-06T09:00');
    await userEvent.type(within(form).getByLabelText('To'), '2099-01-06T13:00');
    await userEvent.selectOptions(within(form).getByLabelText('Reason'), 'surgery');
    await userEvent.click(within(form).getByRole('button', { name: 'Block' }));

    await waitFor(() =>
      expect(api.createBlock).toHaveBeenCalledWith('c1', expect.objectContaining({ vetId: VET, reason: 'surgery' })),
    );
  });

  it('configures the slot duration per appointment type', async () => {
    render(<ClinicSlotManager clinicId="c1" />);
    const surgery = await screen.findByLabelText('Surgery consult minutes');
    expect(surgery).toHaveValue(45);
    await userEvent.clear(surgery);
    await userEvent.type(surgery, '60');
    await userEvent.click(screen.getByRole('button', { name: 'Save durations' }));

    await waitFor(() =>
      expect(api.setDurations).toHaveBeenCalledWith('c1', expect.arrayContaining([{ appointmentType: 'SURGERY_CONSULT', durationMinutes: 60 }])),
    );
  });
});
