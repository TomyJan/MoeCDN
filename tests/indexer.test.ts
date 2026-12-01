import { afterEach, describe, expect, it } from 'vitest';
import { mkdtemp, mkdir, writeFile, rm, symlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createIndex } from '../scripts/indexer.ts';

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((p) => rm(p, { recursive: true, force: true })),
  );
});
async function fixture() {
  const p = await mkdtemp(join(tmpdir(), 'moecdn-test-'));
  roots.push(p);
  return p;
}
describe('构建真实资源索引', () => {
  it.each(['terms', 'privacy', 'robots.txt', 'sitemap.xml', 'llms.txt'])(
    '根目录的普通文件 %s 也不能占用条款路径',
    async (name) => {
      const root = await fixture();
      await writeFile(join(root, name), 'resource');
      await expect(createIndex(root)).rejects.toThrow('程序保留');
    },
  );
  it.each(['terms', 'privacy', 'robots.txt', 'sitemap.xml', 'llms.txt'])(
    '根目录的 %s 路径保留给条款页面',
    async (name) => {
      const root = await fixture();
      await mkdir(join(root, name));
      await writeFile(join(root, name, 'index.html'), 'resource');
      await expect(createIndex(root)).rejects.toThrow('程序保留');
    },
  );
  it('项目部署配置只允许维护在仓库根目录', async () => {
    const root = await fixture();
    await writeFile(join(root, 'edgeone.json'), '{}');
    await expect(createIndex(root)).rejects.toThrow('仓库根目录');
  });
  it('README 独立登记，保留原文件信息而不进入列表和搜索索引', async () => {
    const root = await fixture();
    await mkdir(join(root, 'nested'));
    await writeFile(join(root, 'README.md'), '# 根目录');
    await writeFile(join(root, 'nested', 'readme.md'), '# 子目录');
    await writeFile(join(root, 'nested', 'sample.md'), '# 普通文件');
    const readmes: string[] = [];
    const entries = await createIndex(root, {
      onReadme: (file) => readmes.push(file.path),
    });
    expect(readmes).toEqual(['nested/readme.md', 'README.md']);
    expect(entries.map((file) => file.path)).toEqual([
      'nested/',
      'nested/sample.md',
    ]);
  });
  it('将时区偏移规范化，目录时间采用子项的真实最新时间', async () => {
    const root = await fixture();
    await mkdir(join(root, 'dir'));
    await writeFile(join(root, 'dir', 'earlier.txt'), 'a');
    await writeFile(join(root, 'dir', 'later.txt'), 'b');
    const entries = await createIndex(root, {
      modifiedAt: async (path) =>
        path.includes('earlier')
          ? '2026-10-28T23:00:00+08:00'
          : '2026-10-28T17:00:00Z',
    });
    expect(entries.find((f) => f.path === 'dir/earlier.txt')?.modifiedAt).toBe(
      '2026-10-28T15:00:00.000Z',
    );
    expect(entries.find((f) => f.path === 'dir/')?.modifiedAt).toBe(
      '2026-10-28T17:00:00.000Z',
    );
  });
  it('按原字节计算哈希并保留特殊路径、空目录和指定修改时间', async () => {
    const root = await fixture();
    await mkdir(join(root, '空 目录'), { recursive: true });
    await writeFile(join(root, '空 目录', '中文#%.js'), 'abc');
    const index = await createIndex(root, {
      modifiedAt: async () => '2024-01-02T03:04:05.000Z',
    });
    const file = index.find((f) => f.path === '空 目录/中文#%.js')!;
    expect(file.size).toBe(3);
    expect(file.hashes?.sha256?.hex).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
    expect(file.modifiedAt).toBe('2024-01-02T03:04:05.000Z');
    expect(index.find((f) => f.path === '空 目录/')?.dir).toBe(true);
  });
  it('资源更新后重新计算内容，不发布隐藏文件或符号链接', async () => {
    const root = await fixture();
    await writeFile(join(root, 'a.txt'), 'abc');
    await writeFile(join(root, '.env'), 'secret');
    await mkdir(join(root, '.git'));
    await writeFile(join(root, '.git', 'config'), 'secret');
    await symlink(join(root, '.git'), join(root, 'escape'), 'junction');
    const before = await createIndex(root);
    await writeFile(join(root, 'a.txt'), 'changed');
    const after = await createIndex(root);
    expect(after.map((f) => f.path)).toEqual(['a.txt']);
    expect(before[0].hashes?.sha256?.hex).not.toBe(
      after[0].hashes?.sha256?.hex,
    );
  });
});

describe('目录清单与全站轻量搜索索引', () => {
  it('按父目录生成只含直系条目的清单并分开放置 README', async () => {
    const { createDirectoryManifests } = await import('../scripts/indexer.ts');
    const entry = (path: string, parent: string, dir = false) => ({
      name: path.split('/').filter(Boolean).at(-1)!,
      path,
      parent,
      dir,
      size: dir ? null : 3,
      modifiedAt: '2026-01-01T00:00:00.000Z',
      hashes: dir ? undefined : { sha256: { hex: 'secret', b64: 'secret' } },
    });
    const manifests = createDirectoryManifests(
      [
        entry('nested/', '', true),
        entry('root.txt', ''),
        entry('nested/child.txt', 'nested/'),
      ],
      [entry('README.md', ''), entry('nested/README.md', 'nested/')],
      'revision-1',
      '/_moecdn/search/a'.padEnd(64, 'a') + '.json',
    );

    expect(manifests.get('')?.entries.map((file) => file.path)).toEqual([
      'nested/',
      'root.txt',
    ]);
    expect(manifests.get('nested/')?.entries.map((file) => file.path)).toEqual([
      'nested/child.txt',
    ]);
    expect(manifests.get('')?.readmes.map((file) => file.path)).toEqual([
      'README.md',
    ]);
    expect(manifests.get('nested/')?.readmes.map((file) => file.path)).toEqual([
      'nested/README.md',
    ]);
    expect(manifests.get('nested/')?.entries[0]).not.toHaveProperty('hashes');
  });

  it('搜索索引只含普通条目且 URL 随内容版本变化', async () => {
    const { createSearchIndex } = await import('../scripts/indexer.ts');
    const file = {
      name: 'app.js',
      path: 'lib/app.js',
      parent: 'lib/',
      dir: false,
      size: 3,
      modifiedAt: '2026-01-01T00:00:00.000Z',
      icon: 'javascript',
      hashes: { sha256: { hex: 'private-hash', b64: 'private-hash' } },
    };
    const first = createSearchIndex([file]);
    const same = createSearchIndex([{ ...file }]);
    const changed = createSearchIndex([{ ...file, size: 4 }]);

    expect(first.index.entries).toEqual([
      {
        name: 'app.js',
        path: 'lib/app.js',
        parent: 'lib/',
        dir: false,
        size: 3,
        modifiedAt: '2026-01-01T00:00:00.000Z',
        icon: 'javascript',
      },
    ]);
    expect(first.url).toMatch(/^\/_moecdn\/search\/[a-f0-9]{64}\.json$/);
    expect(same.url).toBe(first.url);
    expect(changed.url).not.toBe(first.url);
  });
});
