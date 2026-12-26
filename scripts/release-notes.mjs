#!/usr/bin/env node
/**
 * Release notes + semver check for tag pushes (#1656).
 *
 * Collects the pull requests merged since the previous tag, groups them by
 * label (breaking-change, enhancement, bug, documentation) and checks that the
 * new tag's version bump matches the most significant change:
 *   breaking-change → major, enhancement → minor, bug/other → patch.
 *
 * Usage: node scripts/release-notes.mjs <newTag> <previousTag|""> <prs.json> <out.md>
 * prs.json is an array of { number, title, labels: [{ name }] }.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const SECTIONS = [
  { label: 'breaking-change', title: '💥 Breaking changes', bump: 'major' },
  { label: 'enhancement', title: '✨ Features', bump: 'minor' },
  { label: 'bug', title: '🐛 Bug fixes', bump: 'patch' },
  { label: 'documentation', title: '📝 Documentation', bump: 'patch' },
];

export function parseVersion(tag) {
  const match = /^v?(\d+)\.(\d+)\.(\d+)(?:-[0-9A-Za-z.-]+)?$/.exec(String(tag || '').trim());
  if (!match) return null;
  return { major: Number(match[1]), minor: Number(match[2]), patch: Number(match[3]) };
}

/** The bump between two versions: major, minor, patch or none. */
export function actualBump(previous, next) {
  if (!previous) return 'initial';
  if (next.major !== previous.major) return next.major > previous.major ? 'major' : 'invalid';
  if (next.minor !== previous.minor) return next.minor > previous.minor ? 'minor' : 'invalid';
  if (next.patch !== previous.patch) return next.patch > previous.patch ? 'patch' : 'invalid';
  return 'none';
}

/** The bump the merged PRs require. */
export function requiredBump(prs) {
  const labels = new Set(prs.flatMap((pr) => (pr.labels || []).map((l) => (typeof l === 'string' ? l : l.name))));
  if (labels.has('breaking-change')) return 'major';
  if (labels.has('enhancement')) return 'minor';
  return prs.length ? 'patch' : 'none';
}

const RANK = { none: 0, patch: 1, minor: 2, major: 3 };

/**
 * Enforces semver: the tag must bump exactly the part the changes require.
 * (Before 1.0.0, a breaking change may bump minor, per semver §4.)
 */
export function checkSemver(previousTag, newTag, prs) {
  const next = parseVersion(newTag);
  if (!next) return { ok: false, message: `Tag "${newTag}" is not a semver version (vX.Y.Z).` };
  const previous = previousTag ? parseVersion(previousTag) : null;
  const actual = actualBump(previous, next);
  const required = requiredBump(prs);
  if (actual === 'initial') return { ok: true, message: `First release ${newTag}.`, required, actual };
  if (actual === 'invalid' || actual === 'none') {
    return { ok: false, message: `${newTag} does not increase the version after ${previousTag}.`, required, actual };
  }
  const preOneBreaking = previous.major === 0 && required === 'major' && actual === 'minor';
  if (RANK[actual] !== RANK[required] && !preOneBreaking && !(required === 'none' && actual === 'patch')) {
    return {
      ok: false,
      message: `${newTag} is a ${actual} bump, but the merged PRs require a ${required} bump (breaking-change → major, enhancement → minor, bug → patch).`,
      required,
      actual,
    };
  }
  return { ok: true, message: `${newTag} is a valid ${actual} bump.`, required, actual };
}

export function renderNotes(newTag, previousTag, prs, repo) {
  const used = new Set();
  const lines = [`## ${newTag}`, ''];
  for (const section of SECTIONS) {
    const items = prs.filter(
      (pr) => !used.has(pr.number) && (pr.labels || []).some((l) => (typeof l === 'string' ? l : l.name) === section.label),
    );
    if (!items.length) continue;
    lines.push(`### ${section.title}`, '');
    for (const pr of items) {
      used.add(pr.number);
      lines.push(`- ${pr.title} (#${pr.number})`);
    }
    lines.push('');
  }
  const rest = prs.filter((pr) => !used.has(pr.number));
  if (rest.length) {
    lines.push('### Other changes', '');
    for (const pr of rest) lines.push(`- ${pr.title} (#${pr.number})`);
    lines.push('');
  }
  if (!prs.length) lines.push('_No pull requests merged since the previous release._', '');
  if (previousTag && repo) lines.push(`**Full changelog:** https://github.com/${repo}/compare/${previousTag}...${newTag}`);
  return lines.join('\n').trim() + '\n';
}

function main() {
  const [newTag, previousTag, prsFile, outFile] = process.argv.slice(2);
  const prs = JSON.parse(readFileSync(prsFile, 'utf8'));
  const result = checkSemver(previousTag || null, newTag, prs);
  console.log(result.message);
  if (!result.ok) process.exit(1);
  writeFileSync(outFile, renderNotes(newTag, previousTag || null, prs, process['env'].GITHUB_REPOSITORY));
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) main();
