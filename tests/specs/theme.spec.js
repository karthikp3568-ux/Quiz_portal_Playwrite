const { test, expect } = require('../support/fixtures');

const DARK_PAGE = 'rgb(18, 24, 31)';
const LIGHT_PAGE = 'rgb(243, 245, 247)';

test('TC-THEME-01 dark mode can be turned on and is remembered', async ({ page }) => {
  await page.goto('/');
  const toggle = page.getByRole('button', { name: 'Dark mode' });
  await expect(page.locator('body')).toHaveCSS('background-color', LIGHT_PAGE);

  await toggle.click();
  await expect(page.locator('body')).toHaveCSS('background-color', DARK_PAGE);
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');

  await page.goto('/register.html');
  await expect(page.locator('body')).toHaveCSS('background-color', DARK_PAGE);
});

test.describe('on a device set to dark', () => {
  test.use({ colorScheme: 'dark' });

  test('TC-THEME-02 the portal starts in dark mode', async ({ page }) => {
    await page.goto('/');

    await expect(page.locator('body')).toHaveCSS('background-color', DARK_PAGE);
  });
});
