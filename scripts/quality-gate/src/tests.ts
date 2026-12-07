/** Parse `node --test` TAP output into a structured, reusable test summary. */
import type { TestSuiteSummary, TestSummary } from './types.ts';

export interface TapParseResult {
  readonly summary: TestSummary;
  readonly diagnostics: readonly string[];
}

function parseCount(line: string, label: string): number {
  const match = line.match(new RegExp(`^# ${label} (\\d+)\\s*$`));
  return match ? Number(match[1]) : 0;
}

function cleanFailureDetails(lines: readonly string[]): string[] {
  const details: string[] = [];
  let collecting = false;
  for (const line of lines) {
    if (/^\s*---\s*$/.test(line) || /^\s*\.\.\.\s*$/.test(line)) continue;
    if (/^\s*Error\b|^AssertionError|^Error \[/.test(line)) {
      collecting = true;
      details.push(line.trim());
      continue;
    }
    if (collecting) {
      if (/^\s*at\s/.test(line) || /^\s*code:|^anomalies:/.test(line)) continue;
      if (line.trim() === '') {
        collecting = false;
        continue;
      }
      if (details.length < 8) details.push(line.trim());
    }
  }
  return details;
}

/**
 * Extract per-suite and total counts plus failure messages from TAP text.
 * Accepts output from `node --test --test-reporter=tap`.
 */
export function parseTapOutput(tap: string, generatedAt = new Date().toISOString()): TapParseResult {
  const lines = tap.replace(/\r\n/g, '\n').split('\n');
  const suites: TestSuiteSummary[] = [];
  let current: {
    name: string;
    tests: number;
    pass: number;
    fail: number;
    cancelled: number;
    skipped: number;
    todo: number;
    failures: string[];
    detailLines: string[];
  } | null = null;

  for (const line of lines) {
    const subtest = line.match(/^# Subtest: (.+)$/);
    if (subtest) {
      if (current) suites.push(finalizeSuite(current));
      current = {
        name: subtest[1].trim(),
        tests: 0,
        pass: 0,
        fail: 0,
        cancelled: 0,
        skipped: 0,
        todo: 0,
        failures: [],
        detailLines: [],
      };
      continue;
    }
    if (!current) continue;
    const ok = line.match(/^(ok|not ok)\s+\d+\s*-\s*(.*)$/);
    if (ok) {
      current.tests += 1;
      if (/^# SKIP/.test(ok[2])) current.skipped += 1;
      else if (/^# TODO/.test(ok[2])) current.todo += 1;
      else if (ok[1] === 'ok') current.pass += 1;
      else {
        current.fail += 1;
        current.failures.push(ok[2].trim());
      }
      continue;
    }
    if (line.startsWith('    ') || line.startsWith('  ')) {
      current.detailLines.push(line);
    }
  }
  if (current) suites.push(finalizeSuite(current));

  const totals = {
    suites: parseCount(tap, 'suites'),
    tests: parseCount(tap, 'tests'),
    pass: parseCount(tap, 'pass'),
    fail: parseCount(tap, 'fail'),
    cancelled: parseCount(tap, 'cancelled'),
    skipped: parseCount(tap, 'skipped'),
    todo: parseCount(tap, 'todo'),
  };
  const summary: TestSummary = {
    generatedAt,
    suites,
    totals,
    ok: totals.fail === 0 && totals.cancelled === 0 && totals.tests > 0,
  };
  return { summary, diagnostics: suites.flatMap((suite) => suite.failures) };
}

function finalizeSuite(suite: {
  name: string;
  tests: number;
  pass: number;
  fail: number;
  cancelled: number;
  skipped: number;
  todo: number;
  failures: string[];
  detailLines: string[];
}): TestSuiteSummary {
  const details = cleanFailureDetails(suite.detailLines);
  return {
    name: suite.name,
    tests: suite.tests,
    pass: suite.pass,
    fail: suite.fail,
    cancelled: suite.cancelled,
    skipped: suite.skipped,
    todo: suite.todo,
    failures: details.length > 0 ? details : suite.failures,
  };
}

export function formatTestSummary(summary: TestSummary): string {
  const { totals } = summary;
  const lines = [
    `Tests: ${totals.tests} total, ${totals.pass} pass, ${totals.fail} fail, ` +
      `${totals.skipped} skipped, ${totals.cancelled} cancelled, ${totals.todo} todo` +
      ` (${totals.suites} suites)`,
  ];
  for (const suite of summary.suites) {
    lines.push(`  ${suite.fail === 0 ? 'PASS' : 'FAIL'} ${suite.name}: ${suite.pass}/${suite.tests}`);
    for (const failure of suite.failures) lines.push(`    - ${failure}`);
  }
  lines.push(summary.ok ? 'TESTS OK' : 'TESTS FAILED');
  return lines.join('\n');
}
