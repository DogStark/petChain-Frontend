import { PHOTO_HEALTH_CATEGORIES, type PhotoHealthCategory } from '@/lib/api/petPhotosAPI';

export function healthCategoryLabel(category?: PhotoHealthCategory | null): string | null {
  if (!category) return null;
  return PHOTO_HEALTH_CATEGORIES.find((c) => c.value === category)?.label ?? null;
}

/** Formats a YYYY-MM-DD date without shifting it across time zones. */
export function formatPhotoDate(date?: string | null): string | null {
  if (!date) return null;
  const [year, month, day] = date.slice(0, 10).split('-').map(Number);
  if (!year || !month || !day) return null;
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

/** Days between two YYYY-MM-DD dates, or null when either is missing. */
export function daysBetween(a?: string | null, b?: string | null): number | null {
  if (!a || !b) return null;
  const toUtc = (d: string) => {
    const [y, m, day] = d.slice(0, 10).split('-').map(Number);
    return Date.UTC(y, m - 1, day);
  };
  const diff = Math.round(Math.abs(toUtc(b) - toUtc(a)) / 86_400_000);
  return Number.isFinite(diff) ? diff : null;
}
