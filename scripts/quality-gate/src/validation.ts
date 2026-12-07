/** Blocking validation gate: inventory generation, redirect integrity and lint. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { generateReports, type GeneratedReports } from '../../inventory/src/cli.ts';
import { buildInventory } from '../../inventory/src/inventory.ts';
import { validateContentTree, validateRedirectMap, type RedirectMap } from '../../content-migration/src/migrate.ts';
import { lintContent, type LintReport } from '../../../src/lint/index.ts';
import type { ValidationSummary } from './types.ts';

export interface ValidationGateOptions {
  readonly root: string;
  readonly reportsDir: string;
  readonly targetDirectory?: string;
  readonly generatedAt?: string;
  readonly redirectsPath?: string;
}

export interface ValidationGateResult {
  readonly summary: ValidationSummary;
  readonly generated: GeneratedReports;
  readonly lint: LintReport;
  readonly errors: readonly string[];
}
