/** Blocking documentation gate: README, CHANGELOG and CI workflow presence + freshness. */
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export interface DocsGateOptions {
  readonly root: string;
  readonly changedFiles?: readonly string[];
  readonly requiredSections?: readonly string[];
}

