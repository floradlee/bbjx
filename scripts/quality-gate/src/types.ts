/** Shared data contracts for CI quality gate results and summary reports. */

export type GateStatus = 'pass' | 'fail' | 'warn';
export type GateName =
  | 'inventory'
  | 'validation'
  | 'lint'
  | 'tests'
  | 'docs';

export interface GateResult {
  readonly name: GateName;
  readonly status: GateStatus;
  readonly blocking: boolean;
  readonly durationMs: number;
  readonly summary: string;
  readonly details: readonly string[];
  readonly reportPath?: string;
}

export interface ValidationSummary {
  readonly generatedAt: string;
  readonly root: string;
  readonly inventory: {
    readonly totalMarkdownFiles: number;
    readonly validFiles: number;
    readonly filesWithAnomalies: number;
    readonly collisionCount: number;
    readonly anomalyCounts: Readonly<Record<string, number>>;
  };
  readonly migration: {
    readonly totalMappings: number;
    readonly collisionGroups: number;
    readonly targetDirectory: string;
  };
  readonly lint: {
    readonly ok: boolean;
    readonly documentCount: number;
    readonly errorCount: number;
    readonly warningCount: number;
    readonly byRule: Readonly<Record<string, number>>;
    readonly blockingErrors: readonly string[];
  };
  readonly redirects: {
    readonly totalRedirects: number;
    readonly errors: readonly string[];
  };
  readonly ok: boolean;
}
