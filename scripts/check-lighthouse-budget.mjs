import { readdir, readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));

function resolvePath(target) {
  return target.startsWith('/') ? target : join(ROOT, target);
}

/**
 * Extracts a numeric budget threshold from `performance-budgets.json`.
 */
export function getBudgetMap(budgetsJson) {
  const map = new Map();
  for (const entry of budgetsJson.budgets ?? []) {
    if (entry && typeof entry.metric === 'string' && typeof entry.good === 'number') {
      map.set(entry.metric.toUpperCase(), {
        good: entry.good,
        needsImprovement:
          typeof entry.needsImprovement === 'number' ? entry.needsImprovement : entry.good,
      });
    }
  }
  return map;
}

/**
 * Evaluates a single Lighthouse JSON Result (LHR) against the Web Vitals
 * budgets defined in `performance-budgets.json`.
 *
 * Enforced metrics (PR fails when exceeded):
 *  - LCP  (largest-contentful-paint) <= budgets.LCP.good
 *  - CLS  (cumulative-layout-shift)  <= budgets.CLS.good
 *  - FID / INP:
 *      - Uses `interaction-to-next-paint` when present (<= budgets.INP.good)
 *      - Uses `max-potential-fid` / `total-blocking-time` lab proxies
 *        (<= budgets.INP.good for TBT, <= budgets.FID.needsImprovement for max-potential-fid)
 */
export function evaluateLhrAgainstBudgets(lhr, budgetMap) {
  const audits = lhr?.audits ?? {};
  const url = lhr?.finalDisplayedUrl || lhr?.requestedUrl || 'unknown';

  const lcpBudget = budgetMap.get('LCP')?.good ?? 2500;
  const clsBudget = budgetMap.get('CLS')?.good ?? 0.1;
  const inpBudget = budgetMap.get('INP')?.good ?? 200;
  const fidBudget = budgetMap.get('FID')?.needsImprovement ?? 300;
  const fcpBudget = budgetMap.get('FCP')?.good ?? 1800;
  const ttfbBudget = budgetMap.get('TTFB')?.good ?? 800;

  const checks = [];

  // 1. LCP (enforced)
  const lcpValue = audits['largest-contentful-paint']?.numericValue;
  if (typeof lcpValue === 'number') {
    checks.push({
      metric: 'LCP',
      value: Math.round(lcpValue),
      unit: 'ms',
      budget: lcpBudget,
      enforced: true,
      passed: lcpValue <= lcpBudget,
    });
  } else {
    checks.push({
      metric: 'LCP',
      value: null,
      unit: 'ms',
      budget: lcpBudget,
      enforced: true,
      passed: false,
      note: 'Metric missing from Lighthouse report',
    });
  }

  // 2. FID / INP (enforced)
  const inpValue = audits['interaction-to-next-paint']?.numericValue;
  const maxFidValue = audits['max-potential-fid']?.numericValue;
  const tbtValue = audits['total-blocking-time']?.numericValue;

  if (typeof inpValue === 'number') {
    checks.push({
      metric: 'INP',
      value: Math.round(inpValue),
      unit: 'ms',
      budget: inpBudget,
      enforced: true,
      passed: inpValue <= inpBudget,
    });
  } else if (typeof maxFidValue === 'number') {
    checks.push({
      metric: 'FID (max-potential-fid)',
      value: Math.round(maxFidValue),
      unit: 'ms',
      budget: fidBudget,
      enforced: true,
      passed: maxFidValue <= fidBudget,
    });
  }

  if (typeof tbtValue === 'number') {
    checks.push({
      metric: 'INP proxy (TBT)',
      value: Math.round(tbtValue),
      unit: 'ms',
      budget: inpBudget,
      enforced: true,
      passed: tbtValue <= inpBudget,
    });
  } else if (typeof inpValue !== 'number' && typeof maxFidValue !== 'number') {
    checks.push({
      metric: 'FID/INP',
      value: null,
      unit: 'ms',
      budget: inpBudget,
      enforced: true,
      passed: false,
      note: 'No FID, INP, or TBT metric present in Lighthouse report',
    });
  }

  // 3. CLS (enforced)
  const clsValue = audits['cumulative-layout-shift']?.numericValue;
  if (typeof clsValue === 'number') {
    checks.push({
      metric: 'CLS',
      value: Number(clsValue.toFixed(4)),
      unit: '',
      budget: clsBudget,
      enforced: true,
      passed: clsValue <= clsBudget,
    });
  } else {
    checks.push({
      metric: 'CLS',
      value: null,
      unit: '',
      budget: clsBudget,
      enforced: true,
      passed: false,
      note: 'Metric missing from Lighthouse report',
    });
  }

  // 4. Informational Web Vitals from performance-budgets.json (FCP, TTFB)
  const fcpValue = audits['first-contentful-paint']?.numericValue;
  if (typeof fcpValue === 'number') {
    checks.push({
      metric: 'FCP',
      value: Math.round(fcpValue),
      unit: 'ms',
      budget: fcpBudget,
      enforced: false,
      passed: fcpValue <= fcpBudget,
    });
  }

  const ttfbValue = audits['server-response-time']?.numericValue;
  if (typeof ttfbValue === 'number') {
    checks.push({
      metric: 'TTFB',
      value: Math.round(ttfbValue),
      unit: 'ms',
      budget: ttfbBudget,
      enforced: false,
      passed: ttfbValue <= ttfbBudget,
    });
  }

  const violations = checks.filter((c) => c.enforced && !c.passed);

  return {
    url,
    checks,
    violations,
    passed: violations.length === 0,
  };
}

