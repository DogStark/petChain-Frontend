import { useEffect, useRef, useState } from "react";

export interface OfflineIndicatorProps {
  /** Optional className for layout customization. */
  className?: string;
  /** Optional callback fired whenever the online/offline state changes. */
  onStatusChange?: (isOffline: boolean) => void;
}

interface OfflineIndicatorState {
  isOffline: boolean;
  lastSyncAt: Date | null;
}

const LAST_SYNC_STORAGE_KEY = "offline-indicator:last-sync";

function readStoredSyncTime(): Date | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(LAST_SYNC_STORAGE_KEY);
    if (!raw) return null;
    const parsed = new Date(raw);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  } catch {
    return null;
  }
}

function persistSyncTime(date: Date): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LAST_SYNC_STORAGE_KEY, date.toISOString());
  } catch {
    // localStorage may be unavailable (private mode); ignore.
  }
}

function formatSyncTime(date: Date | null): string {
  if (!date) return "Never synced";
  try {
    return date.toLocaleString();
  } catch {
    return date.toISOString();
  }
}

export default function OfflineIndicator({
  className,
  onStatusChange,
}: OfflineIndicatorProps) {
  const [state, setState] = useState<OfflineIndicatorState>({
    isOffline: false,
    lastSyncAt: null,
  });
  const onStatusChangeRef = useRef(onStatusChange);
  onStatusChangeRef.current = onStatusChange;

  useEffect(() => {
    if (typeof window === "undefined") return;

    const initialOffline = !window.navigator.onLine;
    const storedSync = readStoredSyncTime();
    const now = new Date();

    if (!initialOffline) {
      persistSyncTime(now);
    }

    setState({
      isOffline: initialOffline,
      lastSyncAt: initialOffline ? storedSync : now,
    });
    onStatusChangeRef.current?.(initialOffline);

    const handleOffline = () => {
      setState((prev) => ({ ...prev, isOffline: true }));
      onStatusChangeRef.current?.(true);
    };

    const handleOnline = () => {
      const syncedAt = new Date();
      persistSyncTime(syncedAt);
      setState({ isOffline: false, lastSyncAt: syncedAt });
      onStatusChangeRef.current?.(false);
    };

    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);

    return () => {
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
    };
  }, []);

  if (!state.isOffline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="true"
      className={
        className ??
        "sticky top-0 z-[90] flex w-full items-center justify-center gap-2 bg-amber-100 px-4 py-2 text-sm font-medium text-amber-900"
      }
    >
      <span aria-hidden="true">⚠️</span>
      <span>You are offline. Showing cached data.</span>
      <span className="text-amber-800">
        Last sync: {formatSyncTime(state.lastSyncAt)}
      </span>
    </div>
  );
}
