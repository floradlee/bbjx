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
export function runQualityGate(options: QualityGateOptions): QualityGateOutcome {
  const started = Date.now();
  const reportsDir = resolve(options.reportsDir);
  const validationPath = resolve(reportsDir, 'validation-summary.json');
  const testsPath = resolve(reportsDir, 'test-summary.json');
  const qualityPath = resolve(reportsDir, 'quality-summary.json');
  const results: GateResult[] = [];

  let inventoryResult: ReturnType<typeof runValidationGate> | null = null;
  let validationMs = 0;
  try {
    const t0 = Date.now();
    inventoryResult = runValidationGate(options);
    validationMs = Date.now() - t0;
    results.push(makeGate(
      'inventory',
      'pass',
      `Inventory generated: ${inventoryResult.summary.inventory.totalMarkdownFiles} files, ` +
        `${inventoryResult.summary.inventory.collisionCount} collision(s)`,
      [inventoryResult.generated.inventoryPath, inventoryResult.generated.migrationPath],
      validationMs,
      'reports/inventory.json',
    ));
    const validationErrors = inventoryResult.errors;
    results.push(makeGate(
      'validation',
      validationErrors.length > 0 ? 'fail' : 'pass',
      validationErrors.length > 0
        ? `${validationErrors.length} blocking validation error(s)`
        : 'Validation passed: inventory, redirects, content tree and lint',
      validationErrors,
      validationMs,
      'reports/validation-summary.json',
    ));
    writeJson(validationPath, inventoryResult.summary);
  } catch (error) {
    results.push(makeGate('inventory', 'fail', `Inventory generation failed: ${String(error)}`, [String(error)], Date.now() - t0Of(started)));
    results.push(makeGate('validation', 'fail', 'Validation skipped due to inventory failure', [String(error)], 0));
  }

  const lintReport = inventoryResult?.lint;
  if (lintReport) {
    const warningCount = lintReport.warningCount;
    results.push(makeGate(
      'lint',
      lintReport.ok ? (warningCount > 0 ? 'warn' : 'pass') : 'fail',
      `Lint: ${lintReport.errorCount} error(s), ${warningCount} warning(s) over ${lintReport.documentCount} documents`,
      lintReport.issues.map((issue) => `[${issue.severity}] ${issue.code} ${issue.file}: ${issue.message}`),
      validationMs,
      'reports/validation-summary.json',
    ));
  } else {
    results.push(makeGate('lint', 'fail', 'Lint did not run', ['Validation gate failed before lint'], 0));
  }

  let testsText = '';
  if (options.skipTests) {
    results.push(makeGate('tests', 'warn', 'Tests skipped by option', ['--skip-tests'], 0));
  } else {
    const t0 = Date.now();
    try {
      const output = execFileSync(
        process.execPath,
        ['--test', '--test-reporter=tap', ...(options.testPattern ?? DEFAULT_TEST_PATTERN)],
        { cwd: options.root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 120_000 },
      );
      const { summary } = parseTapOutput(output);
      testsText = formatTestSummary(summary);
      writeJson(testsPath, summary);
      results.push(makeGate(
        'tests',
        summary.ok ? 'pass' : 'fail',
        `${summary.totals.pass}/${summary.totals.tests} tests passed across ${summary.totals.suites} suites`,
        summary.suites.filter((suite) => suite.fail > 0).flatMap((suite) => suite.failures),
        Date.now() - t0,
        'reports/test-summary.json',
      ));
    } catch (error) {
      const output = [
        String((error as { stdout?: string | Buffer }).stdout ?? ''),
        String((error as { stderr?: string | Buffer }).stderr ?? ''),
      ].join('\n');
      testsText = output;
      const { summary } = parseTapOutput(output);
      writeJson(testsPath, summary);
      results.push(makeGate(
        'tests',
        'fail',
        `Unit tests failed (${summary.totals.fail} failing)`,
        summary.suites.filter((suite) => suite.fail > 0).flatMap((suite) => suite.failures).slice(0, 20),
        Date.now() - t0,
        'reports/test-summary.json',
      ));
    }
  }

  const t0 = Date.now();
  const docs = runDocsGate({ root: options.root, ...options.docs });
  results.push(makeGate(
    'docs',
    docs.ok ? 'pass' : 'fail',
    docs.ok ? 'README, CHANGELOG and CI workflow checks passed' : `${docs.errors.length} documentation gate error(s)`,
    docs.errors,
    Date.now() - t0,
  ));

  const blockingFailures = results.filter((gate) => gate.blocking).length;
  const summary: QualitySummary = {
    generatedAt: new Date().toISOString(),
    ok: blockingFailures === 0,
    blockingFailures,
    gates: results,
    validationPath: 'reports/validation-summary.json',
    testsPath: 'reports/test-summary.json',
  };
  writeJson(qualityPath, summary);

  const validationText = formatValidationText(results, summary);
  return { summary, results, validationText, testsText };
}

function t0Of(started: number): number {
  return Math.max(0, Date.now() - started);
}

export function formatValidationText(results: readonly GateResult[], summary: QualitySummary): string {
  const lines = ['Quality gates:'];
  for (const gate of results) {
    const tag = gate.status.toUpperCase().padEnd(4);
    lines.push(`  [${tag}] ${gate.name}: ${gate.summary}`);
    for (const detail of gate.details.slice(0, 12)) lines.push(`      ${detail}`);
    if (gate.details.length > 12) lines.push(`      ... (${gate.details.length - 12} more)`);
  }
  lines.push(
    summary.ok
      ? `QUALITY GATES OK (${results.length} gates)`
      : `QUALITY GATES FAILED (${summary.blockingFailures} blocking gate(s))`,
  );
  return lines.join('\n');
}

function parseFlags(argv: readonly string[]): { root: string; reportsDir: string; skipTests: boolean } {
  const flags = new Map<string, string>();
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith('--')) continue;
    const [key, inlineValue] = arg.slice(2).split('=', 2);
    flags.set(key, inlineValue ?? argv[++i] ?? '');
  }
  return {
    root: resolve(flags.get('root') ?? '.'),
    reportsDir: resolve(flags.get('reports-dir') ?? 'reports'),
    skipTests: flags.has('skip-tests'),
  };
}

function main(argv: readonly string[]): void {
  const options = parseFlags(argv);
  const outcome = runQualityGate({
    root: options.root,
    reportsDir: options.reportsDir,
    skipTests: options.skipTests,
  });
  process.stdout.write(`${outcome.validationText}\n`);
  if (outcome.testsText) process.stdout.write(`${outcome.testsText}\n`);
  if (!outcome.summary.ok) process.exitCode = 1;
}

const entry = process.argv[1]?.replace(/\\/g, '/');
if (entry && import.meta.url.endsWith(entry.slice(entry.lastIndexOf('/') + 1))) {
  main(process.argv.slice(2));
}
