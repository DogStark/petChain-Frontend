import axios from 'axios';
import React, { useCallback, useEffect, useState } from 'react';

import {
  CLINIC_WEBHOOK_EVENTS,
  clinicWebhooksAPI,
  type ClinicWebhook,
  type ClinicWebhookDelivery,
  type ClinicWebhookEvent,
} from '@/lib/api/clinicWebhooksAPI';

interface Props {
  clinicId: string;
}

function errorMessage(err: unknown, fallback: string): string {
  if (axios.isAxiosError(err)) {
    const message = (err.response?.data as { message?: unknown } | undefined)?.message;
    if (typeof message === 'string') return message;
    if (Array.isArray(message) && typeof message[0] === 'string') return message[0];
  }
  return fallback;
}

/**
 * Clinic admin panel for practice-management integrations (#1648): register
 * webhook URLs per event type and review the delivery log.
 */
export default function ClinicWebhooksPanel({ clinicId }: Props) {
  const [hooks, setHooks] = useState<ClinicWebhook[]>([]);
  const [deliveries, setDeliveries] = useState<ClinicWebhookDelivery[]>([]);
  const [url, setUrl] = useState('');
  const [events, setEvents] = useState<ClinicWebhookEvent[]>(['appointment.created']);
  const [secret, setSecret] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [list, log] = await Promise.all([clinicWebhooksAPI.list(clinicId), clinicWebhooksAPI.deliveries(clinicId)]);
      setHooks(list);
      setDeliveries(log);
    } catch (err) {
      setError(errorMessage(err, 'Could not load webhooks.'));
    }
  }, [clinicId]);

  useEffect(() => {
    load();
  }, [load]);

  const toggleEvent = (event: ClinicWebhookEvent) =>
    setEvents((list) => (list.includes(event) ? list.filter((e) => e !== event) : [...list, event]));

  const register = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!/^https:\/\//i.test(url.trim())) {
      setError('Webhook URL must start with https://');
      return;
    }
    if (!events.length) {
      setError('Choose at least one event.');
      return;
    }
    try {
      const created = await clinicWebhooksAPI.register(clinicId, { url: url.trim(), events });
      setSecret(created.secret);
      setUrl('');
      await load();
    } catch (err) {
      setError(errorMessage(err, 'Could not register the webhook.'));
    }
  };

  const toggleActive = async (hook: ClinicWebhook) => {
    try {
      const updated = await clinicWebhooksAPI.update(clinicId, hook.id, { isActive: !hook.isActive });
      setHooks((list) => list.map((h) => (h.id === hook.id ? updated : h)));
    } catch (err) {
      setError(errorMessage(err, 'Could not update the webhook.'));
    }
  };

  const remove = async (hook: ClinicWebhook) => {
    try {
      await clinicWebhooksAPI.remove(clinicId, hook.id);
      setHooks((list) => list.filter((h) => h.id !== hook.id));
    } catch (err) {
      setError(errorMessage(err, 'Could not delete the webhook.'));
    }
  };

  return (
    <div className="space-y-6">
      <form onSubmit={register} aria-label="Register webhook" className="space-y-3 rounded-lg border p-4 text-sm">
        <label className="block">
          <span className="font-medium">Webhook URL</span>
          <input
            type="url"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://your-pms.example.com/petchain"
            className="mt-1 w-full rounded border px-3 py-2"
          />
        </label>
        <fieldset>
          <legend className="font-medium">Events</legend>
          <div className="mt-1 flex flex-wrap gap-3">
            {CLINIC_WEBHOOK_EVENTS.map((event) => (
              <label key={event} className="flex items-center gap-1">
                <input type="checkbox" checked={events.includes(event)} onChange={() => toggleEvent(event)} />
                <code>{event}</code>
              </label>
            ))}
          </div>
        </fieldset>
        <button type="submit" className="rounded bg-blue-600 px-3 py-1.5 font-semibold text-white">
          Register webhook
        </button>
      </form>

      {secret && (
        <div role="status" className="rounded-lg border border-green-200 bg-green-50 p-3 text-sm">
          <p className="font-medium text-green-900">Signing secret (shown once). Store it to verify the X-PetChain-Signature header:</p>
          <code className="mt-1 block break-all">{secret}</code>
          <p className="mt-1 text-xs text-green-800">
            The header is &quot;sha256=&quot; followed by the hex HMAC-SHA256 of &quot;&lt;X-PetChain-Timestamp&gt;.&lt;raw body&gt;&quot; using this secret.
          </p>
        </div>
      )}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}

      <section aria-labelledby="hooks-heading">
        <h2 id="hooks-heading" className="mb-2 text-lg font-semibold">Webhooks</h2>
        {hooks.length === 0 ? (
          <p className="text-sm text-gray-500">No webhooks registered.</p>
        ) : (
          <ul className="divide-y rounded-lg border text-sm" aria-label="Registered webhooks">
            {hooks.map((hook) => (
              <li key={hook.id} className="flex flex-wrap items-center justify-between gap-2 p-3">
                <span>
                  <span className="break-all font-medium">{hook.url}</span>
                  <span className="block text-xs text-gray-500">
                    {hook.events.join(', ')} · {hook.isActive ? 'Active' : 'Paused'}
                  </span>
                </span>
                <span className="flex gap-2">
                  <button type="button" onClick={() => toggleActive(hook)} className="rounded border px-2 py-1 text-xs">
                    {hook.isActive ? 'Pause' : 'Resume'}
                  </button>
                  <button type="button" onClick={() => remove(hook)} className="rounded border border-red-200 px-2 py-1 text-xs text-red-700">
                    Delete
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="log-heading">
        <div className="mb-2 flex items-center justify-between">
          <h2 id="log-heading" className="text-lg font-semibold">Delivery log</h2>
          <button type="button" onClick={load} className="rounded border px-2 py-1 text-xs">
            Refresh
          </button>
        </div>
        {deliveries.length === 0 ? (
          <p className="text-sm text-gray-500">No deliveries yet.</p>
        ) : (
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b text-xs text-gray-500">
                <th className="py-1">Event</th>
                <th className="py-1">Status</th>
                <th className="py-1">Timestamp</th>
                <th className="py-1">Response code</th>
                <th className="py-1">Attempts</th>
              </tr>
            </thead>
            <tbody>
              {deliveries.map((d) => (
                <tr key={d.id} className="border-b">
                  <td className="py-1"><code>{d.event}</code></td>
                  <td className="py-1">{d.status}</td>
                  <td className="py-1">{new Date(d.lastAttemptAt ?? d.createdAt).toLocaleString()}</td>
                  <td className="py-1">{d.responseCode ?? (d.error ? d.error : '—')}</td>
                  <td className="py-1">{d.attempts}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
