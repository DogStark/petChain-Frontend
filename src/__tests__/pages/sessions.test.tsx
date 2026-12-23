import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import React from 'react';

jest.mock('next/head', () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
jest.mock('next/link', () => ({
  __esModule: true,
  default: ({ children, href }: { children: React.ReactNode; href: string }) => <a href={href}>{children}</a>,
}));
const mockPush = jest.fn();
jest.mock('next/router', () => ({ useRouter: () => ({ push: mockPush, query: {} }) }));
const mockLogout = jest.fn();
jest.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ isAuthenticated: true, logout: mockLogout }) }));
jest.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ isAuthenticated: true, logout: mockLogout }) }));
jest.mock('../../lib/api/userAPI', () => ({
  userAPI: { getAllSessions: jest.fn(), revokeSession: jest.fn(), revokeOtherSessions: jest.fn() },
}));

import { userAPI } from '../../lib/api/userAPI';
import SessionsPage from '../../pages/sessions';

const CHROME_MAC =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';
const SAFARI_IOS =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1';

const sessions = [
  {
    id: 'sess-phone',
    userId: 'u1',
    deviceId: 'fp1',
    deviceName: 'Safari on iOS',
    ipAddress: '10.0.0.2',
    userAgent: SAFARI_IOS,
    location: { country: 'GB' },
    lastActivityAt: '2026-12-20T10:00:00.000Z',
    isActive: true,
    isCurrentSession: false,
    expiresAt: '',
    createdAt: '2026-12-01T00:00:00.000Z',
  },
  {
    id: 'sess-laptop',
    userId: 'u1',
    deviceId: 'fp2',
    deviceName: 'Chrome on macOS',
    ipAddress: '10.0.0.1',
    userAgent: CHROME_MAC,
    location: { city: 'Lagos', country: 'NG' },
    lastActivityAt: '2026-12-21T10:00:00.000Z',
    isActive: true,
    isCurrentSession: true,
    expiresAt: '',
    createdAt: '2026-12-01T00:00:00.000Z',
  },
];

describe('Sessions / device management page (#1651)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(window, 'confirm').mockReturnValue(true);
    (userAPI.getAllSessions as jest.Mock).mockResolvedValue(sessions);
    (userAPI.revokeSession as jest.Mock).mockResolvedValue(undefined);
    (userAPI.revokeOtherSessions as jest.Mock).mockResolvedValue(undefined);
  });

  afterEach(() => jest.restoreAllMocks());

  it('lists device type, browser, OS, IP, location and last active, highlighting the current session', async () => {
    render(<SessionsPage />);

    const laptop = await screen.findByTestId('session-sess-laptop');
    expect(laptop).toHaveAttribute('aria-current', 'true');
    expect(within(laptop).getByText('Current')).toBeInTheDocument();
    expect(laptop).toHaveTextContent('desktop');
    expect(laptop).toHaveTextContent('Chrome on macOS');
    expect(laptop).toHaveTextContent('Lagos, NG');
    expect(laptop).toHaveTextContent('10.0.0.1');
    expect(laptop).toHaveTextContent('Last active:');

    // The first session in the list is not mistaken for the current one.
    const phone = screen.getByTestId('session-sess-phone');
    expect(phone).not.toHaveAttribute('aria-current');
    expect(phone).toHaveTextContent('Safari on iOS');
  });

  it('revokes another session', async () => {
    render(<SessionsPage />);
    const phone = await screen.findByTestId('session-sess-phone');

    await userEvent.click(within(phone).getByRole('button', { name: /revoke safari on ios/i }));

    await waitFor(() => expect(userAPI.revokeSession).toHaveBeenCalledWith('sess-phone'));
    await waitFor(() => expect(screen.queryByTestId('session-sess-phone')).not.toBeInTheDocument());
  });

  it('revokes all other sessions and keeps the current one', async () => {
    render(<SessionsPage />);
    await screen.findByTestId('session-sess-laptop');

    await userEvent.click(screen.getByRole('button', { name: /all other/i }));

    await waitFor(() => expect(userAPI.revokeOtherSessions).toHaveBeenCalledWith('sess-laptop'));
    await waitFor(() => expect(screen.queryByTestId('session-sess-phone')).not.toBeInTheDocument());
    expect(screen.getByTestId('session-sess-laptop')).toBeInTheDocument();
  });

  it('signs out when the current session is revoked', async () => {
    render(<SessionsPage />);
    const laptop = await screen.findByTestId('session-sess-laptop');

    await userEvent.click(within(laptop).getByRole('button', { name: /revoke this device/i }));

    await waitFor(() => expect(mockLogout).toHaveBeenCalled());
    expect(mockPush).toHaveBeenCalledWith(expect.stringContaining('/login'));
  });
});
