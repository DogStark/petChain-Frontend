import { NotificationCategory } from './entities/notification.entity';
import { deepLinkPath, isPushAllowed } from './push-routing';
import { PushProcessor } from './push.processor';

describe('Web push routing (#1654)', () => {
  const allOn = { globalEnabled: true, pushAppointmentReminders: true, pushSecurityAlerts: true, pushLostPetAlerts: true };

  it('lets each push category be toggled individually', () => {
    expect(isPushAllowed(allOn, NotificationCategory.APPOINTMENT)).toBe(true);
    expect(isPushAllowed({ ...allOn, pushAppointmentReminders: false }, NotificationCategory.APPOINTMENT)).toBe(false);
    expect(isPushAllowed({ ...allOn, pushSecurityAlerts: false }, NotificationCategory.ALERT)).toBe(false);
    expect(isPushAllowed({ ...allOn, pushLostPetAlerts: false }, NotificationCategory.LOST_PET)).toBe(false);
    // Turning one category off leaves the others on.
    expect(isPushAllowed({ ...allOn, pushLostPetAlerts: false }, NotificationCategory.APPOINTMENT)).toBe(true);
    expect(isPushAllowed({ ...allOn, globalEnabled: false }, NotificationCategory.MESSAGE)).toBe(false);
    expect(isPushAllowed(null, NotificationCategory.ALERT)).toBe(true);
  });

  it('deep-links to same-site pages only', () => {
    const app = 'https://app.petchain.test';
    expect(deepLinkPath(NotificationCategory.LOST_PET, 'https://app.petchain.test/lost-pets/r1?x=1', app)).toBe('/lost-pets/r1?x=1');
    expect(deepLinkPath(NotificationCategory.APPOINTMENT, '/appointments/a1', app)).toBe('/appointments/a1');
    expect(deepLinkPath(NotificationCategory.ALERT, 'https://evil.example/x', app)).toBe('/sessions');
    expect(deepLinkPath(NotificationCategory.APPOINTMENT, null, app)).toBe('/appointments');
    expect(deepLinkPath(NotificationCategory.MESSAGE, undefined, app)).toBe('/notifications');
  });

  describe('PushProcessor', () => {
    function makeProcessor(settings: Record<string, unknown> | null) {
      const firebase = { sendToDevice: jest.fn().mockResolvedValue(true), sendToDevices: jest.fn() };
      const tokens = { find: jest.fn().mockResolvedValue([{ token: 'device-1' }]) };
      const settingsRepo = { findOne: jest.fn().mockResolvedValue(settings) };
      const processor = new PushProcessor(firebase as any, tokens as any, settingsRepo as any);
      return { processor, firebase };
    }

    it('skips a push whose category the user switched off', async () => {
      const { processor, firebase } = makeProcessor({ ...allOn, pushLostPetAlerts: false });
      await processor.process({
        data: { id: 'n1', userId: 'u1', title: 'Lost pet nearby', message: 'Help', category: NotificationCategory.LOST_PET },
      } as any);
      expect(firebase.sendToDevice).not.toHaveBeenCalled();
    });

    it('sends allowed pushes with a deep-link url for the click handler', async () => {
      const { processor, firebase } = makeProcessor(allOn);
      await processor.process({
        data: {
          id: 'n2',
          userId: 'u1',
          title: 'Appointment tomorrow',
          message: '10:00 with Dr. Ada',
          category: NotificationCategory.APPOINTMENT,
          actionUrl: null,
          metadata: null,
        },
      } as any);
      expect(firebase.sendToDevice).toHaveBeenCalledWith(
        'device-1',
        { title: 'Appointment tomorrow', body: '10:00 with Dr. Ada' },
        expect.objectContaining({ notificationId: 'n2', category: 'APPOINTMENT', url: '/appointments' }),
      );
    });
  });
});
