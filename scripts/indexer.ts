import { readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import type {
  DirectoryManifest,
  Entry,
  HashAlgorithm,
  ManifestEntry,
  SearchIndex,
} from '../src/lib/types.ts';

export async function createIndex(
  root: string,
  options: {
    modifiedAt?: (path: string, sha256: string) => Promise<string | undefined>;
    onReadme?: (file: Entry) => void;
  } = {},
): Promise<Entry[]> {
  const entries: Entry[] = [];
  async function visit(parent: string) {
    const dates: string[] = [];
    const children = await readdir(join(root, parent), { withFileTypes: true });
    children.sort((a, b) => a.name.localeCompare(b.name, 'en'));
    for (const child of children) {
      if (child.name.startsWith('.') || child.isSymbolicLink()) continue;
      if (!child.isDirectory() && !child.isFile()) continue;
      const path = parent + child.name + (child.isDirectory() ? '/' : '');
      if (!parent && child.name.toLowerCase() === 'edgeone.json')
        throw new Error('edgeone.json 仅在仓库根目录维护，请移出资源目录。');
      if (
        !parent &&
        [
          '_moecdn',
          'history',
          'terms',
          'privacy',
          'robots.txt',
          'sitemap.xml',
          'llms.txt',
        ].includes(child.name.toLowerCase())
      )
        throw new Error(
          `资源目录 ${child.name} 为程序保留，请重命名该资源目录。`,
        );
      const info = await stat(join(root, path));
      const entry: Entry = {
        name: child.name,
        path,
        parent,
        dir: child.isDirectory(),
        size: child.isDirectory() ? null : info.size,
        modifiedAt: info.mtime.toISOString(),
      };
      if (!entry.dir) {
        const raw = await readFile(join(root, path));
        entry.hashes = Object.fromEntries(
          (['sha256', 'sha384', 'sha512'] as HashAlgorithm[]).map((alg) => {
            const digest = createHash(alg).update(raw).digest();
            return [
              alg,
              { hex: digest.toString('hex'), b64: digest.toString('base64') },
            ];
          }),
        );
        entry.modifiedAt =
          (await options.modifiedAt?.(path, entry.hashes.sha256!.hex)) ||
          entry.modifiedAt;
        const time = Date.parse(entry.modifiedAt);
        entry.modifiedAt = Number.isNaN(time)
          ? info.mtime.toISOString()
          : new Date(time).toISOString();
      }
      if (!entry.dir && /^readme\.md$/i.test(entry.name))
        options.onReadme?.(entry);
      else entries.push(entry);
      if (entry.dir) {
        entry.modifiedAt = await visit(path);
      }
      dates.push(entry.modifiedAt);
    }
    return dates.sort().at(-1) || '';
  }
  await visit('');
  return entries;
}

export function createSearchIndex(entries: Entry[]) {
  const index: SearchIndex = {
    entries: entries.map((file) => {
      const entry = { ...file };
      delete entry.hashes;
      return entry;
    }),
  };
  const digest = createHash('sha256')
    .update(JSON.stringify(index))
    .digest('hex');
  return { index, url: `/_moecdn/search/${digest}.json` };
}

export function createDirectoryManifests(
  entries: Entry[],
  readmes: Entry[],
  revision: string,
  searchIndexUrl: string,
) {
  const directories = new Set([
    '',
    ...entries.filter((entry) => entry.dir).map((entry) => entry.path),
  ]);
  const manifests = new Map<string, DirectoryManifest>();
  const withoutHashes = (file: Entry): ManifestEntry => {
    const entry = { ...file };
    delete entry.hashes;
    return entry;
  };
  for (const path of directories) {
    manifests.set(path, {
      path,
      entries: entries
        .filter((entry) => entry.parent === path)
        .map(withoutHashes),
      readmes: readmes
        .filter((entry) => entry.parent === path)
        .map(withoutHashes),
      revision,
      searchIndexUrl,
    });
  }
  return manifests;
}
