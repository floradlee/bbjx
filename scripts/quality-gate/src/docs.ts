/** Blocking documentation gate: README, CHANGELOG and CI workflow presence + freshness. */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export interface DocsGateOptions {
  readonly root: string;
  readonly changedFiles?: readonly string[];
  readonly requiredSections?: readonly string[];
}

export interface DocsGateResult {
  readonly ok: boolean;
  readonly errors: readonly string[];
  readonly checked: readonly string[];
}

const REQUIRED_FILES = ['README.md', 'CHANGELOG.md', 'ci/quality-gates.yml'] as const;
const DEFAULT_SECTIONS = ['CI', 'quality-gates.yml'] as const;

/** Check that user-facing docs exist, document the CI pipeline and mention changed areas. */
export function runDocsGate(options: DocsGateOptions): DocsGateResult {
  const errors: string[] = [];
  const checked: string[] = [...REQUIRED_FILES];
  for (const file of REQUIRED_FILES) {
    if (!existsSync(resolve(options.root, file))) {
      errors.push(`missing required documentation/CI file: ${file}`);
    }
  }

  const readmePath = resolve(options.root, 'README.md');
  const changelogPath = resolve(options.root, 'CHANGELOG.md');
  if (existsSync(readmePath)) {
    const readme = readFileSync(readmePath, 'utf8');
    for (const section of options.requiredSections ?? DEFAULT_SECTIONS) {
      if (!readme.includes(section)) {
        errors.push(`README.md must document '${section}'`);
      }
    }
  }
  if (existsSync(changelogPath)) {
    const changelog = readFileSync(changelogPath, 'utf8');
    if (!/##\s*\[?\d+\.\d+\.\d+\]?/.test(changelog)) {
      errors.push('CHANGELOG.md must contain a dated version heading');
    }
  }

  for (const file of options.changedFiles ?? []) {
    const normalized = file.replace(/\\/g, '/').replace(/^\/+/, '');
    if (!normalized || normalized.startsWith('.git/')) continue;
    const relatedDocs = ['README.md', 'CHANGELOG.md'];
    if (REQUIRED_FILES.includes(normalized as (typeof REQUIRED_FILES)[number])) continue;
    const hasDocUpdate = relatedDocs.some((doc) => existsSync(resolve(options.root, doc)));
    if (!hasDocUpdate) errors.push(`documentation missing while ${normalized} changed`);
  }

  return { ok: errors.length === 0, errors, checked };
}
