/** Detect near-duplicate slugs sharing a stem or differing by a small edit. */
import type { LintDocument, LintIssue, SimilarSlugOptions } from './types.ts';

/** Strip the deterministic hash suffix from a slug. */
export function slugStem(slug: string, pattern: string): string {
  return slug.replace(new RegExp(pattern), '');
}

/** Bounded Levenshtein distance; returns Infinity if it exceeds max. */
