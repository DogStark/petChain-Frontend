import { test, expect, type Page } from '@playwright/test';
import { installWalletContext, installWalletNetworkMock } from './support/mockWallet';

const axePath = require.resolve('axe-core');

interface AxeViolation {
  id: string;
  impact: string | null;
  description: string;
  nodes: Array<{ target: string[]; failureSummary?: string }>;
}

/**
 * Injects axe-core and executes a WCAG 2.1 Level A + AA audit against the
 * current page. Fails with an actionable summary if any violation is found.
 */
async function expectNoWcag21AAViolations(page: Page, contextLabel: string) {
  await page.addScriptTag({ path: axePath });
  const results = await page.evaluate(async () => {
    const axe = (window as unknown as {
      axe: {
        run: (
          ctx: Document,
          opts: { runOnly: { type: string; values: string[] } },
        ) => Promise<{ violations: AxeViolation[] }>;
      };
    }).axe;
    return axe.run(document, {
      runOnly: {
        type: 'tag',
        values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'],
      },
    });
  });

  const formatted = results.violations.map((v) => ({
    id: v.id,
    impact: v.impact,
    description: v.description,
    targets: v.nodes.map((n) => n.target.join(' ')),
  }));

  expect(
    formatted,
    `Expected 0 WCAG 2.1 AA violations on ${contextLabel}, found ${formatted.length}:\n${JSON.stringify(formatted, null, 2)}`,
  ).toEqual([]);
}

/**
 * Verifies the currently keyboard-focused element exposes a visible focus
 * indicator via CSS outline or box-shadow (WCAG 2.1 AA 2.4.7 Focus Visible).
 */
async function expectVisibleFocusIndicator(page: Page) {
  const focusInfo = await page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body) {
      return { tag: 'BODY', hasIndicator: false, outline: 'none', boxShadow: 'none' };
    }
    const style = window.getComputedStyle(el);
    const outlineWidth = parseFloat(style.outlineWidth || '0');
    const hasOutline = style.outlineStyle !== 'none' && outlineWidth > 0;
    const hasBoxShadow = style.boxShadow !== 'none' && style.boxShadow !== '';
    return {
      tag: el.tagName,
      text: (el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 40),
      hasIndicator: hasOutline || hasBoxShadow,
      outline: `${style.outlineWidth} ${style.outlineStyle} ${style.outlineColor}`,
      boxShadow: style.boxShadow,
    };
  });

  expect(
    focusInfo.hasIndicator,
    `Expected visible focus indicator on <${focusInfo.tag}> ("${focusInfo.text}"), got outline="${focusInfo.outline}" boxShadow="${focusInfo.boxShadow}"`,
  ).toBe(true);
}

