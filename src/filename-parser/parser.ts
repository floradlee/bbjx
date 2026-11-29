import {
  EXPECTED_YEAR,
  FilenameParseError,
  FULLWIDTH_COLON,
  LEADING_BRACE,
  MARKDOWN_EXTENSION,
  SOURCE_SEPARATOR,
  type AnomalyCode,
  type ParsedFilename,
  type ParseFilenameOptions,
} from './types.ts';

/** Characters that are problematic for cross-platform filenames / tooling. */
const UNSAFE_CHARACTERS_RE = /[\\/:*?"<>|\x00-\x1f]/;
const UNSAFE_CHARACTERS_GLOBAL_RE = /[\\/:*?"<>|\x00-\x1f]+/g;

/**
 * Strip only the markdown extension from a basename. Invalid inputs throw a
 * structured FilenameParseError instead of a generic Error.
 */
export function stripExtension(basename: string): string {
  if (typeof basename !== 'string') {
    throw new FilenameParseError({
      code: 'INVALID_INPUT',
      message: `Expected a string basename, received ${typeof basename}`,
      input: String(basename),
    });
  }
  if (!basename) {
    throw new FilenameParseError({
      code: 'EMPTY_BASENAME',
      message: 'Expected a plain basename without path separators',
      input: basename,
    });
  }
  if (basename.includes('/') || basename.includes('\\')) {
    throw new FilenameParseError({
      code: 'PATH_SEPARATOR_IN_BASENAME',
      message: `Expected a plain basename without path separators, received: ${basename}`,
      input: basename,
    });
  }
  if (!basename.endsWith(MARKDOWN_EXTENSION)) {
    throw new FilenameParseError({
      code: 'NOT_MARKDOWN',
      message: `Expected a ${MARKDOWN_EXTENSION} file, received: ${basename}`,
      input: basename,
    });
  }
  return basename.slice(0, -MARKDOWN_EXTENSION.length);
}

/**
 * Parse a root markdown filename into its canonical components.
 * Parsing is tolerant (returns anomalies) so inventory can report malformed
 * input instead of aborting the whole scan; structurally invalid input throws
 * a structured FilenameParseError.
 */
export function parseFilename(
  basename: string,
  options: ParseFilenameOptions = {},
): ParsedFilename {
  const expectedYear = options.expectedYear ?? EXPECTED_YEAR;
  if (options.strictBasename && (basename.includes('/') || basename.includes('\\'))) {
    throw new FilenameParseError({
      code: 'PATH_SEPARATOR_IN_BASENAME',
      message: `Expected a plain basename without path separators, received: ${basename}`,
      input: basename,
    });
  }
  const stem = stripExtension(basename);
  const anomalies: AnomalyCode[] = [];
  if (basename.includes('/') || basename.includes('\\')) {
    anomalies.push('UNSAFE_CHARACTERS');
  }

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
  } else if (year !== expectedYear) {
    anomalies.push('UNEXPECTED_YEAR');
  }
  const rest = year ? body.slice(year.length) : body;

  let section: string | null = null;
  const colonIndex = rest.indexOf(FULLWIDTH_COLON);
  if (colonIndex >= 0) {
    section = rest.slice(0, colonIndex).trim();
    if (!section) anomalies.push('EMPTY_SECTION');
  }
  const afterSection = colonIndex >= 0 ? rest.slice(colonIndex + FULLWIDTH_COLON.length) : rest;

  // Use the LAST hyphen so hyphens inside the title are preserved.
  const separatorIndex = afterSection.lastIndexOf(SOURCE_SEPARATOR);
  let title: string;
  let source: string | null = null;
  if (separatorIndex >= 0) {
    title = afterSection.slice(0, separatorIndex).trim();
    source = afterSection.slice(separatorIndex + SOURCE_SEPARATOR.length).trim();
    if (!source) anomalies.push('EMPTY_SOURCE');
  } else {
    title = afterSection.trim();
    anomalies.push('MISSING_SOURCE_SEPARATOR');
  }
  if (!title) anomalies.push('EMPTY_TITLE');

  for (const value of [section, title, source]) {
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
 *   <year>__<slug>.md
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
        .replace(UNSAFE_CHARACTERS_GLOBAL_RE, '_')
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
  return `${targetDirectory.replace(/\/+$/, '')}/${buildCanonicalBasename(parsed)}`;
}

/** Classify a filename as a 2026-series document (including known year typos). */
export function isSeriesDocument(basename: string, expectedYear = EXPECTED_YEAR): boolean {
  try {
    const parsed = parseFilename(basename, { expectedYear });
    return (
      parsed.year === expectedYear || (parsed.year !== null && /^29\d{2}$/.test(parsed.year))
    );
  } catch {
    return false;
  }
}

/** Extract just the article title without year, section, or source. */
export function extractTitle(basename: string): string {
  return parseFilename(basename).title;
}

/** Render a structured FilenameParseError (or any error) for CLI diagnostics. */
export function formatParseError(error: unknown): string {
  if (error instanceof FilenameParseError) {
    return `${error.code}: ${error.message} (input: ${JSON.stringify(error.input)})`;
  }
  return String(error);
}
