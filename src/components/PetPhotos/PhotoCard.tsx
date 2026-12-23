import React, { useState } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { ArrowDown, ArrowUp, Star, Trash2, GripVertical, Pencil } from 'lucide-react';
import {
  PHOTO_HEALTH_CATEGORIES,
  type PetPhoto,
  type PhotoHealthCategory,
  type PhotoMetadataUpdate,
} from '@/lib/api/petPhotosAPI';
import { formatPhotoDate, healthCategoryLabel } from './photoMeta';
import styles from './PetPhotos.module.css';

interface PhotoCardProps {
  photo: PetPhoto;
  /** 1-based position in the gallery. */
  position: number;
  total: number;
  onSetPrimary: (photoId: string) => void;
  onDelete: (photoId: string) => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onOpenLightbox?: () => void;
  /** Save date / caption / health category. Resolves true when saved. */
  onUpdateMetadata?: (photoId: string, metadata: PhotoMetadataUpdate) => Promise<boolean>;
  /** In compare mode clicking the photo selects it instead of opening it. */
  compareMode?: boolean;
  selectedForCompare?: boolean;
  onToggleCompare?: () => void;
}

export const PhotoCard: React.FC<PhotoCardProps> = ({
  photo,
  position,
  total,
  onSetPrimary,
  onDelete,
  onMoveUp,
  onMoveDown,
  onOpenLightbox,
  onUpdateMetadata,
  compareMode = false,
  selectedForCompare = false,
  onToggleCompare,
}) => {
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [draftDate, setDraftDate] = useState(photo.takenAt ?? '');
  const [draftCaption, setDraftCaption] = useState(photo.caption ?? '');
  const [draftCategory, setDraftCategory] = useState<PhotoHealthCategory | ''>(photo.healthCategory ?? '');
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: photo.id,
  });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const photoLabel = photo.originalFilename || 'photo';
  const isFirst = position <= 1;
  const isLast = position >= total;
  const dateLabel = formatPhotoDate(photo.takenAt);
  const categoryLabel = healthCategoryLabel(photo.healthCategory);

  const startEditing = () => {
    setDraftDate(photo.takenAt ?? '');
    setDraftCaption(photo.caption ?? '');
    setDraftCategory(photo.healthCategory ?? '');
    setEditing(true);
  };

  const saveDetails = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onUpdateMetadata) return;
    setSaving(true);
    const saved = await onUpdateMetadata(photo.id, {
      takenAt: draftDate || null,
      caption: draftCaption.trim() || null,
      healthCategory: draftCategory || null,
    });
    setSaving(false);
    if (saved) setEditing(false);
  };

  const handleImageClick = () => {
    if (compareMode) onToggleCompare?.();
    else onOpenLightbox?.();
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`${styles.photoCard} ${photo.isPrimary ? styles.photoCardPrimary : ''} ${isDragging ? styles.photoCardDragging : ''}`}
    >
      <div className={styles.cardImageWrapper}>
        <button
          type="button"
          onClick={handleImageClick}
          aria-pressed={compareMode ? selectedForCompare : undefined}
          aria-label={
            compareMode
              ? `${selectedForCompare ? 'Deselect' : 'Select'} ${photoLabel} for comparison`
              : `Open ${photoLabel}`
          }
          className="block h-full w-full"
          style={selectedForCompare ? { outline: '3px solid #2563eb', outlineOffset: '-3px' } : undefined}
        >
          <img
            src={photo.thumbnailUrl || photo.photoUrl}
            alt={photo.caption || photo.originalFilename || 'Pet photo'}
            className={styles.cardImage}
            loading="lazy"
          />
        </button>
        {photo.isPrimary && <span className={styles.primaryBadge}>Primary</span>}
        <div
          className={styles.dragHandle}
          aria-label={`Drag to reorder ${photoLabel}, position ${position} of ${total}`}
          {...attributes}
          {...listeners}
        >
          <GripVertical size={16} aria-hidden="true" />
        </div>
      </div>

      {(dateLabel || categoryLabel || photo.caption) && (
        <div className="px-2 pt-2 text-xs text-gray-600">
          <div className="flex flex-wrap items-center gap-1">
            {dateLabel && <span>{dateLabel}</span>}
            {categoryLabel && (
              <span className="rounded-full bg-blue-50 px-2 py-0.5 font-medium text-blue-700">{categoryLabel}</span>
            )}
          </div>
          {photo.caption && <p className="mt-1 line-clamp-2 text-gray-800">{photo.caption}</p>}
        </div>
      )}

      {editing && (
        <form onSubmit={saveDetails} className="space-y-2 px-2 pt-2 text-xs" aria-label={`Details for ${photoLabel}`}>
          <label className="block">
            <span className="text-gray-600">Date taken</span>
            <input
              type="date"
              value={draftDate}
              onChange={(e) => setDraftDate(e.target.value)}
              className="mt-0.5 w-full rounded border border-gray-300 px-2 py-1"
            />
          </label>
          <label className="block">
            <span className="text-gray-600">Caption</span>
            <input
              type="text"
              maxLength={280}
              value={draftCaption}
              onChange={(e) => setDraftCaption(e.target.value)}
              className="mt-0.5 w-full rounded border border-gray-300 px-2 py-1"
            />
          </label>
          <label className="block">
            <span className="text-gray-600">Health category</span>
            <select
              value={draftCategory}
              onChange={(e) => setDraftCategory(e.target.value as PhotoHealthCategory | '')}
              className="mt-0.5 w-full rounded border border-gray-300 px-2 py-1"
            >
              <option value="">None</option>
              {PHOTO_HEALTH_CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
          <div className="flex gap-2">
            <button type="submit" disabled={saving} className={styles.cardActionBtn}>
              {saving ? 'Saving…' : 'Save'}
            </button>
            <button type="button" onClick={() => setEditing(false)} className={styles.cardActionBtn}>
              Cancel
            </button>
          </div>
        </form>
      )}

      <div className={styles.cardActions}>
        <div className={styles.moveControls} role="group" aria-label="Reorder photo">
          <button
            type="button"
            className={styles.moveButton}
            onClick={onMoveUp}
            disabled={isFirst}
            aria-label={`Move ${photoLabel} up`}
            title="Move up"
          >
            <ArrowUp size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={styles.moveButton}
            onClick={onMoveDown}
            disabled={isLast}
            aria-label={`Move ${photoLabel} down`}
            title="Move down"
          >
            <ArrowDown size={14} aria-hidden="true" />
          </button>
        </div>
        {!photo.isPrimary && (
          <button
            type="button"
            className={styles.cardActionBtn}
            onClick={() => onSetPrimary(photo.id)}
            title="Set as primary photo"
          >
            <Star size={14} aria-hidden="true" />
            Primary
          </button>
        )}
        {onUpdateMetadata && !editing && (
          <button
            type="button"
            className={styles.cardActionBtn}
            onClick={startEditing}
            aria-label={`Edit details for ${photoLabel}`}
            title="Edit date, caption and health category"
          >
            <Pencil size={14} aria-hidden="true" />
            Details
          </button>
        )}
        <button
          type="button"
          className={`${styles.cardActionBtn} ${styles.cardActionBtnDanger}`}
          onClick={() => onDelete(photo.id)}
          title="Delete photo"
        >
          <Trash2 size={14} aria-hidden="true" />
          Delete
        </button>
      </div>
    </div>
  );
};
