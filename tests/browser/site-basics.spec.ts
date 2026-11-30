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
  expect(response.headers()['content-type']).toContain('text/plain');
  await expect(response.text()).resolves.toContain('User-agent: *');
});
