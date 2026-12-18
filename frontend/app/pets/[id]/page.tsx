'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams } from 'next/navigation';
import { useEmergencyProfile } from '@/hooks/useEmergencyProfile';
import { EmergencyProfileForm } from '@/components/emergency/EmergencyProfileForm';
import {
  closeLostPetReport,
  createLostPetReport,
  getLostPetReport,
  type LostPetReport,
} from '@/lib/api/emergencyProfile';

interface PetProfile {
  id: string;
  name: string;
  species?: string;
  breed?: string;
  color?: string;
  photoUrl?: string;
}

interface PetProfilePageProps {
  pet?: PetProfile;
}

function PublicDetailsPreview({ report }: { report: LostPetReport }) {
  return (
    <section aria-labelledby="lost-pet-public-details" className="lost-pet-preview">
      <h3 id="lost-pet-public-details">Public details shown on the scan page</h3>
      <dl>
        <dt>Pet name</dt>
        <dd>{report.petName || 'Not provided'}</dd>
        <dt>Species</dt>
        <dd>{report.species || 'Not provided'}</dd>
        <dt>Breed</dt>
        <dd>{report.breed || 'Not provided'}</dd>
        <dt>Color / markings</dt>
        <dd>{report.color || 'Not provided'}</dd>
        <dt>Last seen</dt>
        <dd>{report.lastSeenLocation || 'Not provided'}</dd>
        <dt>Contact</dt>
        <dd>{report.contactInfo || 'Not provided'}</dd>
        <dt>Notes</dt>
        <dd>{report.notes || 'Not provided'}</dd>
      </dl>
      <p className="lost-pet-preview__privacy">
        Only the details above are shared publicly while the alert is active. Your
        emergency medical profile stays private.
      </p>
    </section>
  );
}

