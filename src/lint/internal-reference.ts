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
