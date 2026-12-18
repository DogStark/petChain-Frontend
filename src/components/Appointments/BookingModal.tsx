import { X } from 'lucide-react';
import React, { useState, useEffect, useRef, useCallback } from 'react';

import ApiErrorAlert from '@/components/ApiErrorAlert';
import {
  TouchSelect,
  TouchDatePicker,
  TouchPillGroup,
  TouchTextarea,
  TouchButton,
} from '@/components/TouchUI';
import { useAnnouncement } from '@/hooks/useAnnouncement';
import { useHaptic } from '@/hooks/useHaptic';
import {
  appointmentsAPI,
  getRecurringAppointmentDates,
  normalizeAppointmentBookingError,
  type UpcomingAppointmentView,
  type AppointmentRecurrence,
} from '@/lib/api/appointmentsAPI';
import {
  validateNotFuture,
  validateDateOrdering,
} from '@/lib/validation/dateValidation';
import type { AppointmentType } from '@/types/appointments';

interface BookingModalProps {
  onClose: () => void;
  /** Pre-select a clinic so the booking is scoped to it. */
  initialClinicId?: string;
  /** Display name of the pre-selected clinic shown in the modal header area. */
  initialClinicName?: string;
  /** Pre-select an appointment type when the modal is opened from a service card. */
  initialAppointmentType?: AppointmentType;
}

const APPOINTMENT_TYPES: { value: AppointmentType; label: string; color: string }[] = [
  { value: 'Checkup', label: 'Checkup', color: 'bg-green-100 text-green-700 border-green-200' },
  { value: 'Emergency', label: 'Emergency', color: 'bg-red-100 text-red-700 border-red-200' },
  { value: 'Surgery', label: 'Surgery', color: 'bg-blue-100 text-blue-700 border-blue-200' },
  {
    value: 'Vaccination',
    label: 'Vaccination',
    color: 'bg-purple-100 text-purple-700 border-purple-200',
  },
  { value: 'Dental', label: 'Dental', color: 'bg-yellow-100 text-yellow-700 border-yellow-200' },
  {
    value: 'Consultation',
    label: 'Consultation',
    color: 'bg-pink-100 text-pink-700 border-pink-200',
  },
];

const PET_OPTIONS = [
  { value: 'pet1', label: 'Bella (Golden Retriever)' },
  { value: 'pet2', label: 'Max (Siamese Cat)' },
  { value: 'pet3', label: 'Luna (Rabbit)' },
];

const VET_OPTIONS = [
  { value: 'vet1', label: 'Dr. Sarah Miller (General)' },
  { value: 'vet2', label: 'Dr. James Wilson (Surgeon)' },
  { value: 'vet3', label: 'Dr. Emily Chen (Emergency)' },
];

const TIME_OPTIONS = [
  { value: '09:00', label: '09:00 AM' },
  { value: '10:00', label: '10:00 AM' },
  { value: '11:00', label: '11:00 AM' },
  { value: '14:00', label: '02:00 PM' },
  { value: '15:00', label: '03:00 PM' },
];

