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
  type ParsedFilename,
} from '../../filename-normalizer/src/grammar.ts';

export const CONTENT_ROOT = 'content';
export const DEFAULT_YEAR = '2026';
export const UNCATEGORIZED_TOPIC = '未分类';
export const FRONT_MATTER_DELIMITER = '---';
export const DEFAULT_DATE = '2026-09-24';
export const DEFAULT_STATUS = 'published';
export const REVIEW_STATUS = 'review';

export type ContentStatus = 'draft' | 'published' | 'archived' | 'review';

export interface FrontMatter {
  readonly title: string;
  readonly date: string;
  readonly topic: string;
  readonly source: string;
  readonly slug: string;
  readonly status: ContentStatus;
  readonly section: string | null;
  readonly year: string;
  readonly original: string;
}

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

const ISO_DATE_RE = /(\d{4}-\d{2}-\d{2})/;
const UPDATE_MARKER_RE = /更新时间[^\n]*?(\d{4}-\d{2}-\d{2})/;
const VALID_STATUSES = new Set<ContentStatus>(['draft', 'published', 'archived', 'review']);
const SEGMENT_UNSAFE_RE = /[\\/:*?"<>|\x00-\x1f]/;

function posixPath(...parts: readonly string[]): string {
  return parts.join('/').replace(/\/+/g, '/');
}

function hash(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function clampSegment(value: string): string {
  const cleaned = value.trim().replace(SEGMENT_UNSAFE_RE, '_').replace(/\s+/g, '_');
  if (!cleaned || cleaned === '.' || cleaned === '..') {
    throw new Error(`Unsafe path segment derived from: ${value}`);
  }
  return cleaned;
}

/**
 * Derive a URL-safe lowercase slug from a title.
 * CJK titles have no ASCII letters, so a short deterministic hash of the full
 * title is always appended to keep slugs readable and collision-resistant.
 */
export function buildSlug(title: string): string {
  const ascii = title
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
    .replace(/-+$/g, '');
  const digest = hash(title).slice(0, 8);
  return ascii ? `${ascii}-${digest}` : `doc-${digest}`;
}

/** Read the publication timestamp embedded in the article body. */
export function extractDate(body: string): string | null {
  const marker = body.match(UPDATE_MARKER_RE);
  if (marker) return marker[1];
  const fallback = body.match(ISO_DATE_RE);
  return fallback ? fallback[1] : null;
}

function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

/** Serialize front matter with deterministic field order and safe YAML quoting. */
export function serializeFrontMatter(fm: FrontMatter): string {
  const lines = [
    FRONT_MATTER_DELIMITER,
    `title: ${quoteYaml(fm.title)}`,
    `date: ${fm.date}`,
    `topic: ${quoteYaml(fm.topic)}`,
    `source: ${quoteYaml(fm.source)}`,
    `slug: ${fm.slug}`,
    `status: ${fm.status}`,
    `section: ${fm.section === null ? 'null' : quoteYaml(fm.section)}`,
    `year: ${fm.year}`,
    `original: ${quoteYaml(fm.original)}`,
    FRONT_MATTER_DELIMITER,
  ];
  return `${lines.join('\n')}\n`;
}

function quoteYaml(value: string): string {
  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r?\n/g, ' ')}"`;
}

/** Split a document into front matter fields and body; returns null when absent. */
export function parseFrontMatter(content: string): {
  readonly fields: Record<string, string>;
  readonly body: string;
} | null {
  const normalized = content.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  if (!normalized.startsWith(`${FRONT_MATTER_DELIMITER}\n`)) return null;
  const end = normalized.indexOf(`\n${FRONT_MATTER_DELIMITER}\n`, FRONT_MATTER_DELIMITER.length);
  if (end < 0) return null;
  const block = normalized.slice(FRONT_MATTER_DELIMITER.length + 1, end);
  const fields: Record<string, string> = {};
  for (const line of block.split('\n')) {
    const match = line.match(/^([A-Za-z_][A-Za-z0-9_]*):\s*(.*)$/);
    if (!match) continue;
    let value = match[2].trim();
    if (value.startsWith('"') && value.endsWith('"') && value.length >= 2) {
      value = value.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, '\\');
    }
    fields[match[1]] = value;
  }
  return { fields, body: normalized.slice(end + FRONT_MATTER_DELIMITER.length + 2) };
}

/** Validate front matter against the required metadata contract. */
export function validateFrontMatter(fields: Record<string, string>): string[] {
  const errors: string[] = [];
  const required = ['title', 'date', 'topic', 'source', 'slug', 'status'];
  for (const key of required) {
    if (!fields[key] || !fields[key].trim()) errors.push(`missing required field '${key}'`);
  }
  if (fields.date && !isValidIsoDate(fields.date)) {
    errors.push(`invalid date '${fields.date}' (expected YYYY-MM-DD)`);
  }
  if (fields.slug && !/^[a-z0-9][a-z0-9-]*$/.test(fields.slug)) {
    errors.push(`invalid slug '${fields.slug}'`);
  }
  if (fields.status && !VALID_STATUSES.has(fields.status as ContentStatus)) {
    errors.push(`invalid status '${fields.status}'`);
  }
  if (fields.year && !/^\d{4}$/.test(fields.year)) {
    errors.push(`invalid year '${fields.year}'`);
  }
  return errors;
}

