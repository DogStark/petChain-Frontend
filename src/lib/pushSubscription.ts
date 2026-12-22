import { deleteToken } from 'firebase/messaging';

import { notificationsAPI } from '@/lib/api/notificationsAPI';
import { getFirebaseMessaging } from '@/lib/firebase';

/** The FCM token registered for this browser, so logout can remove it (#1654). */
export const PUSH_TOKEN_STORAGE_KEY = 'petchain_push_token';

export function rememberPushToken(token: string): void {
  try {
    localStorage.setItem(PUSH_TOKEN_STORAGE_KEY, token);
  } catch {
    // storage unavailable — logout falls back to Firebase-side deletion only
  }
}

export function forgetPushToken(): void {
  try {
    localStorage.removeItem(PUSH_TOKEN_STORAGE_KEY);
  } catch {
    // ignore
  }
}

export function getRememberedPushToken(): string | null {
  try {
    return localStorage.getItem(PUSH_TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

/**
 * Called on logout: deletes this browser's push subscription from Firebase and
 * removes it from the backend so the signed-out device stops receiving pushes.
 * Best-effort and never throws, so logout always completes.
 */
export async function removePushSubscriptionOnLogout(userId: string | null | undefined): Promise<void> {
  const token = getRememberedPushToken();
  forgetPushToken();
  try {
    const messaging = await getFirebaseMessaging();
    if (messaging) await deleteToken(messaging);
  } catch {
    // non-fatal
  }
  if (token && userId) {
    try {
      await notificationsAPI.removeDeviceToken(userId, token);
    } catch {
      // non-fatal — the server may already have removed it
    }
  }
}
