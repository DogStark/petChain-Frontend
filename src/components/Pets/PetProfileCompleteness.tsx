import Link from 'next/link';

export interface PetCompletenessData {
  photoCount: number;
  vaccinationCount: number;
  medicalRecordCount: number;
  microchipNumber: string | null;
  weight: number | null;
  color: string | null;
}

export type PetCompletenessFieldId =
  | 'photo'
  | 'vaccinations'
  | 'medicalHistory'
  | 'microchip'
  | 'weight'
  | 'color';

export interface PetCompletenessField {
  id: PetCompletenessFieldId;
  label: string;
  complete: boolean;
}

export interface PetCompletenessResult {
  percent: number;
  completedCount: number;
  totalCount: number;
  missing: PetCompletenessField[];
}

export interface PetProfileCompletenessProps extends PetCompletenessData {
  petName: string;
  onEdit: () => void;
}

/** In-page or route target for fields that live in their own section or page. */
const FIELD_LINKS: Partial<Record<PetCompletenessFieldId, { href: string; actionLabel: string }>> = {
  photo: { href: '#pet-photos', actionLabel: 'Add a photo' },
  vaccinations: { href: '#vaccinations', actionLabel: 'Add vaccinations' },
  medicalHistory: { href: '/medical-records', actionLabel: 'Add medical history' },
};

const EDIT_FIELD_LABELS: Partial<Record<PetCompletenessFieldId, string>> = {
  microchip: 'Add microchip number',
  weight: 'Add weight',
  color: 'Add color',
};

function hasText(value: string | null): boolean {
  return typeof value === 'string' && value.trim().length > 0;
}

export function getPetCompleteness(data: PetCompletenessData): PetCompletenessResult {
  const fields: PetCompletenessField[] = [
    { id: 'photo', label: 'Profile photo', complete: data.photoCount > 0 },
    { id: 'vaccinations', label: 'Vaccination records', complete: data.vaccinationCount > 0 },
    { id: 'medicalHistory', label: 'Medical history', complete: data.medicalRecordCount > 0 },
    { id: 'microchip', label: 'Microchip number', complete: hasText(data.microchipNumber) },
    { id: 'weight', label: 'Weight', complete: data.weight != null && data.weight > 0 },
    { id: 'color', label: 'Color', complete: hasText(data.color) },
  ];
  const completedCount = fields.filter((field) => field.complete).length;
  const totalCount = fields.length;

  return {
    percent: Math.round((completedCount / totalCount) * 100),
    completedCount,
    totalCount,
    missing: fields.filter((field) => !field.complete),
  };
}

export default function PetProfileCompleteness({
  petName,
  onEdit,
  ...data
}: PetProfileCompletenessProps) {
  const { percent, completedCount, totalCount, missing } = getPetCompleteness(data);

  return (
    <section
      className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm"
      aria-labelledby="pet-completeness-title"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="pet-completeness-title" className="text-lg font-semibold text-gray-900">
          Profile completeness for {petName}
        </h2>
        <p className="text-sm font-medium text-gray-700" role="status" aria-live="polite">
          {percent}% complete ({completedCount} of {totalCount})
        </p>
      </div>

      <progress
        className="mt-3 h-2 w-full overflow-hidden rounded-full [&::-webkit-progress-bar]:bg-gray-200 [&::-webkit-progress-value]:bg-blue-700 [&::-moz-progress-bar]:bg-blue-700"
        value={completedCount}
        max={totalCount}
        aria-labelledby="pet-completeness-title"
        aria-valuetext={`${percent}%`}
      />

      {missing.length === 0 ? (
        <p className="mt-4 text-sm font-medium text-green-800">Every item in the profile is complete.</p>
      ) : (
        <div className="mt-4">
          <h3 className="text-sm font-semibold text-gray-900">Still missing</h3>
          <ul className="mt-2 grid gap-2 sm:grid-cols-2">
            {missing.map((field) => {
              const link = FIELD_LINKS[field.id];
              return (
                <li
                  key={field.id}
                  className="flex items-center justify-between gap-2 rounded-lg bg-gray-50 p-3 text-sm"
                >
                  <span className="font-medium text-gray-800">{field.label}</span>
                  {link ? (
                    <Link className="font-semibold text-blue-700 underline" href={link.href}>
                      {link.actionLabel}
                    </Link>
                  ) : (
                    <button
                      type="button"
                      onClick={onEdit}
                      className="font-semibold text-blue-700 underline"
                    >
                      {EDIT_FIELD_LABELS[field.id] ?? 'Edit pet'}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}
