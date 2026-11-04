/**
 * Shared filename grammar types and structured parse error definitions.
 *
 * Canonical root document shape:
 *   {<YEAR>[栏目标题：]<标题>[-<来源>].md
 */

export const MARKDOWN_EXTENSION = '.md';
export const EXPECTED_YEAR = '2026';
export const FULLWIDTH_COLON = '：';
export const SOURCE_SEPARATOR = '-';
export const LEADING_BRACE = '{';

export type AnomalyCode =
  | 'MISSING_LEADING_BRACE'
  | 'MISSING_YEAR'
  | 'UNEXPECTED_YEAR'
  | 'EMPTY_TITLE'
  | 'EMPTY_SOURCE'
  | 'EMPTY_SECTION'
  | 'MISSING_SOURCE_SEPARATOR'
  | 'UNSAFE_CHARACTERS'
  | 'EMPTY_BASENAME';

export type FilenameParseErrorCode =
  | 'INVALID_INPUT'
  | 'EMPTY_BASENAME'
  | 'NOT_MARKDOWN'
  | 'PATH_SEPARATOR_IN_BASENAME'
  | 'ILLEGAL_PATH_CHARS'
  | 'MISSING_SOURCE';

export interface ParseErrorDetail {
  /** Machine-readable classification of the failure. */
  readonly code: FilenameParseErrorCode;
  /** Human-readable explanation. */
  readonly message: string;
  /** The exact input (or derived fragment) that failed. */
  readonly input: string;
  /** Non-fatal findings collected before a fatal failure, when available. */
  readonly anomalies?: readonly AnomalyCode[];
}

/** Thrown when a filename cannot be parsed at all (as opposed to anomalies). */
export class FilenameParseError extends Error {
  readonly code: FilenameParseErrorCode;
  readonly input: string;
  readonly anomalies: readonly AnomalyCode[];

  constructor(detail: ParseErrorDetail) {
    super(detail.message);
    this.name = 'FilenameParseError';
    this.code = detail.code;
    this.input = detail.input;
    this.anomalies = detail.anomalies ?? [];
  }

  /** Structured representation suitable for JSON diagnostics or reports. */
  toJSON(): ParseErrorDetail {
    return {
      code: this.code,
      message: this.message,
      input: this.input,
      ...(this.anomalies.length > 0 ? { anomalies: [...this.anomalies] } : {}),
    };
  }
}

export interface ParsedFilename {
  /** Original basename, unchanged. */
  readonly original: string;
  readonly hasLeadingBrace: boolean;
  readonly year: string | null;
  /** Column heading, null when absent (no "：" was present). */
  readonly section: string | null;
  readonly title: string;
  /** Source/publication suffix, null when no "-" separator exists. */
  readonly source: string | null;
  /** Non-fatal validation findings, ordered by detection. */
  readonly anomalies: readonly AnomalyCode[];
  /** True when no anomalies were detected. */
  readonly valid: boolean;
}

export interface ParseFilenameOptions {
  /** Expected 4-digit year; defaults to EXPECTED_YEAR. */
  readonly expectedYear?: string;
  /**
   * When true, reject path separators in the basename with a structured
   * PATH_SEPARATOR_IN_BASENAME error instead of reporting UNSAFE_CHARACTERS.
   */
  readonly strictBasename?: boolean;
}

export interface MigrationMapping {
  readonly original: string;
  readonly target: string;
  readonly targetPath: string;
  readonly year: string;
  readonly section: string | null;
  readonly title: string;
  readonly source: string | null;
  readonly anomalies: readonly AnomalyCode[];
  readonly contentHash: string;
  readonly sizeBytes: number;
  readonly collisionGroup: string | null;
  readonly renameRequired: boolean;
}

export interface InventoryReport {
  readonly generatedAt: string;
  readonly root: string;
  readonly totalMarkdownFiles: number;
  readonly scannedFiles: number;
  readonly validFiles: number;
  readonly filesWithAnomalies: number;
  readonly yearCounts: Readonly<Record<string, number>>;
  readonly sectionCount: number;
  readonly sourceCount: number;
  readonly anomalyCounts: Readonly<Record<string, number>>;
  readonly collisionCount: number;
  readonly files: readonly ParsedFilename[];
}

export interface MigrationReport {
  readonly generatedAt: string;
  readonly strategy: string;
  readonly targetDirectory: string;
  readonly totalMappings: number;
  readonly collisionGroups: number;
  readonly mappings: readonly MigrationMapping[];
}
