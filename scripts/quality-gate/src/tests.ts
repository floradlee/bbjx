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
