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
export function mergeLintConfig(
  input: unknown,
  base: LintRulesConfig = DEFAULT_LINT_CONFIG,
): LintRulesConfig {
  if (input === undefined || input === null) return base;
  if (!isRecord(input)) throw new LintConfigError('Lint config must be an object');
  const rawRules = input.rules;
  if (rawRules !== undefined && !isRecord(rawRules)) {
    throw new LintConfigError('Lint config "rules" must be an object');
  }
  const rules = { ...base.rules };
  if (rawRules) {
    for (const name of RULE_NAMES) {
      const raw = rawRules[name];
      if (raw === undefined) continue;
      if (!isRecord(raw)) throw new LintConfigError(`Rule "${name}" must be an object`);
      const current = base.rules[name];
      const common = {
        enabled: readBoolean(raw.enabled, current.enabled),
        severity: readSeverity(raw.severity, current.severity),
      };
      switch (name) {
        case 'duplicateTitle': {
          const normalize = raw.normalize ?? current.normalize;
          if (normalize !== 'exact' && normalize !== 'punctuation-insensitive') {
            throw new LintConfigError(`Invalid normalize mode: ${String(normalize)}`);
          }
          rules.duplicateTitle = {
            ...common,
            normalize,
            minTitleLength: readPositiveInt(
              raw.minTitleLength,
              current.minTitleLength,
              'minTitleLength',
            ),
          };
          break;
        }
        case 'similarSlug':
          rules.similarSlug = {
            ...common,
            hashSuffixPattern: readPattern(raw.hashSuffixPattern, current.hashSuffixPattern),
            minStemLength: readPositiveInt(raw.minStemLength, current.minStemLength, 'minStemLength'),
            maxEditDistance: readPositiveInt(
              raw.maxEditDistance,
              current.maxEditDistance,
              'maxEditDistance',
            ),
            minPrefixLength: readPositiveInt(
              raw.minPrefixLength,
              current.minPrefixLength,
              'minPrefixLength',
            ),
          };
          break;
        case 'internalReference':
          rules.internalReference = {
            ...common,
            allowExternal: readBoolean(raw.allowExternal, current.allowExternal),
            allowAnchors: readBoolean(raw.allowAnchors, current.allowAnchors),
            allowMailto: readBoolean(raw.allowMailto, current.allowMailto),
          };
          break;
        case 'frontMatterFilename': {
          const allowed = ['topic', 'source', 'slug', 'year', 'original'];
          const check = raw.check ?? current.check;
          if (!Array.isArray(check) || check.some((f) => !allowed.includes(String(f)))) {
            throw new LintConfigError(`Invalid frontMatterFilename.check list: ${String(check)}`);
          }
          rules.frontMatterFilename = {
            ...common,
            check: [...new Set(check as (typeof allowed)[number][])],
          };
          break;
        }
      }
    }
  }
  const root = typeof input.root === 'string' && input.root.trim() ? input.root : base.root;
  return { version: base.version, root, rules };
}

/** Read lint rules from a JSON file on disk. */
export function loadLintConfig(configPath: string = DEFAULT_CONFIG_PATH): LintRulesConfig {
  let text: string;
  try {
    text = readFileSync(resolve(configPath), 'utf8');
  } catch (error) {
    throw new LintConfigError(`Cannot read lint config '${configPath}': ${(error as Error).message}`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new LintConfigError(`Invalid JSON in lint config '${configPath}': ${(error as Error).message}`);
  }
  return mergeLintConfig(parsed);
}