export default function PetProfilePage({ pet }: PetProfilePageProps) {
  const params = useParams<{ id: string }>();
  const petId = pet?.id ?? params?.id;
  const { profile, loading: profileLoading, error: profileError } = useEmergencyProfile(petId);

  const [report, setReport] = useState<LostPetReport | null>(null);
  const [loadingReport, setLoadingReport] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [shareStatus, setShareStatus] = useState<string | null>(null);
  const [form, setForm] = useState({
    lastSeenLocation: '',
    lastSeenLat: '',
    lastSeenLng: '',
    lastSeenAt: '',
    distinguishingFeatures: '',
    contactInfo: '',
    notes: '',
    alertRadiusKm: '5',
  });

  const loadReport = useCallback(async () => {
    if (!petId) return;
    setLoadingReport(true);
    setError(null);
    try {
      const existing = await getLostPetReport(petId);
      setReport(existing);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load lost-pet report.');
    } finally {
      setLoadingReport(false);
    }
  }, [petId]);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  const publicDetails = useMemo<LostPetReport | null>(() => {
    if (!report) return null;
    return {
      ...report,
      petName: report.petName || pet?.name || '',
      species: report.species || pet?.species || '',
      breed: report.breed || pet?.breed || '',
      color: report.color || pet?.color || '',
    };
  }, [report, pet]);

  const shareTitle = pet?.name ? `${pet.name}'s profile` : 'Pet profile';
  const shareDescription = useMemo(() => {
    const parts = [pet?.species, pet?.breed, pet?.color].filter(Boolean);
    if (parts.length > 0) {
      return `${shareTitle} — ${parts.join(', ')}`;
    }
    return `View ${shareTitle} and emergency details.`;
  }, [pet, shareTitle]);
  const shareImage = pet?.photoUrl;

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const setMeta = (attr: 'name' | 'property', key: string, content: string) => {
      let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
      if (!el) {
        el = document.createElement('meta');
        el.setAttribute(attr, key);
        document.head.appendChild(el);
      }
      el.setAttribute('content', content);
    };
    setMeta('property', 'og:title', shareTitle);
    setMeta('property', 'og:description', shareDescription);
    if (shareImage) setMeta('property', 'og:image', shareImage);
    setMeta('name', 'twitter:card', shareImage ? 'summary_large_image' : 'summary');
    setMeta('name', 'twitter:title', shareTitle);
    setMeta('name', 'twitter:description', shareDescription);
    if (shareImage) setMeta('name', 'twitter:image', shareImage);
  }, [shareTitle, shareDescription, shareImage]);

  const handleShare = useCallback(async () => {
    if (typeof window === 'undefined') return;
    const url = window.location.href;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
      } else {
        const input = document.createElement('input');
        input.value = url;
        document.body.appendChild(input);
        input.select();
        document.execCommand('copy');
        document.body.removeChild(input);
      }
      setShareStatus('Profile link copied to clipboard.');
    } catch {
      setShareStatus('Unable to copy link. Please copy it from the address bar.');
    }
  }, []);

  const handleMarkMissing = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!petId) return;
    setSubmitting(true);
    setError(null);
    setStatusMessage(null);
    try {
      const lat = form.lastSeenLat.trim() ? Number(form.lastSeenLat) : undefined;
      const lng = form.lastSeenLng.trim() ? Number(form.lastSeenLng) : undefined;
      const radiusKm = form.alertRadiusKm.trim() ? Number(form.alertRadiusKm) : undefined;
      const created = await createLostPetReport(petId, {
        lastSeenLocation: form.lastSeenLocation.trim(),
        lastSeenLat: Number.isFinite(lat) ? lat : undefined,
        lastSeenLng: Number.isFinite(lng) ? lng : undefined,
        lastSeenAt: form.lastSeenAt || undefined,
        distinguishingFeatures: form.distinguishingFeatures.trim() || undefined,
        contactInfo: form.contactInfo.trim(),
        notes: form.notes.trim(),
        alertRadiusKm: Number.isFinite(radiusKm) ? radiusKm : undefined,
      });
      setReport(created);
      setShowForm(false);
      setStatusMessage(
        'Lost-pet alert is now active. Community members within the alert radius have been notified.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create lost-pet alert.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCloseAlert = async () => {
    if (!petId) return;
    setSubmitting(true);
    setError(null);
    setStatusMessage(null);
    try {
      await closeLostPetReport(petId);
      setReport(null);
      setStatusMessage('Lost-pet alert closed. Subscribers have been notified that the pet was found.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to close lost-pet alert.');
    } finally {
      setSubmitting(false);
    }
  };

  if (!petId) {
    return (
      <main className="pet-profile">
        <p role="alert">No pet selected.</p>
      </main>
    );
  }

  return (
    <main className="pet-profile">
      <h1>{pet?.name ? `${pet.name}'s profile` : 'Pet profile'}</h1>

      <div className="pet-profile__share">
        <button type="button" onClick={handleShare}>
          Share profile
        </button>
        {shareStatus ? (
          <p role="status" className="pet-profile__share-status">
            {shareStatus}
          </p>
        ) : null}
      </div>

      {profileError ? (
        <p role="alert" className="pet-profile__error">
          {profileError}
        </p>
      ) : null}

      <section aria-labelledby="lost-pet-heading" className="lost-pet">
        <h2 id="lost-pet-heading">Lost-pet report</h2>

        {statusMessage ? (
          <p role="status" className="lost-pet__status">
            {statusMessage}
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="lost-pet__error">
            {error}
          </p>
        ) : null}

        {loadingReport ? (
          <p aria-live="polite">Loading lost-pet status…</p>
        ) : report ? (
          <div className="lost-pet__active">
            <p role="status">
              This pet is marked missing. The alert is visible on the emergency scan
              page and on the clinics map.
            </p>
            {publicDetails ? <PublicDetailsPreview report={publicDetails} /> : null}
            <button
              type="button"
              onClick={handleCloseAlert}
              disabled={submitting}
              aria-busy={submitting}
            >
              {submitting ? 'Closing alert…' : 'Mark as Found'}
            </button>
          </div>
        ) : showForm ? (
          <form onSubmit={handleMarkMissing} aria-labelledby="lost-pet-heading">
            <p>
              These details will be shown publicly on the emergency scan page while
              the alert is active. Your emergency medical profile stays private.
            </p>
            <label htmlFor="lastSeenLocation">Last seen location (map pin)</label>
            <input
              id="lastSeenLocation"
              name="lastSeenLocation"
              value={form.lastSeenLocation}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, lastSeenLocation: e.target.value }))
              }
              placeholder="e.g. 123 Main St, Springfield"
              required
            />
            <div className="lost-pet__coords">
              <label htmlFor="lastSeenLat">Latitude</label>
              <input
                id="lastSeenLat"
                name="lastSeenLat"
                type="number"
                step="any"
                value={form.lastSeenLat}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, lastSeenLat: e.target.value }))
                }
                placeholder="e.g. 39.7817"
              />
              <label htmlFor="lastSeenLng">Longitude</label>
              <input
                id="lastSeenLng"
                name="lastSeenLng"
                type="number"
                step="any"
                value={form.lastSeenLng}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, lastSeenLng: e.target.value }))
                }
                placeholder="e.g. -89.6501"
              />
            </div>
            <label htmlFor="lastSeenAt">Date and time last seen</label>
            <input
              id="lastSeenAt"
              name="lastSeenAt"
              type="datetime-local"
              value={form.lastSeenAt}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, lastSeenAt: e.target.value }))
              }
              required
            />
            <label htmlFor="distinguishingFeatures">Distinguishing features</label>
            <textarea
              id="distinguishingFeatures"
              name="distinguishingFeatures"
              value={form.distinguishingFeatures}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, distinguishingFeatures: e.target.value }))
              }
              placeholder="e.g. red collar, white patch on left ear"
            />
            <label htmlFor="contactInfo">Contact info for finders</label>
            <input
              id="contactInfo"
              name="contactInfo"
              value={form.contactInfo}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, contactInfo: e.target.value }))
              }
              required
            />
            <label htmlFor="alertRadiusKm">Community alert radius (km)</label>
            <input
              id="alertRadiusKm"
              name="alertRadiusKm"
              type="number"
              min="1"
              step="1"
              value={form.alertRadiusKm}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, alertRadiusKm: e.target.value }))
              }
            />
            <label htmlFor="notes">Notes (optional)</label>
            <textarea
              id="notes"
              name="notes"
              value={form.notes}
              onChange={(e) => setForm((prev) => ({ ...prev, notes: e.target.value }))}
            />
            <div className="lost-pet__actions">
              <button type="submit" disabled={submitting} aria-busy={submitting}>
                {submitting ? 'Activating alert…' : 'Activate lost-pet alert'}
              </button>
              <button
                type="button"
                onClick={() => setShowForm(false)}
                disabled={submitting}
              >
                Cancel
              </button>
            </div>
          </form>
        ) : (
          <div className="lost-pet__idle">
            <p>This pet is not currently marked missing.</p>
            <button type="button" onClick={() => setShowForm(true)}>
              Report as Lost
            </button>
          </div>
        )}
      </section>

      <section aria-labelledby="emergency-profile-heading" className="pet-profile__emergency">
        <h2 id="emergency-profile-heading">Emergency

/* … truncated 240 chars — edit only what you need near the top … */
