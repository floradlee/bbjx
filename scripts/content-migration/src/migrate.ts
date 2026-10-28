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