export default function BookingModal({
  onClose,
  initialClinicId,
  initialClinicName,
  initialAppointmentType,
}: BookingModalProps) {
  const { trigger } = useHaptic();
  const { announce } = useAnnouncement();
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const lastFocusedElementRef = useRef<HTMLElement | null>(null);
  const [formData, setFormData] = useState({
    petIds: [] as string[],
    vetId: initialClinicId ?? '',
    appointmentType: (initialAppointmentType ?? 'Checkup') as AppointmentType,
    date: '',
    time: '09:00',
    notes: '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<unknown | null>(null);
  const [conflictSlots, setConflictSlots] = useState<string[]>([]);
  const [petConflicts, setPetConflicts] = useState<UpcomingAppointmentView[]>([]);
  const [overrideConflict, setOverrideConflict] = useState(false);
  const [upcomingAppointments, setUpcomingAppointments] = useState<UpcomingAppointmentView[]>([]);
  const [recurrence, setRecurrence] = useState<'none' | AppointmentRecurrence>('none');
  const [occurrences, setOccurrences] = useState(4);
  const [availabilityByPet, setAvailabilityByPet] = useState<Record<string, boolean>>({});
  const [isCheckingAvailability, setIsCheckingAvailability] = useState(false);

  const recurringDates = React.useMemo(() => {
    if (recurrence === 'none' || !formData.date) return [];
    try {
      return getRecurringAppointmentDates(formData.date, recurrence, occurrences);
    } catch {
      return [];
    }
  }, [formData.date, recurrence, occurrences]);

  const dynamicTimeOptions = React.useMemo(() => {
    const options = [...TIME_OPTIONS];
    [...conflictSlots, formData.time].forEach((slot) => {
      if (!options.find(opt => opt.value === slot)) {
        options.push({ value: slot, label: slot });
      }
    });
    return options.sort((a, b) => a.value.localeCompare(b.value));
  }, [conflictSlots, formData.time]);

  const togglePet = useCallback((petId: string) => {
    setFormData((prev) => {
      const selected = prev.petIds.includes(petId)
        ? prev.petIds.filter((id) => id !== petId)
        : [...prev.petIds, petId];
      return { ...prev, petIds: selected };
    });
  }, []);

  const validate = useCallback(() => {
    const next: Record<string, string> = {};
    if (formData.petIds.length === 0) next.petIds = 'Please select at least one pet';
    // Only require vet selection when no clinic is pre-selected from a clinic profile
    if (!initialClinicId && !formData.vetId) next.vetId = 'Please select a vet';
    if (!formData.date) {
      next.date = 'Please pick a date';
    } else {
      const futureError = validateNotFuture(formData.date, 'Appointment date');
      if (futureError) next.date = futureError;
    }
    const orderingErrors = validateDateOrdering({
      appointmentDate: formData.date,
    });
    Object.assign(next, orderingErrors);
    setErrors(next);
    return Object.keys(next).length === 0;
  }, [formData.petIds, formData.vetId, formData.date, initialClinicId]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    if (!validate()) {
      trigger('error');
      return;
    }
    if (petConflicts.length > 0 && !overrideConflict) {
      trigger('error');
      return;
    }
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      const booking = {
        petIds: formData.petIds,
        vetId: formData.vetId,
        appointmentType: formData.appointmentType,
        time: formData.time,
        notes: formData.notes || undefined,
      };
      if (recurrence === 'none') {
        await appointmentsAPI.createAppointment({ ...booking, date: formData.date });
      } else {
        await appointmentsAPI.createRecurringAppointments(
          { ...booking, date: formData.date },
          recurrence,
          occurrences,
        );
      }
      trigger('success');
      const petCount = formData.petIds.length;
      announce(
        recurrence === 'none'
          ? petCount > 1
            ? `Appointment booked successfully for ${petCount} pets.`
            : 'Appointment booked successfully.'
          : `${occurrences} appointments booked successfully.`,
        'success',
      );
      onClose();
    } catch (err: unknown) {
      const bookingError = normalizeAppointmentBookingError(err);
      const availableSlots = bookingError.availableSlots;

      if (bookingError.status === 409 && availableSlots.length > 0) {
        setConflictSlots(availableSlots);
        announce('Booking conflict: the selected time slot is no longer available.', 'warning');
      } else {
        setConflictSlots([]);
        announce('Booking failed. Please try again.', 'error');
      }
      setSubmitError(
        bookingError.status === 409
          ? {
              response: {
                status: 409,
                data: {
                  code: 'APPOINTMENT_CONFLICT',
                  availableSlots: bookingError.availableSlots,
                },
              },
            }
          : bookingError,
      );
      trigger('error');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Load upcoming appointments once for conflict detection
  useEffect(() => {
    appointmentsAPI.getUpcomingAppointments().then(setUpcomingAppointments).catch(() => {});
  }, []);

  // Detect pet-level appointment conflicts for all selected pets whenever pets, date, or time change
  useEffect(() => {
    const { petIds, date, time } = formData;
    if (petIds.length === 0 || !date || !time) {
      setPetConflicts([]);
      return;
    }
    const selectedStart = new Date(`${date}T${time}:00`);
    const selectedEnd = new Date(selectedStart.getTime() + 30 * 60 * 1000);
    const conflicts = upcomingAppointments.filter((entry) => {
      if (!petIds.includes(entry.appointment.petId)) return false;
      const apptStart = new Date(entry.appointment.scheduledAt);
      const apptEnd = new Date(apptStart.getTime() + (entry.appointment.duration ?? 30) * 60 * 1000);
      return selectedStart < apptEnd && selectedEnd > apptStart;
    });
    setPetConflicts(conflicts);
  }, [formData.petIds, formData.date, formData.time, upcomingAppointments]);

  // Check availability for all selected pets before booking
  useEffect(() => {
    const { petIds, date, time } = formData;
    if (petIds.length === 0 || !date || !time) {
      setAvailabilityByPet({});
      return;
    }
    let cancelled = false;
    setIsCheckingAvailability(true);
    Promise.all(
      petIds.map(async (petId) => {
        try {
          const result = await appointmentsAPI.checkAvailability({
            petId,
            date,
            time,
            vetId: formData.vetId || undefined,
          });
          return [petId, result.available] as const;
        } catch {
          return [petId, false] as const;
        }
      }),
    )
      .then((entries) => {
        if (cancelled) return;
        setAvailabilityByPet(Object.fromEntries(entries));
      })
      .finally(() => {
        if (!cancelled) setIsCheckingAvailability(false);
      });
    return () => {
      cancelled = true;
    };
  }, [formData.petIds, formData.date, formData.time, formData.vetId]);

  const unavailablePets = formData.petIds.filter(
    (petId) => availabilityByPet[petId] === false,
  );

  const selectedPetLabels = formData.petIds
    .map((id) => PET_OPTIONS.find((opt) => opt.value === id)?.label ?? id)
    .join(', ');

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="booking-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 id="booking-modal-title" className="text-lg font-semibold text-gray-900">
            Book Appointment{initialClinicName ? ` — ${initialClinicName}` : ''}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close booking modal"
            className="rounded p-1 text-gray-500 hover:bg-gray-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <fieldset>
            <legend className="mb-1 block text-sm font-medium text-gray-700">
              Pets (select one or more)
            </legend>
            <div className="space-y-2" role="group" aria-label="Select pets">
              {PET_OPTIONS.map((pet) => {
                const checked = formData.petIds.includes(pet.value);
                const unavailable = availabilityByPet[pet.value] === false;
                return (
                  <label
                    key={pet.value}
                    className="flex cursor-pointer items-center gap-2 rounded border border-gray-200 px-3 py-2 text-sm"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => togglePet(pet.value)}
                      aria-label={pet.label}
                      className="h-4 w-4"
                    />
                    <span>{pet.label}</span>
                    {checked && unavailable && (
                      <span className="ml-auto text-xs text-red-600">Unavailable</span>
                    )}
                  </label>
                );
              })}
            </div>
            {errors.petIds && <p className="mt-1 text-sm text-red-600">{errors.petIds}</p>}
          </fieldset>

          {!initialClinicId && (
            <TouchSelect
              label="Vet"
              value={formData.vetId}
              onChange={(value) => setFormData((prev) => ({ ...prev, vetId: value }))}
              options={VET_OPTIONS}
              error={errors.vetId}
            />
          )}

          <TouchPillGroup
            label="Appointment Type"
            value={formData.appointmentType}
            onChange={(value) =>
              setFormData((prev) => ({ ...prev, appointmentType: value as AppointmentType }))
            }
            options={APPOINTMENT_TYPES.map((t) => ({ value: t.value, label: t.label }))}
          />

          <TouchDatePicker
            label="Date"
            value={formData.date}
            onChange={(value) => setFormData((prev) => ({ ...prev, date: value }))}
            error={errors.date}
          />

          <TouchSelect
            label="Time"
            value={formData.time}
            onChange={(value) => setFormData((prev) => ({ ...prev, time: value }))}
            options={dynamicTimeOptions}
          />

          <TouchTextarea
            label="Notes"
            value={formData.notes}
            onChange={(value) => setFormData((prev) => ({ ...prev, notes: value }))}
          />

          {isCheckingAvailability && (
            <p className="text-sm text-gray-500" role="status">
              Checking availability for selected pets…
            </p>
          )}

          {unavailablePets.length > 0 && (
            <p className="text-sm text-red-600" role="alert">
              The selected time is unavailable for:{' '}
              {unavailablePets
                .map((id) => PET_OPTIONS.find((opt) => opt.value === id)?.label ?? id)
                .join(', ')}
            </p>
          )}

          {petConflicts.length > 0 && (
            <div className="rounded border border-yellow-300 bg-yellow-50 p-3 text-sm text-yellow-800">
              <p>
                {petConflicts.length} selected pet(s) already have an appointment at this time.
              </p>
              <label className="mt-2 flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={overrideConflict}
                  onChange={(e) => setOverrideConflict(e.target.checked)}
                />
                <span>Book anyway</span>
              </label>
            </div>
          )}

          {submitError != null && <ApiErrorAlert error={submitError} />}

          {formData.petIds.length > 0 && (
            <div className="rounded border border-gray-200 bg-gray-50 p-3 text-sm text-gray-700">
              <p className="font-medium">Confirmation</p>
              <p>Pets: {selectedPetLabels}</p>
              <p>
                {formData.date || 'No date selected'} at {formData.time}
              </p>
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <TouchButton type="button" variant="secondary" onClick={onClose}>
              Cancel
            </TouchButton>
            <TouchButton
              type="submit"
              disabled={isSubmitting || isCheckingAvailability || unavailablePets.length > 0}
            >
              {isSubmitting ? 'Booking…' : 'Book Appointment'}
            </TouchButton>
          </div>
        </form>
      </div>
    </div>
  );
}
