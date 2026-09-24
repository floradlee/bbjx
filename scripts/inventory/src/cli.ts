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
