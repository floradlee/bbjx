/** Load and validate lint configuration with safe defaults. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type {
  LintRuleName,
  LintRulesConfig,
  LintSeverity,
} from './types.ts';

export const DEFAULT_LINT_ROOT = 'content/2026';
export const DEFAULT_CONFIG_PATH = 'config/lint-rules.json';

export const RULE_NAMES: readonly LintRuleName[] = [
  'duplicateTitle',
  'similarSlug',
  'internalReference',
  'frontMatterFilename',
];

export const DEFAULT_LINT_CONFIG: LintRulesConfig = {
  version: 1,
  root: DEFAULT_LINT_ROOT,
  rules: {
    duplicateTitle: {
      enabled: true,
      severity: 'error',
      normalize: 'punctuation-insensitive',
      minTitleLength: 1,
    },
    similarSlug: {
      enabled: true,
      severity: 'warning',
      hashSuffixPattern: '-[0-9a-f]{8}$',
      minStemLength: 6,
      maxEditDistance: 2,
      minPrefixLength: 10,
    },
    internalReference: {
      enabled: true,
      severity: 'error',
      allowExternal: true,
      allowAnchors: true,
      allowMailto: true,
    },
    frontMatterFilename: {
      enabled: true,
      severity: 'error',
      check: ['topic', 'source', 'slug', 'year', 'original'],
    },
  },
};

/** Structured error for invalid lint configuration files. */
export class LintConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LintConfigError';
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readSeverity(value: unknown, fallback: LintSeverity): LintSeverity {
  if (value === 'error' || value === 'warning') return value;
  if (value !== undefined) throw new LintConfigError(`Invalid severity: ${String(value)}`);
  return fallback;
}

function readBoolean(value: unknown, fallback: boolean): boolean {
  if (typeof value === 'boolean') return value;
  if (value !== undefined) throw new LintConfigError(`Expected boolean, received ${String(value)}`);
  return fallback;
}

function readPositiveInt(value: unknown, fallback: number, name: string): number {
  if (typeof value === 'number' && Number.isInteger(value) && value >= 0) return value;
  if (value !== undefined) throw new LintConfigError(`Expected non-negative integer for ${name}`);
  return fallback;
}

function readPattern(value: unknown, fallback: string): string {
  if (typeof value === 'string') {
    try {
      new RegExp(value);
      return value;
    } catch {
      throw new LintConfigError(`Invalid regex pattern: ${value}`);
    }
  }
  if (value !== undefined) throw new LintConfigError('hashSuffixPattern must be a string');
  return fallback;
}

/** Deep-merge a validated partial config onto the defaults. */
