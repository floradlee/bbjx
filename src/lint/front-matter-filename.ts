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
