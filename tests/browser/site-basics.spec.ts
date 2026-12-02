import { test, expect } from '@playwright/test';

test('根清单预加载正确，README 链接有非颜色提示', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('link[rel="preload"][as="fetch"]')).toHaveAttribute(
    'href',
    '/_moecdn/catalog/root.json',
  );
  await expect(
    page.getByRole('link', { name: '项目仓库', exact: true }),
  ).toHaveCSS('text-decoration-line', 'underline');
});

test('robots.txt 返回真实的纯文本规则', async ({ request }) => {
  const response = await request.get('/robots.txt');
  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toMatch(
    /^text\/plain;\s*charset=utf-8$/i,
  );
  await expect(response.text()).resolves.toContain('User-agent: *');
  await expect(response.text()).resolves.toContain(
    'Sitemap: https://cdn.amoe.cc/sitemap.xml',
  );
});

test('提供正确类型的站点地图与 LLM 入口', async ({ request }) => {
  const [sitemap, llms] = await Promise.all([
    request.get('/sitemap.xml'),
    request.get('/llms.txt'),
  ]);
  expect(sitemap.status()).toBe(200);
  expect(sitemap.headers()['content-type']).toMatch(
    /^application\/xml(?:;\s*charset=utf-8)?$/i,
  );
  await expect(sitemap.text()).resolves.toContain('<urlset');
  expect(llms.status()).toBe(200);
  expect(llms.headers()['content-type']).toMatch(
    /^text\/plain;\s*charset=utf-8$/i,
  );
  await expect(llms.text()).resolves.toMatch(/^# MoeCDN/m);
});
