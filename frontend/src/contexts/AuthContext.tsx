import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

/**
 * Central auth/session context.
 *
 * Issue #994: secure session-expiry UX for unsaved clinical forms.
 * - Detects expiry centrally (timer + cross-tab broadcast + 401 signal).
 * - Freezes mutations once the session is expired.
 * - Keeps a time-limited, encrypted, account-bound draft only with consent.
 * - Restores the draft only after re-authentication to the same account.
 *
 * Issue #1536: inactivity timeout with a 2-minute warning.
 * - After 13 minutes without interaction, a warning modal is shown.
 * - The user can extend the session with one click.
 * - If no action is taken, the session expires and the user is redirected.
 * - Unsaved form data is preserved in sessionStorage for restoration.
 */

export interface AuthUser {
  id: string;
  email: string;
  name?: string;
}

export interface SessionDraft {
  /** Account the draft belongs to. A different account must never see it. */
  accountId: string;
  /** Encrypted payload (ciphertext only — never plaintext PHI). */
  ciphertext: string;
  /** Initialization vector used for the encryption. */
  iv: string;
  /** Epoch ms after which the draft is considered expired and purged. */
  expiresAt: number;
  /** Epoch ms the draft was captured. */
  createdAt: number;
}

interface AuthContextValue {
  user: AuthUser | null;
  isAuthenticated: boolean;
  /** True once the session has expired; mutations must be blocked. */
  isSessionExpired: boolean;
  /** True while a re-authentication flow is in progress. */
  isReauthenticating: boolean;
  /** True while the inactivity warning modal should be shown. */
  isSessionWarningVisible: boolean;
  /** Seconds remaining before the session expires while the warning is shown. */
  sessionWarningSecondsLeft: number;
  login: (user: AuthUser, expiresAt?: number) => void;
  logout: () => void;
  /** Called by the API layer when a 401/expired response is observed. */
  markSessionExpired: () => void;
  /** Extend the session from the inactivity warning (one click). */
  extendSession: () => void;
  /** Guard for mutations: throws/returns false when the session is expired. */
  canMutate: () => boolean;
  /** Persist an encrypted, account-bound, expiring draft (requires consent). */
  saveDraft: (payload: unknown, consent: boolean) => Promise<boolean>;
  /** Read the draft for the current account, if any and not expired. */
  getDraft: () => SessionDraft | null;
  /** Remove the stored draft for the current account. */
  clearDraft: () => void;
  /** Restore a draft after re-authentication to the same account. */
  restoreDraft: () => unknown | null;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

const DRAFT_STORAGE_KEY = 'handsoff.session.draft';
const DRAFT_TTL_MS = 15 * 60 * 1000; // 15 minutes
const SESSION_EXPIRED_EVENT = 'handsoff:session-expired';
const SESSION_EXPIRED_CHANNEL = 'handsoff.session.expired';

// Issue #1536: inactivity timeout configuration.
const INACTIVITY_TIMEOUT_MS = 13 * 60 * 1000; // 13 minutes
const SESSION_WARNING_MS = 2 * 60 * 1000; // 2 minutes
const SESSION_EXTENSION_MS = 15 * 60 * 1000; // 15 minutes
const UNSAVED_FORM_STORAGE_KEY = 'handsoff.session.unsavedForm';
const ACTIVITY_EVENTS: Array<keyof WindowEventMap> = [
  'mousemove',
  'mousedown',
  'keydown',
  'touchstart',
  'scroll',
  'click',
];

function getCrypto(): Crypto | null {
  if (typeof window === 'undefined') return null;
  return window.crypto ?? null;
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return typeof btoa === 'function' ? btoa(binary) : '';
}

function fromBase64(value: string): Uint8Array {
  const binary = typeof atob === 'function' ? atob(value) : '';
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

/**
 * Derive a per-account encryption key. The key is scoped to the account id so
 * a different account cannot decrypt (or even meaningfully read) the draft.
 */
async function deriveKey(accountId: string): Promise<CryptoKey | null> {
  const crypto = getCrypto();
  if (!crypto?.subtle) return null;
  const enc = new TextEncoder();
  const material = await crypto.subtle.importKey(
    'raw',
    enc.encode(`handsoff-draft:${accountId}`),
    { name: 'PBKDF2' },
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: enc.encode('handsoff-draft-salt'),
      iterations: 100000,
      hash: 'SHA-256',
    },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

async function encryptDraft(accountId: string, payload: unknown): Promise<{ ciphertext: string; iv: string } | null> {
  const crypto = getCrypto();
  const key = await deriveKey(accountId);
  if (!crypto?.subtle || !key) return null;
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const enc = new TextEncoder();
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    enc.encode(JSON.stringify(payload)),
  );
  return {
    ciphertext: toBase64(new Uint8Array(encrypted)),
    iv: toBase64(iv),
  };
}

async function decryptDraft(accountId: string, draft: SessionDraft): Promise<unknown | null> {
  const crypto = getCrypto();
  const key = await deriveKey(accountId);
  if (!crypto?.subtle || !key) return null;
  try {
    const decrypted = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: fromBase64(draft.iv) },
      key,
      fromBase64(draft.ciphertext),
    );
    return JSON.parse(new TextDecoder().decode(decrypted));
  } catch {
    return null;
  }
}

