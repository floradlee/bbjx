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

