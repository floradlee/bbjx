# BBJX Content Corpus & Engineering Toolchain

A zero-dependency TypeScript/Node.js toolkit for auditing, normalizing, and migrating the 500-document `2026` Markdown corpus, plus a blocking CI quality-gate pipeline.

> **Status:** v1.0.0 release candidate. The corpus is already migrated under `content/2026/`; the root-level originals have been removed. Historical links are resolved through [`config/redirects.json`](config/redirects.json).

## Quick start

Requirements: Node.js 22+ (native `.ts` execution, no build step, no npm install).

```bash
# 1. Inspect the migrated corpus and lint it
node --test 'scripts/*/test/*.test.ts'
node -e 'import("./src/lint/index.ts").then(m => console.log(m.formatReport(m.lintContent())))'

# 2. Regenerate inventory / migration reports into reports/
node scripts/inventory/src/cli.ts --root . --reports-dir reports

# 3. Validate the migrated tree against config/redirects.json
node scripts/content-migration/src/cli.ts --validate --root .

# 4. Run the full quality gate (inventory, validation, lint, tests, docs)
node scripts/quality-gate/src/gate.ts --root . --reports-dir reports
```

All commands are run from the repository root and exit non-zero when a blocking check fails. Reports are written as JSON under `reports/`.

