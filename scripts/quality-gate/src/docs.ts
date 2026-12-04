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