function buildFrontMatter(
  parsed: ParsedFilename,
  body: string,
  slug: string,
  warnings: string[],
): FrontMatter {
  const title = parsed.title;
  const source = parsed.source ?? '未知来源';
  const topic = parsed.section ?? UNCATEGORIZED_TOPIC;
  const year = parsed.year ?? DEFAULT_YEAR;

  let date = extractDate(body);
  if (!date || !isValidIsoDate(date)) {
    warnings.push(`date fallback applied for ${parsed.original}`);
    date = DEFAULT_DATE;
  }
  const status: ContentStatus = parsed.anomalies.length > 0 ? REVIEW_STATUS : DEFAULT_STATUS;
  if (status === REVIEW_STATUS) {
    warnings.push(`anomalous filename (${parsed.anomalies.join(',')}) marked for review`);
  }

  return {
    title,
    date,
    topic,
    source,
    slug,
    status,
    section: parsed.section,
    year,
    original: parsed.original,
  };
}

/**
 * Build a complete, validated migration plan from root-level markdown files.
 * Throws on duplicate target paths or duplicate year-scoped slugs so no data
 * is silently overwritten.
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

  const seenPaths = new Map<string, string>();
  const seenSlugs = new Map<string, string>();
  const entries: MigrationEntry[] = [];
  const redirects: RedirectEntry[] = [];

  for (const name of files) {
    const parsed = parseFilename(name);
    const raw = readFileSync(join(root, name), 'utf8');
    const warnings: string[] = [];
    const body = raw.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').trimEnd();
    const baseSlug = buildSlug(parsed.title);

    let slug = baseSlug;
    let attempt = 2;
    while (seenSlugs.has(slug)) {
      slug = `${baseSlug}-${attempt}`;
      attempt += 1;
    }
    if (slug !== baseSlug) {
      warnings.push(`slug collision resolved with suffix '${slug}'`);
    }
    seenSlugs.set(slug, name);

    const target = posixPath(
      CONTENT_ROOT,
      year,
      clampSegment(parsed.section ?? UNCATEGORIZED_TOPIC),
      clampSegment(parsed.source ?? '未知来源'),
      `${slug}.md`,
    );
    const previous = seenPaths.get(target);
    if (previous) {
      throw new Error(`Target collision: ${target} from ${previous} and ${name}`);
    }
    seenPaths.set(target, name);

    const frontMatter = buildFrontMatter(parsed, body, slug, warnings);
    const errors = validateFrontMatter({
      title: frontMatter.title,
      date: frontMatter.date,
      topic: frontMatter.topic,
      source: frontMatter.source,
      slug: frontMatter.slug,
      status: frontMatter.status,
      year: frontMatter.year,
    });
    if (errors.length > 0) {
      throw new Error(`Invalid front matter for ${name}: ${errors.join('; ')}`);
    }

    entries.push({
      from: name,
      to: target,
      frontMatter,
      body,
      contentHash: hash(raw),
      warnings,
    });
    redirects.push({
      from: name,
      to: target,
      title: frontMatter.title,
      topic: frontMatter.topic,
      source: frontMatter.source,
      slug,
      date: frontMatter.date,
      status: frontMatter.status,
      contentHash: hash(raw),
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
  if (map.totalRedirects !== map.redirects.length) {
    errors.push(`totalRedirects (${map.totalRedirects}) != redirects.length (${map.redirects.length})`);
  }
  for (const entry of map.redirects) {
    if (!entry.from || entry.from.includes('/') || entry.from.includes('\\')) {
      errors.push(`invalid redirect from: ${entry.from}`);
    }
    if (!entry.to.startsWith(posixPath(CONTENT_ROOT, map.root.split('/').pop() ?? DEFAULT_YEAR) + '/')) {
      errors.push(`redirect target outside content root: ${entry.to}`);
    }
    if (entry.to.includes('..') || entry.to.includes('\\')) {
      errors.push(`unsafe redirect target: ${entry.to}`);
    }
    if (froms.has(entry.from)) errors.push(`duplicate redirect from: ${entry.from}`);
    if (tos.has(entry.to)) errors.push(`duplicate redirect to: ${entry.to}`);
    froms.add(entry.from);
    tos.add(entry.to);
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
    throw new Error(`Invalid redirect map: ${redirectErrors.slice(0, 5).join('; ')}`);
  }
  const absoluteRoot = resolve(root);
  const absoluteRedirects = resolve(absoluteRoot, redirectsPath);

  for (const entry of plan.entries) {
    const destination = resolve(absoluteRoot, entry.to);
    if (!destination.startsWith(absoluteRoot + sep)) {
      throw new Error(`Refusing to write outside workspace: ${entry.to}`);
    }
    mkdirSync(dirname(destination), { recursive: true });
    const content = `${serializeFrontMatter(entry.frontMatter)}\n${entry.body}\n`;
    writeFileSync(destination, content, 'utf8');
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
    const parsed = parseFrontMatter(readFileSync(documentPath, 'utf8'));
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
