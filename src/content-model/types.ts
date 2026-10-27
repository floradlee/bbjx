import type { AnomalyCode } from '../filename-parser/types.ts';

/** Shared metadata contract for all content documents. */
export const CONTENT_ROOT = 'content';
export const DEFAULT_YEAR = '2026';
export const UNCATEGORIZED_TOPIC = '未分类';
export const DEFAULT_SOURCE = '未知来源';
export const FRONT_MATTER_DELIMITER = '---';
export const DEFAULT_DATE = '2026-09-24';
export const DEFAULT_STATUS = 'published';
export const REVIEW_STATUS = 'review';

export type ContentStatus = 'draft' | 'published' | 'archived' | 'review';

export const VALID_STATUSES: readonly ContentStatus[] = [
  'draft',
  'published',
  'archived',
  'review',
];
export const REQUIRED_FIELDS: readonly string[] = [
  'title',
  'date',
  'topic',
  'source',
  'slug',
  'status',
];

export type ContentParseErrorCode =
  | 'MISSING_FRONTMATTER'
  | 'UNCLOSED_FRONTMATTER'
  | 'MALFORMED_FIELD'
  | 'INVALID_FIELD_VALUE'
  | 'INVALID_METADATA'
  | 'UNSAFE_SEGMENT'
  | 'TARGET_COLLISION'
  | 'INVALID_PATH';

export interface ContentErrorDetail {
  readonly code: ContentParseErrorCode;
  readonly message: string;
  readonly input: string;
  readonly field?: string;
  readonly errors?: readonly string[];
}

/** Structured error for front matter / metadata normalization failures. */
export class ContentParseError extends Error {
  readonly code: ContentParseErrorCode;
  readonly input: string;
  readonly field?: string;
  readonly errors: readonly string[];

  constructor(detail: ContentErrorDetail) {
    super(detail.message);
    this.name = 'ContentParseError';
    this.code = detail.code;
    this.input = detail.input;
    this.field = detail.field;
    this.errors = detail.errors ?? [];
  }

  toJSON(): ContentErrorDetail {
    return {
      code: this.code,
      message: this.message,
      input: this.input,
      ...(this.field !== undefined ? { field: this.field } : {}),
      ...(this.errors.length > 0 ? { errors: [...this.errors] } : {}),
    };
  }
}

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

export interface NormalizedContent {
  readonly frontMatter: FrontMatter;
  /** Body with BOM removed and CRLF normalized to LF; trailing newline trimmed. */
  readonly body: string;
  readonly warnings: readonly string[];
  /** Root-relative position in the corpus, e.g. content/2026/栏目/来源/<slug>.md */
  readonly targetPath: string;
  readonly contentHash: string;
}

export interface NormalizationContext {
  readonly filenameAnomalies?: readonly AnomalyCode[];
  readonly seenSlugs?: ReadonlySet<string>;
  readonly seenPaths?: ReadonlySet<string>;
  readonly year?: string;
}

export interface FrontMatterParseResult {
  readonly fields: Readonly<Record<string, string>>;
  readonly body: string;
}
