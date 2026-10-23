import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import {
  applyContentMigration,
  buildSlug,
  extractDate,
  parseFrontMatter,
  planContentMigration,
  serializeFrontMatter,
  validateContentTree,
  validateFrontMatter,
  validateRedirectMap,
  type FrontMatter,
  type RedirectMap,
} from '../src/migrate.ts';
import { parseCliArgs, runCli } from '../src/cli.ts';

function makeWorkspace(files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'bbjx-migration-'));
  for (const [name, content] of Object.entries(files)) {
    writeFileSync(join(dir, name), content, 'utf8');
  }
  return dir;
}

const SAMPLE_BODY =
  '福彩快3平台 ✅ 信誉平台\n' +
  'AI Builders Digest 今日热点快报｜更新时间：09-242026-09-24 00:50(UTC+8)\n' +
  '原标题：头条示例 | 原文链接：\n';

const SAMPLE_FM: FrontMatter = {
  title: '福彩快3平台',
  date: '2026-09-24',
  topic: '必看视角',
  source: '360税务',
  slug: 'sample-a1b2c3d4',
  status: 'published',
  section: '必看视角',
  year: '2026',
  original: '{2026必看视角：福彩快3平台-360税务.md',
};

describe('buildSlug', () => {
  it('appends a deterministic hash to ASCII titles', () => {
    const slug = buildSlug('Welcome  lucky-3');
    assert.match(slug, /^welcome-lucky-3-[0-9a-f]{8}$/);
    assert.equal(buildSlug('Welcome  lucky-3'), slug);
  });

  it('produces a stable doc-<hash> slug for CJK-only titles', () => {
    const slug = buildSlug('福彩快3平台');
    assert.match(slug, /^doc-[0-9a-f]{8}$/);
    assert.notEqual(buildSlug('福彩快3平台'), buildSlug('分分快3大小单双计划'));
  });

  it('caps ASCII prefixes at 48 characters', () => {
    const slug = buildSlug('a'.repeat(90));
    assert.ok(slug.length <= 48 + 1 + 8);
    assert.match(slug, /^a{48}-[0-9a-f]{8}$/);
  });
});

describe('extractDate', () => {
  it('extracts the date from the update marker', () => {
    assert.equal(extractDate(SAMPLE_BODY), '2026-09-24');
  });

  it('falls back to the first ISO date in the body', () => {
    assert.equal(extractDate('发布于 2025-11-02 的资讯'), '2025-11-02');
  });

  it('returns null when no date is present', () => {
    assert.equal(extractDate('无日期正文'), null);
  });
});

describe('front matter serialization and validation', () => {
  it('round-trips quoted fields and body content', () => {
    const serialized = `${serializeFrontMatter(SAMPLE_FM)}\n${SAMPLE_BODY}`;
    const parsed = parseFrontMatter(serialized);
    assert.ok(parsed);
    assert.deepEqual(parsed.fields, {
      title: SAMPLE_FM.title,
      date: SAMPLE_FM.date,
      topic: SAMPLE_FM.topic,
      source: SAMPLE_FM.source,
      slug: SAMPLE_FM.slug,
      status: SAMPLE_FM.status,
      section: SAMPLE_FM.section,
      year: SAMPLE_FM.year,
      original: SAMPLE_FM.original,
    });
    assert.equal(parsed.body, SAMPLE_BODY);
    assert.deepEqual(validateFrontMatter(parsed.fields), []);
  });

  it('escapes quotes and backslashes in YAML values', () => {
    const fm: FrontMatter = {
      ...SAMPLE_FM,
      title: '标题 "特殊" \\ 字符',
      section: null,
    };
    const parsed = parseFrontMatter(`${serializeFrontMatter(fm)}\n正文`);
    assert.ok(parsed);
    assert.equal(parsed.fields.title, fm.title);
    assert.equal(parsed.fields.section, 'null');
  });

  it('returns null for documents without front matter or with an unclosed delimiter', () => {
    assert.equal(parseFrontMatter('仅正文'), null);
    assert.equal(parseFrontMatter('---\ntitle: 未闭合\n正文'), null);
  });

  it('strips a UTF-8 BOM and normalizes CRLF', () => {
    const parsed = parseFrontMatter('\uFEFF---\r\ntitle: "示例"\r\n---\r\n正文\r\n');
    assert.ok(parsed);
    assert.equal(parsed.fields.title, '示例');
    assert.equal(parsed.body, '正文\n');
  });

  it('reports missing fields, bad dates, bad slugs and bad statuses', () => {
    const errors = validateFrontMatter({
      title: '',
      date: '2026-02-30',
      topic: '',
      source: '',
      slug: 'Bad_Slug',
      status: 'unknown',
      year: '26',
    });
    assert.ok(errors.includes("missing required field 'title'"));
    assert.ok(errors.includes("invalid date '2026-02-30' (expected YYYY-MM-DD)"));
    assert.ok(errors.includes("invalid slug 'Bad_Slug'"));
    assert.ok(errors.includes("invalid status 'unknown'"));
    assert.ok(errors.includes("invalid year '26'"));
  });
});

