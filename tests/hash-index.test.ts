import { afterEach, expect, it, vi } from 'vitest';
import { hashShardName, loadFileHashes } from '../src/lib/hashIndex.ts';

afterEach(() => vi.unstubAllGlobals());

it('哈希分片按文件所在的直接目录区分', () => {
  expect(hashShardName('lib/ace/1.3.3/ace.js')).toBe(
    'dir-aab53d52426e719c.json',
  );
  expect(hashShardName('readme.md')).toBe('root.json');
});

it('按文件目录加载哈希并复用同目录已加载的数据', async () => {
  const fetchMock = vi.fn(
    async () =>
      new Response(
        JSON.stringify({
          'lib/a.js': { sha384: { hex: 'abc', b64: 'YWJj' } },
          'lib/b.js': { sha384: { hex: 'def', b64: 'ZGVm' } },
        }),
        { status: 200 },
      ),
  );
  vi.stubGlobal('fetch', fetchMock);

  await expect(loadFileHashes('lib/a.js')).resolves.toEqual({
    sha384: { hex: 'abc', b64: 'YWJj' },
  });
  await expect(loadFileHashes('lib/b.js')).resolves.toEqual({
    sha384: { hex: 'def', b64: 'ZGVm' },
  });

  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(fetchMock).toHaveBeenCalledWith(
    '/_moecdn/hashes/dir-124a66191daad26c.json',
  );
});

it('文件不在哈希分片中时明确失败', async () => {
  vi.stubGlobal('fetch', async () => new Response('{}', { status: 200 }));

  await expect(loadFileHashes('web-static/missing.js')).rejects.toThrow(
    'web-static/missing.js',
  );
});

it('请求失败后允许重新尝试', async () => {
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(new Response('', { status: 503 }))
    .mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          'test/a.js': { sha256: { hex: '123', b64: 'MTIz' } },
        }),
        { status: 200 },
      ),
    );
  vi.stubGlobal('fetch', fetchMock);

  await expect(loadFileHashes('test/a.js')).rejects.toThrow('503');
  await expect(loadFileHashes('test/a.js')).resolves.toEqual({
    sha256: { hex: '123', b64: 'MTIz' },
  });
  expect(fetchMock).toHaveBeenCalledTimes(2);
});
