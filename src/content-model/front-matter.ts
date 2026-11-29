import { createHash } from 'node:crypto';
import {
  CONTENT_ROOT,
  ContentParseError,
  FRONT_MATTER_DELIMITER,
  REQUIRED_FIELDS,
  VALID_STATUSES,
  type ContentStatus,
  type FrontMatter,
  type FrontMatterParseResult,
} from './types.ts';

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const SLUG_RE = /^[a-z0-9][a-z0-9-]*$/;
const FIELD_LINE_RE = /^([A-Za-z_][A-Za-z0-9_]*):\s*(.*)$/;
const SEGMENT_UNSAFE_RE = /[\\/:*?"<>|\x00-\x1f]/;

/** Normalize BOM and CRLF so parsing and hashing are deterministic. */
export function normalizeText(content: string): string {
  if (typeof content !== 'string') {
    throw new ContentParseError({
      code: 'INVALID_METADATA',
      message: `Expected document text as string, received ${typeof content}`,
      input: String(content),
    });
  }
  return content.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
}

/** Derive a URL-safe lowercase slug with a deterministic hash suffix. */
export function buildSlug(title: string): string {
  const ascii = title
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)
    .replace(/-+$/g, '');
  const digest = createHash('sha256').update(title).digest('hex').slice(0, 8);
  return ascii ? `${ascii}-${digest}` : `doc-${digest}`;
}

function unquoteYaml(value: string): string {
  return value.replace(/\\"/g, '"').replace(/\\\\/g, '\\');
}

/** Extract the publication date embedded in the article body. */
export function extractDate(body: string): string | null {
  const marker = body.match(/更新时间[^\n]*?(\d{4}-\d{2}-\d{2})/);
  if (marker) return marker[1];
  const fallback = body.match(/(\d{4}-\d{2}-\d{2})/);
  return fallback ? fallback[1] : null;
}

/** Validate an ISO calendar date (rejects impossible dates such as 2026-02-30). */
export function isValidIsoDate(value: string): boolean {
  if (!ISO_DATE_RE.test(value)) return false;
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

/**
 * Split a document into front matter fields and body.
 * Returns null when front matter is absent (plain body document).
 * Throws ContentParseError with a specific code for malformed front matter.
 */
export function parseFrontMatter(content: string): FrontMatterParseResult | null {
  if (typeof content !== 'string') return null;
  const normalized = normalizeText(content);
  if (!normalized.startsWith(`${FRONT_MATTER_DELIMITER}\n`)) return null;
  const end = normalized.indexOf(`\n${FRONT_MATTER_DELIMITER}\n`, FRONT_MATTER_DELIMITER.length);
  if (end < 0) return null;
  const block = normalized.slice(FRONT_MATTER_DELIMITER.length + 1, end);
  const fields: Record<string, string> = {};
  for (const line of block.split('\n')) {
    const match = line.match(FIELD_LINE_RE);
    if (!match) continue;
    let value = match[2].trim();
    if (value.startsWith('"') && value.endsWith('"') && value.length >= 2) {
      value = unquoteYaml(value.slice(1, -1));
    }
    fields[match[1]] = value;
  }
  return { fields, body: normalized.slice(end + FRONT_MATTER_DELIMITER.length + 2) };
}

/** Validate front matter fields against the required metadata contract. */
export function validateFrontMatter(fields: Readonly<Record<string, string>>): string[] {
  const errors: string[] = [];
  for (const key of REQUIRED_FIELDS) {
    if (!fields[key] || !fields[key].trim()) errors.push(`missing required field '${key}'`);
  }
  if (fields.date && !isValidIsoDate(fields.date)) {
    errors.push(`invalid date '${fields.date}' (expected YYYY-MM-DD)`);
  }
  if (fields.slug && !SLUG_RE.test(fields.slug)) {
    errors.push(`invalid slug '${fields.slug}'`);
  }
  if (fields.status && !VALID_STATUSES.includes(fields.status as ContentStatus)) {
    errors.push(`invalid status '${fields.status}'`);
  }
  if (fields.year && !/^\d{4}$/.test(fields.year)) {
    errors.push(`invalid year '${fields.year}'`);
  }
  return errors;
}

/** Read front matter fields strictly; throws on absent, unclosed or invalid data. */
export function readFrontMatter(
  content: string,
  options: { readonly required?: boolean } = {},
): FrontMatterParseResult | null {
  const parsed = parseFrontMatter(content);
  if (!parsed) {
    if (options.required === false) return null;
    throw new ContentParseError({
      code: 'MISSING_FRONTMATTER',
      message: 'Document does not start with a front matter block',
      input: normalizeText(content).slice(0, 120),
    });
  }
  const errors = validateFrontMatter(parsed.fields);
  if (errors.length > 0) {
    throw new ContentParseError({
      code: 'INVALID_METADATA',
      message: `Invalid front matter: ${errors.join('; ')}`,
      input: parsed.fields.original ?? '',
      errors,
    });
  }
  return parsed;
}

/** Convert a validated field record into a typed FrontMatter object. */
export function toFrontMatter(fields: Readonly<Record<string, string>>): FrontMatter {
  const errors = validateFrontMatter(fields);
  if (errors.length > 0) {
    throw new ContentParseError({
      code: 'INVALID_METADATA',
      message: `Invalid front matter: ${errors.join('; ')}`,
      input: fields.original ?? '',
      errors,
    });
  }
  return {
    title: fields.title,
    date: fields.date,
    topic: fields.topic,
    source: fields.source,
    slug: fields.slug,
    status: fields.status as ContentStatus,
    section: fields.section && fields.section !== 'null' ? fields.section : null,
    year: fields.year ?? '2026',
    original: fields.original ?? '',
  };
}

/** Sanitize a single path segment; throws ContentParseError on unsafe values. */
export function clampSegment(value: string): string {
  const cleaned = value
    .trim()
    .replace(SEGMENT_UNSAFE_RE, '_')
    .replace(/\s+/g, '_');
  if (!cleaned || cleaned === '.' || cleaned === '..' || cleaned.includes('/') || cleaned.includes('\\')) {
    throw new ContentParseError({
      code: 'UNSAFE_SEGMENT',
      message: `Unsafe path segment derived from: ${value}`,
      input: value,
    });
  }
  return cleaned;
}

/** Build a POSIX-style root-relative content path. */
export function posixPath(...parts: readonly string[]): string {
  return parts
    .filter(Boolean)
    .map((part) => part.replace(/^\/+|\/+$/g, ''))
    .filter(Boolean)
    .join('/');
}

/** Compute a stable SHA-256 content hash. */
export function hashContent(value: string | Buffer): string {
  return createHash('sha256').update(value).digest('hex');
}
