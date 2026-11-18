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

export interface SimilarSlugOptions {
  readonly enabled: boolean;
  readonly severity: LintSeverity;
  readonly hashSuffixPattern: string;
  readonly minStemLength: number;
  readonly maxEditDistance: number;
  readonly minPrefixLength: number;
}

export interface InternalReferenceOptions {
  readonly enabled: boolean;
  readonly severity: LintSeverity;
  readonly allowExternal: boolean;
  readonly allowAnchors: boolean;
  readonly allowMailto: boolean;
}

