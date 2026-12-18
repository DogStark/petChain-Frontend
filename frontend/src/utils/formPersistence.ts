/**
 * Session timeout with inactivity warning (#1536)
 *
 * - Detects 13 minutes of user inactivity
 * - Warns the user that the session expires in 2 minutes
 * - Lets the user extend the session with one click
 * - Expires the session and redirects to login if no action is taken
 * - Preserves unsaved form data in sessionStorage for restoration after re-login
 */

export const INACTIVITY_TIMEOUT_MS = 13 * 60 * 1000; // 13 minutes

export const WARNING_DURATION_MS = 2 * 60 * 1000; // 2 minutes

export const SESSION_EXPIRED_REDIRECT = '/login';

export const FORM_PERSISTENCE_PREFIX = 'handsoff:form:';

export const SESSION_EXPIRED_FLAG = 'handsoff:session-expired';

export interface SessionTimeoutOptions {
  /** Called when the warning modal should be shown. */
  onWarning: () => void;
  /** Called when the session has expired (after the warning window). */
  onExpire: () => void;
  /** Optional custom redirect target; defaults to /login. */
  redirectTo?: string;
  /** Optional custom inactivity timeout (ms). */
  inactivityTimeoutMs?: number;
  /** Optional custom warning duration (ms). */
  warningDurationMs?: number;
}

export interface SessionTimeoutController {
  /** Reset the inactivity timer (e.g. after the user extends the session). */
  extendSession: () => void;
  /** Stop listening and clear all timers. */
  destroy: () => void;
}

const ACTIVITY_EVENTS: Array<keyof WindowEventMap> = [
  'mousemove',
  'mousedown',
  'keydown',
  'touchstart',
  'scroll',
  'click',
];

/**
 * Starts the inactivity timer. Returns a controller so callers can extend or
 * tear down the session watcher.
 */
export function startSessionTimeout(
  options: SessionTimeoutOptions,
): SessionTimeoutController {
  const inactivityTimeoutMs =
    options.inactivityTimeoutMs ?? INACTIVITY_TIMEOUT_MS;
  const warningDurationMs = options.warningDurationMs ?? WARNING_DURATION_MS;
  const redirectTo = options.redirectTo ?? SESSION_EXPIRED_REDIRECT;

  let inactivityTimer: ReturnType<typeof setTimeout> | null = null;
  let warningTimer: ReturnType<typeof setTimeout> | null = null;
  let warningShown = false;
  let destroyed = false;

  const clearTimers = () => {
    if (inactivityTimer !== null) {
      clearTimeout(inactivityTimer);
      inactivityTimer = null;
    }
    if (warningTimer !== null) {
      clearTimeout(warningTimer);
      warningTimer = null;
    }
  };

  const expireSession = () => {
    if (destroyed) return;
    clearTimers();
    try {
      window.sessionStorage.setItem(SESSION_EXPIRED_FLAG, '1');
    } catch {
      // sessionStorage may be unavailable (private mode, quota); ignore.
    }
    options.onExpire();
    if (typeof window !== 'undefined' && redirectTo) {
      window.location.assign(redirectTo);
    }
  };

  const scheduleWarning = () => {
    if (destroyed) return;
    warningShown = true;
    options.onWarning();
    warningTimer = setTimeout(expireSession, warningDurationMs);
  };

  const resetInactivityTimer = () => {
    if (destroyed || warningShown) return;
    if (inactivityTimer !== null) {
      clearTimeout(inactivityTimer);
    }
    inactivityTimer = setTimeout(scheduleWarning, inactivityTimeoutMs);
  };

  const handleActivity = () => {
    // Once the warning is visible, only an explicit extend action resets it.
    if (warningShown) return;
    resetInactivityTimer();
  };

  if (typeof window !== 'undefined') {
    ACTIVITY_EVENTS.forEach((event) =>
      window.addEventListener(event, handleActivity, { passive: true }),
    );
  }

  resetInactivityTimer();

  return {
    extendSession: () => {
      if (destroyed) return;
      clearTimers();
      warningShown = false;
      resetInactivityTimer();
    },
    destroy: () => {
      destroyed = true;
      clearTimers();
      if (typeof window !== 'undefined') {
        ACTIVITY_EVENTS.forEach((event) =>
          window.removeEventListener(event, handleActivity),
        );
      }
    },
  };
}

/**
 * Persist unsaved form data so it can be restored after re-login.
 */
export function saveFormData(formId: string, data: Record<string, unknown>): void {
  try {
    window.sessionStorage.setItem(
      `${FORM_PERSISTENCE_PREFIX}${formId}`,
      JSON.stringify(data),
    );
  } catch {
    // Ignore storage failures (quota, private mode).
  }
}

/**
 * Restore previously persisted form data, if any.
 */
export function loadFormData<T = Record<string, unknown>>(
  formId: string,
): T | null {
  try {
    const raw = window.sessionStorage.getItem(
      `${FORM_PERSISTENCE_PREFIX}${formId}`,
    );
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

/**
 * Remove persisted form data (e.g. after a successful submit).
 */
export function clearFormData(formId: string): void {
  try {
    window.sessionStorage.removeItem(`${FORM_PERSISTENCE_PREFIX}${formId}`);
  } catch {
    // Ignore storage failures.
  }
}

/**
 * Returns true if the last session expired due to inactivity, and clears the
 * flag so it is only reported once.
 */
export function consumeSessionExpiredFlag(): boolean {
  try {
    const expired = window.sessionStorage.getItem(SESSION_EXPIRED_FLAG) === '1';
    if (expired) {
      window.sessionStorage.removeItem(SESSION_EXPIRED_FLAG);
    }
    return expired;
  } catch {
    return false;
  }
}
