import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';

import PushCategorySettings from '../PushCategorySettings';
import { notificationsAPI } from '@/lib/api/notificationsAPI';
import {
  PUSH_TOKEN_STORAGE_KEY,
  rememberPushToken,
  removePushSubscriptionOnLogout,
} from '@/lib/pushSubscription';
import { deleteToken } from 'firebase/messaging';

jest.mock('@/lib/api/notificationsAPI', () => ({
  notificationsAPI: {
    getPushCategorySettings: jest.fn(),
    updatePushCategorySettings: jest.fn(),
    removeDeviceToken: jest.fn(),
  },
}));
jest.mock('@/lib/firebase', () => ({ getFirebaseMessaging: jest.fn().mockResolvedValue({ app: 'messaging' }) }));
jest.mock('firebase/messaging', () => ({ deleteToken: jest.fn().mockResolvedValue(true) }));

const api = notificationsAPI as jest.Mocked<typeof notificationsAPI>;

describe('PushCategorySettings (#1654)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    api.getPushCategorySettings.mockResolvedValue({
      pushAppointmentReminders: true,
      pushSecurityAlerts: true,
      pushLostPetAlerts: true,
    });
    api.updatePushCategorySettings.mockResolvedValue(undefined);
  });

  it('toggles appointment reminders, security alerts and lost pet alerts individually', async () => {
    render(<PushCategorySettings userId="u1" />);

    const lostPet = await screen.findByRole('switch', { name: /lost pet alerts/i });
    expect(screen.getByRole('switch', { name: /appointment reminders/i })).toBeChecked();
    expect(screen.getByRole('switch', { name: /security alerts/i })).toBeChecked();

    await userEvent.click(lostPet);

    expect(api.updatePushCategorySettings).toHaveBeenCalledWith('u1', { pushLostPetAlerts: false });
    expect(lostPet).not.toBeChecked();
    expect(screen.getByRole('switch', { name: /security alerts/i })).toBeChecked();
  });

  it('reverts the toggle when saving fails', async () => {
    api.updatePushCategorySettings.mockRejectedValue(new Error('500'));
    render(<PushCategorySettings userId="u1" />);

    const security = await screen.findByRole('switch', { name: /security alerts/i });
    await userEvent.click(security);

    await waitFor(() => expect(security).toBeChecked());
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });
});

describe('push subscription removal on logout (#1654)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    localStorage.clear();
  });

  it("deletes the Firebase token and removes this device's subscription from the backend", async () => {
    rememberPushToken('fcm-token-1');

    await removePushSubscriptionOnLogout('user-1');

    expect(deleteToken).toHaveBeenCalled();
    expect(api.removeDeviceToken).toHaveBeenCalledWith('user-1', 'fcm-token-1');
    expect(localStorage.getItem(PUSH_TOKEN_STORAGE_KEY)).toBeNull();
  });

  it('never throws, so logout always completes', async () => {
    rememberPushToken('fcm-token-2');
    api.removeDeviceToken.mockRejectedValue(new Error('offline'));

    await expect(removePushSubscriptionOnLogout('user-1')).resolves.toBeUndefined();
  });
});
