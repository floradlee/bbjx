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
