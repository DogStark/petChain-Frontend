import { useEffect, useState, type FormEvent } from 'react';

import { medicalRecordsAPI } from '@/lib/api/medicalRecordsAPI';
import { vetsAPI, type VetSummary } from '@/lib/api/vetsAPI';

interface QuickVisitModalProps {
  pets: Array<{ id: string; name: string }>;
  onClose: () => void;
  onSaved: () => Promise<void>;
}

interface VisitForm {
  petId: string;
  visitDate: string;
  vetId: string;
  notes: string;
}

export default function QuickVisitModal({
  pets,
  onClose,
  onSaved,
}: QuickVisitModalProps) {
  const [vets, setVets] = useState<VetSummary[]>([]);
  const [vetLoadError, setVetLoadError] = useState<string | null>(null);
  const [form, setForm] = useState<VisitForm>({
    petId: pets[0]?.id ?? '',
    visitDate: new Date().toISOString().slice(0, 10),
    vetId: '',
    notes: '',
  });
  const [errors, setErrors] = useState<Partial<Record<keyof VisitForm, string>>>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    vetsAPI.getAll().then(
      (data) => {
        if (active) setVets(data);
      },
      () => {
        if (active) setVetLoadError('Veterinarians could not be loaded. You can still save the visit without selecting one.');
      },
    );

    return () => {
      active = false;
    };
  }, []);

  const updateField = (field: keyof VisitForm, value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const nextErrors: Partial<Record<keyof VisitForm, string>> = {};
    if (!form.petId) nextErrors.petId = 'Select a pet.';
    if (!form.visitDate) nextErrors.visitDate = 'Choose a visit date.';
    if (form.visitDate && form.visitDate > new Date().toISOString().slice(0, 10)) {
      nextErrors.visitDate = 'Visit date cannot be in the future.';
    }

    setErrors(nextErrors);
    setSubmitError(null);
    if (Object.keys(nextErrors).length > 0) return;

    setIsSubmitting(true);
    try {
      await medicalRecordsAPI.create({
        petId: form.petId,
        ...(form.vetId ? { vetId: form.vetId } : {}),
        recordType: 'checkup',
        visitDate: form.visitDate,
        diagnosis: 'Veterinary visit',
        treatment: 'Consultation',
        notes: form.notes.trim() || undefined,
      });
      await onSaved();
      onClose();
    } catch {
      setSubmitError('Unable to save the visit. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-gray-900/50 p-4" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="quick-visit-title"
        className="mx-auto my-4 max-h-[calc(100dvh-2rem)] w-full max-w-lg overflow-y-auto rounded-xl bg-white p-5 shadow-xl sm:my-10 sm:p-6"
      >
        <div className="mb-5 flex items-start justify-between gap-4">
          <div>
            <h2 id="quick-visit-title" className="text-xl font-semibold text-gray-900">Log a vet visit</h2>
            <p className="mt-1 text-sm text-gray-600">Add a visit without leaving your dashboard.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close visit form" className="rounded px-2 py-1 text-gray-600 hover:bg-gray-100 focus:outline-none focus:ring-2 focus:ring-blue-500">
            ×
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div>
            <label htmlFor="quick-visit-pet" className="mb-1 block text-sm font-medium text-gray-700">Pet</label>
            <select
              id="quick-visit-pet"
              value={form.petId}
              onChange={(event) => updateField('petId', event.target.value)}
              aria-invalid={Boolean(errors.petId)}
              aria-describedby={errors.petId ? 'quick-visit-pet-error' : undefined}
              className="w-full rounded-md border border-gray-300 p-2.5 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200"
            >
              <option value="">Select a pet</option>
              {pets.map((pet) => <option key={pet.id} value={pet.id}>{pet.name}</option>)}
            </select>
            {errors.petId && <p id="quick-visit-pet-error" role="alert" className="mt-1 text-sm text-red-700">{errors.petId}</p>}
          </div>

          <div>
            <label htmlFor="quick-visit-date" className="mb-1 block text-sm font-medium text-gray-700">Date</label>
            <input
              id="quick-visit-date"
              type="date"
              value={form.visitDate}
              onChange={(event) => updateField('visitDate', event.target.value)}
              aria-invalid={Boolean(errors.visitDate)}
              aria-describedby={errors.visitDate ? 'quick-visit-date-error' : undefined}
              className="w-full rounded-md border border-gray-300 p-2.5 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200"
            />
            {errors.visitDate && <p id="quick-visit-date-error" role="alert" className="mt-1 text-sm text-red-700">{errors.visitDate}</p>}
          </div>

          <div>
            <label htmlFor="quick-visit-vet" className="mb-1 block text-sm font-medium text-gray-700">Veterinarian</label>
            <select
              id="quick-visit-vet"
              value={form.vetId}
              onChange={(event) => updateField('vetId', event.target.value)}
              className="w-full rounded-md border border-gray-300 p-2.5 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200"
            >
              <option value="">Not listed / not specified</option>
              {vets.map((vet) => <option key={vet.id} value={vet.id}>{vet.vetName}</option>)}
            </select>
            {vetLoadError && <p role="status" className="mt-1 text-sm text-amber-800">{vetLoadError}</p>}
          </div>

          <div>
            <label htmlFor="quick-visit-notes" className="mb-1 block text-sm font-medium text-gray-700">Notes</label>
            <textarea
              id="quick-visit-notes"
              rows={3}
              value={form.notes}
              onChange={(event) => updateField('notes', event.target.value)}
              className="w-full resize-y rounded-md border border-gray-300 p-2.5 focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-200"
            />
          </div>

          {submitError && <p role="alert" className="text-sm text-red-700">{submitError}</p>}

          <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:justify-end">
            <button type="button" onClick={onClose} className="rounded-md border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 focus:outline-none focus:ring-2 focus:ring-blue-500">Cancel</button>
            <button type="submit" disabled={isSubmitting || pets.length === 0} className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2">
              {isSubmitting ? 'Saving…' : 'Save visit'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