/**
 * Formats evaluation results as a Markdown table suitable for PR / CI summaries.
 */
export function formatMarkdownSummary(results) {
  const lines = [
    '### Lighthouse Core Web Vitals Budget Check',
    '',
    '| URL | Metric | Measured | Budget | Status |',
    '|-----|--------|----------|--------|--------|',
  ];

  for (const res of results) {
    for (const check of res.checks) {
      const measured =
        check.value === null ? 'missing' : `${check.value}${check.unit}`;
      const limit = `<= ${check.budget}${check.unit}`;
      const status = check.passed
        ? 'PASS'
        : check.enforced
          ? 'FAIL (exceeds budget)'
          : 'WARN';
      lines.push(`| \`${res.url}\` | ${check.metric} | ${measured} | ${limit} | ${status} |`);
    }
  }

  return lines.join('\n');
}

export async function runLighthouseBudgetCheck(
  budgetFile = 'performance-budgets.json',
  reportDir = '.lighthouseci',
  { summaryOnly = false } = {},
) {
  const budgetPath = resolvePath(budgetFile);
  const budgetsJson = JSON.parse(await readFile(budgetPath, 'utf8'));
  const budgetMap = getBudgetMap(budgetsJson);

  const absReportDir = resolvePath(reportDir);
  const entries = await readdir(absReportDir);
  const lhrFiles = entries
    .filter((name) => name.endsWith('.json') && name.startsWith('lhr-'))
    .sort();

  if (lhrFiles.length === 0) {
    throw new Error(`No Lighthouse JSON reports (lhr-*.json) found in ${absReportDir}`);
  }

  const evaluations = [];
  for (const file of lhrFiles) {
    const raw = await readFile(join(absReportDir, file), 'utf8');
    const lhr = JSON.parse(raw);
    evaluations.push(evaluateLhrAgainstBudgets(lhr, budgetMap));
  }

  const markdown = formatMarkdownSummary(evaluations);
  console.log(markdown);

  const allViolations = evaluations.flatMap((e) =>
    e.violations.map((v) => `${e.url} — ${v.metric}: ${v.value ?? 'missing'}${v.unit} > ${v.budget}${v.unit}`),
  );

  if (!summaryOnly && allViolations.length > 0) {
    console.error('\nLighthouse performance budget check FAILED:');
    for (const v of allViolations) {
      console.error(`  - ${v}`);
    }
    process.exitCode = 1;
  }

  return { passed: allViolations.length === 0, evaluations, violations: allViolations };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const summaryOnly = args.includes('--summary-only');
  const positional = args.filter((a) => !a.startsWith('--'));
  const budgetFile = positional[0] || 'performance-budgets.json';
  const reportDir = positional[1] || '.lighthouseci';

  runLighthouseBudgetCheck(budgetFile, reportDir, { summaryOnly }).catch((err) => {
    console.error(`[lighthouse-budget] ${err.message}`);
    process.exitCode = 1;
  });
}
