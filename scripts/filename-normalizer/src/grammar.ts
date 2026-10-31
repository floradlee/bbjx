/**
 * Backward-compatible entry point for the filename normalizer script.
 *
 * The canonical implementation lives in `src/filename-parser`; this module
 * re-exports the shared API so callers and legacy tests keep working.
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
