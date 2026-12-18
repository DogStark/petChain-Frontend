export interface Notification {
  id: string;
  title: string;
  message: string;
  read: boolean;
  createdAt: string;
}

export type NotificationListener = (notifications: Notification[]) => void;
export type UnreadCountListener = (count: number) => void;

const WS_RECONNECT_BASE_DELAY_MS = 1000;
const WS_RECONNECT_MAX_DELAY_MS = 30000;
const POLLING_INTERVAL_MS = 15000;

function getWebSocketUrl(): string {
  const apiBase = (import.meta as any)?.env?.VITE_API_URL || window.location.origin;
  const url = new URL(apiBase, window.location.origin);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  url.pathname = `${url.pathname.replace(/\/$/, '')}/ws/notifications`;
  return url.toString();
}

class NotificationService {
  private socket: WebSocket | null = null;
  private notifications: Notification[] = [];
  private notificationListeners = new Set<NotificationListener>();
  private unreadListeners = new Set<UnreadCountListener>();
  private reconnectAttempts = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pollingTimer: ReturnType<typeof setInterval> | null = null;
  private isConnected = false;
  private isStarted = false;
  private token: string | null = null;

  connect(token?: string | null): void {
    this.token = token ?? this.token;
    this.isStarted = true;
    this.openSocket();
  }

  disconnect(): void {
    this.isStarted = false;
    this.clearReconnectTimer();
    this.stopPolling();
    if (this.socket) {
      this.socket.onopen = null;
      this.socket.onmessage = null;
      this.socket.onerror = null;
      this.socket.onclose = null;
      this.socket.close();
      this.socket = null;
    }
    this.isConnected = false;
  }

  getNotifications(): Notification[] {
    return this.notifications;
  }

  getUnreadCount(): number {
    return this.notifications.filter((n) => !n.read).length;
  }

  subscribe(listener: NotificationListener): () => void {
    this.notificationListeners.add(listener);
    listener(this.notifications);
    return () => this.notificationListeners.delete(listener);
  }

  subscribeUnreadCount(listener: UnreadCountListener): () => void {
    this.unreadListeners.add(listener);
    listener(this.getUnreadCount());
    return () => this.unreadListeners.delete(listener);
  }

  markAsRead(id: string): void {
    this.notifications = this.notifications.map((n) =>
      n.id === id ? { ...n, read: true } : n
    );
    this.emit();
  }

  markAllAsRead(): void {
    this.notifications = this.notifications.map((n) => ({ ...n, read: true }));
    this.emit();
  }

  private openSocket(): void {
    if (!this.isStarted || typeof WebSocket === 'undefined') {
      this.startPolling();
      return;
    }

    try {
      const url = getWebSocketUrl();
      const socket = new WebSocket(url);
      this.socket = socket;

      socket.onopen = () => {
        this.isConnected = true;
        this.reconnectAttempts = 0;
        this.stopPolling();
        if (this.token) {
          socket.send(JSON.stringify({ type: 'auth', token: this.token }));
        }
      };

      socket.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data);
          if (payload?.type === 'notification' && payload.data) {
            this.addNotification(payload.data as Notification);
          } else if (payload?.type === 'notifications' && Array.isArray(payload.data)) {
            this.notifications = payload.data as Notification[];
            this.emit();
          }
        } catch {
          // Ignore malformed messages.
        }
      };

      socket.onerror = () => {
        socket.close();
      };

      socket.onclose = () => {
        this.isConnected = false;
        this.socket = null;
        if (this.isStarted) {
          this.startPolling();
          this.scheduleReconnect();
        }
      };
    } catch {
      this.startPolling();
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect(): void {
    if (!this.isStarted || this.reconnectTimer) return;
    const delay = Math.min(
      WS_RECONNECT_BASE_DELAY_MS * 2 ** this.reconnectAttempts,
      WS_RECONNECT_MAX_DELAY_MS
    );
    this.reconnectAttempts += 1;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.openSocket();
    }, delay);
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private startPolling(): void {
    if (this.pollingTimer) return;
    this.pollingTimer = setInterval(() => {
      void this.pollNotifications();
    }, POLLING_INTERVAL_MS);
    void this.pollNotifications();
  }

  private stopPolling(): void {
    if (this.pollingTimer) {
      clearInterval(this.pollingTimer);
      this.pollingTimer = null;
    }
  }

  private async pollNotifications(): Promise<void> {
    if (this.isConnected) return;
    try {
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (this.token) headers.Authorization = `Bearer ${this.token}`;
      const response = await fetch('/api/notifications', { headers });
      if (!response.ok) return;
      const data = await response.json();
      const list: Notification[] = Array.isArray(data) ? data : data?.notifications ?? [];
      this.notifications = list;
      this.emit();
    } catch {
      // Polling failures are non-fatal; next interval retries.
    }
  }

  private addNotification(notification: Notification): void {
    if (this.notifications.some((n) => n.id === notification.id)) return;
    this.notifications = [notification, ...this.notifications];
    this.emit();
  }

  private emit(): void {
    this.notificationListeners.forEach((listener) => listener(this.notifications));
    const unread = this.getUnreadCount();
    this.unreadListeners.forEach((listener) => listener(unread));
  }
}

export const notificationService = new NotificationService();
export default notificationService;
