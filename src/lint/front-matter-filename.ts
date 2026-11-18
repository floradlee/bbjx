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

