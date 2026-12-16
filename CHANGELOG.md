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

