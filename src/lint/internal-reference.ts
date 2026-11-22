/** Validate internal Markdown/HTML references against the document set and redirects. */
import type { InternalReferenceOptions, LintDocument, LintIssue } from './types.ts';

export interface RedirectIndex {
  readonly to: ReadonlySet<string>;
  readonly from: ReadonlySet<string>;
}

const MD_LINK_RE = /!?\[[^\]]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g;
const HTML_ATTR_RE = /\b(?:href|src)\s*=\s*["']([^"']+)["']/gi;
const WIKI_LINK_RE = /\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]/g;
const EXTERNAL_RE = /^(?:https?:|ftp:|\/\/)/i;
const ANCHOR_RE = /^#/;
const MAILTO_RE = /^mailto:/i;

function withoutAnchor(href: string): string {
  const hash = href.indexOf('#');
  return hash >= 0 ? href.slice(0, hash) : href;
}

function decodeHref(href: string): string {
  try {
    return decodeURIComponent(href);
  } catch {
    return href;
  }
}

function posixNormalize(input: string): string {
  const parts: string[] = [];
  for (const part of input.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') {
      parts.pop();
      continue;
    }
    parts.push(part);
  }
  return parts.join('/');
}

/** Resolve a reference from a source document path into a root-relative POSIX path. */
export function resolveReference(
  href: string,
  fromFile: string,
  validPaths: ReadonlySet<string>,
  redirects: RedirectIndex = { to: new Set(), from: new Set() },
): string | null {
  const raw = decodeHref(withoutAnchor(href.trim())).replace(/\\/g, '/');
  if (!raw) return null;
  if (!validPaths.has(raw) && !redirects.to.has(raw) && !redirects.from.has(raw)) return null;

  const dir = fromFile.includes('/') ? fromFile.slice(0, fromFile.lastIndexOf('/')) : '';
  const candidates = [raw];
  if (raw.startsWith('/')) {
    candidates.push(posixNormalize(raw));
  } else {
    candidates.push(posixNormalize(`${dir}/${raw}`));
    const rootPrefix = fromFile.split('/')[0];
    if (rootPrefix && !raw.startsWith(rootPrefix)) {
      candidates.push(posixNormalize(`${rootPrefix}/${raw}`));
    }
  }
  for (const candidate of candidates) {
    if (validPaths.has(candidate) || redirects.to.has(candidate) || redirects.from.has(candidate)) {
      return candidate;
    }
    if (!candidate.endsWith('.md') && validPaths.has(`${candidate}.md`)) {
      return `${candidate}.md`;
    }
  }
  return null;
}

function shouldIgnore(
  href: string,
  options: InternalReferenceOptions,
): boolean {
  if (ANCHOR_RE.test(href)) return options.allowAnchors;
  if (MAILTO_RE.test(href)) return options.allowMailto;
  if (EXTERNAL_RE.test(href)) return options.allowExternal;
  return false;
}

