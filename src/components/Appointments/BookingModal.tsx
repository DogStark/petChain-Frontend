import { X } from 'lucide-react';
import React, { useState, useEffect, useCallback } from 'react';

import ApiErrorAlert from '@/components/ApiErrorAlert';
import TelemedicineBooking from '@/components/Telemedicine/TelemedicineBooking';
import {
  TouchSelect,
  TouchDatePicker,
  TouchPillGroup,
  TouchTextarea,
  TouchButton,
} from '@/components/TouchUI';
import { useAllergyConflicts, type AllergyConflict } from '@/hooks/useAllergyConflicts';
import { useAnnouncement } from '@/hooks/useAnnouncement';
import { useHaptic } from '@/hooks/useHaptic';
import {
  appointmentsAPI,
  normalizeAppointmentBookingError,
  type UpcomingAppointmentView,
} from '@/lib/api/appointmentsAPI';
import { clinicsAPI } from '@/lib/api/clinicsAPI';
import {
  validateNotFuture,
  validateDateOrdering,
} from '@/lib/validation/dateValidation';
import type { AppointmentType } from '@/types/appointments';
import type { ClinicService } from '@/types/clinic';

interface BookingModalProps {
  onClose: () => void;
  /** Pre-select a clinic so the booking is scoped to it. */
  initialClinicId?: string;
  /** Display name of the pre-selected clinic shown in the modal header area. */
  initialClinicName?: string;
  /** Pre-select an appointment type when the modal is opened from a service card. */
  initialAppointmentType?: AppointmentType;
  /** Phone number from the user's profile, used to pre-fill SMS reminders. */
  initialPhoneNumber?: string;
  /** Known allergens keyed by pet ID, checked against the clinic's treatments. */
  petAllergies?: Record<string, string[]>;
}

const NO_PET_ALLERGIES: Record<string, string[]> = {};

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

const NOTES_MAX_LENGTH = 500;

