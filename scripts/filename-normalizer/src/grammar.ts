/**
 * Backward-compatible entry point for the filename normalizer script.
 *
 * Observed shape:
 *   {<YEAR>[栏目标题：]<标题>[-<来源>].md
 *
 * Components:
 *   - leading brace "{" (artifact of an upstream export)
 *   - 4-digit year (2026 expected; anomalous years such as 2926 are flagged)
 *   - optional section/column heading ending with the fullwidth colon "："
 *   - article title (may itself contain ASCII hyphens, e.g. "聚彩ic-首页")
 *   - trailing source suffix separated by the LAST ASCII hyphen "-"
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
  | 'UNSAFE_CHARACTERS';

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
  readonly valid: boolean;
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

/** Characters that are problematic for cross-platform filenames / tooling. */
const UNSAFE_CHARACTERS_RE = /[\\/:*?"<>|\x00-\x1f]/;

/**
 * Strip only the markdown extension from a basename. Path separators are
 * rejected explicitly rather than silently ignored.
 */
export function stripExtension(basename: string): string {
  if (!basename || basename.includes('/') || basename.includes('\\')) {
    throw new Error(`Expected a plain basename, received: ${basename}`);
  }
  if (!basename.endsWith(MARKDOWN_EXTENSION)) {
    throw new Error(`Expected a ${MARKDOWN_EXTENSION} file, received: ${basename}`);
  }
  return basename.slice(0, -MARKDOWN_EXTENSION.length);
}

/**
 * Parse a root markdown filename into its canonical components.
 * Parsing is tolerant (returns anomalies) so that inventory can report
 * malformed input instead of aborting the whole scan.
 */
export function parseFilename(basename: string): ParsedFilename {
  const stem = stripExtension(basename);
  const anomalies: AnomalyCode[] = [];

  let body = stem;
  const hasLeadingBrace = body.startsWith(LEADING_BRACE);
  if (hasLeadingBrace) {
    body = body.slice(LEADING_BRACE.length);
  } else {
    anomalies.push('MISSING_LEADING_BRACE');
  }

  const yearMatch = body.match(/^(\d{4})/);
  const year = yearMatch ? yearMatch[1] : null;
  if (!year) {
    anomalies.push('MISSING_YEAR');
  } else if (year !== EXPECTED_YEAR) {
    anomalies.push('UNEXPECTED_YEAR');
  }
  let rest = year ? body.slice(year.length) : body;

  let section: string | null = null;
  const colonIndex = rest.indexOf(FULLWIDTH_COLON);
  if (colonIndex >= 0) {
    section = rest.slice(0, colonIndex).trim();
    if (!section) anomalies.push('EMPTY_SECTION');
    rest = rest.slice(colonIndex + FULLWIDTH_COLON.length);
  }

  // Use the LAST hyphen so hyphens inside the title are preserved.
  const separatorIndex = rest.lastIndexOf(SOURCE_SEPARATOR);
  let title: string;
  let source: string | null = null;
  if (separatorIndex >= 0) {
    title = rest.slice(0, separatorIndex).trim();
    source = rest.slice(separatorIndex + SOURCE_SEPARATOR.length).trim();
    if (!source) anomalies.push('EMPTY_SOURCE');
  } else {
    title = rest.trim();
    anomalies.push('MISSING_SOURCE_SEPARATOR');
  }
  if (!title) anomalies.push('EMPTY_TITLE');

  for (const [label, value] of [
    ['section', section],
    ['title', title],
    ['source', source],
  ] as const) {
    if (value !== null && UNSAFE_CHARACTERS_RE.test(value)) {
      anomalies.push('UNSAFE_CHARACTERS');
      break;
    }
  }

  return {
    original: basename,
    hasLeadingBrace,
    year,
    section,
    title,
    source,
    anomalies,
    valid: anomalies.length === 0,
  };
}

/**
 * Normalize parsed components to a deterministic, safe target basename:
 *   <year>/<slug>.md  -> returned here as "<year>__<slug>.md"
 *
 * The slug keeps section (when present), title and source in a stable,
 * colon-free, hyphen-delimited form so every document has a unique addressable
 * canonical identity independent of the upstream "{" artifact.
 */
export function buildCanonicalBasename(parsed: ParsedFilename): string {
  const year = parsed.year ?? 'unknown';
  const parts = [parsed.section, parsed.title, parsed.source].filter(
    (part): part is string => Boolean(part && part.trim()),
  );
  const slug = parts
    .map((part) =>
      part
        .trim()
        .replace(/[\\/:*?"<>|\x00-\x1f]+/g, '_')
        .replace(/\s+/g, '_')
        .replace(/_+/g, '_')
        .replace(/^_|_$/g, ''),
    )
    .filter(Boolean)
    .join('--')
    .toLowerCase();
  return `${year}__${slug || 'untitled'}${MARKDOWN_EXTENSION}`;
}

/** Compute canonical target path within the normalized corpus directory. */
export function buildTargetPath(parsed: ParsedFilename, targetDirectory = 'docs/corpus'): string {
  return `${targetDirectory}/${buildCanonicalBasename(parsed)}`;
}