test.describe('WCAG 2.1 AA Accessibility Audit & Keyboard Navigation (#1505)', () => {
  test('Home route (/) passes axe WCAG 2.1 AA, has visible focus indicators, and traps/restores focus in Feature Modal', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'PetChain', level: 1 })).toBeVisible();

    await expectNoWcag21AAViolations(page, '/');

    // Keyboard focus traversal shows visible focus indicators
    await page.keyboard.press('Tab');
    await expectVisibleFocusIndicator(page);
    await page.keyboard.press('Tab');
    await expectVisibleFocusIndicator(page);

    // Open Feature Modal via keyboard activation on a feature card
    const featureCard = page.getByRole('button', { name: /Scannable Pet Tags/i });
    await featureCard.focus();
    await expectVisibleFocusIndicator(page);
    await page.keyboard.press('Enter');

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAttribute('aria-modal', 'true');

    // Verify focus is trapped inside the dialog across multiple Tab & Shift+Tab presses
    for (let i = 0; i < 4; i++) {
      const inside = await page.evaluate(() => {
        const dlg = document.querySelector('[role="dialog"]');
        return Boolean(dlg && dlg.contains(document.activeElement));
      });
      expect(inside).toBe(true);
      await page.keyboard.press('Tab');
    }

    await page.keyboard.press('Shift+Tab');
    const stillInside = await page.evaluate(() => {
      const dlg = document.querySelector('[role="dialog"]');
      return Boolean(dlg && dlg.contains(document.activeElement));
    });
    expect(stillInside).toBe(true);

    // Audit the open dialog itself
    await expectNoWcag21AAViolations(page, '/ (Feature Modal open)');

    // Escape closes the modal and returns focus to the triggering feature card
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(featureCard).toBeFocused();
  });

  test('Keyboard shortcuts help modal (?) traps focus and restores focus on Escape', async ({
    page,
  }) => {
    await page.goto('/about');
    await expect(page.getByRole('heading', { name: 'About PetChain', level: 1 })).toBeVisible();

    const helpButton = page.getByRole('button', { name: 'Show keyboard shortcuts' });
    await helpButton.focus();
    await expectVisibleFocusIndicator(page);
    await helpButton.click();

    const dialog = page.getByRole('dialog', { name: 'Keyboard shortcuts' });
    await expect(dialog).toBeVisible();
    await expectNoWcag21AAViolations(page, '/about (Keyboard shortcuts modal)');

    await page.keyboard.press('Tab');
    const inside = await page.evaluate(() => {
      const dlg = document.querySelector('[role="dialog"]');
      return Boolean(dlg && dlg.contains(document.activeElement));
    });
    expect(inside).toBe(true);

    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(helpButton).toBeFocused();
  });

  test('Login route (/login) passes axe WCAG 2.1 AA with keyboard-accessible form controls', async ({
    page,
  }) => {
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: /Sign in to PetChain/i })).toBeVisible();
    await expectNoWcag21AAViolations(page, '/login');

    const submitBtn = page.getByRole('button', { name: /Sign in/i });
    await submitBtn.focus();
    await expectVisibleFocusIndicator(page);
  });

  test('About route (/about) passes axe WCAG 2.1 AA', async ({ page }) => {
    await page.goto('/about');
    await expect(page.getByRole('heading', { name: 'About PetChain', level: 1 })).toBeVisible();
    await expectNoWcag21AAViolations(page, '/about');
  });

  test('Wallet route (/wallet) passes axe WCAG 2.1 AA across Overview, Add Wallet, Send, and Backup tabs', async ({
    page,
  }) => {
    await installWalletContext(page);
    await installWalletNetworkMock(page);
    await page.goto('/wallet');
    await expect(page.getByRole('heading', { name: 'Wallet Management' })).toBeVisible();

    await expectNoWcag21AAViolations(page, '/wallet (Overview)');

    await page.locator('aside').getByRole('button', { name: /^Add Wallet\b/ }).click();
    await expect(page.getByRole('heading', { name: 'Add a Wallet' })).toBeVisible();
    await expectNoWcag21AAViolations(page, '/wallet (Add Wallet)');

    await page.locator('aside').getByRole('button', { name: /^Send\b/ }).click();
    await expect(page.getByRole('heading', { name: 'Send Payment', level: 2 })).toBeVisible();
    await expectNoWcag21AAViolations(page, '/wallet (Send)');

    await page.locator('aside').getByRole('button', { name: /^Backup\b/ }).click();
    await expect(page.getByRole('heading', { name: 'Wallet Backup' })).toBeVisible();
    await expectNoWcag21AAViolations(page, '/wallet (Backup)');
  });

  test('Emergency QR scan route (/scan/[id]) passes axe WCAG 2.1 AA for valid, 404, and revoked states', async ({
    page,
  }) => {
    const petUuid = '11111111-2222-4333-8444-555555555555';
    await page.route('**/api/v1/**', async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname.endsWith('/scan')) {
        return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
      }
      if (url.pathname.endsWith('/qrcodes/QR-A11Y-VALID')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            id: 'qr-1',
            petId: petUuid,
            qrCodeId: 'QR-A11Y-VALID',
            isActive: true,
            customMessage: 'Diabetic dog — check collar notes.',
            emergencyContact: '+1-555-0142',
            scanCount: 1,
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          }),
        });
      }
      if (url.pathname.endsWith('/qrcodes/QR-A11Y-404')) {
        return route.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
      }
      if (url.pathname.endsWith('/qrcodes/QR-A11Y-REVOKED')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            id: 'qr-2',
            petId: petUuid,
            qrCodeId: 'QR-A11Y-REVOKED',
            isActive: false,
            scanCount: 0,
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          }),
        });
      }
      if (url.pathname.includes('/emergency')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            petId: petUuid,
            medicalNotes: 'Allergic to penicillin.',
            contacts: [
              {
                id: 'c1',
                name: 'Taylor Example',
                relationship: 'Owner',
                phone: '+1-555-0142',
                priority: 1,
                isPublic: true,
              },
            ],
            visibility: { medicalNotes: true, contacts: true },
          }),
        });
      }
      return route.continue();
    });

    await page.goto('/scan/QR-A11Y-VALID');
    await expect(page.getByRole('heading', { name: 'Emergency Record' })).toBeVisible();
    await expectNoWcag21AAViolations(page, '/scan/QR-A11Y-VALID');

    await page.goto('/scan/QR-A11Y-404');
    await expect(page.getByRole('heading', { name: 'Pet Not Registered' })).toBeVisible();
    await expectNoWcag21AAViolations(page, '/scan/QR-A11Y-404');
  });

  test('Emergency QR scan route (/scan/[id]) passes axe WCAG 2.1 AA for revoked state', async ({
    page,
  }) => {
    await page.route('**/api/v1/**', async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname.endsWith('/scan')) {
        return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' });
      }
      if (url.pathname.endsWith('/qrcodes/QR-A11Y-REVOKED')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            id: 'qr-2',
            petId: '11111111-2222-4333-8444-555555555555',
            qrCodeId: 'QR-A11Y-REVOKED',
            isActive: false,
            scanCount: 0,
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          }),
        });
      }
      return route.continue();
    });

    await page.goto('/scan/QR-A11Y-REVOKED');
    await expect(page.getByRole('heading', { name: 'Tag Unavailable' })).toBeVisible();
    await expectNoWcag21AAViolations(page, '/scan/QR-A11Y-REVOKED');
  });

  test('Search route (/search) supports keyboard combobox navigation and passes axe WCAG 2.1 AA', async ({
    page,
  }) => {
    await page.route('**/api/v1/search/**', async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname.endsWith('/popular')) {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify([{ query: 'Vaccination' }, { query: 'Emergency Clinic' }]),
        });
      }
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ results: [], total: 0, page: 1, limit: 10, totalPages: 0, searchTime: 5 }),
      });
    });

    await page.goto('/search');
    const combobox = page.getByRole('combobox');
    await expect(combobox).toBeVisible();
    await expectNoWcag21AAViolations(page, '/search');

    await combobox.focus();
    await expectVisibleFocusIndicator(page);
    await expect(page.getByRole('listbox')).toBeVisible();

    await page.keyboard.press('ArrowDown');
    await expect(combobox).toHaveAttribute(
      'aria-activedescendant',
      'search-suggestions-listbox-option-0',
    );
    await page.keyboard.press('Escape');
    await expect(page.getByRole('listbox')).toHaveCount(0);
  });
});
