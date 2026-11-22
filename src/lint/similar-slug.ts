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

export function checkSimilarSlugs(
  documents: readonly LintDocument[],
  options: SimilarSlugOptions,
): LintIssue[] {
  if (!options.enabled) return [];
  const entries: SlugEntry[] = documents
    .map((doc) => ({ doc, stem: slugStem(doc.fields.slug ?? '', options.hashSuffixPattern) }))
    .filter((e) => e.stem.length >= options.minStemLength);

  const issues: LintIssue[] = [];
  const seen = new Set<string>();
  const emit = (a: SlugEntry, b: SlugEntry, reason: string) => {
    const key = [a.doc.path, b.doc.path].sort().join('|');
    if (seen.has(key)) return;
    seen.add(key);
    const message = `Similar slug stems: '${a.doc.fields.slug}' and '${b.doc.fields.slug}' (${reason})`;
    issues.push({
      rule: 'similarSlug',
      severity: options.severity,
      code: 'SIMILAR_SLUG',
      message,
      file: a.doc.path,
      related: [b.doc.path],
    });
    issues.push({
      rule: 'similarSlug',
      severity: options.severity,
      code: 'SIMILAR_SLUG',
      message,
      file: b.doc.path,
      related: [a.doc.path],
    });
  };

  // Bucket by first minPrefixLength characters to keep comparison O(n * bucket).
  const prefixLen = Math.max(options.minPrefixLength, options.minStemLength);
  const buckets = new Map<string, SlugEntry[]>();
  for (const entry of entries) {
    const prefix = entry.stem.slice(0, prefixLen);
    const bucket = buckets.get(prefix);
    if (bucket) {
      for (const other of bucket) {
        if (other.stem === entry.stem) {
          emit(other, entry, 'identical stem');
        } else if (editDistance(other.stem, entry.stem, options.maxEditDistance) <= options.maxEditDistance) {
          emit(other, entry, 'edit distance <= threshold');
        }
      }
      bucket.push(entry);
    } else {
      buckets.set(prefix, [entry]);
    }
  }
  return issues;
}
