import { Columns2, ImageIcon } from 'lucide-react';
import React, { useEffect, useState } from 'react';

import { qrcodeAPI, type PublicGalleryPhoto } from '@/lib/api/qrcodeAPI';

import { PhotoComparison } from './PhotoComparison';
import { formatPhotoDate, healthCategoryLabel } from './photoMeta';

interface Props {
  qrCodeId: string;
}

/**
 * Read-only pet photo gallery on the public QR scan view (#1644), so a finder
 * can show a vet the pet's photos and compare two of them side by side.
 * Renders nothing when the pet has no photos or the gallery cannot load.
 */
export default function PublicPhotoGallery({ qrCodeId }: Props) {
  const [photos, setPhotos] = useState<PublicGalleryPhoto[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [comparing, setComparing] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const gallery = await qrcodeAPI.getGallery(qrCodeId);
        if (active) setPhotos(gallery);
      } catch {
        if (active) setPhotos([]);
      }
    })();
    return () => {
      active = false;
    };
  }, [qrCodeId]);

  if (photos.length === 0) return null;

  const toggle = (id: string) =>
    setSelected((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id].slice(-2)));
  const chosen = selected
    .map((id) => photos.find((p) => p.id === id))
    .filter(Boolean) as PublicGalleryPhoto[];

  return (
    <section className="bg-white rounded-3xl p-6 shadow-xl border-2 border-gray-100" aria-labelledby="pet-gallery-heading">
      <h2
        id="pet-gallery-heading"
        className="text-gray-900 font-black flex items-center gap-2 mb-1 uppercase text-sm tracking-widest opacity-60"
      >
        <ImageIcon size={18} /> Photo Gallery
      </h2>
      <p className="text-xs text-gray-500 mb-4">
        Share these with a vet. Select two photos to compare them side by side.
      </p>
      <ul className="grid grid-cols-3 gap-2">
        {photos.map((photo) => {
          const isSelected = selected.includes(photo.id);
          const label = photo.caption || formatPhotoDate(photo.takenAt) || 'pet photo';
          return (
            <li key={photo.id}>
              <button
                type="button"
                onClick={() => toggle(photo.id)}
                aria-pressed={isSelected}
                aria-label={`${isSelected ? 'Deselect' : 'Select'} ${label} for comparison`}
                className={`block w-full overflow-hidden rounded-xl border-2 ${isSelected ? 'border-blue-600' : 'border-transparent'}`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photo.thumbnailUrl || photo.photoUrl} alt={label} className="aspect-square w-full object-cover" loading="lazy" />
              </button>
              <p className="mt-1 text-[11px] leading-tight text-gray-600">
                {[formatPhotoDate(photo.takenAt), healthCategoryLabel(photo.healthCategory)].filter(Boolean).join(' · ')}
              </p>
              {photo.caption && <p className="text-[11px] leading-tight text-gray-800 line-clamp-2">{photo.caption}</p>}
            </li>
          );
        })}
      </ul>
      {photos.length >= 2 && (
        <button
          type="button"
          disabled={chosen.length !== 2}
          onClick={() => setComparing(true)}
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-full bg-gray-900 py-3 font-bold text-white disabled:opacity-40"
        >
          <Columns2 size={18} aria-hidden="true" /> Compare selected ({chosen.length}/2)
        </button>
      )}
      {comparing && chosen.length === 2 && (
        <PhotoComparison photos={[chosen[0], chosen[1]]} onClose={() => setComparing(false)} />
      )}
    </section>
  );
}
