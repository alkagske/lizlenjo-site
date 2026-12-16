import { expect, test } from '@playwright/test';

test('Survey opens, is unlisted, and saves answers', async ({ page }) => {
  await page.goto('/survey');
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  await page.getByRole('button', { name: /Begin the fitting/ }).click();
  await page.getByRole('button', { name: /Begin this room/ }).click();
  await expect(page.getByRole('heading', { level: 2 })).toContainText('Two good things');
  const saved = page.waitForResponse((r) => r.url().endsWith('/api/survey/save') && r.ok());
  await page.getByRole('button', { name: /Next →/ }).click();
  await saved;
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
});

test('Survey results need the key', async ({ request }) => {
  const r = await request.post('/api/survey/results', { data: { key: 'not-the-key-not-the-key' } });
  expect(r.status()).toBe(401);
});
