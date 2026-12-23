import axios from 'axios';
import { Copy, KeyRound, Plus, Trash2 } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';

import { petAPI } from '@/lib/api/petAPI';
import {
  buildSitterAccessUrl,
  sitterAccessAPI,
  type SitterAccessEvent,
  type SitterAccessLink,
  type SitterEmergencyContact,
  type SitterFeedingEntry,
  type SitterVetDetails,
} from '@/lib/api/sitterAccessAPI';

interface Props {
  petId: string;
  petName: string;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_DAYS = 90;

function toDateInput(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function apiMessage(err: unknown, fallback: string): string {
  if (axios.isAxiosError(err)) {
    const message = (err.response?.data as { message?: unknown } | undefined)?.message;
    if (typeof message === 'string') return message;
    if (Array.isArray(message) && typeof message[0] === 'string') return message[0];
  }
  return err instanceof Error && err.message ? err.message : fallback;
}

const emptyFeeding = (): SitterFeedingEntry => ({ time: '08:00', food: '', amount: '' });
const emptyContact = (): SitterEmergencyContact => ({ name: '', phone: '', relationship: '' });

/**
 * Owner panel for temporary sitter / caregiver access (#1641): create a
 * time-limited read-only link, see who has viewed it, and revoke it.
 */
export default function SitterAccessManager({ petId, petName }: Props) {
  const [links, setLinks] = useState<SitterAccessLink[]>([]);
  const [hidden, setHidden] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [newLinkUrl, setNewLinkUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [events, setEvents] = useState<Record<string, SitterAccessEvent[]>>({});

  const [sitterName, setSitterName] = useState('');
  const [expiresOn, setExpiresOn] = useState(toDateInput(new Date(Date.now() + 7 * DAY_MS)));
  const [careInstructions, setCareInstructions] = useState('');
  const [feeding, setFeeding] = useState<SitterFeedingEntry[]>([emptyFeeding()]);
  const [contacts, setContacts] = useState<SitterEmergencyContact[]>([emptyContact()]);
  const [vet, setVet] = useState<SitterVetDetails>({ clinicName: '', phone: '', address: '' });

  const loadLinks = useCallback(async () => {
    try {
      setLinks(await sitterAccessAPI.list(petId));
    } catch (err) {
      // Only the owner can manage sitter access; hide the panel for everyone else.
      if (axios.isAxiosError(err) && err.response?.status === 403) setHidden(true);
      else setError(apiMessage(err, 'Failed to load sitter access links'));
    }
  }, [petId]);

  useEffect(() => {
    loadLinks();
  }, [loadLinks]);

  /** Prefill contacts and vet from the pet's emergency info when the form opens. */
  const openForm = async () => {
    setShowForm(true);
    setNewLinkUrl(null);
    try {
      const info = await petAPI.getPetEmergencyInfo(petId);
      if (info?.contacts?.length) {
        setContacts(
          [...info.contacts]
            .sort((a, b) => a.priority - b.priority)
            .map((c) => ({ name: c.name, phone: c.phone, relationship: c.relationship })),
        );
      }
      if (info?.emergencyVet) {
        setVet({
          clinicName: info.emergencyVet.name,
          phone: info.emergencyVet.phone,
          address: info.emergencyVet.address,
          notes: info.emergencyVet.notes,
        });
      }
    } catch {
      // Prefill is a convenience; the owner can still fill the form by hand.
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const expiresAt = new Date(`${expiresOn}T23:59:59`);
    if (Number.isNaN(expiresAt.getTime()) || expiresAt.getTime() <= Date.now()) {
      setError('Choose an expiry date in the future.');
      return;
    }
    setSaving(true);
    try {
      const created = await sitterAccessAPI.create(petId, {
        expiresAt: expiresAt.toISOString(),
        sitterName: sitterName.trim() || undefined,
        careInstructions: careInstructions.trim() || undefined,
        feedingSchedule: feeding
          .filter((f) => f.food.trim())
          .map((f) => ({ ...f, food: f.food.trim(), amount: f.amount?.trim() || undefined })),
        emergencyContacts: contacts
          .filter((c) => c.name.trim() && c.phone.trim())
          .map((c) => ({ ...c, relationship: c.relationship?.trim() || undefined })),
        vetDetails:
          vet.clinicName.trim() && vet.phone.trim()
            ? { ...vet, address: vet.address?.trim() || undefined, notes: vet.notes?.trim() || undefined }
            : undefined,
      });
      setNewLinkUrl(buildSitterAccessUrl(created.token));
      setShowForm(false);
      await loadLinks();
    } catch (err) {
      setError(apiMessage(err, 'Failed to create sitter access link'));
    } finally {
      setSaving(false);
    }
  };

  const handleRevoke = async (linkId: string) => {
    setError(null);
    try {
      const updated = await sitterAccessAPI.revoke(petId, linkId);
      setLinks((prev) => prev.map((l) => (l.id === linkId ? { ...l, ...updated } : l)));
    } catch (err) {
      setError(apiMessage(err, 'Failed to revoke link'));
    }
  };

  const toggleEvents = async (linkId: string) => {
    if (events[linkId]) {
      setEvents((prev) => {
        const next = { ...prev };
        delete next[linkId];
        return next;
      });
      return;
    }
    try {
      const log = await sitterAccessAPI.listEvents(petId, linkId);
      setEvents((prev) => ({ ...prev, [linkId]: log }));
    } catch (err) {
      setError(apiMessage(err, 'Failed to load access log'));
    }
  };

  const copyLink = async () => {
    if (!newLinkUrl) return;
    try {
      await navigator.clipboard.writeText(newLinkUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked; the link is still shown for manual copy.
    }
  };

  if (hidden) return null;

  const maxDate = toDateInput(new Date(Date.now() + MAX_DAYS * DAY_MS));
  const minDate = toDateInput(new Date());

  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-lg font-semibold">
          <KeyRound size={18} aria-hidden="true" /> Sitter access
        </h2>
        {!showForm && (
          <button type="button" onClick={openForm} className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-sm font-medium text-white">
            <Plus size={14} aria-hidden="true" /> New sitter link
          </button>
        )}
      </div>
      <p className="mb-3 text-sm text-gray-600">
        Give a sitter read-only access to {petName}&apos;s care instructions, feeding schedule, emergency contacts
        and vet details. They do not need a PetChain account. Links expire on the date you choose and can be revoked
        at any time.
      </p>

      {error && (
        <p role="alert" className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      )}

      {newLinkUrl && (
        <div role="status" className="mb-3 rounded-lg border border-green-200 bg-green-50 p-3 text-sm">
          <p className="font-medium text-green-800">Link created. Copy it now: it will not be shown again.</p>
          <div className="mt-2 flex items-center gap-2">
            <code className="flex-1 break-all rounded bg-white px-2 py-1 text-xs">{newLinkUrl}</code>
            <button type="button" onClick={copyLink} aria-label="Copy sitter link" className="rounded p-1.5 hover:bg-green-100">
              <Copy size={16} aria-hidden="true" />
            </button>
          </div>
          {copied && <p className="mt-1 text-xs text-green-700">Copied</p>}
        </div>
      )}

      {showForm && (
        <form onSubmit={handleCreate} aria-label="New sitter access link" className="mb-4 space-y-3 rounded-lg border border-gray-200 p-4 text-sm">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="font-medium">Sitter name (optional)</span>
              <input value={sitterName} onChange={(e) => setSitterName(e.target.value)} maxLength={120} className="mt-1 w-full rounded border px-2 py-1" />
            </label>
            <label className="block">
              <span className="font-medium">Access expires on</span>
              <input
                type="date"
                required
                min={minDate}
                max={maxDate}
                value={expiresOn}
                onChange={(e) => setExpiresOn(e.target.value)}
                className="mt-1 w-full rounded border px-2 py-1"
              />
            </label>
          </div>

          <label className="block">
            <span className="font-medium">Care instructions</span>
            <textarea
              value={careInstructions}
              onChange={(e) => setCareInstructions(e.target.value)}
              maxLength={5000}
              rows={3}
              className="mt-1 w-full rounded border px-2 py-1"
            />
          </label>

          <fieldset>
            <legend className="font-medium">Feeding schedule</legend>
            {feeding.map((entry, i) => (
              <div key={i} className="mt-1 flex flex-wrap gap-2">
                <input
                  type="time"
                  aria-label={`Feeding ${i + 1} time`}
                  value={entry.time}
                  onChange={(e) => setFeeding((rows) => rows.map((r, j) => (j === i ? { ...r, time: e.target.value } : r)))}
                  className="rounded border px-2 py-1"
                />
                <input
                  aria-label={`Feeding ${i + 1} food`}
                  placeholder="Food"
                  value={entry.food}
                  onChange={(e) => setFeeding((rows) => rows.map((r, j) => (j === i ? { ...r, food: e.target.value } : r)))}
                  className="flex-1 rounded border px-2 py-1"
                />
                <input
                  aria-label={`Feeding ${i + 1} amount`}
                  placeholder="Amount"
                  value={entry.amount ?? ''}
                  onChange={(e) => setFeeding((rows) => rows.map((r, j) => (j === i ? { ...r, amount: e.target.value } : r)))}
                  className="w-28 rounded border px-2 py-1"
                />
              </div>
            ))}
            <button type="button" onClick={() => setFeeding((rows) => [...rows, emptyFeeding()])} className="mt-1 text-xs text-blue-600">
              + Add feeding time
            </button>
          </fieldset>

          <fieldset>
            <legend className="font-medium">Emergency contacts</legend>
            {contacts.map((contact, i) => (
              <div key={i} className="mt-1 flex flex-wrap gap-2">
                <input
                  aria-label={`Contact ${i + 1} name`}
                  placeholder="Name"
                  value={contact.name}
                  onChange={(e) => setContacts((rows) => rows.map((r, j) => (j === i ? { ...r, name: e.target.value } : r)))}
                  className="flex-1 rounded border px-2 py-1"
                />
                <input
                  aria-label={`Contact ${i + 1} phone`}
                  placeholder="Phone"
                  type="tel"
                  value={contact.phone}
                  onChange={(e) => setContacts((rows) => rows.map((r, j) => (j === i ? { ...r, phone: e.target.value } : r)))}
                  className="w-40 rounded border px-2 py-1"
                />
              </div>
            ))}
            <button type="button" onClick={() => setContacts((rows) => [...rows, emptyContact()])} className="mt-1 text-xs text-blue-600">
              + Add contact
            </button>
          </fieldset>

          <fieldset className="grid gap-2 sm:grid-cols-3">
            <legend className="font-medium">Vet details</legend>
            <input aria-label="Vet clinic" placeholder="Clinic" value={vet.clinicName} onChange={(e) => setVet({ ...vet, clinicName: e.target.value })} className="rounded border px-2 py-1" />
            <input aria-label="Vet phone" placeholder="Phone" type="tel" value={vet.phone} onChange={(e) => setVet({ ...vet, phone: e.target.value })} className="rounded border px-2 py-1" />
            <input aria-label="Vet address" placeholder="Address" value={vet.address ?? ''} onChange={(e) => setVet({ ...vet, address: e.target.value })} className="rounded border px-2 py-1" />
          </fieldset>

          <div className="flex gap-2">
            <button type="submit" disabled={saving} className="rounded-lg bg-blue-600 px-3 py-1.5 font-medium text-white disabled:opacity-60">
              {saving ? 'Creating…' : 'Create link'}
            </button>
            <button type="button" onClick={() => setShowForm(false)} className="rounded-lg border px-3 py-1.5">
              Cancel
            </button>
          </div>
        </form>
      )}

      {links.length === 0 ? (
        <p className="text-sm text-gray-500">No sitter links yet.</p>
      ) : (
        <ul className="divide-y rounded-lg border text-sm" aria-label="Sitter access links">
          {links.map((link) => (
            <li key={link.id} className="p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-medium">{link.sitterName || 'Sitter link'}</p>
                  <p className="text-xs text-gray-500">
                    {link.status === 'revoked'
                      ? 'Revoked'
                      : link.status === 'expired'
                        ? `Expired ${new Date(link.expiresAt).toLocaleDateString()}`
                        : `Active until ${new Date(link.expiresAt).toLocaleDateString()}`}
                    {' · '}
                    {link.viewCount} view{link.viewCount === 1 ? '' : 's'}
                  </p>
                </div>
                <div className="flex gap-2">
                  <button type="button" onClick={() => toggleEvents(link.id)} className="rounded border px-2 py-1 text-xs">
                    {events[link.id] ? 'Hide access log' : 'Access log'}
                  </button>
                  {link.status === 'active' && (
                    <button
                      type="button"
                      onClick={() => handleRevoke(link.id)}
                      aria-label={`Revoke ${link.sitterName || 'sitter'} link`}
                      className="inline-flex items-center gap-1 rounded border border-red-200 px-2 py-1 text-xs text-red-700"
                    >
                      <Trash2 size={12} aria-hidden="true" /> Revoke
                    </button>
                  )}
                </div>
              </div>
              {events[link.id] && (
                <ul className="mt-2 space-y-1 text-xs text-gray-600" aria-label="Access log">
                  {events[link.id].length === 0 ? (
                    <li>Not viewed yet.</li>
                  ) : (
                    events[link.id].map((event) => (
                      <li key={event.id}>
                        Viewed {new Date(event.viewedAt).toLocaleString()}
                        {event.userAgent ? ` · ${event.userAgent}` : ''}
                      </li>
                    ))
                  )}
                </ul>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
