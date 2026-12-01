import { test, expect } from '@playwright/test';

test('旧入口引用失效模块时绕过入口缓存并恢复页面', async ({ page }) => {
  let stale = true;
  const recoveredEntry = page.waitForRequest((request) =>
    request.url().includes('__moecdn_recover='),
  );
  await page.route('**/_moecdn/assets/index-*.js', async (route) => {
    if (stale) {
      stale = false;
      await route.fulfill({
        status: 200,
        contentType: 'text/html',
        body: '<!doctype html><title>stale shell</title>',
      });
      return;
    }
    await route.continue();
  });
  await page.goto('/');
  await recoveredEntry;
  await expect(page.getByRole('heading', { name: '所有文件' })).toBeVisible();
  expect(stale).toBe(false);
  await expect(page).not.toHaveURL(/__moecdn_recover/);
});
