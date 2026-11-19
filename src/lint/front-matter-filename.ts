/** Check that front matter metadata agrees with the document's file path and redirects. */
import type { FrontMatterFilenameOptions, LintDocument, LintIssue } from './types.ts';

export interface PathMetadata {
  readonly year: string;
  readonly topic: string;
  readonly source: string;
  readonly slug: string;
  readonly filename: string;
}

/** Parse content/<year>/<topic>/<source>/<slug>.md into its path components. */
export function parseContentPath(docPath: string): PathMetadata | null {
  const normalized = docPath.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  const parts = normalized.split('/');
  if (parts.length !== 5 || !parts[4].endsWith('.md')) return null;
  return {
    year: parts[1],
    topic: parts[2],
    source: parts[3],
    slug: parts[4].slice(0, -3),
    filename: parts[4],
  };
}

export function checkFrontMatterFilename(
  documents: readonly LintDocument[],
  options: FrontMatterFilenameOptions,
  /** Optional map from target path to original basename (from config/redirects.json). */
  originalByPath: ReadonlyMap<string, string> = new Map(),
): LintIssue[] {
  if (!options.enabled) return [];
  const issues: LintIssue[] = [];
  for (const doc of documents) {
    const meta = parseContentPath(doc.path);
    if (!meta) {
      issues.push({
        rule: 'frontMatterFilename',
        severity: options.severity,
        code: 'UNEXPECTED_CONTENT_PATH',
        message: 'Document path does not match content/<year>/<topic>/<source>/<slug>.md',
        file: doc.path,
      });
      continue;
    }
    for (const field of options.check) {
      const expected = field === 'original' ? originalByPath.get(doc.path) : meta[field];
      if (expected === undefined) continue;
      const actual = doc.fields[field];
      if (actual === undefined || String(actual) === expected) continue;
      issues.push({
        rule: 'frontMatterFilename',
        severity: options.severity,
        code: `${field.toUpperCase()}_MISMATCH`,
        message: `Front matter '${field}' ('${actual}') disagrees with filename ('${expected}')`,
        file: doc.path,
      });
    }
    if (options.check.includes('original') && !originalByPath.has(doc.path)) {
      const title = doc.fields.title?.trim();
      const original = doc.fields.original?.trim();
      if (title && original && !original.includes(title)) {
        issues.push({
          rule: 'frontMatterFilename',
          severity: options.severity,
          code: 'ORIGINAL_MISMATCH',
          message: `Front matter 'original' ('${original}') does not contain title ('${title}')`,
          file: doc.path,
        });
      }
    }
  }
  return issues;
}
