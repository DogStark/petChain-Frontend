import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';

import TelemedicineBooking from '../TelemedicineBooking';
import VetTelemedicinePanel from '../VetTelemedicinePanel';
import { petAPI } from '@/lib/api/petAPI';
import { telemedicineAPI } from '@/lib/api/telemedicineAPI';

jest.mock('@/lib/api/petAPI', () => ({ petAPI: { getUserPets: jest.fn() } }));
jest.mock('@/lib/api/telemedicineAPI', () => ({
  telemedicineAPI: {
    listVets: jest.fn(),
    getSlots: jest.fn(),
    book: jest.fn(),
    getMyAvailability: jest.fn(),
    setMyAvailability: jest.fn(),
    listMine: jest.fn(),
    addNotes: jest.fn(),
  },
}));

const api = telemedicineAPI as jest.Mocked<typeof telemedicineAPI>;

describe('TelemedicineBooking (#1646)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (petAPI.getUserPets as jest.Mock).mockResolvedValue([{ id: 'pet-1', name: 'Rex' }]);
    api.listVets.mockResolvedValue([{ id: 'vet-1', vetName: 'Ada', clinicName: 'Happy Paws', specializations: [] }]);
    api.getSlots.mockResolvedValue([{ start: '2099-01-05T09:00:00.000Z', end: '2099-01-05T09:30:00.000Z' }]);
  });

  it('books a video-only consultation in one of the vet telemedicine slots and shows the call link', async () => {
    api.book.mockResolvedValue({
      id: 'c1',
      petId: 'pet-1',
      ownerId: 'u1',
      vetId: 'vet-1',
      scheduledAt: '2099-01-05T09:00:00.000Z',
      durationMinutes: 30,
      status: 'scheduled',
      reason: null,
      videoUrl: 'https://meet.jit.si/petchain-abc',
      linkSentAt: '2099-01-01T00:00:00.000Z',
      notes: null,
      medicalRecordId: null,
    });
    render(<TelemedicineBooking />);

    await userEvent.selectOptions(await screen.findByLabelText('Pet'), 'pet-1');
    await screen.findByRole('option', { name: /Dr\. Ada/ });
    await userEvent.selectOptions(screen.getByLabelText('Vet'), 'vet-1');
    const slotButtons = await screen.findAllByRole('button', { pressed: false });
    await userEvent.click(slotButtons[0]);
    await userEvent.click(screen.getByRole('button', { name: /book video consultation/i }));

    await waitFor(() =>
      expect(api.book).toHaveBeenCalledWith({ petId: 'pet-1', vetId: 'vet-1', scheduledAt: '2099-01-05T09:00:00.000Z', reason: undefined }),
    );
    expect(await screen.findByRole('link', { name: 'https://meet.jit.si/petchain-abc' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(/emailed to you and the vet/i);
  });

  it('asks for a pet, vet and slot before booking', async () => {
    render(<TelemedicineBooking />);
    await userEvent.click(screen.getByRole('button', { name: /book video consultation/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/choose a pet, a vet and a video slot/i);
    expect(api.book).not.toHaveBeenCalled();
  });
});

describe('VetTelemedicinePanel (#1646)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    api.getMyAvailability.mockResolvedValue({ vetId: 'vet-1', offersTelemedicine: false, slots: [] });
    api.listMine.mockResolvedValue([
      {
        id: 'c1',
        petId: 'pet-1',
        ownerId: 'u1',
        vetId: 'vet-1',
        scheduledAt: '2099-01-05T09:00:00.000Z',
        durationMinutes: 30,
        status: 'scheduled',
        reason: 'Limping',
        videoUrl: 'https://meet.jit.si/petchain-abc',
        linkSentAt: null,
        notes: null,
        medicalRecordId: null,
      },
    ]);
  });

  it('lets a vet mark themselves available with video slots', async () => {
    api.setMyAvailability.mockResolvedValue({ vetId: 'vet-1', offersTelemedicine: true, slots: [] });
    render(<VetTelemedicinePanel />);

    await userEvent.click(await screen.findByLabelText(/available for video consultations/i));
    await userEvent.click(screen.getByRole('button', { name: 'Add video slot' }));
    await userEvent.click(screen.getByRole('button', { name: 'Save availability' }));

    expect(api.setMyAvailability).toHaveBeenCalledWith({
      offersTelemedicine: true,
      slots: [{ dayOfWeek: 1, startTime: '09:00', endTime: '12:00', slotMinutes: 30 }],
    });
  });

  it("saves post-call notes to the pet's medical record", async () => {
    api.addNotes.mockResolvedValue({ medicalRecordId: 'record-1' });
    render(<VetTelemedicinePanel />);

    await userEvent.click(await screen.findByRole('button', { name: 'Add notes' }));
    await userEvent.type(screen.getByLabelText('Diagnosis'), 'Sprain');
    await userEvent.type(screen.getByLabelText('Treatment'), 'Rest');
    await userEvent.click(screen.getByRole('button', { name: 'Save to medical record' }));

    await waitFor(() => expect(api.addNotes).toHaveBeenCalledWith('c1', { diagnosis: 'Sprain', treatment: 'Rest', notes: undefined }));
    expect(await screen.findByRole('status')).toHaveTextContent(/medical record/i);
  });
});
