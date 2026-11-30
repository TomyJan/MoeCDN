import { gzipSync } from 'node:zlib';
import { afterEach, expect, it, vi } from 'vitest';
import { loadCatalog } from '../src/lib/catalogLoader.ts';

afterEach(() => vi.unstubAllGlobals());

it('以较小的 gzip 索引载荷加载目录数据', async () => {
  const catalog = { entries: [{ path: 'lib/' }], revision: 'abc', builtAt: '' };
  const payload = gzipSync(JSON.stringify(catalog));
  const fetchMock = vi.fn(async () => new Response(payload, { status: 200 }));
  vi.stubGlobal('fetch', fetchMock);

  await expect(loadCatalog()).resolves.toEqual(catalog);
  expect(fetchMock).toHaveBeenCalledWith('/_moecdn/catalog.json.gz', {
    cache: 'no-cache',
    signal: undefined,
  });
});

it('gzip 载荷不可用时回退到 JSON 索引', async () => {
  const catalog = { entries: [], revision: 'abc', builtAt: '' };
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(new Response('', { status: 404 }))
    .mockResolvedValueOnce(
      new Response(JSON.stringify(catalog), { status: 200 }),
    );
  vi.stubGlobal('fetch', fetchMock);

  await expect(loadCatalog()).resolves.toEqual(catalog);
  expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
    '/_moecdn/catalog.json.gz',
    '/_moecdn/catalog.json',
  ]);
});

it('浏览器没有原生 gzip 解压时使用 JSON 回退', async () => {
  vi.stubGlobal('DecompressionStream', undefined);
  const catalog = { entries: [], revision: 'abc', builtAt: '' };
  const fetchMock = vi.fn(
    async () => new Response(JSON.stringify(catalog), { status: 200 }),
  );
  vi.stubGlobal('fetch', fetchMock);

  await expect(loadCatalog()).resolves.toEqual(catalog);
  expect(fetchMock).toHaveBeenCalledWith('/_moecdn/catalog.json', {
    cache: 'no-cache',
    signal: undefined,
  });
});
