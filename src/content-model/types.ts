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
