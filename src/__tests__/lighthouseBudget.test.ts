import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const SCRIPT_PATH = path.resolve(process.cwd(), 'scripts/check-lighthouse-budget.mjs');
const BUDGET_PATH = path.resolve(process.cwd(), 'performance-budgets.json');

function makeLhr(overrides: {
  url?: string;
  lcp?: number;
  cls?: number;
  tbt?: number;
  fid?: number;
  inp?: number;
  fcp?: number;
  ttfb?: number;
}) {
  const audits: Record<string, { numericValue?: number }> = {
    'largest-contentful-paint': { numericValue: overrides.lcp ?? 1200 },
    'cumulative-layout-shift': { numericValue: overrides.cls ?? 0.02 },
    'total-blocking-time': { numericValue: overrides.tbt ?? 50 },
    'max-potential-fid': { numericValue: overrides.fid ?? 80 },
    'first-contentful-paint': { numericValue: overrides.fcp ?? 800 },
    'server-response-time': { numericValue: overrides.ttfb ?? 120 },
  };
  if (overrides.inp !== undefined) {
    audits['interaction-to-next-paint'] = { numericValue: overrides.inp };
  }
  return {
    finalDisplayedUrl: overrides.url ?? 'http://127.0.0.1:9222/',
    audits,
  };
}

describe('Lighthouse performance budget checker (scripts/check-lighthouse-budget.mjs)', () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'lh-budget-test-'));
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('passes when LCP, FID/INP, and CLS are within performance-budgets.json thresholds', async () => {
    await fs.writeFile(
      path.join(tmpDir, 'lhr-1.json'),
      JSON.stringify(makeLhr({ lcp: 1800, cls: 0.05, tbt: 120, fid: 90 })),
    );

    const output = execFileSync(process.execPath, [SCRIPT_PATH, BUDGET_PATH, tmpDir], {
      encoding: 'utf8',
    });

    expect(output).toContain('Lighthouse Core Web Vitals Budget Check');
    expect(output).toContain('| `http://127.0.0.1:9222/` | LCP | 1800ms | <= 2500ms | PASS |');
    expect(output).toContain('| `http://127.0.0.1:9222/` | CLS | 0.05 | <= 0.1 | PASS |');
  });

  it('fails with non-zero exit code when LCP exceeds budget (2500ms)', async () => {
    await fs.writeFile(
      path.join(tmpDir, 'lhr-1.json'),
      JSON.stringify(makeLhr({ lcp: 3100, cls: 0.02, tbt: 40, fid: 60 })),
    );

    let failed = false;
    let stderr = '';
    try {
      execFileSync(process.execPath, [SCRIPT_PATH, BUDGET_PATH, tmpDir], {
        encoding: 'utf8',
        stdio: 'pipe',
      });
    } catch (err: unknown) {
      failed = true;
      stderr = (err as { stderr?: string }).stderr ?? '';
    }

    expect(failed).toBe(true);
    expect(stderr).toContain('LCP: 3100ms > 2500ms');
  });

  it('fails with non-zero exit code when CLS exceeds budget (0.1)', async () => {
    await fs.writeFile(
      path.join(tmpDir, 'lhr-1.json'),
      JSON.stringify(makeLhr({ lcp: 1200, cls: 0.22, tbt: 40, fid: 60 })),
    );

    let failed = false;
    let stderr = '';
    try {
      execFileSync(process.execPath, [SCRIPT_PATH, BUDGET_PATH, tmpDir], {
        encoding: 'utf8',
        stdio: 'pipe',
      });
    } catch (err: unknown) {
      failed = true;
      stderr = (err as { stderr?: string }).stderr ?? '';
    }

    expect(failed).toBe(true);
    expect(stderr).toContain('CLS: 0.22 > 0.1');
  });

  it('fails with non-zero exit code when INP or TBT exceeds budget (200ms)', async () => {
    await fs.writeFile(
      path.join(tmpDir, 'lhr-1.json'),
      JSON.stringify(makeLhr({ lcp: 1200, cls: 0.02, inp: 350, tbt: 260 })),
    );

    let failed = false;
    let stderr = '';
    try {
      execFileSync(process.execPath, [SCRIPT_PATH, BUDGET_PATH, tmpDir], {
        encoding: 'utf8',
        stdio: 'pipe',
      });
    } catch (err: unknown) {
      failed = true;
      stderr = (err as { stderr?: string }).stderr ?? '';
    }

    expect(failed).toBe(true);
    expect(stderr).toContain('INP: 350ms > 200ms');
  });
});
