import { test, expect } from '@playwright/test';
import { installAuthApiMock, ok, fail, TEST_USER } from './support/mockAuthApi';

// GDPR data export and deletion E2E tests (Issue #1565).
// Uses a dedicated throwaway test account and mocks the backend API so the
// tests run deterministically in CI without real user data.

const GDPR_USER = {
  id: 'user_gdpr_throwaway_1',
  email: 'gdpr.throwaway@example.test',
  firstName: 'GDPR',
  lastName: 'Test',
  emailVerified: true,
  isActive: true,
};

test.describe('GDPR data export and deletion', () => {
  test('authenticated user requests data export, downloads ZIP, verifies contents', async ({ page }) => {
    await installAuthApiMock(page, {
      'POST /auth/login': (route) => ok(route, { user: GDPR_USER }),
      'GET /gdpr/export': (route) =>
        ok(route, {
          downloadUrl: '/api/v1/gdpr/export/download/gdpr-export.zip',
          contents: ['profile.json', 'pets.json', 'appointments.json', 'medical-records.json'],
        }),
    });

    await page.goto('/login');
    await page.fill('input[name="email"]', GDPR_USER.email);
    await page.fill('input[name="password"]', 'Throwaway-Pass!1');
    await page.click('button[type="submit"]');
    await expect(page).toHaveURL(/\/dashboard/);

    await page.goto('/settings/privacy');
    await page.click('button:has-text("Request data export")');

    // The export download link should be presented.
    const downloadPromise = page.waitForEvent('download');
    await page.click('a:has-text("Download export")');
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toContain('.zip');

    // Verify the export package lists the expected data categories.
    await expect(page.getByText('profile.json')).toBeVisible();
    await expect(page.getByText('pets.json')).toBeVisible();
    await expect(page.getByText('appointments.json')).toBeVisible();
    await expect(page.getByText('medical-records.json')).toBeVisible();
  });

  test('authenticated user requests deletion, confirms, verifies account is inaccessible', async ({ page }) => {
    await installAuthApiMock(page, {
      'POST /auth/login': (route) => ok(route, { user: GDPR_USER }),
      'POST /gdpr/deletion/request': (route) =>
        ok(route, { message: 'Deletion scheduled', accountId: GDPR_USER.id }),
      'POST /auth/logout': (route) => ok(route, { message: 'Logged out' }),
      'GET /auth/check': (route) => fail(route, 401, 'Session invalid'),
    });

    await page.goto('/login');
    await page.fill('input[name="email"]', GDPR_USER.email);
    await page.fill('input[name="password"]', 'Throwaway-Pass!1');
    await page.click('button[type="submit"]');
    await expect(page).toHaveURL(/\/dashboard/);

    await page.goto('/settings/privacy');
    await page.click('button:has-text("Request account deletion")');

    // Confirm deletion in the dialog.
    page.on('dialog', (dialog) => dialog.accept());
    await page.click('button:has-text("Confirm deletion")');

    await expect(page.getByText(/deletion scheduled/i)).toBeVisible();

    // Log out and confirm the throwaway account is inaccessible.
    await page.click('button:has-text("Logout")');
    await expect(page).toHaveURL(/\/login/);

    await page.goto('/dashboard');
    await expect(page).toHaveURL(/\/login/);
  });
});
