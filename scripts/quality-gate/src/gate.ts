/** Quality gate orchestrator: writes validation + test summary artifacts and enforces blocks. */
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runDocsGate, type DocsGateOptions } from './docs.ts';
import { formatTestSummary, parseTapOutput } from './tests.ts';
import { runValidationGate, type ValidationGateOptions } from './validation.ts';
import type { GateResult, GateName, QualitySummary } from './types.ts';

export interface QualityGateOptions extends ValidationGateOptions {
  readonly docs?: DocsGateOptions;
  readonly testPattern?: readonly string[];
  readonly skipTests?: boolean;
}

export interface QualityGateOutcome {
  readonly summary: QualitySummary;
  readonly results: readonly GateResult[];
  readonly validationText: string;
  readonly testsText: string;
}

const DEFAULT_TEST_PATTERN = [
  'scripts/content-migration/test/*.test.ts',
  'scripts/filename-normalizer/test/*.test.ts',
  'scripts/quality-gate/test/*.test.ts',
];

function writeJson(path: string, value: unknown): void {
  mkdirSync(resolve(path, '..'), { recursive: true });
  writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
}

/** Build a gate entry with consistent fields. */
export function makeGate(
  name: GateName,
  status: GateResult['status'],
  summary: string,
  details: readonly string[],
  durationMs: number,
  reportPath?: string,
): GateResult {
  return { name, status, blocking: status === 'fail', durationMs, summary, details, reportPath };
}

/** Run all gates and write machine-readable reports under reportsDir. */
