import React, { useCallback, useEffect, useRef, useState } from 'react';

const INACTIVITY_TIMEOUT_MS = 13 * 60 * 1000; // 13 minutes
const WARNING_DURATION_MS = 2 * 60 * 1000; // 2 minutes
const UNSAVED_FORM_KEY = 'sessionExpiry:unsavedFormData';

interface SessionExpiryModalProps {
  /** Called when the session is extended (e.g. refresh token / reset server timer). */
  onExtendSession?: () => void | Promise<void>;
  /** Called when the session expires and the user should be redirected to login. */
  onSessionExpired?: () => void;
  /** Optional override for the inactivity threshold (ms). */
  inactivityTimeoutMs?: number;
  /** Optional override for the warning duration (ms). */
  warningDurationMs?: number;
}

/**
 * Captures any unsaved form data so it can be restored after re-login.
 * Looks for inputs/textareas/selects marked with `data-preserve` or inside
 * a form with `data-preserve-form`.
 */
function preserveUnsavedFormData(): void {
  try {
    const fields = document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
      '[data-preserve], [data-preserve-form] input, [data-preserve-form] textarea, [data-preserve-form] select'
    );
    if (fields.length === 0) return;

    const data: Record<string, string> = {};
    fields.forEach((field, index) => {
      const key = field.getAttribute('name') || field.id || `field_${index}`;
      data[key] = field.value;
    });

    if (Object.keys(data).length > 0) {
      sessionStorage.setItem(UNSAVED_FORM_KEY, JSON.stringify(data));
    }
  } catch {
    // sessionStorage may be unavailable (private mode, quota); fail silently.
  }
}

/**
 * Restores previously preserved form data into matching fields.
 * Exported so the login flow can call it after successful re-authentication.
 */
export function restoreUnsavedFormData(): void {
  try {
    const raw = sessionStorage.getItem(UNSAVED_FORM_KEY);
    if (!raw) return;

    const data = JSON.parse(raw) as Record<string, string>;
    Object.entries(data).forEach(([key, value]) => {
      const field = document.querySelector<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
        `[name="${key}"], #${key}`
      );
      if (field) {
        field.value = value;
        field.dispatchEvent(new Event('input', { bubbles: true }));
      }
    });

    sessionStorage.removeItem(UNSAVED_FORM_KEY);
  } catch {
    // Ignore malformed data or unavailable storage.
  }
}

export const SessionExpiryModal: React.FC<SessionExpiryModalProps> = ({
  onExtendSession,
  onSessionExpired,
  inactivityTimeoutMs = INACTIVITY_TIMEOUT_MS,
  warningDurationMs = WARNING_DURATION_MS,
}) => {
  const [showWarning, setShowWarning] = useState(false);
  const inactivityTimerRef = useRef<number | null>(null);
  const expiryTimerRef = useRef<number | null>(null);
  const expiredRef = useRef(false);

  const clearTimers = useCallback(() => {
    if (inactivityTimerRef.current !== null) {
      window.clearTimeout(inactivityTimerRef.current);
      inactivityTimerRef.current = null;
    }
    if (expiryTimerRef.current !== null) {
      window.clearTimeout(expiryTimerRef.current);
      expiryTimerRef.current = null;
    }
  }, []);

  const handleExpire = useCallback(() => {
    if (expiredRef.current) return;
    expiredRef.current = true;
    clearTimers();
    setShowWarning(false);
    preserveUnsavedFormData();
    if (onSessionExpired) {
      onSessionExpired();
    } else {
      window.location.assign('/login');
    }
  }, [clearTimers, onSessionExpired]);

  const startInactivityTimer = useCallback(() => {
    clearTimers();
    expiredRef.current = false;
    setShowWarning(false);

    inactivityTimerRef.current = window.setTimeout(() => {
      setShowWarning(true);
      expiryTimerRef.current = window.setTimeout(handleExpire, warningDurationMs);
    }, inactivityTimeoutMs);
  }, [clearTimers, handleExpire, inactivityTimeoutMs, warningDurationMs]);

  const handleExtend = useCallback(async () => {
    clearTimers();
    setShowWarning(false);
    try {
      await onExtendSession?.();
    } finally {
      startInactivityTimer();
    }
  }, [clearTimers, onExtendSession, startInactivityTimer]);

  useEffect(() => {
    startInactivityTimer();

    const activityEvents: Array<keyof WindowEventMap> = [
      'mousemove',
      'mousedown',
      'keydown',
      'touchstart',
      'scroll',
    ];

    const handleActivity = () => {
      // Do not reset the timer while the warning is visible; the user must
      // explicitly extend the session.
      if (showWarning || expiredRef.current) return;
      startInactivityTimer();
    };

    activityEvents.forEach((event) =>
      window.addEventListener(event, handleActivity, { passive: true })
    );

    return () => {
      clearTimers();
      activityEvents.forEach((event) =>
        window.removeEventListener(event, handleActivity)
      );
    };
  }, [clearTimers, showWarning, startInactivityTimer]);

  if (!showWarning) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="session-expiry-title"
      style={{
        position: 'fixed',
        inset: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'rgba(0, 0, 0, 0.5)',
        zIndex: 9999,
      }}
    >
      <div
        style={{
          background: '#fff',
          borderRadius: 8,
          padding: 24,
          maxWidth: 400,
          width: '90%',
          boxShadow: '0 4px 24px rgba(0, 0, 0, 0.2)',
        }}
      >
        <h2 id="session-expiry-title" style={{ marginTop: 0 }}>
          Your session will expire in 2 minutes
        </h2>
        <p>
          You have been inactive. Click below to stay signed in, or you will be
          redirected to the login page.
        </p>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button
            type="button"
            onClick={handleExtend}
            style={{
              padding: '8px 16px',
              borderRadius: 4,
              border: 'none',
              background: '#2563eb',
              color: '#fff',
              cursor: 'pointer',
            }}
          >
            Stay signed in
          </button>
        </div>
      </div>
    </div>
  );
};

export default SessionExpiryModal;
