import {
  CONTENT_ROOT,
  ContentParseError,
  DEFAULT_DATE,
  DEFAULT_SOURCE,
  DEFAULT_STATUS,
  DEFAULT_YEAR,
  REVIEW_STATUS,
  UNCATEGORIZED_TOPIC,
  type ContentStatus,
  type FrontMatter,
  type NormalizationContext,
  type NormalizedContent,
} from './types.ts';
import {
  buildSlug,
  clampSegment,
  extractDate,
  hashContent,
  isValidIsoDate,
  normalizeText,
  posixPath,
  serializeFrontMatter,
  validateFrontMatter,
} from './front-matter.ts';
import type { ParsedFilename } from '../filename-parser/types.ts';

/** Normalize raw root-document content and its parsed filename into a corpus entry. */
export function normalizeContent(
  parsed: ParsedFilename,
  raw: string,
  context: NormalizationContext = {},
): NormalizedContent {
  const warnings: string[] = [];
  const normalized = normalizeText(raw);
  const body = normalized.trimEnd();
  const title = parsed.title;
  const source = parsed.source ?? DEFAULT_SOURCE;
  const topic = parsed.section ?? UNCATEGORIZED_TOPIC;
  const year = parsed.year ?? DEFAULT_YEAR;

  const baseSlug = buildSlug(title);
  let slug = baseSlug;
  let attempt = 2;
  const seenSlugs = context.seenSlugs;
  if (seenSlugs) {
    while (seenSlugs.has(slug)) {
      slug = `${baseSlug}-${attempt}`;
      attempt += 1;
    }
  }
  if (slug !== baseSlug) {
    warnings.push(`slug collision resolved with suffix '${slug}'`);
  }

  const topicSegment = clampSegment(topic);
  const sourceSegment = clampSegment(source);
  const targetPath = posixPath(CONTENT_ROOT, year, topicSegment, sourceSegment, `${slug}.md`);
  if (context.seenPaths?.has(targetPath)) {
    throw new ContentParseError({
      code: 'TARGET_COLLISION',
      message: `Target collision: ${targetPath} from multiple source files`,
      input: parsed.original,
    });
  }

  let date = extractDate(body);
  if (!date || !isValidIsoDate(date)) {
    warnings.push(`date fallback applied for ${parsed.original}`);
    date = DEFAULT_DATE;
  }
  const anomalies = context.filenameAnomalies ?? parsed.anomalies;
  const status: ContentStatus = anomalies.length > 0 ? REVIEW_STATUS : DEFAULT_STATUS;
  if (status === REVIEW_STATUS) {
    warnings.push(`anomalous filename (${anomalies.join(',')}) marked for review`);
  }

  const frontMatter: FrontMatter = {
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
    throw new ContentParseError({
      code: 'INVALID_METADATA',
      message: `Invalid front matter for ${parsed.original}: ${errors.join('; ')}`,
      input: parsed.original,
      errors,
    });
  }

  return {
    frontMatter,
    body,
    warnings,
    targetPath,
    contentHash: hashContent(raw),
  };
}

/** Produce a complete markdown document with front matter and normalized body. */
export function renderContentDocument(entry: NormalizedContent): string {
  return `${serializeFrontMatter(entry.frontMatter)}\n${entry.body}\n`;
}
