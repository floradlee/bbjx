/** Blocking validation gate: inventory generation, redirect integrity and lint. */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { generateReports, type GeneratedReports } from '../../inventory/src/cli.ts';
import { buildInventory } from '../../inventory/src/inventory.ts';
import { validateContentTree, validateRedirectMap, type RedirectMap } from '../../content-migration/src/migrate.ts';
import { lintContent, type LintReport } from '../../../src/lint/index.ts';
import type { ValidationSummary } from './types.ts';

export interface ValidationGateOptions {
  readonly root: string;
  readonly reportsDir: string;
  readonly targetDirectory?: string;
  readonly generatedAt?: string;
  readonly redirectsPath?: string;
}

export interface ValidationGateResult {
  readonly summary: ValidationSummary;
  readonly generated: GeneratedReports;
  readonly lint: LintReport;
  readonly errors: readonly string[];
}

const DEFAULT_REDIRECTS = 'config/redirects.json';

/** Run every blocking content validation step and assemble a reusable summary. */
export function runValidationGate(options: ValidationGateOptions): ValidationGateResult {
  const generatedAt = options.generatedAt ?? new Date().toISOString();
  const redirectsPath = options.redirectsPath ?? DEFAULT_REDIRECTS;
  const errors: string[] = [];

  const generated = generateReports({
    root: options.root,
    reportsDir: options.reportsDir,
    targetDirectory: options.targetDirectory ?? 'docs/corpus',
    generatedAt,
  });

  const { inventory, migration } = buildInventory({
    root: options.root,
    targetDirectory: generated.migrationPath.endsWith('migration-map.json')
      ? options.targetDirectory ?? 'docs/corpus'
      : 'docs/corpus',
    generatedAt,
  });
  if (inventory.scannedFiles === 0) {
    errors.push('inventory: no root-level markdown files found');
  }
  if (migration.collisionGroups > 0) {
    errors.push(`inventory: ${migration.collisionGroups} canonical target collision group(s)`);
  }
  for (const file of inventory.files) {
    if (!file.valid) {
      errors.push(`inventory: invalid filename ${file.original} (${file.anomalies.join(',')})`);
    }
  }

  const mapPath = resolve(options.root, redirectsPath);
  let map: RedirectMap | null = null;
  let treeErrors: readonly string[] = [];
  try {
    map = JSON.parse(readFileSync(mapPath, 'utf8')) as RedirectMap;
    errors.push(...validateRedirectMap(map).map((error) => `redirects: ${error}`));
    const tree = validateContentTree(options.root, redirectsPath);
    treeErrors = tree.errors;
    errors.push(...tree.errors.map((error) => `content-tree: ${error}`));
  } catch (error) {
    errors.push(`redirects: unable to read ${redirectsPath}: ${String(error)}`);
  }

  const lint = lintContent();
  const blockingErrors = lint.issues
    .filter((issue) => issue.severity === 'error')
    .map((issue) => `${issue.rule}/${issue.code} ${issue.file}: ${issue.message}`);
  errors.push(...blockingErrors.map((error) => `lint: ${error}`));

  const summary: ValidationSummary = {
    generatedAt,
    root: options.root,
    inventory: {
      totalMarkdownFiles: inventory.totalMarkdownFiles,
      validFiles: inventory.validFiles,
      filesWithAnomalies: inventory.filesWithAnomalies,
      collisionCount: inventory.collisionCount,
      anomalyCounts: inventory.anomalyCounts,
    },
    migration: {
      totalMappings: migration.totalMappings,
      collisionGroups: migration.collisionGroups,
      targetDirectory: migration.targetDirectory,
    },
    lint: {
      ok: lint.ok,
      documentCount: lint.documentCount,
      errorCount: lint.errorCount,
      warningCount: lint.warningCount,
      byRule: lint.byRule,
      blockingErrors,
    },
    redirects: {
      totalRedirects: map?.totalRedirects ?? 0,
      errors: [...validateRedirectMap(map ?? { redirects: [] } as unknown as RedirectMap), ...treeErrors],
    },
    ok: errors.length === 0,
  };
  return { summary, generated, lint, errors };
}
