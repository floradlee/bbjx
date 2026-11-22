/** Detect near-duplicate slugs sharing a stem or differing by a small edit. */
import type { LintDocument, LintIssue, SimilarSlugOptions } from './types.ts';

/** Strip the deterministic hash suffix from a slug. */
export function slugStem(slug: string, pattern: string): string {
  return slug.replace(new RegExp(pattern), '');
}

/** Bounded Levenshtein distance; returns Infinity if it exceeds max. */
export function editDistance(a: string, b: string, max: number): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max) return Infinity;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const curr = [i];
    let rowMin = curr[0];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      const value = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
      curr.push(value);
      if (value < rowMin) rowMin = value;
    }
    if (rowMin > max) return Infinity;
    prev = curr;
  }
  return prev[b.length];
}

interface SlugEntry {
  readonly doc: LintDocument;
  readonly stem: string;
}

