import { access, readFile, readdir, stat } from 'node:fs/promises';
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
assert(
  (await stat('dist/favicon.ico')).size <= 4096,
  '站点图标应保留多尺寸并控制在 4 KB 内',
);

assert(
  (await readdir('dist/_moecdn/assets')).some((file) =>
    /^Preview-.+\.js$/.test(file),
  ),
  '预览代码必须在用户打开预览时再加载',
);
assert(
  (await readdir('dist/_moecdn/assets')).some((file) =>
    /^SearchDialog-.+\.js$/.test(file),
  ),
  '搜索弹窗代码必须在用户首次打开搜索时再加载',
);
assert(
  (await readdir('dist/_moecdn/assets')).some((file) =>
    /^AdvancedCopy-.+\.js$/.test(file),
  ),
  '高级复制代码必须在用户首次使用时再加载',
);
assert(
  (await readdir('dist/_moecdn/assets')).some((file) =>
    /^HistoryPage-.+\.js$/.test(file),
  ),
  '更新历史代码必须在访问页面时再加载',
);
assert(
  (await readdir('dist/_moecdn/assets')).some((file) =>
    /^LegalPage-.+\.js$/.test(file),
  ),
  '法律页面代码必须在访问页面时再加载',
);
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
const shell = await readFile('dist/index.html', 'utf8');
assert.match(shell, /href="\/_moecdn\/catalog\/root\.json"/);
assert.doesNotMatch(shell, /catalog\.json\.gz/);
assert.doesNotMatch(
  shell,
  /web-static\/public\/font\/misans\/misans\/700\.css/,
);
const robots = await readFile('dist/robots.txt', 'utf8');
assert.match(robots, /^User-agent: \*\nAllow: \/$/m);
assert.match(robots, /^User-agent: OAI-SearchBot\nAllow: \/$/m);
assert.match(robots, /^User-agent: GPTBot\nAllow: \/$/m);
assert.match(robots, /^User-agent: ChatGPT-User\nAllow: \/$/m);
assert.doesNotMatch(robots, /^Disallow:/m);
assert.match(robots, /^Sitemap: https:\/\/cdn\.amoe\.cc\/sitemap\.xml$/m);
const sitemap = await readFile('dist/sitemap.xml', 'utf8');
assert.match(sitemap, /^<\?xml version="1\.0" encoding="UTF-8"\?>/);
assert.doesNotMatch(
  sitemap,
  /<loc>https:\/\/cdn\.amoe\.cc\/sitemap\.xml<\/loc>/,
);
assert.match(sitemap, /<loc>https:\/\/cdn\.amoe\.cc\/<\/loc>/);
assert.match(sitemap, /<loc>https:\/\/cdn\.amoe\.cc\/history\/<\/loc>/);
assert.match(sitemap, /<loc>https:\/\/cdn\.amoe\.cc\/terms\/<\/loc>/);
assert.match(sitemap, /<loc>https:\/\/cdn\.amoe\.cc\/privacy\/<\/loc>/);
assert.doesNotMatch(sitemap, /https:\/\/cdn\.vov\.moe/);
assert(
  (sitemap.match(/<url>/g) || []).length <= 50_000,
  'sitemap 不得超过协议规定的 URL 数量',
);
const llms = await readFile('dist/llms.txt', 'utf8');
assert.match(llms, /^# MoeCDN/m);
assert.match(llms, /Base URL: https:\/\/cdn\.amoe\.cc\//);
assert.match(llms, /\[根目录清单\]\(\/_moecdn\/catalog\/root\.json\)/);
assert.match(llms, /\[用户协议\]\(\/terms\/\)/);
assert.match(llms, /\[隐私政策\]\(\/privacy\/\)/);
assert.match(llms, /robots\.txt 不表达资源授权或训练许可/);
assert.match(await readFile('dist/index.html', 'utf8'), /"@type": "WebSite"/);
assert.match(
  await readFile('dist/index.html', 'utf8'),
  /rel="describedby" href="\/llms\.txt"/,
);
const edgeone = JSON.parse(await readFile('edgeone.json', 'utf8')) as {
  headers: { source: string; headers: { key: string; value: string }[] }[];
};
for (const path of ['/', '/*/']) {
  const rule = edgeone.headers.find((item) => item.source === path);
  assert(
    rule?.headers.some(
      (header) => header.key === 'Cache-Control' && header.value === 'no-cache',
    ),
    `${path} 必须禁止缓存入口 HTML`,
  );
}
for (const [path, contentType] of [
  ['/robots.txt', 'text/plain; charset=utf-8'],
  ['/sitemap.xml', 'application/xml; charset=utf-8'],
  ['/llms.txt', 'text/plain; charset=utf-8'],
]) {
  const rule = edgeone.headers.find((item) => item.source === path);
  assert(
    rule?.headers.some(
      (header) => header.key === 'Content-Type' && header.value === contentType,
    ),
    `${path} 必须显式设置 ${contentType}`,
  );
}
const assetFiles = await import('node:fs/promises').then(({ readdir }) =>
  readdir('dist/_moecdn/assets'),
);
const css = await Promise.all(
  assetFiles
    .filter((file) => file.endsWith('.css'))
    .map((file) => readFile(`dist/_moecdn/assets/${file}`, 'utf8')),
);
assert(
  css.some((file) =>
    /\.readme-body a\{[^}]*text-decoration:underline/.test(file),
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
