/** Detect duplicate article titles (exact or punctuation-insensitive). */
import type { DuplicateTitleOptions, LintDocument, LintIssue } from './types.ts';

export function normalizeTitle(
  title: string,
  mode: DuplicateTitleOptions['normalize'],
): string {
  const trimmed = title.trim().toLowerCase();
  return mode === 'punctuation-insensitive'
    ? trimmed.replace(/[\s\p{P}\p{S}]+/gu, '')
    : trimmed;
}
