import React from 'react';
import { ShieldCheck, ShieldAlert, ShieldQuestion } from 'lucide-react';
import type { VaccinationRecord } from '@/lib/api/vaccinationsAPI';

export type VaccinationStatus = 'up-to-date' | 'due-soon' | 'overdue' | 'no-records';

export interface PetVaccinationStatus {
  status: VaccinationStatus;
  /** Soonest relevant next-due date (ISO string), if any vaccine has one. */
  nextDueDate: string | null;
}

/** Days before a due date at which a vaccine counts as "due soon". */
export const DUE_SOON_WINDOW_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Derives a pet's overall vaccination status from its vaccination records.
 * For each vaccine, only the most recent record is considered (it carries the
 * current nextDueDate). The pet is overdue if any vaccine is past due, due soon
 * if any falls within the due-soon window, otherwise up to date.
 */
export function getVaccinationStatus(
  records: VaccinationRecord[],
  now: Date = new Date()
): PetVaccinationStatus {
  const latestByVaccine = new Map<string, VaccinationRecord>();
  for (const record of records) {
    const current = latestByVaccine.get(record.vaccineName);
    if (!current || Date.parse(record.administeredDate) > Date.parse(current.administeredDate)) {
      latestByVaccine.set(record.vaccineName, record);
    }
  }

  const dueDates = [...latestByVaccine.values()]
    .map((record) => record.nextDueDate)
    .filter((date): date is string => Boolean(date) && !Number.isNaN(Date.parse(date as string)))
    .map((date) => Date.parse(date));

  if (dueDates.length === 0) {
    return { status: 'no-records', nextDueDate: null };
  }

  const soonest = Math.min(...dueDates);
  const nowMs = now.getTime();
  let status: VaccinationStatus = 'up-to-date';
  if (dueDates.some((due) => due < nowMs)) {
    status = 'overdue';
  } else if (dueDates.some((due) => due - nowMs <= DUE_SOON_WINDOW_DAYS * DAY_MS)) {
    status = 'due-soon';
  }

  return { status, nextDueDate: new Date(soonest).toISOString() };
}

const STATUS_CONFIG: Record<
  VaccinationStatus,
  { label: string; className: string; Icon: typeof ShieldCheck }
> = {
  'up-to-date': {
    label: 'Vaccinations up to date',
    className: 'bg-green-100 text-green-800',
    Icon: ShieldCheck,
  },
  'due-soon': {
    label: 'Vaccination due soon',
    className: 'bg-yellow-100 text-yellow-800',
    Icon: ShieldAlert,
  },
  overdue: {
    label: 'Vaccination overdue',
    className: 'bg-red-100 text-red-800',
    Icon: ShieldAlert,
  },
  'no-records': {
    label: 'No vaccination records',
    className: 'bg-gray-100 text-gray-700',
    Icon: ShieldQuestion,
  },
};

function formatDueDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

interface VaccinationStatusBadgeProps {
  petName: string;
  vaccination?: PetVaccinationStatus;
}

export default function VaccinationStatusBadge({
  petName,
  vaccination,
}: VaccinationStatusBadgeProps) {
  // Status not yet loaded: render nothing rather than a misleading badge.
  if (!vaccination) return null;

  const { label, className, Icon } = STATUS_CONFIG[vaccination.status];
  const tooltip =
    vaccination.nextDueDate && vaccination.status !== 'no-records'
      ? `${label}. Next due: ${formatDueDate(vaccination.nextDueDate)}`
      : label;

  return (
    <span
      className={`flex-shrink-0 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${className}`}
      title={tooltip}
      aria-label={`${petName}: ${tooltip}`}
      role="img"
    >
      <Icon size={12} aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}
