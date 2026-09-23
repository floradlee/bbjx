import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, type Dirent } from 'node:fs';
import { join } from 'node:path';
import {
  buildCanonicalBasename,
  buildTargetPath,
  EXPECTED_YEAR,
  MARKDOWN_EXTENSION,
  parseFilename,
  type AnomalyCode,
  type InventoryReport,
  type MigrationMapping,
  type MigrationReport,
  type ParsedFilename,
} from '../../filename-normalizer/src/grammar.ts';

export interface InventoryOptions {
  readonly root: string;
  readonly targetDirectory?: string;
  readonly generatedAt?: string;
}

export interface InventoryResult {
  readonly inventory: InventoryReport;
  readonly migration: MigrationReport;
}

function increment<K extends string>(table: Record<K, number>, key: K): void {
  table[key] = (table[key] ?? 0) + 1;
}

/** Stable identity key used to detect canonical target collisions. */
