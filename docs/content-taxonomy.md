# Content Taxonomy & Metadata

## Directory layout

Migrated documents live under `content/<year>/<topic>/<source>/<slug>.md`:

```
content/
└── 2026/
    ├── 必看视角/
    │   └── 360税务/
    │       └── 福彩快3平台.md
    └── 未分类/
        └── 即刻影视/
            └── 专业专题版welcome彩票快三.md
```

- **year**: four-digit year from the original filename (`2026`).
- **topic**: column heading before the fullwidth colon `：`; files with no column heading are grouped under `未分类`.
- **source**: publication suffix after the last ASCII hyphen `-`.
- **slug**: normalized, lowercase, URL-safe `title` (ASCII punctuation removed, whitespace collapsed to `-`). On collision within a topic/source directory, a short deterministic hash suffix is appended.

## Front matter

Every migrated file starts with YAML front matter delimited by `---`:

| Field | Required | Description |
| --- | --- | --- |
| `title` | yes | Article title without year, topic or source |
| `date` | yes | `YYYY-MM-DD`, derived from the in-document update timestamp (`2026-09-24`) |
| `topic` | yes | Column heading, or `未分类` |
| `source` | yes | Publication/source suffix |
| `slug` | yes | Stable URL-safe identifier, unique within a year |
| `status` | yes | One of `draft`, `published`, `archived`, `review` (default `published`) |
| `section` | no | Original column heading (`null` if absent) |
| `year` | no | `2026` |
| `original` | no | Original root-level basename |

Canonical validation rules are in `config/content-schema.json`.

## Redirects

`config/redirects.json` maps each original root-level basename to its new path under `content/2026/`, plus `topic`, `source`, `slug`, `date`, `status`, and `contentHash`. Consumers resolving an old link should look up the `from` field and redirect to `to`. Both `from` and `to` use forward slashes and are unique.

## Anomalies

Filenames with a non-2026 year (e.g. `{2926科普红利：...}`) are flagged with `UNEXPECTED_YEAR` in `reports/inventory.json` and are migrated with `status: review` so they can be triaged without breaking links.
