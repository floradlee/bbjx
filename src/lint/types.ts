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

export interface FrontMatterFilenameOptions {
  readonly enabled: boolean;
  readonly severity: LintSeverity;
  readonly check: readonly ('topic' | 'source' | 'slug' | 'year' | 'original')[];
}

export interface LintRuleOptionsMap {
  readonly duplicateTitle: DuplicateTitleOptions;
  readonly similarSlug: SimilarSlugOptions;
  readonly internalReference: InternalReferenceOptions;
  readonly frontMatterFilename: FrontMatterFilenameOptions;
}

export interface LintRulesConfig {
  readonly version: number;
  readonly root: string;
  readonly rules: LintRuleOptionsMap;
}

export interface LintIssue {
  readonly rule: LintRuleName;
  readonly severity: LintSeverity;
  readonly code: string;
  readonly message: string;
  readonly file: string;
  readonly related?: readonly string[];
  readonly reference?: string;
}

export interface LintDocument {
  /** Root-relative POSIX path, e.g. content/2026/栏目/来源/<slug>.md */
  readonly path: string;
  readonly fields: Readonly<Record<string, string>>;
  readonly body: string;
}

export interface LintReport {
  readonly root: string;
  readonly documentCount: number;
  readonly issues: readonly LintIssue[];
  readonly errorCount: number;
  readonly warningCount: number;
  readonly byRule: Readonly<Record<LintRuleName, number>>;
  readonly ok: boolean;
}

export interface LintOptions {
  readonly root?: string;
  readonly config?: Partial<LintRulesConfig>;
  readonly configPath?: string;
  readonly only?: readonly LintRuleName[];
}
