import axios from 'axios';

import { getApiBaseUrl } from './api/apiBaseUrl';

/** Admin support impersonation (#1645). */
export interface ImpersonationState {
  sessionId: string;
  targetUser: { id: string; email: string; name: string };
  /** ISO time the session ends automatically (30 minutes after it starts). */
  expiresAt: string;
}

export const IMPERSONATION_STATE_KEY = 'impersonation_session';
/** The admin's own bearer token, restored when the session ends. */
export const IMPERSONATION_ADMIN_TOKEN_KEY = 'impersonation_admin_token';
export const IMPERSONATION_CHANGED_EVENT = 'petchain:impersonation-changed';

/** Full page navigation after starting/ending a session (reloads per-user state). */
export const impersonationNavigation = {
  go(url: string): void {
    window.location.assign(url);
  },
};

const api = () => axios.create({ baseURL: `${getApiBaseUrl()}/admin/impersonation`, withCredentials: true });

function notifyChanged(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(IMPERSONATION_CHANGED_EVENT));
}

export function getImpersonationState(): ImpersonationState | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(IMPERSONATION_STATE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ImpersonationState;
    return parsed?.sessionId && parsed?.expiresAt ? parsed : null;
  } catch {
    return null;
  }
}

/**
 * Starts impersonating a user. Every API client reads `authToken`, so the
 * impersonation token replaces it until the session ends; the admin's own
 * token is kept aside and restored afterwards.
 */
export async function startImpersonation(user: string, reason?: string): Promise<ImpersonationState> {
  if (getImpersonationState()) throw new Error('End the current impersonation session first.');
  const adminToken = localStorage.getItem('authToken');
  if (!adminToken) throw new Error('You must be signed in as an admin.');

  const { data } = await api().post(
    '/',
    { user, reason },
    { headers: { Authorization: `Bearer ${adminToken}` } },
  );
  const state: ImpersonationState = {
    sessionId: data.session.id,
    targetUser: data.session.targetUser,
    expiresAt: new Date(data.session.expiresAt).toISOString(),
  };
  localStorage.setItem(IMPERSONATION_ADMIN_TOKEN_KEY, adminToken);
  localStorage.setItem(IMPERSONATION_STATE_KEY, JSON.stringify(state));
  localStorage.setItem('authToken', data.accessToken);
  notifyChanged();
  return state;
}

/**
 * Ends the session on the server (best effort) and restores the admin's
 * token. Safe to call more than once, and after the session has expired.
 */
export async function endImpersonation(): Promise<void> {
  const state = getImpersonationState();
  if (!state) return;
  const token = localStorage.getItem('authToken');
  try {
    await api().post(`/${encodeURIComponent(state.sessionId)}/end`, undefined, {
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    });
  } catch {
    // An expired session is already over on the server; restore locally anyway.
  } finally {
    const adminToken = localStorage.getItem(IMPERSONATION_ADMIN_TOKEN_KEY);
    if (adminToken) localStorage.setItem('authToken', adminToken);
    localStorage.removeItem(IMPERSONATION_ADMIN_TOKEN_KEY);
    localStorage.removeItem(IMPERSONATION_STATE_KEY);
    notifyChanged();
  }
}