export default function BookingModal({
  onClose,
  initialClinicId,
  initialClinicName,
  initialAppointmentType,
  initialPhoneNumber,
  petAllergies = NO_PET_ALLERGIES,
}: BookingModalProps) {
  const { trigger } = useHaptic();
  const { announce } = useAnnouncement();
  const [formData, setFormData] = useState({
    petId: '',
    vetId: initialClinicId ?? '',
    appointmentType: (initialAppointmentType ?? 'Checkup') as AppointmentType,
    date: '',
    time: '09:00',
    notes: '',
  });
  const [smsOptIn, setSmsOptIn] = useState(false);
  const [phoneNumber, setPhoneNumber] = useState(initialPhoneNumber ?? '');
  const [bookingConfirmation, setBookingConfirmation] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<unknown | null>(null);
  const [conflictSlots, setConflictSlots] = useState<string[]>([]);
  const [petConflict, setPetConflict] = useState<UpcomingAppointmentView | null>(null);
  const [overrideConflict, setOverrideConflict] = useState(false);
  const [upcomingAppointments, setUpcomingAppointments] = useState<UpcomingAppointmentView[]>([]);
  const [recurrence, setRecurrence] = useState<'none' | AppointmentRecurrence>('none');
  const [occurrences, setOccurrences] = useState(4);
  const [availabilityByPet, setAvailabilityByPet] = useState<Record<string, boolean>>({});
  const [isCheckingAvailability, setIsCheckingAvailability] = useState(false);
  const [clinicServices, setClinicServices] = useState<ClinicService[]>([]);
  const [allergyAcknowledged, setAllergyAcknowledged] = useState(false);
  /** In-clinic visit or video-only consultation (#1646). */
  const [visitMode, setVisitMode] = useState<'in-clinic' | 'video'>('in-clinic');

  // Keep the phone number in sync if the profile value arrives after mount.
  useEffect(() => {
    if (initialPhoneNumber && !phoneNumber) {
      setPhoneNumber(initialPhoneNumber);
    }
  }, [initialPhoneNumber, phoneNumber]);

  // Load the clinic's treatments so they can be checked against pet allergies
  useEffect(() => {
    if (!initialClinicId) {
      setClinicServices([]);
      return;
    }
    let cancelled = false;
    clinicsAPI
      .getClinicById(initialClinicId)
      .then((clinic) => {
        if (!cancelled) setClinicServices(clinic.services);
      })
      .catch(() => {
        if (!cancelled) setClinicServices([]);
      });
    return () => {
      cancelled = true;
    };
  }, [initialClinicId]);

  const allergyConflicts = useAllergyConflicts(
    petAllergies,
    formData.petIds,
    clinicServices,
  );

  // A new allergy warning must be acknowledged again, even if an earlier one was accepted
  const allergyConflictKey = allergyConflicts
    .map((c) => `${c.petId}:${c.allergen}:${c.treatment}`)
    .join('|');
  useEffect(() => {
    setAllergyAcknowledged(false);
  }, [allergyConflictKey]);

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
      if (slot && !options.find((opt) => opt.value === slot)) {
        options.push({ value: slot, label: slot });
      }
    });
    return options.sort((a, b) => a.value.localeCompare(b.value));
  }, [conflictSlots, formData.time]);

  const validate = useCallback(() => {
    const next: Record<string, string> = {};
    if (!formData.petId) next.petId = 'Please select a pet';
    if (!initialClinicId && !formData.vetId) next.vetId = 'Please select a vet';
    if (!formData.date) {
      next.date = 'Please pick a date';
    } else {
      const futureError = validateNotFuture(formData.date, 'Appointment date');
      if (futureError) next.date = futureError;
    }
    if (smsOptIn && !phoneNumber.trim()) {
      next.phoneNumber = 'Please enter a phone number for SMS reminders';
    }
    if (formData.notes.length > NOTES_MAX_LENGTH) {
      next.notes = `Notes must be ${NOTES_MAX_LENGTH} characters or fewer`;
    }
    const orderingErrors = validateDateOrdering({
      appointmentDate: formData.date,
    });
    Object.assign(next, orderingErrors);
    setErrors(next);
    return Object.keys(next).length === 0;
  }, [formData, initialClinicId, phoneNumber, smsOptIn]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    if (!validate()) {
      trigger('error');
      return;
    }
    if (petConflict && !overrideConflict) {
      trigger('error');
      return;
    }
    if (allergyConflicts.length > 0 && !allergyAcknowledged) {
      trigger('error');
      return;
    }
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      await appointmentsAPI.createAppointment({
        petId: formData.petId,
        vetId: formData.vetId,
        appointmentType: formData.appointmentType,
        date: formData.date,
        time: formData.time,
        notes: formData.notes.trim() || undefined,
        smsReminderOptIn: smsOptIn,
        phoneNumber: smsOptIn ? phoneNumber.trim() : undefined,
      } as Parameters<typeof appointmentsAPI.createAppointment>[0]);

      const smsNote = smsOptIn
        ? ' You will receive SMS reminders at ' + phoneNumber.trim() + '.'
        : '';
      const confirmationMessage = 'Appointment booked successfully.' + smsNote;
      setBookingConfirmation(confirmationMessage);
      trigger('success');
      announce(confirmationMessage, 'success');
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
    if (typeof appointmentsAPI.getUpcomingAppointments === 'function') {
      appointmentsAPI.getUpcomingAppointments().then(setUpcomingAppointments).catch(() => {});
    }
  }, []);

  // Detect pet-level appointment conflicts
  useEffect(() => {
    const { petId, date, time } = formData;
    if (!petId || !date || !time) {
      setPetConflict(null);
      return;
    }
    const selectedStart = new Date(`${date}T${time}:00`);
    const selectedEnd = new Date(selectedStart.getTime() + 30 * 60 * 1000);
    const conflict = upcomingAppointments.find((entry) => {
      if (entry.appointment.petId !== petId) return false;
      const apptStart = new Date(entry.appointment.scheduledAt);
      const apptEnd = new Date(apptStart.getTime() + (entry.appointment.duration ?? 30) * 60 * 1000);
      return selectedStart < apptEnd && selectedEnd > apptStart;
    });
    setPetConflicts(conflicts);
  }, [formData.petIds, formData.date, formData.time, upcomingAppointments]);

  const handleDateChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setFormData((prev) => ({ ...prev, date: value }));
    if (errors.date) {
      const futureError = value ? validateNotFuture(value, 'Appointment date') : 'Please pick a date';
      setErrors((prev) => {
        if (!futureError) {
          const { date: _removed, ...rest } = prev;
          return rest;
        }
        return { ...prev, date: futureError };
      });
    }
  };

  const handleNotesChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const nextValue = e.target.value.slice(0, NOTES_MAX_LENGTH);
    setFormData((prev) => ({ ...prev, notes: nextValue }));
    if (errors.notes) {
      setErrors((prev) => {
        const { notes: _removed, ...rest } = prev;
        return rest;
      });
    }
  };

  const handleSelectAlternateSlot = (slot: string) => {
    setFormData((prev) => ({ ...prev, time: slot }));
    setConflictSlots([]);
    setSubmitError(null);
  };

  return (
    <Dialog
      isOpen
      onClose={onClose}
      titleId="booking-modal-title"
      className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-xl bg-white p-6 shadow-xl"
    >
      <div className="w-full max-w-lg rounded-xl bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <h2 id="booking-modal-title" className="text-lg font-semibold text-gray-900">
            Book Appointment{initialClinicName ? ` — ${initialClinicName}` : ''}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-gray-500 hover:bg-gray-100"
            aria-label="Close booking modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      )}

      {initialClinicName && (
        <p className="mb-4 text-sm text-gray-600">Clinic: {initialClinicName}</p>
      )}

      {conflictSlots.length > 0 ? (
        <div
          role="alert"
          className="mb-4 rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"
        >
          <p className="font-semibold mb-2">
            The selected appointment time is no longer available.
          </p>
          <p className="text-xs text-amber-800 mb-3">Choose an alternate available time slot:</p>
          <div className="flex flex-wrap gap-2">
            {conflictSlots.map((slot) => (
              <button
                key={slot}
                type="button"
                onClick={() => handleSelectAlternateSlot(slot)}
                className="rounded-lg border border-amber-400 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
              >
                {slot}
              </button>
            ))}
          </div>
        </div>
      ) : (
        submitError != null && <ApiErrorAlert error={submitError} />
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <TouchSelect
          id="booking-pet"
          label="Select pet"
          placeholder="Choose a pet"
          value={formData.petId}
          onChange={(e) => setFormData((prev) => ({ ...prev, petId: e.target.value }))}
          options={PET_OPTIONS}
          error={errors.petId}
        />

        {!initialClinicId && (
          <TouchSelect
            id="booking-vet"
            label="Veterinarian"
            placeholder="Choose a veterinarian"
            value={formData.vetId}
            onChange={(e) => setFormData((prev) => ({ ...prev, vetId: e.target.value }))}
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
          options={APPOINTMENT_TYPES}
        />

        <div role="radiogroup" aria-label="Visit type" className="mb-4 flex gap-2">
          {(['in-clinic', 'video'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              role="radio"
              aria-checked={visitMode === mode}
              onClick={() => setVisitMode(mode)}
              className={`flex-1 rounded-lg border px-3 py-2 text-sm font-medium ${
                visitMode === mode ? 'border-blue-600 bg-blue-50 text-blue-700' : 'border-gray-200 text-gray-600'
              }`}
            >
              {mode === 'in-clinic' ? 'In-clinic visit' : 'Video consultation'}
            </button>
          ))}
        </div>

        {visitMode === 'video' ? (
          <TelemedicineBooking />
        ) : (
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="booking-pet" className="mb-1 block text-sm font-medium text-gray-700">
              Pet
            </label>
            <TouchSelect
              id="booking-pet"
              value={formData.petIds[0] ?? ''}
              onChange={(value) => setFormData((prev) => ({ ...prev, petIds: value ? [value] : [] }))}
              options={PET_OPTIONS}
              aria-invalid={Boolean(errors.petIds)}
            />
            {errors.petIds && <p className="mt-1 text-sm text-red-600">{errors.petIds}</p>}
          </div>

        <TouchSelect
          id="booking-time"
          label="Time"
          value={formData.time}
          onChange={(e) => setFormData((prev) => ({ ...prev, time: e.target.value }))}
          options={dynamicTimeOptions}
        />

        <div>
          <TouchTextarea
            id="booking-notes"
            label="Notes for the vet (optional)"
            value={formData.notes}
            onChange={handleNotesChange}
            maxLength={NOTES_MAX_LENGTH}
            rows={3}
            placeholder="e.g. symptoms to mention, questions for the vet"
            error={errors.notes}
          />
          <div id="booking-notes-help" className="mt-1 flex justify-between text-xs text-gray-600">
            <span>Private notes visible to you and your vet.</span>
            <span aria-live="polite">
              {formData.notes.length}/{NOTES_MAX_LENGTH}
            </span>
          </div>
        </div>

        {petConflict && !overrideConflict && (
          <div className="rounded-lg border border-yellow-200 bg-yellow-50 p-3 text-sm text-yellow-900">
            <p>
              This pet already has an appointment around this time. Do you want to book anyway?
            </p>
            <button
              type="button"
              onClick={() => setOverrideConflict(true)}
              className="mt-2 rounded bg-yellow-700 px-3 py-1 text-white hover:bg-yellow-800"
            >
              Book anyway
            </button>
          </div>
        )}

        <fieldset className="rounded-lg border border-gray-200 p-3">
          <legend className="text-sm font-medium text-gray-900">SMS Reminders</legend>
          <div className="mt-2 flex items-start gap-2">
            <input
              id="sms-opt-in"
              type="checkbox"
              checked={smsOptIn}
              onChange={(e) => setSmsOptIn(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
            />
            <label htmlFor="sms-opt-in" className="text-sm text-gray-700">
              Send me SMS reminders about this appointment
            </label>
          </div>

          {petConflicts.length > 0 && !overrideConflict && (
            <div className="rounded-lg border border-yellow-200 bg-yellow-50 p-3 text-sm text-yellow-800">
              <p>
                This pet already has an appointment around this time. Do you want to book anyway?
              </p>
              <button
                type="button"
                onClick={() => setOverrideConflict(true)}
                className="mt-2 rounded bg-yellow-600 px-3 py-1 text-white hover:bg-yellow-700"
              >
                Book anyway
              </button>
            </div>
          )}

          {allergyConflicts.length > 0 && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"
            >
              <p className="font-medium">Possible allergy conflict</p>
              <ul className="mt-1 list-disc space-y-1 pl-5">
                {allergyConflicts.map((conflict: AllergyConflict) => (
                  <li key={`${conflict.petId}-${conflict.allergen}-${conflict.treatment}`}>
                    {conflict.treatment} may contain {conflict.allergen}, a known allergen for{' '}
                    {PET_OPTIONS.find((pet) => pet.value === conflict.petId)?.label ?? 'this pet'}.
                  </li>
                ))}
              </ul>
              {allergyAcknowledged ? (
                <p className="mt-2 text-xs text-red-700">Acknowledged. You can proceed with booking.</p>
              ) : (
                <button
                  type="button"
                  onClick={() => setAllergyAcknowledged(true)}
                  className="mt-2 rounded bg-red-600 px-3 py-1 text-white hover:bg-red-700"
                >
                  I understand, proceed anyway
                </button>
              )}
            </div>
          )}

          <fieldset className="rounded-lg border border-gray-200 p-3">
            <legend className="text-sm font-medium text-gray-900">SMS Reminders</legend>
            <div className="mt-2 flex items-start gap-2">
              <input
                id="sms-phone-number"
                type="tel"
                autoComplete="tel"
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                aria-invalid={Boolean(errors.phoneNumber)}
                aria-describedby={errors.phoneNumber ? 'sms-phone-number-error' : undefined}
                placeholder="+1 555 123 4567"
                className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              {errors.phoneNumber && (
                <p id="sms-phone-number-error" role="alert" className="mt-1 text-xs text-red-600">
                  {errors.phoneNumber}
                </p>
              )}
            </div>
            {smsOptIn && (
              <div className="mt-3">
                <label htmlFor="sms-phone-number" className="block text-sm font-medium text-gray-700">
                  Phone number
                </label>
                <input
                  id="sms-phone-number"
                  type="tel"
                  autoComplete="tel"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  aria-invalid={Boolean(errors.phoneNumber)}
                  aria-describedby={errors.phoneNumber ? 'sms-phone-number-error' : undefined}
                  placeholder="+1 555 123 4567"
                  className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
                {errors.phoneNumber && (
                  <p id="sms-phone-number-error" role="alert" className="mt-1 text-xs text-red-600">
                    {errors.phoneNumber}
                  </p>
                )}
              </div>
            )}
          </fieldset>

          <div className="flex justify-end gap-2 pt-2">
            <TouchButton type="button" variant="secondary" onClick={onClose}>
              Cancel
            </TouchButton>
            <TouchButton
              type="submit"
              disabled={isSubmitting || isCheckingAvailability}
            >
              {isSubmitting ? 'Booking…' : 'Book Appointment'}
            </TouchButton>
          </div>
        </form>
        )}
      </div>
    </div>
  );
}