function readStoredDraft(): SessionDraft | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(DRAFT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SessionDraft;
    if (!parsed?.accountId || !parsed?.ciphertext || !parsed?.iv) return null;
    if (typeof parsed.expiresAt !== 'number' || parsed.expiresAt <= Date.now()) {
      window.localStorage.removeItem(DRAFT_STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function writeStoredDraft(draft: SessionDraft | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (draft) {
      window.localStorage.setItem(DRAFT_STORAGE_KEY, JSON.stringify(draft));
    } else {
      window.localStorage.removeItem(DRAFT_STORAGE_KEY);
    }
  } catch {
    /* storage unavailable — drafts are best-effort */
  }
}

/**
 * Issue #1536: preserve unsaved form data in sessionStorage so it can be
 * restored after re-login. Best-effort — never throws.
 */
function preserveUnsavedFormData(): void {
  if (typeof window === 'undefined') return;
  try {
    const forms = document.querySelectorAll('form');
    const snapshot: Record<string, Record<string, string>> = {};
    forms.forEach((form, formIndex) => {
      const fields: Record<string, string> = {};
      form.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
        'input, textarea, select',
      ).forEach((field) => {
        const name = field.name || field.id;
        if (!name) return;
        if (field instanceof HTMLInputElement && (field.type === 'password' || field.type === 'hidden')) {
          return;
        }
        fields[name] = field.value;
      });
      if (Object.keys(fields).length > 0) {
        snapshot[`form-${formIndex}`] = fields;
      }
    });
    if (Object.keys(snapshot).length > 0) {
      window.sessionStorage.setItem(UNSAVED_FORM_STORAGE_KEY, JSON.stringify(snapshot));
    }
  } catch {
    /* storage unavailable — best-effort */
  }
}

/**
 * Issue #1536: restore any preserved unsaved form data after re-login.
 */
function restoreUnsavedFormData(): void {
  if (typeof window === 'undefined') return;
  try {
    const raw = window.sessionStorage.getItem(UNSAVED_FORM_STORAGE_KEY);
    if (!raw) return;
    const snapshot = JSON.parse(raw) as Record<string, Record<string, string>>;
    const forms = document.querySelectorAll('form');
    forms.forEach((form, formIndex) => {
      const fields = snapshot[`form-${formIndex}`];
      if (!fields) return;
      Object.entries(fields).forEach(([name, value]) => {
        const field = form.querySelector<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>(
          `[name="${name}"], #${name}`,
        );
        if (field) field.value = value;
      });
    });
    window.sessionStorage.removeItem(UNSAVED_FORM_STORAGE_KEY);
  } catch {
    /* storage unavailable — best-effort */
  }
}

interface AuthProviderProps {
  children: React.ReactNode;
  /** Optional initial user (e.g. hydrated from a server session). */
  initialUser?: AuthUser | null;
  /** Optional absolute epoch ms when the current session expires. */
  sessionExpiresAt?: number;
}

export const AuthProvider: React.FC<AuthProviderProps> = ({
  children,
  initialUser = null,
  sessionExpiresAt,
}) => {
  const [user, setUser] = useState<AuthUser | null>(initialUser);
  const [isSessionExpired, setIsSessionExpired] = useState(false);
  const [isReauthenticating, setIsReauthenticating] = useState(false);
  const [isSessionWarningVisible, setIsSessionWarningVisible] = useState(false);
  const [sessionWarningSecondsLeft, setSessionWarningSecondsLeft] = useState(
    Math.floor(SESSION_WARNING_MS / 1000),
  );
  const expiryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inactivityTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const warningInterval = useRef<ReturnType<typeof setInterval> | null>(null);
  const channel = useRef<BroadcastChannel | null>(null);

  const clearExpiryTimer = useCallback(() => {
    if (expiryTimer.current) {
      clearTimeout(expiryTimer.current);
      expiryTimer.current = null;
    }
  }, []);

  const clearInactivityTimers = useCallback(() => {
    if (inactivityTimer.current) {
      clearTimeout(inactivityTimer.current);
      inactivityTimer.current = null;
    }
    if (warningInterval.current) {
      clearInterval(warningInterval.current);
      warningInterval.current = null;
    }
  }, []);

  const markSessionExpired = useCallback(() => {
    // Issue #1536: preserve unsaved form data before expiring.
    preserveUnsavedFormData();
    setIsSessionExpired(true);
    setIsSessionWarningVisible(false);
    clearExpiryTimer();
    clearInactivityTimers();
    // Broadcast so other tabs freeze their forms too.
    try {
      channel.current?.postMessage({ type: 'expired' });
    } catch {
      /* channel may be closed */
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT));
      // Issue #1536: redirect to login when the session expires.
      if (window.location.pathname !== '/login') {
        window.location.assign('/login');
      }
    }
  }, [clearExpiryTimer, clearInactivityTimers]);

  const scheduleExpiry = useCallback(
    (expiresAt?: number) => {
      clearExpiryTimer();
      if (!expiresAt) return;
      const delay = expiresAt - Date.now();
      if (delay <= 0) {
        markSessionExpired();
        return;
      }
      expiryTimer.current = setTimeout(() => markSessionExpired(), delay);
    },
    [clearExpiryTimer, markSessionExpired],
  );

  /**
   * Issue #1536: start the inactivity countdown. After 13 minutes of no
   * interaction, show the 2-minute warning modal; if the user does not
   * extend, the session expires.
   */
  const startInactivityTimer = useCallback(() => {
    clearInactivityTimers();
    setIsSessionWarningVisible(false);
    inactivityTimer.current = setTimeout(() => {
      setIsSessionWarningVisible(true);
      setSessionWarningSecondsLeft(Math.floor(SESSION_WARNING_MS / 1000));
      const warningEndsAt = Date.now() + SESSION_WARNING_MS;
      warningInterval.current = setInterval(() => {
        const remaining = Math.max(0, Math.ceil((warningEndsAt - Date.now()) / 1000));
        setSessionWarningSecondsLeft(remaining);
        if (remaining <= 0) {
          clearInactivityTimers();
          markSessionExpired();
        }
      }, 1000);
    }, INACTIVITY_TIMEOUT_MS);
  }, [clearInactivityTimers, markSessionExpired]);

  /**
   * Issue #1536: extend the session with one click from the warning modal.
   */
  const extendSession = useCallback(() => {
    setIsSessionWarningVisible(false);
    setSessionWarningSecondsLeft(Math.floor(SESSION_WARNING_MS / 1000));
    scheduleExpiry(Date.now() + SESSION_EXTENSION_MS);
    startInactivityTimer();
  }, [scheduleExpiry, startInactivityTimer]);

  // Cross-tab expiry broadcast.
  useEffect(() => {
    if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return;
    const bc = new BroadcastChannel(SESSION_EXPIRED_CHANNEL);
    channel.current = bc;
    bc.onmessage = (event: MessageEvent) => {
      if (event.data?.type === 'expired') {
        setIsSessionExpired(true);
        setIsSessionWarningVisible(false);
        clearExpiryTimer();
        clearInactivityTimers();
      }
    };
    return () => {
      bc.close();
      channel.current = null;
    };
  }, [clearExpiryTimer, clearInactivityTimers]);

  // Issue #1536: track user activity and reset the inactivity timer.
  useEffect(() => {
    if (typeof window === 'undefined' || !user || isSessionExpired) return;
    startInactivityTimer();
    const onActivity = () => {
      // Do not reset while the warning modal is visible — the user must
      // explicitly extend the session.
      if (isSessionWarningVisible) return;
      startInactivityTimer();
    };
    ACTIVITY_EVENTS.forEach((evt) => window.addEventListener(evt, onActivity, { passive: true }));
    return () => {
      ACTIVITY_EVENTS.forEach((evt) => window.removeEventListener(evt, onActivity));
      clearInactivityTimers();
    };
  }, [user, isSessionExpired, isSessionWarningVisible, startInactivityTimer, clearInactivityTimers]);

  // Issue #1536: restore preserved form data after re-login.
  useEffect(() => {
    if (user && !isSessionExpired) {
      restoreUnsavedFormData();
    }
  }, [user, isSessionExpired]);

  // Listen for API-layer 401 signals.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handler = () => markSessionExpired();
    window.addEventListener(SESSION_EXPIRED_EVENT, handler);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, handler);
  }, [markSessionExpired]);

  // Schedule absolute expiry when provided.
  useEffect(() => {
    if (sessionExpiresAt) scheduleExpiry(sessionExpiresAt);
    return () => clearExpiryTimer();
  }, [sessionExpiresAt, scheduleExpiry, clearExpiryTimer]);

  const login = useCallback(
    (nextUser: AuthUser, expiresAt?: number) => {
      setUser(nextUser);
      setIsSessionExpired(false);
      setIsReauthenticating(false);
      setIsSessionWarningVisible(false);
      scheduleExpiry(expiresAt ?? Date.now() + SESSION_EXTENSION_MS);
      startInactivityTimer();
    },
    [scheduleExpiry, startInactivityTimer],
  );

  const logout = useCallback(() => {
    setUser(null);
    setIsSessionExpired(false);
    setIsReauthenticating(false);
    setIsSessionWarningVisible(false);
    clearExpiryTimer();
    clearInactivityTimers();
  }, [clearExpiryTimer, clearInactivityTimers]);

  const canMutate = useCallback(() => !isSessionExpired, [isSessionExpired]);

  const saveDraft = useCallback(
    async (payload: unknown, consent: boolean): Promise<boolean> => {
      if (!consent || !user) return false;
      const encrypted = await encryptDraft(user.id, payload);
      if (!encrypted) return false;
      const now = Date.now();
      writeStoredDraft({
        accountId: user.id,
        ciphertext: encrypted.ciphertext,
        iv: encrypted.iv,
        createdAt: now,
        expiresAt: now + DRAFT_TTL_MS,
      });
      return true;
    },
    [user],
  );

  const getDraft = useCallback((): SessionDraft | null => {
    if (!user) return null;
    const draft = readStoredDraft();
    if (!draft || draft.accountId !== user.id) return null;
    return draft;
  }, [user]);

  const clearDraft = useCallback(() => {
    writeStoredDraft(null);
  }, []);

  const restoreDraft = useCallback((): unknown | null => {
    if (!user) return null;
    const draft = readStoredDraft();
    if (!draft || draft.accountId !== user.id) return null;
    // Decryption is async; expose the draft synchronously via a cached value.
    void decryptDraft(user.id, draft).then((payload) => {
      if (payload !== null) {
        window.dispatchEvent(new CustomEvent('handsoff:draft-restored', { detail: payload }));
      }
    });
    return draft;
  }, [user]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isAuthenticated: !!user && !isSessionExpired,
      isSessionExpired,
      isReauthenticating,
      isSessionWarningVisible,
      sessionWarningSecondsLeft,
      login,
      logout,
      markSessionExpired,
      extendSession,
      canMutate,
      saveDraft,
      getDraft,
      clearDraft,
      restoreDraft,
    }),
    [
      user,
      isSessionExpired,
      isReauthenticating,
      isSessionWarningVisible,
      sessionWarningSecondsLeft,
      login,
      logout,
      markSessionExpired,
      extendSession,
      canMutate,
      saveDraft,
      getDraft,
      clearDraft,
      restoreDraft,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}

export default AuthContext;
