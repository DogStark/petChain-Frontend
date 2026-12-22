import React, { useEffect, useState } from 'react';

import { notificationsAPI, type PushCategorySettings as Settings } from '@/lib/api/notificationsAPI';

const CATEGORIES: { key: keyof Settings; label: string; description: string }[] = [
  { key: 'pushAppointmentReminders', label: 'Appointment reminders', description: 'Upcoming visits and changes to bookings' },
  { key: 'pushSecurityAlerts', label: 'Security alerts', description: 'New sign-ins and account security changes' },
  { key: 'pushLostPetAlerts', label: 'Lost pet alerts', description: 'Lost pets near you and sightings of your pet' },
];

/** Per-category browser push toggles (#1654). */
export default function PushCategorySettings({ userId }: { userId: string }) {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    notificationsAPI
      .getPushCategorySettings(userId)
      .then((value) => active && setSettings(value))
      .catch(() => active && setError('Could not load push notification settings.'));
    return () => {
      active = false;
    };
  }, [userId]);

  const toggle = async (key: keyof Settings) => {
    if (!settings) return;
    const next = { ...settings, [key]: !settings[key] };
    setSettings(next);
    setError(null);
    try {
      await notificationsAPI.updatePushCategorySettings(userId, { [key]: next[key] });
    } catch {
      setSettings(settings);
      setError('Could not save the change. Please try again.');
    }
  };

  return (
    <fieldset className="mt-6 rounded-lg border border-gray-200 p-4">
      <legend className="px-1 text-sm font-semibold text-gray-900">Browser push notifications</legend>
      <p className="mb-3 text-xs text-gray-500">Choose which alerts this browser can show when PetChain isn&apos;t open.</p>
      {!settings && !error && <p className="text-sm text-gray-500">Loading…</p>}
      {settings && (
        <ul className="space-y-3">
          {CATEGORIES.map(({ key, label, description }) => (
            <li key={key} className="flex items-start justify-between gap-4">
              <label htmlFor={`push-${key}`} className="text-sm">
                <span className="block font-medium text-gray-800">{label}</span>
                <span className="block text-xs text-gray-500">{description}</span>
              </label>
              <input
                id={`push-${key}`}
                type="checkbox"
                role="switch"
                aria-checked={settings[key]}
                checked={settings[key]}
                onChange={() => toggle(key)}
              />
            </li>
          ))}
        </ul>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-700">
          {error}
        </p>
      )}
    </fieldset>
  );
}
