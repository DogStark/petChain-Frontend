import { test, expect, type Page, type Route } from '@playwright/test';

// Deterministic fixtures for the emergency QR scan journey (/scan/[id]).
// Never use real pet, medical, contact, or personal data in fixtures.

const PET_UUID = '11111111-2222-4333-8444-555555555555';

const VALID_QR_RECORD = {
  id: 'qr-record-e2e-1',
  petId: PET_UUID,
  qrCodeId: 'QR-VALID-E2E',
  isActive: true,
  expiresAt: '2030-12-31T23:59:59.000Z',
  customMessage: 'Buddy is friendly but diabetic — needs insulin every 12 hours.',
  emergencyContact: '+1-555-0100',
  scanCount: 4,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-02T00:00:00.000Z',
};

const VALID_EMERGENCY_PROJECTION = {
  petId: PET_UUID,
  medicalNotes: 'Severe allergy to Penicillin and Chicken protein. Carries microchip #985112000123456.',
  contacts: [
    {
      id: 'contact-secondary',
      name: 'Jordan Example',
      relationship: 'Co-owner',
      phone: '+1-555-0199',
      priority: 2,
      isPublic: true,
    },
    {
      id: 'contact-primary',
      name: 'Taylor Example',
      relationship: 'Owner',
      phone: '+1-555-0142',
      priority: 1,
      isPublic: true,
    },
  ],
  emergencyVet: {
    name: 'Metro 24/7 Pet Emergency Hospital',
    phone: '+1-555-0188',
    address: '100 Main St, Example City',
    is24Hours: true,
    isPublic: true,
  },
  poisonControl: {
    name: 'ASPCA Animal Poison Control',
    phone: '+1-888-426-4435',
    website: 'https://www.aspca.org/pet-care/animal-poison-control',
    isPublic: true,
  },
  visibility: {
    medicalNotes: true,
    contacts: true,
    emergencyVet: true,
    poisonControl: true,
    customMessage: true,
  },
};

const json = (route: Route, status: number, body: unknown) =>
  route.fulfill({
    status,
    contentType: 'application/json',
    body: JSON.stringify(body),
  });

async function mockScanApi(
  page: Page,
  handlers: {
    qrGet: (route: Route, qrId: string) => Promise<void> | void;
    emergencyGet?: (route: Route) => Promise<void> | void;
    scanPost?: (route: Route) => Promise<void> | void;
  },
) {
  await page.route('**/api/v1/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const pathname = url.pathname;

    // POST /api/v1/qrcodes/:id/scan
    if (req.method() === 'POST' && /\/api\/v1\/qrcodes\/[^/]+\/scan$/.test(pathname)) {
      if (handlers.scanPost) {
        await handlers.scanPost(route);
      } else {
        await json(route, 200, { recorded: true });
      }
      return;
    }

    // POST /api/v1/qrcodes/:id/feedback
    if (req.method() === 'POST' && /\/api\/v1\/qrcodes\/[^/]+\/feedback$/.test(pathname)) {
      await json(route, 201, { ok: true });
      return;
    }

    // GET /api/v1/qrcodes/:id
    const qrMatch = pathname.match(/\/api\/v1\/qrcodes\/([^/]+)$/);
    if (req.method() === 'GET' && qrMatch) {
      await handlers.qrGet(route, qrMatch[1]);
      return;
    }

    // GET /api/v1/pets/:petId/emergency(/projection)
    if (req.method() === 'GET' && /\/api\/v1\/pets\/[^/]+\/emergency(\/projection)?$/.test(pathname)) {
      if (handlers.emergencyGet) {
        await handlers.emergencyGet(route);
      } else {
        await json(route, 200, VALID_EMERGENCY_PROJECTION);
      }
      return;
    }

    await route.continue();
  });
}

