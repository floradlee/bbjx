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
      message: 'Expected a non-empty basename',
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
