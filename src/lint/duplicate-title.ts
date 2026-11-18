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

export function checkDuplicateTitles(
  documents: readonly LintDocument[],
  options: DuplicateTitleOptions,
): LintIssue[] {
  if (!options.enabled) return [];
  const groups = new Map<string, LintDocument[]>();
  for (const doc of documents) {
    const title = doc.fields.title?.trim() ?? '';
    if (title.length < options.minTitleLength) continue;
    const key = normalizeTitle(title, options.normalize);
    if (!key) continue;
    const group = groups.get(key);
    if (group) group.push(doc);
    else groups.set(key, [doc]);
  }
  const issues: LintIssue[] = [];
  for (const [key, group] of groups) {
    if (group.length < 2) continue;
    for (const doc of group) {
      issues.push({
        rule: 'duplicateTitle',
        severity: options.severity,
        code: 'DUPLICATE_TITLE',
        message: `Duplicate title '${doc.fields.title}' (normalized: '${key}')`,
        file: doc.path,
        related: group.filter((d) => d.path !== doc.path).map((d) => d.path),
      });
    }
  }
  return issues;
}
