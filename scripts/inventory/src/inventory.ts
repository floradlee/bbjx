import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, type Dirent } from 'node:fs';
import { join } from 'node:path';
import {
  buildCanonicalBasename,
  buildTargetPath,
  EXPECTED_YEAR,
  MARKDOWN_EXTENSION,
  parseFilename,
  type AnomalyCode,
  type InventoryReport,
  type MigrationMapping,
  type MigrationReport,
  type ParsedFilename,
} from '../../../src/filename-parser/index.ts';

export interface InventoryOptions {
  readonly root: string;
  readonly targetDirectory?: string;
  readonly generatedAt?: string;
}

export interface InventoryResult {
  readonly inventory: InventoryReport;
  readonly migration: MigrationReport;
}

function increment<K extends string>(table: Record<K, number>, key: K): void {
  table[key] = (table[key] ?? 0) + 1;
}

/** Stable identity key used to detect canonical target collisions. */
function collisionKey(parsed: ParsedFilename): string {
  return buildCanonicalBasename(parsed).toLowerCase();
}

/**
 * Scan only the root directory for `2026*.md` documents (plus any anomalous
 * similarly-shaped markdown files) and build inventory + migration reports.
 *
 * Non-markdown files and directories are ignored; unreadable files are
 * reported via a thrown error so silent partial inventories cannot happen.
 */
export function buildInventory(options: InventoryOptions): InventoryResult {
  const { root, targetDirectory = 'docs/corpus' } = options;
  const generatedAt = options.generatedAt ?? new Date().toISOString();
  const markdownFiles = listRootMarkdown(root);

  const files: ParsedFilename[] = [];
  const yearCounts: Record<string, number> = {};
  const anomalyCounts: Record<string, number> = {};
  const sections = new Set<string>();
  const sources = new Set<string>();
  const keyGroups = new Map<string, string[]>();

  for (const name of markdownFiles) {
    const parsed = parseFilename(name);
    files.push(parsed);
    increment(yearCounts, parsed.year ?? 'unknown');
    if (parsed.section) sections.add(parsed.section);
    if (parsed.source) sources.add(parsed.source);
    for (const code of parsed.anomalies) increment(anomalyCounts, code as AnomalyCode);
    const key = collisionKey(parsed);
    const group = keyGroups.get(key) ?? [];
    group.push(name);
    keyGroups.set(key, group);
  }

  const collisionKeys = new Set(
    [...keyGroups.entries()].filter(([, names]) => names.length > 1).map(([key]) => key),
  );

  const mappings: MigrationMapping[] = markdownFiles.map((name) => {
    const parsed = files.find((file) => file.original === name)!;
    const buffer = readFileSync(joinPath(root, name));
    const contentHash = createHash('sha256').update(buffer).digest('hex');
    const key = collisionKey(parsed);
    const sameKeyNames = keyGroups.get(key) ?? [name];
    const collisionGroup = collisionKeys.has(key)
      ? `${key}::${sameKeyNames.join('|')}`
      : null;
    return {
      original: name,
      target: buildCanonicalBasename(parsed),
      targetPath: buildTargetPath(parsed, targetDirectory),
      year: parsed.year ?? 'unknown',
      section: parsed.section,
      title: parsed.title,
      source: parsed.source,
      anomalies: parsed.anomalies,
      contentHash,
      sizeBytes: buffer.byteLength,
      collisionGroup,
      renameRequired: name !== buildCanonicalBasename(parsed),
    };
  });

  const validFiles = files.filter((file) => file.valid).length;
  const inventory: InventoryReport = {
    generatedAt,
    root,
    totalMarkdownFiles: markdownFiles.length,
    scannedFiles: markdownFiles.length,
    validFiles,
    filesWithAnomalies: files.length - validFiles,
    yearCounts,
    sectionCount: sections.size,
    sourceCount: sources.size,
    anomalyCounts,
    collisionCount: collisionKeys.size,
    files,
  };

  const migration: MigrationReport = {
    generatedAt,
    strategy: `<year>__<section>--<title>--<source>.md in ${targetDirectory}`,
    targetDirectory,
    totalMappings: mappings.length,
    collisionGroups: collisionKeys.size,
    mappings,
  };

  return { inventory, migration };
}

/** Validate that no two distinct documents resolve to the same target path. */
export function assertUniqueTargets(migration: MigrationReport): void {
  const seen = new Map<string, string>();
  for (const mapping of migration.mappings) {
    const existing = seen.get(mapping.targetPath);
    if (existing) {
      throw new Error(
        `Collision detected for ${mapping.targetPath}: ${existing} and ${mapping.original}`,
      );
    }
    seen.set(mapping.targetPath, mapping.original);
  }
}

/** Classify a filename as a 2026-series document (including known year typos). */
export function isSeriesDocument(basename: string): boolean {
  try {
    const parsed = parseFilename(basename);
    return parsed.year === EXPECTED_YEAR || (parsed.year !== null && /^29\d{2}$/.test(parsed.year));
  } catch {
    return false;
  }
}

/** Extract just the article title without year, section, or source. */
export function extractTitle(basename: string): string {
  return parseFilename(basename).title;
}

/** List root-level markdown basenames in deterministic order. */
export function listRootMarkdown(root: string): string[] {
  return readdirSync(root, { withFileTypes: true })
    .filter((entry: Dirent) => entry.isFile() && entry.name.endsWith(MARKDOWN_EXTENSION))
    .map((entry: Dirent) => entry.name)
    .sort((a: string, b: string) => a.localeCompare(b, 'en'));
}

function joinPath(root: string, name: string): string {
  return join(root, name);
}
