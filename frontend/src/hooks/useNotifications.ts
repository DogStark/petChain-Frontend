import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

export interface NotificationRecord {
  id: string;
  petId?: string | null;
  petName?: string | null;
  topic?: string | null;
  title: string;
  body?: string | null;
  deepLink?: string | null;
  read: boolean;
  createdAt: string;
}

export interface NotificationGroup {
  key: string;
  petId: string | null;
  petName: string | null;
  topic: string | null;
  notifications: NotificationRecord[];
  unreadCount: number;
}

const UNGROUPED_KEY = 'ungrouped';

function groupKey(notification: NotificationRecord): string {
  const pet = notification.petId ?? 'no-pet';
  const topic = notification.topic ?? 'no-topic';
  return `${pet}::${topic}`;
}

export function groupNotifications(
  notifications: NotificationRecord[],
): NotificationGroup[] {
  const groups = new Map<string, NotificationGroup>();

  for (const notification of notifications) {
    const key = groupKey(notification);
    const existing = groups.get(key);
    if (existing) {
      existing.notifications.push(notification);
      if (!notification.read) {
        existing.unreadCount += 1;
      }
    } else {
      groups.set(key, {
        key,
        petId: notification.petId ?? null,
        petName: notification.petName ?? null,
        topic: notification.topic ?? null,
        notifications: [notification],
        unreadCount: notification.read ? 0 : 1,
      });
    }
  }

  return Array.from(groups.values()).map((group) => ({
    ...group,
    notifications: [...group.notifications].sort(
      (a, b) =>
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    ),
  }));
}

export interface UseNotificationsOptions {
  /** WebSocket endpoint used for real-time notification push. */
  wsUrl?: string;
  /** Polling endpoint used as a fallback when WebSocket is unavailable. */
  pollUrl?: string;
  /** Polling interval in milliseconds for the fallback path. */
  pollIntervalMs?: number;
}

export interface UseNotificationsResult {
  notifications: NotificationRecord[];
  groups: NotificationGroup[];
  unreadCount: number;
  markRead: (id: string) => void;
  markGroupRead: (groupKey: string) => void;
}

const DEFAULT_POLL_INTERVAL_MS = 30_000;
const MAX_RECONNECT_DELAY_MS = 30_000;

export function useNotifications(
  initialNotifications: NotificationRecord[] = [],
  options: UseNotificationsOptions = {},
): UseNotificationsResult {
  const { wsUrl, pollUrl, pollIntervalMs = DEFAULT_POLL_INTERVAL_MS } = options;
  const [notifications, setNotifications] = useState<NotificationRecord[]>(
    initialNotifications,
  );

  const addNotification = useCallback((incoming: NotificationRecord) => {
    setNotifications((current) => {
      if (current.some((n) => n.id === incoming.id)) {
        return current;
      }
      return [incoming, ...current];
    });
  }, []);

  const mergeNotifications = useCallback((incoming: NotificationRecord[]) => {
    setNotifications((current) => {
      const byId = new Map(current.map((n) => [n.id, n]));
      for (const notification of incoming) {
        if (!byId.has(notification.id)) {
          byId.set(notification.id, notification);
        }
      }
      return Array.from(byId.values());
    });
  }, []);

  const pollRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!pollUrl) {
      return;
    }
    const poll = async () => {
      try {
        const response = await fetch(pollUrl, {
          headers: { Accept: 'application/json' },
        });
        if (!response.ok) {
          return;
        }
        const data = (await response.json()) as NotificationRecord[];
        if (Array.isArray(data)) {
          mergeNotifications(data);
        }
      } catch {
        // Ignore transient polling errors; next tick will retry.
      }
    };
    pollRef.current = poll;
    const interval = window.setInterval(poll, pollIntervalMs);
    return () => {
      window.clearInterval(interval);
      pollRef.current = null;
    };
  }, [pollUrl, pollIntervalMs, mergeNotifications]);

  useEffect(() => {
    if (!wsUrl || typeof WebSocket === 'undefined') {
      return;
    }

    let socket: WebSocket | null = null;
    let reconnectTimer: number | null = null;
    let reconnectAttempts = 0;
    let disposed = false;

    const connect = () => {
      if (disposed) {
        return;
      }
      try {
        socket = new WebSocket(wsUrl);
      } catch {
        scheduleReconnect();
        return;
      }

      socket.onopen = () => {
        reconnectAttempts = 0;
      };

      socket.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data as string) as
            | NotificationRecord
            | NotificationRecord[];
          if (Array.isArray(payload)) {
            mergeNotifications(payload);
          } else if (payload && typeof payload.id === 'string') {
            addNotification(payload);
          }
        } catch {
          // Ignore malformed frames.
        }
      };

      socket.onclose = () => {
        socket = null;
        scheduleReconnect();
      };

      socket.onerror = () => {
        socket?.close();
      };
    };

    const scheduleReconnect = () => {
      if (disposed) {
        return;
      }
      const delay = Math.min(
        MAX_RECONNECT_DELAY_MS,
        1000 * 2 ** reconnectAttempts,
      );
      reconnectAttempts += 1;
      reconnectTimer = window.setTimeout(connect, delay);
    };

    connect();

    return () => {
      disposed = true;
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
      }
      if (socket) {
        socket.onclose = null;
        socket.onerror = null;
        socket.onmessage = null;
        socket.close();
      }
    };
  }, [wsUrl, addNotification, mergeNotifications]);

  const markRead = useCallback((id: string) => {
    setNotifications((current) =>
      current.map((notification) =>
        notification.id === id && !notification.read
          ? { ...notification, read: true }
          : notification,
      ),
    );
  }, []);

  const markGroupRead = useCallback((key: string) => {
    setNotifications((current) =>
      current.map((notification) =>
        groupKey(notification) === key && !notification.read
          ? { ...notification, read: true }
          : notification,
      ),
    );
  }, []);

  const groups = useMemo(() => groupNotifications(notifications), [notifications]);

  const unreadCount = useMemo(
    () => notifications.reduce((count, n) => (n.read ? count : count + 1), 0),
    [notifications],
  );

  return { notifications, groups, unreadCount, markRead, markGroupRead };
}

export { UNGROUPED_KEY };
