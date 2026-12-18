import { useCallback, useEffect, useRef, useState } from 'react';
import { Bell } from 'lucide-react';

export interface Notification {
  id: string;
  title: string;
  message?: string;
  read: boolean;
  createdAt: string;
}

interface NotificationBellProps {
  /** Base URL of the API, e.g. "https://api.example.com" */
  apiBaseUrl?: string;
  /** Auth token used to authenticate the WebSocket connection */
  token?: string | null;
  /** Polling interval (ms) used as fallback when WebSocket is unavailable */
  pollIntervalMs?: number;
}

const DEFAULT_POLL_INTERVAL_MS = 30_000;
const MAX_RECONNECT_DELAY_MS = 30_000;

function buildWsUrl(apiBaseUrl: string, token: string | null | undefined): string {
  const base = apiBaseUrl.replace(/^http/, 'ws').replace(/\/$/, '');
  const query = token ? `?token=${encodeURIComponent(token)}` : '';
  return `${base}/ws/notifications${query}`;
}

export default function NotificationBell({
  apiBaseUrl = '',
  token = null,
  pollIntervalMs = DEFAULT_POLL_INTERVAL_MS,
}: NotificationBellProps) {
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [isOpen, setIsOpen] = useState(false);
  const [isConnected, setIsConnected] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const reconnectAttemptsRef = useRef(0);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const mountedRef = useRef(true);

  const unreadCount = notifications.filter((n) => !n.read).length;

  const fetchNotifications = useCallback(async () => {
    if (!apiBaseUrl) return;
    try {
      const res = await fetch(`${apiBaseUrl.replace(/\/$/, '')}/api/notifications`, {
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });
      if (!res.ok) return;
      const data: Notification[] = await res.json();
      if (mountedRef.current) setNotifications(data);
    } catch {
      // Polling failures are non-fatal; next interval will retry.
    }
  }, [apiBaseUrl, token]);

  const startPolling = useCallback(() => {
    if (pollTimerRef.current) return;
    void fetchNotifications();
    pollTimerRef.current = setInterval(() => {
      void fetchNotifications();
    }, pollIntervalMs);
  }, [fetchNotifications, pollIntervalMs]);

  const stopPolling = useCallback(() => {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const connect = useCallback(() => {
    if (!apiBaseUrl || typeof WebSocket === 'undefined') {
      startPolling();
      return;
    }

    let ws: WebSocket;
    try {
      ws = new WebSocket(buildWsUrl(apiBaseUrl, token));
    } catch {
      startPolling();
      return;
    }
    wsRef.current = ws;

    ws.onopen = () => {
      if (!mountedRef.current) return;
      reconnectAttemptsRef.current = 0;
      setIsConnected(true);
      stopPolling();
    };

    ws.onmessage = (event) => {
      if (!mountedRef.current) return;
      try {
        const payload = JSON.parse(event.data);
        if (payload?.type === 'notification' && payload.notification) {
          const incoming: Notification = payload.notification;
          setNotifications((prev) => {
            if (prev.some((n) => n.id === incoming.id)) return prev;
            return [incoming, ...prev];
          });
        } else if (payload?.type === 'notification_read' && payload.id) {
          setNotifications((prev) =>
            prev.map((n) => (n.id === payload.id ? { ...n, read: true } : n)),
          );
        }
      } catch {
        // Ignore malformed frames.
      }
    };

    ws.onerror = () => {
      // onclose will handle reconnection/fallback.
    };

    ws.onclose = () => {
      if (!mountedRef.current) return;
      setIsConnected(false);
      wsRef.current = null;

      // Fall back to polling while disconnected so alerts still arrive.
      startPolling();

      const attempt = reconnectAttemptsRef.current + 1;
      reconnectAttemptsRef.current = attempt;
      const delay = Math.min(1000 * 2 ** (attempt - 1), MAX_RECONNECT_DELAY_MS);
      reconnectTimerRef.current = setTimeout(() => {
        if (mountedRef.current) connect();
      }, delay);
    };
  }, [apiBaseUrl, token, startPolling, stopPolling]);

  useEffect(() => {
    mountedRef.current = true;
    connect();

    return () => {
      mountedRef.current = false;
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      stopPolling();
      if (wsRef.current) {
        wsRef.current.onclose = null;
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [connect, stopPolling]);

  const markAsRead = useCallback(
    async (id: string) => {
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, read: true } : n)),
      );
      if (!apiBaseUrl) return;
      try {
        await fetch(`${apiBaseUrl.replace(/\/$/, '')}/api/notifications/${id}/read`, {
          method: 'POST',
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        });
      } catch {
        // Optimistic update already applied.
      }
    },
    [apiBaseUrl, token],
  );

  return (
    <div className="relative">
      <button
        type="button"
        aria-label={`Notifications (${unreadCount} unread)`}
        onClick={() => setIsOpen((o) => !o)}
        className="relative p-2 rounded-full hover:bg-gray-100"
      >
        <Bell className="h-5 w-5" />
        {unreadCount > 0 && (
          <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-semibold text-white">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
        <span
          aria-hidden="true"
          className={`absolute bottom-0 right-0 h-2 w-2 rounded-full ${
            isConnected ? 'bg-green-500' : 'bg-gray-400'
          }`}
        />
      </button>

      {isOpen && (
        <div className="absolute right-0 mt-2 w-80 max-h-96 overflow-y-auto rounded-lg border bg-white shadow-lg">
          <div className="border-b px-4 py-2 text-sm font-semibold">
            Notifications
          </div>
          {notifications.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-gray-500">
              No notifications
            </p>
          ) : (
            <ul>
              {notifications.map((n) => (
                <li
                  key={n.id}
                  className={`border-b px-4 py-3 text-sm ${
                    n.read ? 'bg-white' : 'bg-blue-50'
                  }`}
                >
                  <button
                    type="button"
                    className="w-full text-left"
                    onClick={() => !n.read && void markAsRead(n.id)}
                  >
                    <p className="font-medium">{n.title}</p>
                    {n.message && (
                      <p className="text-gray-600">{n.message}</p>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
