/**
 * Backward-compatible entry point for the filename normalizer script.
 *
 * The canonical implementation lives in `src/filename-parser`; this module
 * re-exports the shared API so callers and legacy tests keep working.
 */
export {
  buildCanonicalBasename,
  buildTargetPath,
  EXPECTED_YEAR,
  extractTitle,
  FilenameParseError,
  formatParseError,
  FULLWIDTH_COLON,
  isSeriesDocument,
  LEADING_BRACE,
  MARKDOWN_EXTENSION,
  parseFilename,
  SOURCE_SEPARATOR,
  stripExtension,
  type AnomalyCode,
  type FilenameParseErrorCode,
  type InventoryReport,
  type MigrationMapping,
  type MigrationReport,
  type ParseErrorDetail,
  type ParsedFilename,
  type ParseFilenameOptions,
} from '../../../src/filename-parser/index.ts';
