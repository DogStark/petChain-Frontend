import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axios from 'axios';
import React from 'react';

import ImpersonationBanner from '../ImpersonationBanner';
import {
  endImpersonation,
  getImpersonationState,
  IMPERSONATION_ADMIN_TOKEN_KEY,
  IMPERSONATION_STATE_KEY,
  impersonationNavigation,
  startImpersonation,
} from '@/lib/impersonation';

jest.mock('axios', () => {
  const instance = { post: jest.fn() };
  return { __esModule: true, default: { create: jest.fn(() => instance), isAxiosError: jest.fn() }, instance };
});

const http = (jest.requireMock('axios') as { instance: { post: jest.Mock } }).instance;

function setSession(expiresInMs: number) {
  localStorage.setItem('authToken', 'imp-token');
  localStorage.setItem(IMPERSONATION_ADMIN_TOKEN_KEY, 'admin-token');
  localStorage.setItem(
    IMPERSONATION_STATE_KEY,
    JSON.stringify({
      sessionId: 'session-1',
      targetUser: { id: 'u1', email: 'owner@petchain.test', name: 'Pat Owner' },
      expiresAt: new Date(Date.now() + expiresInMs).toISOString(),
    }),
  );
}

describe('impersonation helpers (#1645)', () => {
  beforeEach(() => {
    localStorage.clear();
    http.post.mockReset();
    void axios;
  });

  it('swaps in the impersonation token and keeps the admin token aside', async () => {
    localStorage.setItem('authToken', 'admin-token');
    http.post.mockResolvedValue({
      data: {
        accessToken: 'imp-token',
        session: {
          id: 'session-1',
          targetUser: { id: 'u1', email: 'owner@petchain.test', name: 'Pat Owner' },
          expiresAt: '2099-01-01T00:30:00.000Z',
        },
      },
    });

    await startImpersonation('owner@petchain.test', 'Ticket 42');

    expect(http.post).toHaveBeenCalledWith('/', { user: 'owner@petchain.test', reason: 'Ticket 42' }, {
      headers: { Authorization: 'Bearer admin-token' },
    });
    expect(localStorage.getItem('authToken')).toBe('imp-token');
    expect(localStorage.getItem(IMPERSONATION_ADMIN_TOKEN_KEY)).toBe('admin-token');
    expect(getImpersonationState()?.targetUser.email).toBe('owner@petchain.test');
  });

  it('restores the admin token when the session ends, even if the server call fails', async () => {
    setSession(60_000);
    http.post.mockRejectedValue(new Error('401'));

    await endImpersonation();

    expect(http.post).toHaveBeenCalledWith('/session-1/end', undefined, {
      headers: { Authorization: 'Bearer imp-token' },
    });
    expect(localStorage.getItem('authToken')).toBe('admin-token');
    expect(getImpersonationState()).toBeNull();
  });
});

describe('ImpersonationBanner (#1645)', () => {
  afterEach(() => jest.restoreAllMocks());

  let assign: jest.SpyInstance;

  beforeEach(() => {
    assign = jest.spyOn(impersonationNavigation, 'go').mockImplementation(() => undefined);
    localStorage.clear();
    http.post.mockReset().mockResolvedValue({ data: {} });
  });

  it('renders nothing when not impersonating', () => {
    const { container } = render(<ImpersonationBanner />);
    expect(container).toBeEmptyDOMElement();
  });

  it('shows who is being impersonated and the time left', () => {
    setSession(10 * 60 * 1000);
    render(<ImpersonationBanner />);

    expect(screen.getByRole('alert')).toHaveTextContent('Impersonating Pat Owner (owner@petchain.test)');
    expect(screen.getByLabelText('Time remaining')).toHaveTextContent(/Ends in (10:00|9:59)/);
  });

  it('ends the session when the admin clicks End session', async () => {
    setSession(10 * 60 * 1000);
    render(<ImpersonationBanner />);

    await userEvent.click(screen.getByRole('button', { name: 'End session' }));

    await waitFor(() => expect(localStorage.getItem('authToken')).toBe('admin-token'));
    expect(assign).toHaveBeenCalledWith('/admin/impersonation');
  });

  it('ends the session automatically once it expires', async () => {
    setSession(-1);
    await act(async () => {
      render(<ImpersonationBanner />);
    });

    await waitFor(() => expect(getImpersonationState()).toBeNull());
    expect(localStorage.getItem('authToken')).toBe('admin-token');
  });
});
