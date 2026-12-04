// End-to-end smoke test: landing page renders, the skip link works, and the sign-in link navigates to the hash route.
import { expect, test } from '@playwright/test';

test('landing page shows its heading and a working skip link', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: 'Plan the trip together' })).toBeVisible();

  await page.keyboard.press('Tab');
  const skipLink = page.getByRole('link', { name: 'Skip to content' });
  await expect(skipLink).toBeFocused();
  await skipLink.press('Enter');
  await expect(page.locator('#main')).toBeFocused();
});

test('sign-in link navigates to the sign-in route', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Already have an account? Sign in' }).click();
  await expect(page).toHaveURL(/#\/sign-in$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible();
});
