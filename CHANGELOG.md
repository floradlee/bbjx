# Changelog

All notable changes to this project are documented here. Versions follow [Semantic Versioning](https://semver.org/); dates use `YYYY-MM-DD` in the local project timezone (Asia/Shanghai).

## [1.0.0] - 2026-12-19

Final release audit and documentation completion for the restructured content toolchain.

### Added

- `README.md` with quick start, directory structure, command reference, CI description, content migration guide and contribution flow.
- `ci/quality-gates.yml` CI workflow running unit tests and the full quality gate on pushes and pull requests to `main`.
- Executable CLI entry point for `scripts/quality-gate/src/gate.ts` (`--root`, `--reports-dir`, `--skip-tests`), printing the gate summary and setting exit code 1 on blocking failures.
- `docs/content-taxonomy.md` documenting the `content/<year>/<topic>/<source>/<slug>.md` layout, front matter table, redirect contract and anomaly handling.
- Blocking documentation gate (`scripts/quality-gate/src/docs.ts`) verifying `README.md`, `CHANGELOG.md` and `ci/quality-gates.yml`.
- Structured validation for lint configuration, redirects, front matter and filename grammar with dedicated error classes (`LintConfigError`, `ContentParseError`, `FilenameParseError`, `LintInputError`).
- Four corpus lint rules (`duplicateTitle`, `similarSlug`, `internalReference`, `frontMatterFilename`) plus JSON Schema `config/content-schema.json` for front matter.
- TAP test parsing and JSON summary artifacts (`reports/validation-summary.json`, `reports/test-summary.json`, `reports/quality-summary.json`).

### Changed

- Consolidated shared logic under `src/content-model`, `src/filename-parser` and `src/lint`; `scripts/filename-normalizer/src/grammar.ts` and `scripts/content-migration/src/migrate.ts` now re-export the canonical implementations.
- Documented `status: review` for filenames with an unexpected year (`UNEXPECTED_YEAR`) so anomalous documents can be triaged without breaking links.
- Regenerated `reports/inventory.json` and `reports/migration-map.json` to reflect the current corpus state.

## [0.2.0] - 2026-12-07

Quality gate, redirects and configuration hardening leading up to the release candidate.

### Added

- Full quality gate orchestration (`inventory`, `validation`, `lint`, `tests`, `docs`) with per-gate status, duration, details and blocking semantics.
- `parseTapOutput` / `formatTestSummary` for `node --test --test-reporter=tap` output, including failure detail extraction and coverage-style totals.
- Config loading and validation for lint rules with safe defaults and explicit severity/boolean/integer checks.
- Redirect map validation: count consistency, duplicate `from`/`to` keys, path traversal and backslash rejection, prefix checks.

### Changed

- `buildSlug` now preserves ASCII prefixes in slugs (with deterministic 8-hex hash suffix) instead of always producing `doc-<hash>` for titles containing digits.
- Filename parsing rejects path separators in plain basenames; `stripExtension` validates plain `.md` basenames.
- Front matter validation enforces required fields, ISO dates, lowercase URL-safe slugs and valid `status` values.

### Fixed

- Failure summaries now include actionable diagnostic lines rather than only suite names.
- Duplicate canonical targets abort migration planning instead of silently overwriting existing documents.

## [0.1.0] - 2026-10-28

Initial corpus migration and inventory toolchain.

### Added

- `scripts/content-migration` (`--plan`, `--apply`, `--validate`) to convert root-level `{2026栏目：标题-来源.md` files into `content/2026/<topic>/<source>/<slug>.md`.
- YAML front matter generation, body date extraction (`2026-09-24`), deterministic slug collision handling and `config/redirects.json` generation with `contentHash`.
- `scripts/inventory` report generator producing `reports/inventory.json` and `reports/migration-map.json`.
- `scripts/filename-normalizer` grammar tests and `scripts/content-migration/test/migrate.test.ts`.

## Breaking changes

### 1.0.0 — documented CI and gate contract

- The quality gate now requires three files at the repository root: `README.md`, `CHANGELOG.md` and `ci/quality-gates.yml`. Repositories forking this toolchain must provide all three or `runDocsGate` fails with `missing required documentation/CI file`.
- `README.md` must contain the strings `CI` and `quality-gates.yml`; `CHANGELOG.md` must contain a `## [x.y.z] - YYYY-MM-DD` version heading.
- `scripts/quality-gate/src/gate.ts` is now directly executable and exits with status 1 when any gate has `blocking: true`. Scripts that imported `runQualityGate` keep the same API; only direct CLI invocation changes behavior.

### 0.2.0 — shared module layout and strict path validation

- The canonical filename grammar and content model moved from `scripts/filename-normalizer/src/grammar.ts` and `scripts/content-migration/src/migrate.ts` into `src/filename-parser` and `src/content-model`. Legacy import paths remain as re-exports, but new code should import directly from `src/`.
- `stripExtension` and `parseFilename` reject basenames containing `/` or `\`. Callers passing full paths must pass `basename()` first.
- `buildSlug` output changed for titles with mixed CJK/ASCII characters: ASCII prefixes are preserved with a deterministic `-<8 hex>` suffix (e.g. `3-a4e3c5ae`) instead of `doc-<hash>`. Existing migration redirects must be regenerated rather than reusing slugs from 0.1.0.
- `validateRedirectMap` rejects `..` segments, backslashes, and targets outside `content/<root>`; older redirect maps containing such targets will fail `--validate`.
- `config/content-schema.json` sets `additionalProperties: false` and requires `title`, `date`, `topic`, `source`, `slug` and `status`. Documents with extra front matter keys are no longer accepted.

## Migration steps

Upgrading from **0.1.0** to **1.0.0**:

1. **Back up the current corpus and redirect map** before running destructive commands:
   ```bash
   cp -r content content.backup
   cp config/redirects.json config/redirects.json.backup
   ```
2. **Restore root-level originals** (if you need to re-run a migration) or keep the already-migrated `content/2026/` tree. Do not run `--apply` on a tree without root-level originals; it would compute an empty plan and overwrite `config/redirects.json`.
3. **Regenerate slugs and redirects** with the 0.2.0+ grammar:
   ```bash
   node scripts/content-migration/src/cli.ts --plan --output reports/plan.json
   node scripts/content-migration/src/cli.ts --apply
   ```
   Review `reports/plan.json` for `UNEXPECTED_YEAR` / `review` entries and any warnings before applying.
4. **Publish a 301 redirect for every legacy link**: look up the original basename in `config/redirects.json` (`from`) and redirect to `to`. Keep the file even after the old root-level files are gone.
5. **Update front matter** to conform to `config/content-schema.json`: keep only the listed keys, use `YYYY-MM-DD` dates, lowercase URL-safe `slug`, and one of `draft`, `published`, `archived`, `review` for `status`. Set `status: review` for anomalous-year documents.
6. **Update consumers of the old parser paths** to import from `src/filename-parser/index.ts` and `src/content-model/index.ts` (legacy re-exports still work during transition).
7. **Add the required docs and CI files** (`README.md`, `CHANGELOG.md`, `ci/quality-gates.yml`) and run the release verification:
   ```bash
   node --test 'scripts/*/test/*.test.ts'
   node scripts/quality-gate/src/gate.ts --root . --reports-dir reports
   ```
   Both commands must exit 0 and the gate must print `QUALITY GATES OK`.

Upgrading from **0.2.0** to **1.0.0** requires no corpus changes: add/refresh `README.md`, `CHANGELOG.md` and `ci/quality-gates.yml`, then run the verification commands in step 7.
