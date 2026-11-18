/** Types for the content consistency linter. */

export type LintRuleName =
  | 'duplicateTitle'
  | 'similarSlug'
  | 'internalReference'
  | 'frontMatterFilename';

export type LintSeverity = 'error' | 'warning';

export interface DuplicateTitleOptions {
  readonly enabled: boolean;
  readonly severity: LintSeverity;
  readonly normalize: 'exact' | 'punctuation-insensitive';
  readonly minTitleLength: number;
}

