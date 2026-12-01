import { test, expect } from '@playwright/test';

test('旧入口引用失效模块时自动刷新并恢复页面', async ({ page }) => {
  let stale = true;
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
  await expect(page.getByRole('heading', { name: '所有文件' })).toBeVisible();
  expect(stale).toBe(false);
});
