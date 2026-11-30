import { afterEach, expect, it, vi } from 'vitest';
import {
  loadDirectoryManifest,
  loadSearchIndex,
} from '../src/lib/catalogLoader.ts';

afterEach(() => vi.unstubAllGlobals());

it('按目录路径请求普通 JSON 清单并在成功后复用', async () => {
  const manifest = {
    path: 'web-static/',
    entries: [{ path: 'web-static/file.js' }],
    readmes: [],
    revision: 'revision-1',
    searchIndexUrl: '/_moecdn/search/revision-1.json',
  };
  const fetchMock = vi.fn(
    async () => new Response(JSON.stringify(manifest), { status: 200 }),
  );
  vi.stubGlobal('fetch', fetchMock);

  await expect(loadDirectoryManifest('web-static/')).resolves.toEqual(manifest);
  await expect(loadDirectoryManifest('web-static/')).resolves.toEqual(manifest);
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(fetchMock).toHaveBeenCalledWith(
    '/_moecdn/catalog/web-static/index.json',
    {
      cache: 'no-cache',
    },
  );
});

it('搜索索引按内容版本 URL 独立缓存，不复用旧版本数据', async () => {
  const first = { entries: [{ path: 'old.js' }] };
  const second = { entries: [{ path: 'new.js' }] };
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(new Response(JSON.stringify(first), { status: 200 }))
    .mockResolvedValueOnce(
      new Response(JSON.stringify(second), { status: 200 }),
    );
  vi.stubGlobal('fetch', fetchMock);

  await expect(loadSearchIndex('/_moecdn/search/old.json')).resolves.toEqual(
    first,
  );
  await expect(loadSearchIndex('/_moecdn/search/old.json')).resolves.toEqual(
    first,
  );
  await expect(loadSearchIndex('/_moecdn/search/new.json')).resolves.toEqual(
    second,
  );
  expect(fetchMock).toHaveBeenCalledTimes(2);
  expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
    '/_moecdn/search/old.json',
    '/_moecdn/search/new.json',
  ]);
});

it('失败的清单请求不缓存，可在重试后加载成功', async () => {
  const manifest = {
    path: '',
    entries: [],
    readmes: [],
    revision: 'revision-1',
    searchIndexUrl: '/_moecdn/search/revision-1.json',
  };
  const fetchMock = vi
    .fn()
    .mockResolvedValueOnce(new Response('Unavailable', { status: 503 }))
    .mockResolvedValueOnce(
      new Response(JSON.stringify(manifest), { status: 200 }),
    );
  vi.stubGlobal('fetch', fetchMock);

  await expect(loadDirectoryManifest('')).rejects.toThrow('HTTP 503');
  await expect(loadDirectoryManifest('')).resolves.toEqual(manifest);
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

it('加载中止后不把旧目录结果应用给调用方', async () => {
  let resolveResponse!: (response: Response) => void;
  const fetchMock = vi.fn(
    () => new Promise<Response>((resolve) => (resolveResponse = resolve)),
  );
  vi.stubGlobal('fetch', fetchMock);
  const controller = new AbortController();
  const request = loadDirectoryManifest('old/', controller.signal);
  controller.abort();
  resolveResponse(
    new Response(
      JSON.stringify({
        path: 'old/',
        entries: [],
        readmes: [],
        revision: 'revision-1',
        searchIndexUrl: '/_moecdn/search/revision-1.json',
      }),
      { status: 200 },
    ),
  );

  await expect(request).rejects.toMatchObject({ name: 'AbortError' });
  expect(fetchMock).toHaveBeenCalledTimes(1);
});
