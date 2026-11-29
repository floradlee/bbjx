/**
 * Content migration facade built on the shared `src/content-model` and
 * `src/filename-parser` modules.
 */
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import {
  buildSlug,
  clampSegment,
  CONTENT_ROOT,
  ContentParseError,
  DEFAULT_YEAR,
  extractDate,
  hashContent,
  normalizeText,
  normalizeContent,
  parseFrontMatter,
  posixPath,
  readFrontMatter,
  renderContentDocument,
  serializeFrontMatter,
  validateFrontMatter,
  type FrontMatter,
} from '../../../src/content-model/index.ts';
import {
  parseFilename,
  type FilenameParseError,
} from '../../../src/filename-parser/index.ts';

export {
  buildSlug,
  clampSegment,
  CONTENT_ROOT,
  ContentParseError,
  DEFAULT_DATE,
  DEFAULT_SOURCE,
  DEFAULT_STATUS,
  DEFAULT_YEAR,
  extractDate,
  FRONT_MATTER_DELIMITER,
  hashContent,
  normalizeText,
  parseFrontMatter,
  posixPath,
  readFrontMatter,
  REQUIRED_FIELDS,
  REVIEW_STATUS,
  serializeFrontMatter,
  UNCATEGORIZED_TOPIC,
  VALID_STATUSES,
  validateFrontMatter,
  type ContentErrorDetail,
  type ContentParseErrorCode,
  type ContentStatus,
  type FrontMatter,
} from '../../../src/content-model/index.ts';
export { FilenameParseError } from '../../../src/filename-parser/index.ts';

export interface RedirectEntry {
  readonly from: string;
  readonly to: string;
  readonly title: string;
  readonly topic: string;
  readonly source: string;
  readonly slug: string;
  readonly date: string;
  readonly status: ContentStatus;
  readonly contentHash: string;
}

export interface RedirectMap {
  readonly version: number;
  readonly generatedAt: string;
  readonly root: string;
  readonly totalRedirects: number;
  readonly redirects: readonly RedirectEntry[];
}

export interface MigrationEntry {
  readonly from: string;
  readonly to: string;
  readonly frontMatter: FrontMatter;
  readonly body: string;
  readonly contentHash: string;
  readonly warnings: readonly string[];
}

export interface MigrationPlan {
  readonly generatedAt: string;
  readonly year: string;
  readonly entries: readonly MigrationEntry[];
  readonly redirects: RedirectMap;
}

export interface ApplyResult {
  readonly written: number;
  readonly removed: number;
  readonly redirectsPath: string;
}

export { renderContentDocument };

/**
 * Build a complete, validated migration plan from root-level markdown files.
 * Throws structured ContentParseError or FilenameParseError on duplicate target
 * paths or malformed inputs so no data is silently overwritten.
 */
export function planContentMigration(
  root: string,
  options: { readonly generatedAt?: string; readonly year?: string } = {},
): MigrationPlan {
  const generatedAt = options.generatedAt ?? new Date().toISOString();
  const year = options.year ?? DEFAULT_YEAR;
  const files = readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.md'))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b, 'en'));

  const seenPaths = new Set<string>();
  const seenSlugs = new Set<string>();
  const entries: MigrationEntry[] = [];
  const redirects: RedirectEntry[] = [];

  for (const name of files) {
    const parsed = parseFilename(name);
    const raw = readFileSync(join(root, name), 'utf8');
    const normalized = normalizeContent(parsed, raw, {
      seenPaths,
      seenSlugs,
      year,
    });
    seenPaths.add(normalized.targetPath);
    seenSlugs.add(normalized.frontMatter.slug);

    entries.push({
      from: name,
      to: normalized.targetPath,
      frontMatter: normalized.frontMatter,
      body: normalized.body,
      contentHash: normalized.contentHash,
      warnings: [...normalized.warnings],
    });
    redirects.push({
      from: name,
      to: normalized.targetPath,
      title: normalized.frontMatter.title,
      topic: normalized.frontMatter.topic,
      source: normalized.frontMatter.source,
      slug: normalized.frontMatter.slug,
      date: normalized.frontMatter.date,
      status: normalized.frontMatter.status,
      contentHash: normalized.contentHash,
    });
  }

  return {
    generatedAt,
    year,
    entries,
    redirects: {
      version: 1,
      generatedAt,
      root: posixPath(CONTENT_ROOT, year),
      totalRedirects: redirects.length,
      redirects,
    },
  };
}

