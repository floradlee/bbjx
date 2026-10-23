import { mkdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import {
  applyContentMigration,
  planContentMigration,
  validateContentTree,
  type MigrationPlan,
} from './migrate.ts';

export type CliMode = 'plan' | 'apply' | 'validate';

export interface CliOptions {
  readonly root: string;
  readonly mode: CliMode;
  readonly generatedAt?: string;
  readonly redirectsPath: string;
  readonly output?: string;
}

export interface CliResult {
  readonly mode: CliMode;
  readonly documents: number;
  readonly redirects: number;
  readonly errors: readonly string[];
  readonly output?: string;
}

const VALID_MODES = new Set<CliMode>(['plan', 'apply', 'validate']);

export function parseCliArgs(argv: readonly string[]): CliOptions {
  const flags = new Map<string, string>();
  let mode: CliMode | null = null;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg.startsWith('--')) {
      const [key, inlineValue] = arg.slice(2).split('=', 2);
      if (key === 'plan' || key === 'apply' || key === 'validate') {
        if (mode && mode !== key) throw new Error('Only one mode flag may be specified');
        mode = key;
        continue;
      }
      flags.set(key, inlineValue ?? argv[++i] ?? '');
    }
  }
  const cwd = process.cwd();
  return {
    root: resolve(cwd, flags.get('root') ?? '.'),
    mode: mode ?? 'plan',
    generatedAt: flags.get('generated-at'),
    redirectsPath: flags.get('redirects') ?? 'config/redirects.json',
    output: flags.get('output'),
  };
}

export function runCli(options: CliOptions): CliResult {
  if (!VALID_MODES.has(options.mode)) {
    throw new Error(`Unknown mode: ${options.mode}`);
  }
  if (options.mode === 'validate') {
    const result = validateContentTree(options.root, options.redirectsPath);
    return {
      mode: options.mode,
      documents: result.documents,
      redirects: result.redirects,
      errors: result.errors,
    };
  }

  const plan: MigrationPlan = planContentMigration(options.root, {
    generatedAt: options.generatedAt,
  });
  if (options.mode === 'apply') {
    const applied = applyContentMigration(options.root, plan, options.redirectsPath);
    return {
      mode: options.mode,
      documents: applied.written,
      redirects: plan.redirects.totalRedirects,
      errors: [],
    };
  }

  if (options.output) {
    const outPath = resolve(options.root, options.output);
    mkdirSync(dirname(outPath), { recursive: true });
    writeFileSync(outPath, `${JSON.stringify(plan.redirects, null, 2)}\n`, 'utf8');
  }
  return {
    mode: options.mode,
    documents: plan.entries.length,
    redirects: plan.redirects.totalRedirects,
    errors: [],
    output: options.output,
  };
}

function main(argv: readonly string[]): void {
  try {
    const options = parseCliArgs(argv);
    const result = runCli(options);
    process.stdout.write(
      `${result.mode}: ${result.documents} documents, ${result.redirects} redirects\n`,
    );
    if (result.errors.length > 0) {
      process.stderr.write(`${result.errors.join('\n')}\n`);
      process.exitCode = 1;
    }
  } catch (error) {
    process.stderr.write(`Error (${basename(process.argv[1] ?? 'cli')}): ${String(error)}\n`);
    process.exitCode = 1;
  }
}

const entry = process.argv[1]?.replace(/\\/g, '/');
if (entry && import.meta.url.endsWith(entry.slice(entry.lastIndexOf('/') + 1))) {
  main(process.argv.slice(2));
}
