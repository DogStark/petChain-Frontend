/**
 * Visual regression for core pages — Issue #1652
 *
 * Screenshots of the home page, pet profile, dashboard, wallet and clinic
 * listing are compared against baselines committed under
 * tests/visual/snapshots/. A diff of more than 0.1% of pixels fails the run
 * (maxDiffPixelRatio: 0.001); Playwright writes the actual/expected/diff
 * images to test-results/, which CI uploads as an artifact.
 *
 * Determinism:
 * - every backend call (`/api/v1/**`) is answered from fixtures below, so no
 *   live API or database is needed;
 * - Horizon is faked by installWalletNetworkMock for the wallet page;
 * - animations are disabled and dynamic text (times, addresses) is masked.
 *
 * Update baselines: `npm run test:visual:update`, or dispatch the
 * "Visual Regression" workflow with update_baselines=true.
 */
import { expect, Page, Route, test } from '@playwright/test';
import { installWalletContext, installWalletNetworkMock, WALLET_TOKENS, WALLET_USER } from '../e2e/support/mockWallet';

const MAX_DIFF = { maxDiffPixelRatio: 0.001 } as const;
const PET_ID = '7f1d2c3b-4a5e-4f60-8a71-92b3c4d5e6f7';

const PET = {
  id: PET_ID,
  name: 'Biscuit',
  species: 'dog',
  breed: { id: 'breed-1', name: 'Border Terrier' },
  dateOfBirth: '2020-05-01',
  gender: 'male',
  color: 'Wheaten',
  weight: 7.2,
  microchipNumber: '985112003456789',
  ownerId: WALLET_USER.id,
  photos: [],
  createdAt: '2024-01-01T00:00:00.000Z',
  updatedAt: '2024-01-01T00:00:00.000Z',
};

const CLINICS = [
  {
    id: 'clinic-1',
    name: 'Riverside Veterinary Clinic',
    address: '12 River Road',
    city: 'Springfield',
    phone: '+1 555 0100',
    rating: 4.7,
    services: ['Vaccination', 'Surgery'],
    isActive: true,
    acceptsWalkIns: true,
  },
  {
    id: 'clinic-2',
    name: 'Hillside Animal Hospital',
    address: '48 Hill Street',
    city: 'Springfield',
    phone: '+1 555 0101',
    rating: 4.4,
    services: ['Dental', 'Emergency'],
    isActive: true,
    acceptsWalkIns: false,
  },
];

function fulfill(route: Route, body: unknown) {
  return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) });
}

/** Answers every backend API call from fixtures (unknown endpoints get an empty list). */
async function mockBackend(page: Page) {
  await page.route('**/api/v1/**', async (route) => {
    const path = new URL(route.request().url()).pathname.replace(/^.*\/api\/v1/, '');
    if (/^\/pets\/?$/.test(path) || path === '/pets/me') return fulfill(route, { data: [PET], items: [PET], total: 1 });
    if (path === `/pets/${PET_ID}`) return fulfill(route, PET);
    if (/^\/(vet-)?clinics\/?$/.test(path) || path.startsWith('/clinics/search')) {
      return fulfill(route, { data: CLINICS, items: CLINICS, total: CLINICS.length });
    }
    if (path.startsWith('/users/me')) return fulfill(route, WALLET_USER);
    return fulfill(route, []);
  });
}

async function signIn(page: Page) {
  await page.addInitScript(
    ({ user, tokens }) => {
      localStorage.setItem('auth_tokens', JSON.stringify(tokens));
      localStorage.setItem('authToken', tokens.accessToken);
      localStorage.setItem('auth_user', JSON.stringify(user));
    },
    { user: WALLET_USER, tokens: WALLET_TOKENS },
  );
}

/** Masks content that legitimately changes between runs. */
function dynamicMasks(page: Page) {
  return [
    page.locator('time'),
    page.locator('[data-testid="time-ago"]'),
    page.locator('[data-testid="wallet-address"]'),
    page.locator('[data-testid="public-key"]'),
    page.locator('code'),
  ];
}

async function settle(page: Page) {
  await page.waitForLoadState('networkidle');
  await page.evaluate(() => document.fonts?.ready);
}

test.describe('Core pages — visual regression (#1652)', () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' });
    await mockBackend(page);
  });

  test('home page', async ({ page }) => {
    await page.goto('/');
    await settle(page);
    await expect(page).toHaveScreenshot('home.png', { fullPage: true, mask: dynamicMasks(page), ...MAX_DIFF });
  });

  test('pet profile', async ({ page }) => {
    await signIn(page);
    await page.goto(`/pets/${PET_ID}`);
    await settle(page);
    await expect(page).toHaveScreenshot('pet-profile.png', { fullPage: true, mask: dynamicMasks(page), ...MAX_DIFF });
  });

  test('dashboard', async ({ page }) => {
    await signIn(page);
    await page.goto('/dashboard');
    await settle(page);
    await expect(page).toHaveScreenshot('dashboard.png', { fullPage: true, mask: dynamicMasks(page), ...MAX_DIFF });
  });

  test('wallet', async ({ page }) => {
    await installWalletContext(page);
    await installWalletNetworkMock(page);
    await page.goto('/wallet');
    await expect(page.getByRole('heading', { name: 'Wallet Management' })).toBeVisible();
    await settle(page);
    await expect(page).toHaveScreenshot('wallet.png', { fullPage: true, mask: dynamicMasks(page), ...MAX_DIFF });
  });

  test('clinic listing', async ({ page }) => {
    await page.goto('/clinics');
    await settle(page);
    await expect(page).toHaveScreenshot('clinics.png', { fullPage: true, mask: dynamicMasks(page), ...MAX_DIFF });
  });
});
