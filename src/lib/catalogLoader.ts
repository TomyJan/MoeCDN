import type { DirectoryManifest, SearchIndex } from './types.ts';
import { directoryManifestUrl } from './catalog.ts';

type Json = DirectoryManifest | SearchIndex;
const loaded = new Map<string, Promise<Json>>();

function loadJson<T extends Json>(
  url: string,
  cache: RequestCache,
): Promise<T> {
  let request = loaded.get(url);
  if (!request) {
    request = fetch(url, { cache }).then(async (response) => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return (await response.json()) as T;
    });
    loaded.set(url, request);
    void request.catch(() => loaded.delete(url));
  }
  return request as Promise<T>;
}

function forCaller<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted)
    return Promise.reject(
      signal.reason ||
        new DOMException('The operation was aborted', 'AbortError'),
    );
  return new Promise((resolve, reject) => {
    const abort = () =>
      reject(
        signal.reason ||
          new DOMException('The operation was aborted', 'AbortError'),
      );
    signal.addEventListener('abort', abort, { once: true });
    const settle = () => signal.removeEventListener('abort', abort);
    promise.then(
      (value) => {
        settle();
        resolve(value);
      },
      (error: unknown) => {
        settle();
        reject(error);
      },
    );
  });
}

export function loadDirectoryManifest(
  path: string,
  signal?: AbortSignal,
): Promise<DirectoryManifest> {
  return forCaller(
    loadJson<DirectoryManifest>(directoryManifestUrl(path), 'no-cache'),
    signal,
  );
}

export function loadSearchIndex(
  url: string,
  signal?: AbortSignal,
): Promise<SearchIndex> {
  return forCaller(loadJson<SearchIndex>(url, 'force-cache'), signal);
}
