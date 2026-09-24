import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildCanonicalBasename,
  buildTargetPath,
  EXPECTED_YEAR,
  parseFilename,
  stripExtension,
} from '../src/grammar.ts';

describe('stripExtension', () => {
  it('removes the trailing .md only', () => {
    assert.equal(stripExtension('{2026必看视角：福彩快3平台-360税务.md'), '{2026必看视角：福彩快3平台-360税务');
  });

  it('rejects non-markdown files', () => {
    assert.throws(() => stripExtension('notes.txt'), /Expected a \.md file/);
  });

  it('rejects paths containing separators', () => {
    assert.throws(() => stripExtension('dir/file.md'), /Expected a plain basename/);
    assert.throws(() => stripExtension('dir\\file.md'), /Expected a plain basename/);
  });

  it('rejects empty input', () => {
    assert.throws(() => stripExtension(''), /Expected a plain basename/);
  });
});

describe('parseFilename', () => {
  it('parses canonical "{2026栏目：标题-来源.md"', () => {
    const parsed = parseFilename('{2026必看视角：福彩快3平台-360税务.md');
    assert.deepEqual(parsed, {
      original: '{2026必看视角：福彩快3平台-360税务.md',
      hasLeadingBrace: true,
      year: EXPECTED_YEAR,
      section: '必看视角',
      title: '福彩快3平台',
      source: '360税务',
      anomalies: [],
      valid: true,
    });
  });

  it('parses files without a column heading', () => {
    const parsed = parseFilename('{2026严选教程北京快3官方网站-36氪述评.md');
    assert.equal(parsed.section, null);
    assert.equal(parsed.year, '2026');
    assert.equal(parsed.title, '严选教程北京快3官方网站');
    assert.equal(parsed.source, '36氪述评');
    assert.equal(parsed.valid, true);
  });

  it('preserves hyphens inside the title by splitting on the last hyphen', () => {
    const parsed = parseFilename('{2026第一探析：聚彩ic-首页-新阅.md');
    assert.equal(parsed.title, '聚彩ic-首页');
    assert.equal(parsed.source, '新阅');
    assert.equal(parsed.valid, true);
  });

  it('handles multiple hyphens inside the title', () => {
    const parsed = parseFilename('{2026实战乐助：Welcome-幸运三分快3-天太财经.md');
    assert.equal(parsed.title, 'Welcome-幸运三分快3');
    assert.equal(parsed.source, '天太财经');
  });

  it('flags an unexpected year without discarding the other fields', () => {
    const parsed = parseFilename('{2926科普红利：5分快3计划最简单三个步骤-哔哩私募.md');
    assert.equal(parsed.year, '2926');
    assert.equal(parsed.section, '科普红利');
    assert.equal(parsed.title, '5分快3计划最简单三个步骤');
    assert.equal(parsed.source, '哔哩私募');
    assert.deepEqual(parsed.anomalies, ['UNEXPECTED_YEAR']);
    assert.equal(parsed.valid, false);
  });

  it('flags a missing leading brace', () => {
    const parsed = parseFilename('2026必看视角：福彩快3平台-360税务.md');
    assert.equal(parsed.hasLeadingBrace, false);
    assert.deepEqual(parsed.anomalies, ['MISSING_LEADING_BRACE']);
  });

  it('flags a missing year', () => {
    const parsed = parseFilename('{必看视角：福彩快3平台-360税务.md');
    assert.equal(parsed.year, null);
    assert.ok(parsed.anomalies.includes('MISSING_YEAR'));
  });

  it('flags a missing source separator and empty source', () => {
    const noSeparator = parseFilename('{2026必看视角：福彩快3平台.md');
    assert.deepEqual(noSeparator.anomalies, ['MISSING_SOURCE_SEPARATOR']);
    assert.equal(noSeparator.source, null);
    assert.equal(noSeparator.title, '福彩快3平台');

    const emptySource = parseFilename('{2026必看视角：福彩快3平台-.md');
    assert.deepEqual(emptySource.anomalies, ['EMPTY_SOURCE']);
  });

  it('flags empty section and empty title', () => {
    const emptySection = parseFilename('{2026：标题-来源.md');
    assert.ok(emptySection.anomalies.includes('EMPTY_SECTION'));
    const emptyTitle = parseFilename('{2026栏目：-来源.md');
    assert.ok(emptyTitle.anomalies.includes('EMPTY_TITLE'));
  });

  it('flags unsafe characters in parsed components', () => {
    const parsed = parseFilename('{2026栏目：标题/非法-来源.md');
    assert.ok(parsed.anomalies.includes('UNSAFE_CHARACTERS'));
  });

  it('ignores an ASCII colon, only treating fullwidth colon as section delimiter', () => {
    const parsed = parseFilename('{2026专题：FAQ:快3-来源.md');
    assert.equal(parsed.section, '专题');
    assert.equal(parsed.title, 'FAQ:快3');
    assert.ok(parsed.anomalies.includes('UNSAFE_CHARACTERS'));
  });
});

describe('canonical naming', () => {
  it('produces deterministic lowercase, colon-free basenames', () => {
    const parsed = parseFilename('{2026必看视角：福彩快3平台-360税务.md');
    assert.equal(buildCanonicalBasename(parsed), '2026__必看视角--福彩快3平台--360税务.md');
    assert.equal(buildTargetPath(parsed), 'docs/corpus/2026__必看视角--福彩快3平台--360税务.md');
  });

  it('omits the section component when absent', () => {
    const parsed = parseFilename('{2026严选教程北京快3官方网站-36氪述评.md');
    assert.equal(buildCanonicalBasename(parsed), '2026__严选教程北京快3官方网站--36氪述评.md');
  });

  it('sanitizes unsafe characters into underscores', () => {
    const parsed = parseFilename('{2026栏目：标题/非法-来源.md');
    assert.equal(buildCanonicalBasename(parsed), '2026__栏目--标题_非法--来源.md');
  });

  it('supports a custom target directory', () => {
    const parsed = parseFilename('{2026栏目：标题-来源.md');
    assert.equal(buildTargetPath(parsed, 'archive/normalized'), 'archive/normalized/2026__栏目--标题--来源.md');
  });

  it('falls back to unknown year and untitled slug on severely malformed names', () => {
    const parsed = parseFilename('{ -.md');
    assert.equal(buildCanonicalBasename(parsed), 'unknown__untitled.md');
  });
});
