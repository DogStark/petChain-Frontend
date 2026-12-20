import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import QuickVisitModal from '@/components/Dashboard/QuickVisitModal';
import { medicalRecordsAPI } from '@/lib/api/medicalRecordsAPI';
import { vetsAPI } from '@/lib/api/vetsAPI';

jest.mock('@/lib/api/medicalRecordsAPI', () => ({
  medicalRecordsAPI: { create: jest.fn() },
}));

jest.mock('@/lib/api/vetsAPI', () => ({
  vetsAPI: { getAll: jest.fn() },
}));

describe('QuickVisitModal', () => {
  const onClose = jest.fn();
  const onSaved = jest.fn().mockResolvedValue(undefined);

  beforeEach(() => {
    jest.clearAllMocks();
    (vetsAPI.getAll as jest.Mock).mockResolvedValue([
      { id: 'vet-1', vetName: 'Dr. Morgan' },
    ]);
    (medicalRecordsAPI.create as jest.Mock).mockResolvedValue({ id: 'record-1' });
  });

  it('saves the visit and refreshes the dashboard workload', async () => {
    render(
      <QuickVisitModal
        pets={[{ id: 'pet-1', name: 'Milo' }]}
        onClose={onClose}
        onSaved={onSaved}
      />,
    );

    await screen.findByRole('option', { name: 'Dr. Morgan' });
    fireEvent.change(screen.getByLabelText('Veterinarian'), {
      target: { value: 'vet-1' },
    });
    fireEvent.change(screen.getByLabelText('Notes'), {
      target: { value: 'Annual checkup' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save visit' }));

    await waitFor(() => {
      expect(medicalRecordsAPI.create).toHaveBeenCalledWith(
        expect.objectContaining({
          petId: 'pet-1',
          vetId: 'vet-1',
          recordType: 'checkup',
          visitDate: expect.any(String),
          notes: 'Annual checkup',
        }),
      );
      expect(onSaved).toHaveBeenCalledTimes(1);
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  });

  it('shows inline validation errors without submitting', async () => {
    render(
      <QuickVisitModal
        pets={[{ id: 'pet-1', name: 'Milo' }]}
        onClose={onClose}
        onSaved={onSaved}
      />,
    );

    fireEvent.change(screen.getByLabelText('Pet'), { target: { value: '' } });
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save visit' }));

    expect(await screen.findByText('Select a pet.')).toBeInTheDocument();
    expect(screen.getByText('Choose a visit date.')).toBeInTheDocument();
    expect(medicalRecordsAPI.create).not.toHaveBeenCalled();
  });
});
