import { useCallback, useEffect, useRef, useState } from 'react';

const INACTIVITY_TIMEOUT_MS = 13 * 60 * 1000; // 13 minutes
const WARNING_DURATION_MS = 2 * 60 * 1000; // 2 minutes
const UNSAVED_FORM_STORAGE_KEY = 'sessionTimeout:unsavedFormData';
const ACTIVITY_EVENTS: Array<keyof WindowEventMap> = [
  'mousemove',
  'mousedown',
  'keydown',
  'touchstart',
  'scroll',
  'click',
];

export interface UseSessionTimeoutOptions {
  /** Called when the session expires and the user should be redirected to login. */
  onExpire: () => void;
  /** Called when the user extends the session. */
  onExtend?: () => void;
  /** Optional callback to collect unsaved form data before expiry. */
  getUnsavedFormData?: () => Record<string, unknown> | null;
  /** Whether the timer is active. Defaults to true. */
  enabled?: boolean;
}

export interface UseSessionTimeoutResult {
  /** True while the "session will expire in 2 minutes" modal should be shown. */
  showWarning: boolean;
  /** Seconds remaining until expiry while the warning is visible. */
  secondsRemaining: number;
  /** Extend the session and dismiss the warning. */
  extendSession: () => void;
}

/**
 * Tracks user inactivity and warns the user 2 minutes before the session expires.
 * After 13 minutes of inactivity a warning modal is shown; if the user does not
 * extend the session within 2 minutes, unsaved form data is preserved in
 * sessionStorage and `onExpire` is invoked so the app can redirect to login.
 */
export function useSessionTimeout({
  onExpire,
  onExtend,
  getUnsavedFormData,
  enabled = true,
}: UseSessionTimeoutOptions): UseSessionTimeoutResult {
  const [showWarning, setShowWarning] = useState(false);
  const [secondsRemaining, setSecondsRemaining] = useState(
    Math.floor(WARNING_DURATION_MS / 1000),
  );

  const inactivityTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const warningIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const expiryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onExpireRef = useRef(onExpire);
  const onExtendRef = useRef(onExtend);
  const getUnsavedFormDataRef = useRef(getUnsavedFormData);

  onExpireRef.current = onExpire;
  onExtendRef.current = onExtend;
  getUnsavedFormDataRef.current = getUnsavedFormData;

  const clearTimers = useCallback(() => {
    if (inactivityTimerRef.current) {
      clearTimeout(inactivityTimerRef.current);
      inactivityTimerRef.current = null;
    }
    if (warningIntervalRef.current) {
      clearInterval(warningIntervalRef.current);
      warningIntervalRef.current = null;
    }
    if (expiryTimerRef.current) {
      clearTimeout(expiryTimerRef.current);
      expiryTimerRef.current = null;
    }
  }, []);

  const expireSession = useCallback(() => {
    clearTimers();
    setShowWarning(false);

    const unsaved = getUnsavedFormDataRef.current?.();
    if (unsaved && Object.keys(unsaved).length > 0) {
      try {
        window.sessionStorage.setItem(
          UNSAVED_FORM_STORAGE_KEY,
          JSON.stringify(unsaved),
        );
      } catch {
        // sessionStorage may be unavailable (e.g. private mode); ignore.
      }
    }

    onExpireRef.current();
  }, [clearTimers]);

  const startWarning = useCallback(() => {
    setShowWarning(true);
    setSecondsRemaining(Math.floor(WARNING_DURATION_MS / 1000));

    warningIntervalRef.current = setInterval(() => {
      setSecondsRemaining((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);

    expiryTimerRef.current = setTimeout(expireSession, WARNING_DURATION_MS);
  }, [expireSession]);

  const resetInactivityTimer = useCallback(() => {
    if (inactivityTimerRef.current) {
      clearTimeout(inactivityTimerRef.current);
    }
    inactivityTimerRef.current = setTimeout(startWarning, INACTIVITY_TIMEOUT_MS);
  }, [startWarning]);

  const extendSession = useCallback(() => {
    clearTimers();
    setShowWarning(false);
    setSecondsRemaining(Math.floor(WARNING_DURATION_MS / 1000));
    onExtendRef.current?.();
    resetInactivityTimer();
  }, [clearTimers, resetInactivityTimer]);

  useEffect(() => {
    if (!enabled) {
      clearTimers();
      setShowWarning(false);
      return;
    }

    const handleActivity = () => {
      // Ignore activity while the warning is visible; the user must explicitly extend.
      if (showWarning) return;
      resetInactivityTimer();
    };

    ACTIVITY_EVENTS.forEach((event) =>
      window.addEventListener(event, handleActivity, { passive: true }),
    );
    resetInactivityTimer();

    return () => {
      ACTIVITY_EVENTS.forEach((event) =>
        window.removeEventListener(event, handleActivity),
      );
      clearTimers();
    };
  }, [enabled, showWarning, resetInactivityTimer, clearTimers]);

  return { showWarning, secondsRemaining, extendSession };
}

export { UNSAVED_FORM_STORAGE_KEY };
export default useSessionTimeout;