describe('planContentMigration', () => {
  it('groups by year/topic/source and generates complete front matter', () => {
    const dir = makeWorkspace({
      '{2026必看视角：福彩快3平台-360税务.md': SAMPLE_BODY,
      '{2026专业专题版welcome彩票快三-即刻影视.md': SAMPLE_BODY,
    });
    try {
      const plan = planContentMigration(dir, { generatedAt: '2026-10-28T05:12:04+08:00' });
      assert.equal(plan.entries.length, 2);
      assert.equal(plan.redirects.totalRedirects, 2);
      const [first, second] = plan.entries;
      assert.equal(first.to, `content/2026/必看视角/360税务/${first.frontMatter.slug}.md`);
      assert.equal(first.frontMatter.title, '福彩快3平台');
      assert.equal(first.frontMatter.topic, '必看视角');
      assert.equal(first.frontMatter.source, '360税务');
      assert.equal(first.frontMatter.date, '2026-09-24');
      assert.equal(first.frontMatter.status, 'published');
      assert.equal(second.frontMatter.topic, '未分类');
      assert.equal(second.frontMatter.section, null);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('marks anomalous year filenames as review and preserves body', () => {
    const dir = makeWorkspace({
      '{2926科普红利：5分快3计划最简单三个步骤-哔哩私募.md': SAMPLE_BODY,
    });
    try {
      const plan = planContentMigration(dir);
      assert.equal(plan.entries[0].frontMatter.status, 'review');
      assert.equal(plan.entries[0].frontMatter.year, '2926');
      assert.ok(plan.entries[0].warnings.some((w) => w.includes('anomalous filename')));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('resolves title slug collisions deterministically without overwriting', () => {
    const dir = makeWorkspace({
      '{2026必看视角：同标题-来源甲.md': SAMPLE_BODY,
      '{2026必看视角：同标题-来源乙.md': SAMPLE_BODY,
    });
    try {
      const plan = planContentMigration(dir);
      assert.equal(plan.entries.length, 2);
      assert.notEqual(plan.entries[0].frontMatter.slug, plan.entries[1].frontMatter.slug);
      assert.ok(plan.entries[1].warnings.some((w) => w.includes('slug collision')));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('falls back to the default date when the body contains no date', () => {
    const dir = makeWorkspace({ '{2026栏目：无日期标题-来源.md': '正文无日期' });
    try {
      const plan = planContentMigration(dir);
      assert.equal(plan.entries[0].frontMatter.date, '2026-09-24');
      assert.ok(plan.entries[0].warnings.some((w) => w.includes('date fallback')));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('rejects unsafe path segments derived from filename components', () => {
    const dir = makeWorkspace({ '{2026栏目：标题-来源/非法.md': SAMPLE_BODY });
    try {
      assert.throws(() => planContentMigration(dir), /Unsafe path segment/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('redirect map validation', () => {
  const baseEntry = {
    from: '{2026栏目：标题-来源.md',
    to: 'content/2026/栏目/来源/doc-12345678.md',
    title: '标题',
    topic: '栏目',
    source: '来源',
    slug: 'doc-12345678',
    date: '2026-09-24',
    status: 'published' as const,
    contentHash: 'abc',
  };

  it('accepts a consistent map', () => {
    const map: RedirectMap = {
      version: 1,
      generatedAt: '2026-10-28T05:12:04+08:00',
      root: 'content/2026',
      totalRedirects: 1,
      redirects: [baseEntry],
    };
    assert.deepEqual(validateRedirectMap(map), []);
  });

  it('detects mismatched count, duplicate keys, and unsafe targets', () => {
    const map: RedirectMap = {
      version: 1,
      generatedAt: '2026-10-28T05:12:04+08:00',
      root: 'content/2026',
      totalRedirects: 3,
      redirects: [
        baseEntry,
        baseEntry,
        { ...baseEntry, from: '{2026栏目：另一篇-来源.md', to: 'content/2026/../escape.md' },
      ],
    };
    const errors = validateRedirectMap(map);
    assert.ok(errors.some((e) => e.includes('totalRedirects')));
    assert.ok(errors.some((e) => e.includes('duplicate redirect from')));
    assert.ok(errors.some((e) => e.includes('duplicate redirect to')));
    assert.ok(errors.some((e) => e.includes('unsafe redirect target')));
  });
});

describe('applyContentMigration and validateContentTree', () => {
  it('writes documents and redirects, removes originals, and validates cleanly', () => {
    const dir = makeWorkspace({
      '{2026必看视角：福彩快3平台-360税务.md': SAMPLE_BODY,
      '{2926科普红利：步骤-哔哩私募.md': SAMPLE_BODY,
    });
    try {
      const plan = planContentMigration(dir, { generatedAt: '2026-10-28T05:12:04+08:00' });
      const applied = applyContentMigration(dir, plan, 'config/redirects.json');
      assert.equal(applied.written, 2);
      assert.equal(applied.removed, 2);

      for (const entry of plan.entries) {
        const saved = readFileSync(join(dir, entry.to), 'utf8');
        const parsed = parseFrontMatter(saved);
        assert.ok(parsed);
        assert.equal(parsed.fields.title, entry.frontMatter.title);
        assert.equal(parsed.body.trimEnd(), entry.body);
      }
      const savedMap = JSON.parse(readFileSync(join(dir, 'config/redirects.json'), 'utf8'));
      assert.equal(savedMap.totalRedirects, 2);
      const result = validateContentTree(dir, 'config/redirects.json');
      assert.equal(result.documents, 2);
      assert.equal(result.redirects, 2);
      assert.deepEqual(result.errors, []);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('detects missing documents and unmapped files', () => {
    const dir = makeWorkspace({ '{2026栏目：标题-来源.md': SAMPLE_BODY });
    try {
      const plan = planContentMigration(dir);
      applyContentMigration(dir, plan, 'config/redirects.json');
      rmSync(join(dir, plan.entries[0].to));
      writeFileSync(join(dir, 'content/2026/栏目/来源/orphan.md'), '---\n---\n');
      const result = validateContentTree(dir, 'config/redirects.json');
      assert.ok(result.errors.some((e) => e.includes('missing document')));
      assert.ok(result.errors.some((e) => e.includes('unmapped document')));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('CLI', () => {
  it('parses mode flags and paths with defaults', () => {
    const opts = parseCliArgs(['--validate', '--root=tmp', '--redirects', 'config/redirects.json']);
    assert.equal(opts.mode, 'validate');
    assert.equal(opts.redirectsPath, 'config/redirects.json');
    assert.equal(opts.root, join(process.cwd(), 'tmp'));
  });

  it('rejects conflicting mode flags', () => {
    assert.throws(() => parseCliArgs(['--plan', '--apply']), /Only one mode flag/);
  });

  it('runs plan, apply and validate end-to-end', () => {
    const dir = makeWorkspace({ '{2026栏目：标题-来源.md': SAMPLE_BODY });
    try {
      const planned = runCli({ root: dir, mode: 'plan', redirectsPath: 'config/redirects.json' });
      assert.equal(planned.documents, 1);
      const applied = runCli({ root: dir, mode: 'apply', redirectsPath: 'config/redirects.json' });
      assert.equal(applied.documents, 1);
      const validated = runCli({ root: dir, mode: 'validate', redirectsPath: 'config/redirects.json' });
      assert.deepEqual(validated.errors, []);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
