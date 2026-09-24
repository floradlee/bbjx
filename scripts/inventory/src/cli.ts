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

