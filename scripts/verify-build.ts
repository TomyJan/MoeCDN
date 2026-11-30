import { access, readFile, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import type {
  DirectoryManifest,
  ManifestEntry,
  SearchIndex,
} from '../src/lib/types.ts';
import { hashShardName } from '../src/lib/hashIndex.ts';

async function exists(path: string) {
  return access(path).then(
    () => true,
    () => false,
  );
}

const root: DirectoryManifest = JSON.parse(
  await readFile('dist/_moecdn/catalog/root.json', 'utf8'),
);
assert.equal(root.path, '');
assert.equal(root.searchIndexUrl.startsWith('/_moecdn/search/'), true);
assert.equal(await exists('dist/_moecdn/catalog.json'), false);
assert.equal(await exists('dist/_moecdn/catalog.json.gz'), false);

const directories = new Set<string>();
const manifests = new Map<string, DirectoryManifest>();
const entries: ManifestEntry[] = [];
const readmes: ManifestEntry[] = [];
const pending = [''];
while (pending.length) {
  const path = pending.pop()!;
  if (directories.has(path)) continue;
  directories.add(path);
  const segments = path.split('/').filter(Boolean);
  const manifestFile = segments.length
    ? `dist/_moecdn/catalog/${segments.join('/')}/index.json`
    : 'dist/_moecdn/catalog/root.json';
  const manifest: DirectoryManifest = JSON.parse(
    await readFile(manifestFile, 'utf8'),
  );
  assert.equal(manifest.path, path);
  assert.equal(manifest.revision, root.revision);
  assert.equal(manifest.searchIndexUrl, root.searchIndexUrl);
  manifests.set(path, manifest);
  for (const entry of manifest.entries) {
    assert.equal(entry.parent, path, `${entry.path} must be a direct child`);
    assert.equal(
      'hashes' in entry,
      false,
      `${entry.path} must not inline hashes`,
    );
    entries.push(entry);
    if (entry.dir) {
      assert((await stat('dist/' + entry.path)).isDirectory(), entry.path);
      pending.push(entry.path);
    }
  }
  for (const readme of manifest.readmes) {
    assert.equal(readme.parent, path);
    assert.equal(/^readme\.md$/i.test(readme.name), true);
    assert.equal('hashes' in readme, false);
    readmes.push(readme);
  }
}

const search: SearchIndex = JSON.parse(
  await readFile('dist' + root.searchIndexUrl, 'utf8'),
);
assert.equal(
  createHash('sha256').update(JSON.stringify(search)).digest('hex'),
  root.searchIndexUrl.match(/([a-f0-9]{64})\.json$/)?.[1],
  '搜索索引文件名必须由其内容摘要确定',
);
assert.deepEqual(
  search.entries.map((entry) => entry.path).sort(),
  entries.map((entry) => entry.path).sort(),
  '搜索索引必须覆盖所有普通文件与目录，且排除 README',
);
assert.equal(
  search.entries.some((entry) => 'hashes' in entry),
  false,
);

const hashShards = new Map<
  string,
  Record<string, { sha256?: { hex: string } }>
>();
for (const file of [...entries, ...readmes]) {
  if (file.dir) continue;
  const shardName = hashShardName(file.path);
  let shard = hashShards.get(shardName);
  if (!shard) {
    shard = JSON.parse(
      await readFile(`dist/_moecdn/hashes/${shardName}`, 'utf8'),
    ) as Record<string, { sha256?: { hex: string } }>;
    hashShards.set(shardName, shard);
  }
  const digest = createHash('sha256')
    .update(await readFile('dist/' + file.path))
    .digest('hex');
  assert.equal(digest, shard[file.path]?.sha256?.hex, file.path);
}

assert(
  !(await exists('dist/edgeone.json')),
  '部署配置仅保留在仓库根目录，不应发布到 dist/',
);
assert(
  (await readFile('dist/_moecdn/app.html', 'utf8')).includes(
    '/_moecdn/assets/',
  ),
);
for (const path of ['terms', 'privacy']) {
  assert(
    (await readFile('dist/' + path + '/index.html', 'utf8')).includes(
      '/_moecdn/assets/',
    ),
    path + ' 页面必须生成独立静态入口',
  );
}
console.log(
  `发布验证通过：${entries.filter((file) => !file.dir).length} 个文件、${manifests.size} 份目录清单、${search.entries.length} 条搜索记录`,
);
