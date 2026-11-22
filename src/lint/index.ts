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
