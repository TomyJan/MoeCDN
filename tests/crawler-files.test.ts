import { describe, expect, it } from 'vitest';
import { buildCrawlerFiles } from '../scripts/crawlerFiles.ts';
import type { Catalog } from '../src/lib/types.ts';

const catalog: Catalog = {
  entries: [
    {
      name: 'docs/',
      path: 'docs/',
      parent: '',
      dir: true,
      size: null,
      modifiedAt: '2026-11-29T12:00:00.000Z',
    },
    {
      name: 'index.html',
      path: 'docs/index.html',
      parent: 'docs/',
      dir: false,
      size: 10,
      modifiedAt: '2026-11-28T12:00:00.000Z',
    },
    {
      name: '说明 & 示例.md',
      path: 'docs/说明 & 示例.md',
      parent: 'docs/',
      dir: false,
      size: 10,
      modifiedAt: '2026-11-28T12:00:00.000Z',
    },
    {
      name: 'bundle.js',
      path: 'docs/bundle.js',
      parent: 'docs/',
      dir: false,
      size: 10,
      modifiedAt: '2026-11-28T12:00:00.000Z',
    },
  ],
  readmes: {
    'docs/': [
      {
        name: 'README.md',
        path: 'docs/README.md',
        parent: 'docs/',
        dir: false,
        size: 10,
        modifiedAt: '2026-11-28T12:00:00.000Z',
      },
    ],
  },
  revision: 'abc123',
  builtAt: '2026-12-01T00:00:00.000Z',
};

describe('crawler root files', () => {
  it('keeps crawling allowed, documents crawler groups and links the canonical sitemap', () => {
    const files = buildCrawlerFiles(catalog);
    expect(files['robots.txt']).toContain('User-agent: *\nAllow: /');
    expect(files['robots.txt']).toContain(
      'User-agent: OAI-SearchBot\nAllow: /',
    );
    expect(files['robots.txt']).toContain('User-agent: GPTBot\nAllow: /');
    expect(files['robots.txt']).toContain('User-agent: ChatGPT-User\nAllow: /');
    expect(files['robots.txt']).toContain(
      'Sitemap: https://cdn.amoe.cc/sitemap.xml',
    );
    expect(files['robots.txt']).not.toMatch(/^Disallow:/m);
  });

  it('generates a sitemap from directory routes and readable pages only', () => {
    const sitemap = buildCrawlerFiles(catalog)['sitemap.xml'];
    expect(sitemap).toContain('<loc>https://cdn.amoe.cc/</loc>');
    expect(sitemap).toContain('<loc>https://cdn.amoe.cc/docs/</loc>');
    expect(sitemap).toContain(
      'https://cdn.amoe.cc/docs/%E8%AF%B4%E6%98%8E%20%26%20%E7%A4%BA%E4%BE%8B.md',
    );
    expect(sitemap).toContain('https://cdn.amoe.cc/docs/README.md');
    expect(sitemap).toContain('https://cdn.amoe.cc/docs/index.html');
    expect(sitemap).not.toContain('bundle.js');
    expect(sitemap).toContain('<lastmod>2026-11-29</lastmod>');
    expect(sitemap).toContain('<lastmod>2026-11-28</lastmod>');
  });

  it('provides a concise llms.txt with real endpoints and no invented training grant', () => {
    const llms = buildCrawlerFiles(catalog)['llms.txt'];
    expect(llms).toMatch(/^# MoeCDN/m);
    expect(llms).toContain('Base URL: https://cdn.amoe.cc/');
    expect(llms).toContain('[根目录清单](/_moecdn/catalog/root.json)');
    expect(llms).toContain('[资源说明](/README.md)');
    expect(llms).toContain('[用户协议](/terms/)');
    expect(llms).toContain('[隐私政策](/privacy/)');
    expect(llms).not.toMatch(/training grant|允许用于训练/i);
  });
});
