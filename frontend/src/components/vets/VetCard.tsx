import React from 'react';

export interface Vet {
  id: string;
  name: string;
  specialty: string;
  languages: string[];
  acceptsNewPatients: boolean;
  distanceKm?: number;
  rating?: number;
  nextAvailableSlot?: string | null;
  clinicName?: string;
  photoUrl?: string;
}

export interface VetCardProps {
  vet: Vet;
  onSelect?: (vet: Vet) => void;
}

function formatNextAvailable(slot?: string | null): string {
  if (!slot) {
    return 'No availability this week';
  }
  const date = new Date(slot);
  if (Number.isNaN(date.getTime())) {
    return slot;
  }
  return date.toLocaleString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export default function VetCard({ vet, onSelect }: VetCardProps) {
  const {
    name,
    specialty,
    languages,
    acceptsNewPatients,
    distanceKm,
    rating,
    nextAvailableSlot,
    clinicName,
    photoUrl,
  } = vet;

  return (
    <article
      className="vet-card"
      onClick={onSelect ? () => onSelect(vet) : undefined}
      role={onSelect ? 'button' : undefined}
      tabIndex={onSelect ? 0 : undefined}
      onKeyDown={
        onSelect
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onSelect(vet);
              }
            }
          : undefined
      }
    >
      <header className="vet-card__header">
        {photoUrl ? (
          <img className="vet-card__photo" src={photoUrl} alt={name} />
        ) : (
          <div className="vet-card__photo vet-card__photo--placeholder" aria-hidden="true">
            {name.charAt(0).toUpperCase()}
          </div>
        )}
        <div className="vet-card__identity">
          <h3 className="vet-card__name">{name}</h3>
          <p className="vet-card__specialty">{specialty}</p>
          {clinicName ? <p className="vet-card__clinic">{clinicName}</p> : null}
        </div>
      </header>

      <dl className="vet-card__details">
        {languages && languages.length > 0 ? (
          <div className="vet-card__detail">
            <dt>Languages</dt>
            <dd>{languages.join(', ')}</dd>
          </div>
        ) : null}
        {typeof distanceKm === 'number' ? (
          <div className="vet-card__detail">
            <dt>Distance</dt>
            <dd>{distanceKm.toFixed(1)} km</dd>
          </div>
        ) : null}
        {typeof rating === 'number' ? (
          <div className="vet-card__detail">
            <dt>Rating</dt>
            <dd>{rating.toFixed(1)} / 5</dd>
          </div>
        ) : null}
        <div className="vet-card__detail">
          <dt>New patients</dt>
          <dd>{acceptsNewPatients ? 'Accepting' : 'Not accepting'}</dd>
        </div>
      </dl>

      <footer className="vet-card__footer">
        <span className="vet-card__availability">
          {nextAvailableSlot
            ? `Next available: ${formatNextAvailable(nextAvailableSlot)}`
            : formatNextAvailable(nextAvailableSlot)}
        </span>
      </footer>
    </article>
  );
}
