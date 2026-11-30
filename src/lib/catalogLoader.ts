import type { Catalog } from './types.ts';

async function fetchJson(signal?: AbortSignal): Promise<Catalog> {
  const response = await fetch('/_moecdn/catalog.json', {
    cache: 'no-cache',
    signal,
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return (await response.json()) as Catalog;
}

export async function loadCatalog(signal?: AbortSignal): Promise<Catalog> {
  if (typeof DecompressionStream === 'undefined') return fetchJson(signal);

  try {
    const response = await fetch('/_moecdn/catalog.json.gz', {
      cache: 'no-cache',
      signal,
    });
    if (!response.ok) return fetchJson(signal);
    if (!response.body) throw new Error('Compressed catalog response is empty');

    const stream = response.body.pipeThrough(new DecompressionStream('gzip'));
    return JSON.parse(await new Response(stream).text()) as Catalog;
  } catch (error) {
    if (signal?.aborted) throw error;
    return fetchJson(signal);
  }
}
