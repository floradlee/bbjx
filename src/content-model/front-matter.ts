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