test.describe('QR code scan & emergency pet profile flow (/scan/[id])', () => {
  test('valid QR code URL displays emergency pet profile with allergies, medical notes, and emergency contacts', async ({
    page,
  }) => {
    let scanRecorded = false;
    await mockScanApi(page, {
      qrGet: (route) => json(route, 200, VALID_QR_RECORD),
      emergencyGet: (route) => json(route, 200, VALID_EMERGENCY_PROJECTION),
      scanPost: (route) => {
        scanRecorded = true;
        return json(route, 200, { recorded: true });
      },
    });

    await page.goto('/scan/QR-VALID-E2E');

    // Core emergency header & critical custom notes
    await expect(page.getByRole('heading', { name: 'Emergency Record' })).toBeVisible();
    await expect(page.getByText(/Buddy is friendly but diabetic/i)).toBeVisible();

    // Key medical fields: allergies / medical notes
    await expect(page.getByRole('heading', { name: /Medical Notes/i })).toBeVisible();
    await expect(page.getByText(/Severe allergy to Penicillin/i)).toBeVisible();

    // Emergency contacts sorted by priority with clickable tel: links
    await expect(page.getByRole('heading', { name: /Owner Contacts/i })).toBeVisible();
    const contactLinks = page.locator('a[href^="tel:"]');
    await expect(page.getByText('Taylor Example')).toBeVisible();
    await expect(page.getByText('Jordan Example')).toBeVisible();
    await expect(contactLinks.first()).toHaveAttribute('href', 'tel:+1-555-0142');

    // Emergency vet & poison control
    await expect(page.getByText('Metro 24/7 Pet Emergency Hospital')).toBeVisible();
    await expect(page.getByText('OPEN 24/7')).toBeVisible();
    await expect(page.getByRole('link', { name: /Call Clinic/i })).toHaveAttribute(
      'href',
      'tel:+1-555-0188',
    );
    await expect(page.getByText('ASPCA Animal Poison Control')).toBeVisible();

    // Scan telemetry was recorded
    await expect.poll(() => scanRecorded).toBe(true);
  });

  test('invalid / unregistered QR code ID (404) shows Pet Not Registered fallback with recovery actions', async ({
    page,
  }) => {
    await mockScanApi(page, {
      qrGet: (route) => json(route, 404, { message: 'QR code not found' }),
    });

    await page.goto('/scan/QR-DOES-NOT-EXIST');

    await expect(page.getByRole('heading', { name: 'Pet Not Registered' })).toBeVisible();
    await expect(page.getByText(/doesn't match any pet registered in PetChain/i)).toBeVisible();
    await expect(page.getByRole('button', { name: /Report a Lost Pet/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Register a New Pet/i })).toBeVisible();
    await expect(page.getByRole('button', { name: /Return Home/i })).toBeVisible();

    // Must not expose any emergency medical info
    await expect(page.getByText(/Penicillin/i)).toHaveCount(0);
    await expect(page.getByText(/Owner Contacts/i)).toHaveCount(0);
  });

  test('revoked QR code (isActive: false) shows Tag Unavailable and hides private pet data', async ({
    page,
  }) => {
    await mockScanApi(page, {
      qrGet: (route) =>
        json(route, 200, {
          ...VALID_QR_RECORD,
          qrCodeId: 'QR-REVOKED-E2E',
          isActive: false,
        }),
    });

    await page.goto('/scan/QR-REVOKED-E2E');

    await expect(page.getByRole('heading', { name: 'Tag Unavailable' })).toBeVisible();
    await expect(page.getByText(/revoked or replaced by the owner/i)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Return Home' })).toBeVisible();

    // Private emergency fields must never be rendered for revoked tags
    await expect(page.getByText(/Penicillin/i)).toHaveCount(0);
    await expect(page.getByText('Taylor Example')).toHaveCount(0);
  });

  test('expired QR code (expiresAt in the past) shows Tag Unavailable and hides private pet data', async ({
    page,
  }) => {
    await mockScanApi(page, {
      qrGet: (route) =>
        json(route, 200, {
          ...VALID_QR_RECORD,
          qrCodeId: 'QR-EXPIRED-E2E',
          isActive: true,
          expiresAt: '2020-01-01T00:00:00.000Z',
        }),
    });

    await page.goto('/scan/QR-EXPIRED-E2E');

    await expect(page.getByRole('heading', { name: 'Tag Unavailable' })).toBeVisible();
    await expect(page.getByText(/expired and is no longer valid/i)).toBeVisible();
    await expect(page.getByRole('button', { name: 'Return Home' })).toBeVisible();

    // Private emergency fields must never be rendered for expired tags
    await expect(page.getByText(/Penicillin/i)).toHaveCount(0);
    await expect(page.getByText('Taylor Example')).toHaveCount(0);
  });

  test('expired/revoked QR code returning HTTP 410 shows Tag Unavailable', async ({ page }) => {
    await mockScanApi(page, {
      qrGet: (route) => json(route, 410, { message: 'QR tag expired' }),
    });

    await page.goto('/scan/QR-GONE-410');

    await expect(page.getByRole('heading', { name: 'Tag Unavailable' })).toBeVisible();
    await expect(page.getByText(/expired or been revoked/i)).toBeVisible();
    await expect(page.getByText(/Penicillin/i)).toHaveCount(0);
  });

  test('rate-limited QR scan (HTTP 429) shows throttling feedback', async ({ page }) => {
    await mockScanApi(page, {
      qrGet: (route) => json(route, 429, { message: 'Too many requests' }),
    });

    await page.goto('/scan/QR-RATELIMIT-429');

    await expect(page.getByRole('heading', { name: 'Tag Unavailable' })).toBeVisible();
    await expect(page.getByText(/Too many requests/i)).toBeVisible();
  });
});
