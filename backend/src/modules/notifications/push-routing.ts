import { NotificationCategory } from './entities/notification.entity';
import type { NotificationSetting } from './entities/notification-setting.entity';

type PushToggle = 'pushAppointmentReminders' | 'pushSecurityAlerts' | 'pushLostPetAlerts';

/** Categories the user can switch browser push on or off for (#1654). */
export const PUSH_CATEGORY_TOGGLES: Partial<Record<NotificationCategory, PushToggle>> = {
  [NotificationCategory.APPOINTMENT]: 'pushAppointmentReminders',
  [NotificationCategory.ALERT]: 'pushSecurityAlerts',
  [NotificationCategory.LOST_PET]: 'pushLostPetAlerts',
};

/** Where a click on the notification should take the user, per category. */
const DEFAULT_PATHS: Partial<Record<NotificationCategory, string>> = {
  [NotificationCategory.APPOINTMENT]: '/appointments',
  [NotificationCategory.ALERT]: '/sessions',
  [NotificationCategory.LOST_PET]: '/notifications',
  [NotificationCategory.VACCINATION]: '/notifications',
  [NotificationCategory.MEDICAL_RECORD]: '/notifications',
};

/** Whether the user's settings allow a browser push for this category. */
export function isPushAllowed(
  settings: Pick<NotificationSetting, 'globalEnabled'> & Partial<Record<PushToggle, boolean>> | null | undefined,
  category: NotificationCategory | string,
): boolean {
  if (!settings) return true;
  if (settings.globalEnabled === false) return false;
  const toggle = PUSH_CATEGORY_TOGGLES[category as NotificationCategory];
  return toggle ? settings[toggle] !== false : true;
}

/**
 * Same-site path the notification click opens. Uses the notification's own
 * actionUrl when it points at this app, otherwise a sensible page for the
 * category. Absolute URLs to other sites are never used.
 */
export function deepLinkPath(
  category: NotificationCategory | string,
  actionUrl?: string | null,
  frontendUrl: string = process.env.FRONTEND_URL || 'http://localhost:3000',
): string {
  if (actionUrl) {
    try {
      const target = new URL(actionUrl, frontendUrl);
      const app = new URL(frontendUrl);
      if (target.origin === app.origin) return `${target.pathname}${target.search}${target.hash}`;
    } catch {
      // fall through to the category default
    }
  }
  return DEFAULT_PATHS[category as NotificationCategory] ?? '/notifications';
}
