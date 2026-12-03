import type { Catalog, Entry } from '../src/lib/types.ts';

const baseUrl = 'https://cdn.amoe.cc/';
const sitemapLimit = 50_000;

function publicUrl(path: string) {
  return new URL(
    path
      .split('/')
      .map((segment) => encodeURIComponent(segment))
      .join('/'),
    baseUrl,
  ).href;
}

function xmlEscape(value: string) {
  return value.replace(/[<>&"']/g, (char) => {
    switch (char) {
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '&':
        return '&amp;';
      case '"':
        return '&quot;';
      default:
        return '&apos;';
    }
  });
}

function dateOnly(entry: Entry) {
  const timestamp = Date.parse(entry.modifiedAt);
  return Number.isFinite(timestamp)
    ? new Date(timestamp).toISOString().slice(0, 10)
    : undefined;
}

function sitemap(catalog: Catalog) {
  const byPath = new Map<string, Entry>();
  const add = (entry: Entry) => byPath.set(entry.path, entry);
  for (const entry of catalog.entries) {
    if (entry.dir || /\.(?:html?|md)$/i.test(entry.name)) add(entry);
    if (entry.dir) byPath.set(entry.path, entry);
  }
  for (const entries of Object.values(catalog.readmes || {}))
    for (const entry of entries) add(entry);

  const resourceLastmod = [
    ...catalog.entries,
    ...Object.values(catalog.readmes || {}).flat(),
  ]
    .map(dateOnly)
    .filter((date): date is string => date !== undefined)
    .sort()
    .at(-1);
  const pages = [
    { path: '', modifiedAt: resourceLastmod },
    ...[...byPath.values()].map((entry) => ({
      path: entry.path,
      modifiedAt: dateOnly(entry),
    })),
    { path: 'history/', modifiedAt: undefined },
    { path: 'terms/', modifiedAt: undefined },
    { path: 'privacy/', modifiedAt: undefined },
  ].sort((a, b) => a.path.localeCompare(b.path, 'en'));
  if (pages.length > sitemapLimit)
    throw new Error(
      `站点地图超过 ${sitemapLimit} 条 URL 上限，请拆分 sitemap index。`,
    );

  const urls = pages
    .map(
      ({ path, modifiedAt }) =>
        `  <url>\n    <loc>${xmlEscape(publicUrl(path))}</loc>${
          modifiedAt ? `\n    <lastmod>${modifiedAt}</lastmod>` : ''
        }\n  </url>`,
    )
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

function llms(catalog: Catalog) {
  const directories = catalog.entries
    .filter((entry) => entry.dir && entry.parent === '')
    .map((entry) => `- [${entry.name}](${publicUrl(entry.path)})`);
  return [
    '# MoeCDN',
    '',
    '> MoeCDN 是公共静态资源目录，提供目录浏览、搜索、预览及资源直链。资源由各自权利人授权，使用者应核对并遵守对应许可。',
    '',
    'Base URL: https://cdn.amoe.cc/',
    '',
    '站点允许公开访问；robots.txt 不表达资源授权或训练许可。目录页面提供交互浏览，静态文件可使用原始路径直接读取。',
    '',
    '## 公开页面',
    '',
    '- [首页](/): 公共静态资源目录和目录浏览入口。',
    '- [用户协议](/terms/)',
    '- [隐私政策](/privacy/)',
    '- [更新历史](/history/)',
    '- [资源说明](/README.md): 服务公告、域名、授权与加速说明。',
    '',
    '## 机器可读入口',
    '',
    '- [robots.txt](/robots.txt): 公开抓取规则和 sitemap 入口。',
    '- [sitemap.xml](/sitemap.xml): 目录页面、文档与资源目录的 URL 清单。',
    '',
    '## 机器可读目录',
    '',
    '- [根目录清单](/_moecdn/catalog/root.json): 包含直系条目及各目录清单链接。',
    '- [目录清单模式](/_moecdn/catalog/{path}/index.json): 将 `{path}` 替换为目录相对路径；根目录清单位于上述链接。',
    '',
    '## 顶层资源目录',
    '',
    ...(directories.length ? directories : ['- 暂无顶层资源目录。']),
    '',
    '## 内容边界',
    '',
    '- 资源授权由各自权利人决定；本站提供目录和直链，不替资源使用者授予额外权利。',
    '- robots.txt 仅表达自动访问规则，不表达资源授权或模型训练许可。',
    '',
  ].join('\n');
}

export function buildCrawlerFiles(catalog: Catalog) {
  return {
    'robots.txt': [
      '# Public pages and rendering resources are crawlable; robots.txt is not access control.',
      'User-agent: *',
      'Allow: /',
      '',
      '# Search and indexing crawlers.',
      'User-agent: Googlebot',
      'Allow: /',
      'User-agent: Bingbot',
      'Allow: /',
      'User-agent: OAI-SearchBot',
      'Allow: /',
      'User-agent: Claude-SearchBot',
      'Allow: /',
      'User-agent: PerplexityBot',
      'Allow: /',
      '',
      '# Model-training crawlers; the current public policy allows them.',
      'User-agent: GPTBot',
      'Allow: /',
      'User-agent: ClaudeBot',
      'Allow: /',
      'User-agent: Google-Extended',
      'Allow: /',
      '',
      '# User-requested page retrieval.',
      'User-agent: ChatGPT-User',
      'Allow: /',
      'User-agent: Claude-User',
      'Allow: /',
      'User-agent: Perplexity-User',
      'Allow: /',
      '',
      `Sitemap: ${new URL('sitemap.xml', baseUrl).href}`,
      '',
    ].join('\n'),
    'sitemap.xml': sitemap(catalog),
    'llms.txt': llms(catalog),
  };
}
