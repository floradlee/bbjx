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
