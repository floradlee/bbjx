import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { assertUniqueTargets, buildInventory } from './inventory.ts';

export interface CliOptions {
  readonly root: string;
  readonly reportsDir: string;
  readonly targetDirectory: string;
  readonly generatedAt: string;
}

export interface GeneratedReports {
  readonly inventoryPath: string;
  readonly migrationPath: string;
  readonly totalFiles: number;
  readonly collisionGroups: number;
}

export function generateReports(options: CliOptions): GeneratedReports {
  const { inventory, migration } = buildInventory({
    root: options.root,
    targetDirectory: options.targetDirectory,
    generatedAt: options.generatedAt,
  });
  assertUniqueTargets(migration);

  const inventoryPath = resolve(options.reportsDir, 'inventory.json');
  const migrationPath = resolve(options.reportsDir, 'migration-map.json');
  mkdirSync(dirname(inventoryPath), { recursive: true });
  writeFileSync(inventoryPath, `${JSON.stringify(inventory, null, 2)}\n`, 'utf8');
  writeFileSync(migrationPath, `${JSON.stringify(migration, null, 2)}\n`, 'utf8');

  return {
    inventoryPath,
    migrationPath,
    totalFiles: inventory.scannedFiles,
    collisionGroups: migration.collisionGroups,
  };
}

function main(argv: readonly string[]): void {
  const flags = new Map<string, string>();
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg.startsWith('--')) {
      const [key, inlineValue] = arg.slice(2).split('=', 2);
      flags.set(key, inlineValue ?? argv[++i] ?? '');
    }
  }
  const cwd = process.cwd();
  const result = generateReports({
    root: resolve(cwd, flags.get('root') ?? '.'),
    reportsDir: resolve(cwd, flags.get('reports-dir') ?? 'reports'),
    targetDirectory: flags.get('target-dir') ?? 'docs/corpus',
    generatedAt: flags.get('generated-at') ?? new Date().toISOString(),
  });
  process.stdout.write(
    `Inventory: ${result.totalFiles} files, ${result.collisionGroups} collision groups\n` +
      `  ${result.inventoryPath}\n  ${result.migrationPath}\n`,
  );
}

if (process.argv[1] && import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}`) {
  main(process.argv.slice(2));
}
