/** Corpus loader and orchestrator for content consistency lint rules. */
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseFrontMatter } from '../content-model/front-matter.ts';
import {
  DEFAULT_CONFIG_PATH,
  DEFAULT_LINT_ROOT,
  loadLintConfig,
  mergeLintConfig,
  RULE_NAMES,
} from './config.ts';
import { checkDuplicateTitles } from './duplicate-title.ts';
import { checkFrontMatterFilename } from './front-matter-filename.ts';
import { checkInternalReferences, type RedirectIndex } from './internal-reference.ts';
import { checkSimilarSlugs } from './similar-slug.ts';
import type {
  LintDocument,
  LintIssue,
  LintOptions,
  LintReport,
  LintRulesConfig,
  LintRuleName,
} from './types.ts';

export class LintInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LintInputError';
  }
}

/** Recursively collect Markdown documents under a root as POSIX-relative paths. */
export function collectMarkdownFiles(rootPath: string): string[] {
  const abs = resolve(rootPath);
  if (!existsSync(abs)) throw new LintInputError(`Content root does not exist: ${rootPath}`);
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = resolve(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) {
        files.push(full.split('\\').join('/'));
      }
    }
  };
  walk(abs);
  return files.sort();
}

/** Read and parse front matter for all Markdown documents under rootPath. */
export function loadDocuments(rootPath: string, baseDir: string = process.cwd()): LintDocument[] {
  const base = resolve(baseDir).split('\\').join('/');
  return collectMarkdownFiles(rootPath).map((absPath) => {
    const path = absPath.startsWith(`${base}/`) ? absPath.slice(base.length + 1) : absPath;
    const content = readFileSync(absPath, 'utf8');
    const parsed = parseFrontMatter(content);
    return {
      path,
      fields: parsed?.fields ?? {},
      body: parsed?.body ?? content,
    };
  });
}

/** Load redirect metadata (`to` path -> `from` original basename). */
export function loadRedirects(
  redirectPath: string = 'config/redirects.json',
): { index: RedirectIndex; originalByPath: Map<string, string> } {
  const to = new Set<string>();
  const from = new Set<string>();
  const originalByPath = new Map<string, string>();
  if (!existsSync(resolve(redirectPath))) return { index: { to, from }, originalByPath };
  const parsed: unknown = JSON.parse(readFileSync(resolve(redirectPath), 'utf8'));
  if (typeof parsed !== 'object' || parsed === null || !('redirects' in parsed)) {
    return { index: { to, from }, originalByPath };
  }
  const entries = (parsed as { redirects: unknown }).redirects;
  if (!Array.isArray(entries)) return { index: { to, from }, originalByPath };
  for (const entry of entries) {
    if (typeof entry !== 'object' || entry === null) continue;
    const { to: target, from: source } = entry as { to?: unknown; from?: unknown };
    if (typeof target === 'string') to.add(target);
    if (typeof source === 'string') from.add(source);
    if (typeof target === 'string' && typeof source === 'string') {
      originalByPath.set(target, source);
    }
  }
  return { index: { to, from }, originalByPath };
}

/** Resolve effective configuration from optional config file and overrides. */
export function resolveConfig(options: LintOptions = {}): LintRulesConfig {
  if (options.configPath) return loadLintConfig(options.configPath);
  const loaded = loadLintConfig(DEFAULT_CONFIG_PATH);
  return options.config ? mergeLintConfig(options.config, loaded) : loaded;
}

function emptyByRule(): Record<LintRuleName, number> {
  return {
    duplicateTitle: 0,
    similarSlug: 0,
    internalReference: 0,
    frontMatterFilename: 0,
  };
}

/** Run all enabled lint rules over a corpus and return a structured report. */
export function lintContent(options: LintOptions = {}): LintReport {
  const config = resolveConfig(options);
  const root = options.root ?? config.root ?? DEFAULT_LINT_ROOT;
  const documents = loadDocuments(root);
  const { index: redirects, originalByPath } = loadRedirects();
  const enabled = new Set<LintRuleName>(
    options.only ?? RULE_NAMES.filter((name) => config.rules[name].enabled),
  );

  let issues: LintIssue[] = [];
  if (enabled.has('duplicateTitle')) {
    issues.push(...checkDuplicateTitles(documents, config.rules.duplicateTitle));
  }
  if (enabled.has('similarSlug')) {
    issues.push(...checkSimilarSlugs(documents, config.rules.similarSlug));
  }
  if (enabled.has('internalReference')) {
    issues.push(...checkInternalReferences(documents, config.rules.internalReference, redirects));
  }
  if (enabled.has('frontMatterFilename')) {
    issues.push(...checkFrontMatterFilename(documents, config.rules.frontMatterFilename, originalByPath));
  }

  issues = issues.sort((a, b) =>
    a.file.localeCompare(b.file) ||
    a.code.localeCompare(b.code) ||
    a.message.localeCompare(b.message),
  );
  const byRule = emptyByRule();
  let errorCount = 0;
  let warningCount = 0;
  for (const issue of issues) {
    byRule[issue.rule] += 1;
    if (issue.severity === 'error') errorCount += 1;
    else warningCount += 1;
  }
  return {
    root,
    documentCount: documents.length,
    issues,
    errorCount,
    warningCount,
    byRule,
    ok: errorCount === 0,
  };
}

/** Format a lint report for human-readable CLI output. */
export function formatReport(report: LintReport): string {
  const lines = [
    `Lint root: ${report.root} (${report.documentCount} documents)`,
    `Errors: ${report.errorCount}, Warnings: ${report.warningCount}`,
  ];
  for (const issue of report.issues) {
    lines.push(`[${issue.severity}] ${issue.code} ${issue.file}: ${issue.message}`);
  }
  lines.push(report.ok ? 'OK' : 'FAILED');
  return lines.join('\n');
}
