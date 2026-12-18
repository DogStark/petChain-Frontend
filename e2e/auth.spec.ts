import { test, expect, Page } from '@playwright/test';

const uniqueEmail = () => `e2e-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
const PASSWORD = 'E2eTest!Pass123';

async function registerUser(page: Page, email: string, password = PASSWORD) {
  await page.goto('/register');
  await page.getByLabel(/email/i).fill(email);
  await page.getByLabel(/password/i).first().fill(password);
  const confirm = page.getByLabel(/confirm/i);
  if (await confirm.count()) {
    await confirm.first().fill(password);
  }
  await page.getByRole('button', { name: /register|sign up|create account/i }).click();
}

async function loginUser(page: Page, email: string, password = PASSWORD) {
  await page.goto('/login');
  await page.getByLabel(/email/i).fill(email);
  await page.getByLabel(/password/i).fill(password);
  await page.getByRole('button', { name: /log ?in|sign in/i }).click();
}

test.describe('Authentication flows', () => {
  test('register a new account', async ({ page }) => {
    const email = uniqueEmail();
    await registerUser(page, email);
    await expect(page).not.toHaveURL(/\/register$/);
    await expect(page.getByText(/verify|welcome|dashboard|account/i).first()).toBeVisible();
  });

  test('login with valid credentials', async ({ page }) => {
    const email = uniqueEmail();
    await registerUser(page, email);
    await page.context().clearCookies();
    await loginUser(page, email);
    await expect(page).not.toHaveURL(/\/login$/);
  });

  test('login rejects invalid credentials', async ({ page }) => {
    await loginUser(page, uniqueEmail(), 'WrongPassword!1');
    await expect(page.getByText(/invalid|incorrect|failed/i).first()).toBeVisible();
  });

  test('logout clears the session', async ({ page }) => {
    const email = uniqueEmail();
    await registerUser(page, email);
    await page.context().clearCookies();
    await loginUser(page, email);
    await expect(page).not.toHaveURL(/\/login$/);

    const logout = page.getByRole('button', { name: /log ?out|sign out/i });
    if (await logout.count()) {
      await logout.first().click();
    } else {
      await page.goto('/logout');
    }
    await expect(page).toHaveURL(/\/login|\/$/);
  });

  test('2FA setup and login', async ({ page }) => {
    const email = uniqueEmail();
    await registerUser(page, email);
    await page.context().clearCookies();
    await loginUser(page, email);

    await page.goto('/settings/security');
    const enable2fa = page.getByRole('button', { name: /enable|set up|turn on/i });
    await expect(enable2fa.first()).toBeVisible();
    await enable2fa.first().click();

    // Setup should surface a secret or QR code for the authenticator app.
    await expect(page.getByText(/secret|qr|authenticator/i).first()).toBeVisible();

    // Complete setup by entering a code if the form is present.
    const codeInput = page.getByLabel(/code|verification/i);
    if (await codeInput.count()) {
      await codeInput.first().fill('000000');
      await page.getByRole('button', { name: /verify|confirm|enable/i }).first().click();
    }

    // After logout, login should prompt for the 2FA code.
    await page.context().clearCookies();
    await loginUser(page, email);
    await expect(page.getByLabel(/code|verification/i).first()).toBeVisible();
  });

  test('password reset request', async ({ page }) => {
    const email = uniqueEmail();
    await registerUser(page, email);
    await page.context().clearCookies();

    await page.goto('/forgot-password');
    await page.getByLabel(/email/i).fill(email);
    await page.getByRole('button', { name: /reset|send/i }).click();
    await expect(page.getByText(/check your email|sent|reset link/i).first()).toBeVisible();
  });

  test('session expiry redirects to login', async ({ page }) => {
    const email = uniqueEmail();
    await registerUser(page, email);
    await page.context().clearCookies();
    await loginUser(page, email);
    await expect(page).not.toHaveURL(/\/login$/);

    // Simulate an expired session by clearing auth cookies and visiting a protected route.
    await page.context().clearCookies();
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login/);
  });
});
