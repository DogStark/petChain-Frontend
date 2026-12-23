import { X } from 'lucide-react';
import React, { useEffect } from 'react';

import type { PhotoHealthCategory } from '@/lib/api/petPhotosAPI';

import { daysBetween, formatPhotoDate, healthCategoryLabel } from './photoMeta';

export interface ComparablePhoto {
  id: string;
  photoUrl: string;
  takenAt?: string | null;
  caption?: string | null;
  healthCategory?: PhotoHealthCategory | null;
  createdAt: string;
  originalFilename?: string;
}

interface PhotoComparisonProps {
  photos: [ComparablePhoto, ComparablePhoto];
  onClose: () => void;
}

/** Sort key: the date the photo was taken, falling back to upload date. */
function photoDate(photo: ComparablePhoto): string {
  return (photo.takenAt ?? photo.createdAt).slice(0, 10);
}

/**
 * Side-by-side before/after view of two photos (#1644). The earlier photo is
 * always shown first, so "before" is on the left regardless of pick order.
 */
export const PhotoComparison: React.FC<PhotoComparisonProps> = ({ photos, onClose }) => {
  const [before, after] = [...photos].sort((a, b) => photoDate(a).localeCompare(photoDate(b)));
  const gap = daysBetween(photoDate(before), photoDate(after));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Compare photos side by side"
      className="fixed inset-0 z-50 flex flex-col bg-black/90 p-4 text-white"
    >
      <div className="mb-3 flex items-center justify-between">
        <p className="text-sm font-semibold">
          Before / after{gap !== null ? ` · ${gap} day${gap === 1 ? '' : 's'} apart` : ''}
        </p>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close comparison"
          className="rounded-full p-2 hover:bg-white/10"
        >
          <X size={24} aria-hidden="true" />
        </button>
      </div>
      <div className="grid flex-1 grid-cols-1 gap-4 overflow-auto sm:grid-cols-2">
        {[
          { label: 'Before', photo: before },
          { label: 'After', photo: after },
        ].map(({ label, photo }) => (
          <figure key={photo.id} className="flex min-h-0 flex-col items-center gap-2">
            <figcaption className="text-center text-sm">
              <span className="font-bold uppercase tracking-wide">{label}</span>
              {formatPhotoDate(photoDate(photo)) && <span> · {formatPhotoDate(photoDate(photo))}</span>}
              {healthCategoryLabel(photo.healthCategory) && (
                <span className="ml-2 rounded-full bg-white/20 px-2 py-0.5 text-xs">
                  {healthCategoryLabel(photo.healthCategory)}
                </span>
              )}
              {photo.caption && <span className="mt-1 block opacity-80">{photo.caption}</span>}
            </figcaption>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={photo.photoUrl}
              alt={`${label} photo${photo.caption ? `: ${photo.caption}` : ''}`}
              className="max-h-[75vh] w-full object-contain"
            />
          </figure>
        ))}
      </div>
    </div>
  );
};
