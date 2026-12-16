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