/** Validate that a redirect map has unique, safe `from` and `to` keys. */
export function validateRedirectMap(map: RedirectMap): string[] {
  const errors: string[] = [];
  const froms = new Set<string>();
  const tos = new Set<string>();
  if (!Array.isArray(map.redirects)) {
    errors.push('redirects must be an array');
    return errors;
  }
  if (map.totalRedirects !== map.redirects.length) {
    errors.push(`totalRedirects (${map.totalRedirects}) != redirects.length (${map.redirects.length})`);
  }
  const rootPrefix = typeof map.root === 'string' && map.root.trim()
    ? map.root.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '')
    : posixPath(CONTENT_ROOT, DEFAULT_YEAR);
  for (const entry of map.redirects) {
    if (!entry || !entry.from || entry.from.includes('/') || entry.from.includes('\\')) {
      errors.push(`invalid redirect from: ${entry?.from}`);
    }
    if (typeof entry?.to !== 'string' || !entry.to.startsWith(`${rootPrefix}/`)) {
      errors.push(`redirect target outside content root: ${entry?.to}`);
    }
    if (typeof entry?.to === 'string' && (entry.to.includes('..') || entry.to.includes('\\'))) {
      errors.push(`unsafe redirect target: ${entry.to}`);
    }
    if (froms.has(entry?.from)) errors.push(`duplicate redirect from: ${entry.from}`);
    if (tos.has(entry?.to)) errors.push(`duplicate redirect to: ${entry.to}`);
    froms.add(entry?.from);
    tos.add(entry?.to);
  }
  return errors;
}

/**
 * Write migrated documents and the redirect map. Originals are deleted only
 * after every document and the redirect map have been written successfully.
 */
export function applyContentMigration(
  root: string,
  plan: MigrationPlan,
  redirectsPath = 'config/redirects.json',
): ApplyResult {
  const redirectErrors = validateRedirectMap(plan.redirects);
  if (redirectErrors.length > 0) {
    throw new ContentParseError({
      code: 'INVALID_PATH',
      message: `Invalid redirect map: ${redirectErrors.slice(0, 5).join('; ')}`,
      input: redirectsPath,
      errors: redirectErrors,
    });
  }
  const absoluteRoot = resolve(root);
  const absoluteRedirects = resolve(absoluteRoot, redirectsPath);

  for (const entry of plan.entries) {
    const destination = resolve(absoluteRoot, entry.to);
    if (!destination.startsWith(absoluteRoot + sep)) {
      throw new ContentParseError({
        code: 'INVALID_PATH',
        message: `Refusing to write outside workspace: ${entry.to}`,
        input: entry.to,
      });
    }
    mkdirSync(dirname(destination), { recursive: true });
    writeFileSync(destination, `${renderContentDocument(entry)}\n`, 'utf8');
  }

  mkdirSync(dirname(absoluteRedirects), { recursive: true });
  writeFileSync(absoluteRedirects, `${JSON.stringify(plan.redirects, null, 2)}\n`, 'utf8');

  let removed = 0;
  for (const entry of plan.entries) {
    const sourcePath = resolve(absoluteRoot, entry.from);
    if (existsSync(sourcePath)) {
      rmSync(sourcePath);
      removed += 1;
    }
  }
  return { written: plan.entries.length, removed, redirectsPath };
}

/** Verify every migrated document and the redirect map on disk. */
export function validateContentTree(
  root: string,
  redirectsPath = 'config/redirects.json',
): { readonly documents: number; readonly redirects: number; readonly errors: string[] } {
  const errors: string[] = [];
  const mapPath = resolve(root, redirectsPath);
  if (!existsSync(mapPath)) {
    return { documents: 0, redirects: 0, errors: [`missing redirect map: ${redirectsPath}`] };
  }
  const map = JSON.parse(readFileSync(mapPath, 'utf8')) as RedirectMap;
  errors.push(...validateRedirectMap(map));

  const seenSlugs = new Set<string>();
  const redirectByTo = new Map(map.redirects.map((entry) => [entry.to, entry]));
  for (const entry of map.redirects) {
    const documentPath = resolve(root, entry.to);
    if (!existsSync(documentPath)) {
      errors.push(`missing document: ${entry.to}`);
      continue;
    }
    let parsed;
    try {
      parsed = parseFrontMatter(readFileSync(documentPath, 'utf8'));
    } catch (error) {
      errors.push(`${entry.to}: ${String(error)}`);
      continue;
    }
    if (!parsed) {
      errors.push(`missing front matter: ${entry.to}`);
      continue;
    }
    const fieldErrors = validateFrontMatter(parsed.fields);
    for (const error of fieldErrors) errors.push(`${entry.to}: ${error}`);
    if (parsed.fields.slug !== entry.slug) errors.push(`slug mismatch: ${entry.to}`);
    if (parsed.fields.title !== entry.title) errors.push(`title mismatch: ${entry.to}`);
    if (parsed.fields.source !== entry.source) errors.push(`source mismatch: ${entry.to}`);
    if (parsed.fields.status !== entry.status) errors.push(`status mismatch: ${entry.to}`);
    if (parsed.fields.date !== entry.date) errors.push(`date mismatch: ${entry.to}`);
    if (seenSlugs.has(parsed.fields.slug)) errors.push(`duplicate slug: ${parsed.fields.slug}`);
    seenSlugs.add(parsed.fields.slug);
  }

  const contentRoot = resolve(root, CONTENT_ROOT);
  if (existsSync(contentRoot)) {
    const walk = (dir: string): void => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const full = join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(full);
        } else if (entry.isFile() && entry.name.endsWith('.md')) {
          const rel = relative(root, full).split(sep).join('/');
          if (!redirectByTo.has(rel)) errors.push(`unmapped document: ${rel}`);
        }
      }
    };
    walk(contentRoot);
  }

  return { documents: seenSlugs.size, redirects: map.redirects.length, errors };
}
