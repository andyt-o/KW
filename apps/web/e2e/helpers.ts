// Shared end-to-end helpers: account and map setup through the UI, appearance switching through the top bar menu, and JPEG screenshots into docs/images/. Used by e2e/pages.spec.ts, e2e/map.spec.ts, and e2e/smoke.spec.ts.
import { expect, type Page } from '@playwright/test';
import { en } from '../src/lib/i18n/en';

export type Theme = 'notebook' | 'professional';
export type ColorMode = 'light' | 'dark';

export const APPEARANCES: ReadonlyArray<{ suffix: string; theme: Theme; mode: ColorMode }> = [
  { suffix: 'notebook-light', theme: 'notebook', mode: 'light' },
  { suffix: 'notebook-dark', theme: 'notebook', mode: 'dark' },
  { suffix: 'professional-light', theme: 'professional', mode: 'light' },
  { suffix: 'professional-dark', theme: 'professional', mode: 'dark' },
];

const THEME_LABELS: Record<Theme, string> = {
  notebook: en['shell.theme.notebook'],
  professional: en['shell.theme.professional'],
};

const MODE_LABELS: Record<ColorMode, string> = {
  light: en['shell.colorMode.light'],
  dark: en['shell.colorMode.dark'],
};

const IMAGES_DIR = new URL('../../../docs/images/', import.meta.url);

export interface Account {
  email: string;
  username: string;
  password: string;
}

export function newAccount(): Account {
  const suffix = Math.random().toString(36).slice(2, 10);
  return {
    email: `tester-${suffix}@example.test`,
    username: `wt${suffix}`,
    password: 'correct-horse-battery',
  };
}

export async function openPage(page: Page, hash: string): Promise<void> {
  await page.goto(`/${hash}`);
  await expect(page.locator('h1').first()).toBeVisible();
}

export async function setAppearance(page: Page, theme: Theme, mode: ColorMode): Promise<void> {
  const root = page.locator('html');
  if (
    (await root.getAttribute('data-theme')) === theme &&
    (await root.getAttribute('data-color-mode')) === mode
  ) {
    return;
  }
  const trigger = page.getByRole('button', { name: en['shell.appearance'], exact: true });
  const panel = page.getByRole('group', { name: en['shell.appearance'], exact: true });

  await trigger.click();
  await expect(panel).toBeVisible();
  await panel
    .getByRole('group', { name: en['shell.themeLabel'], exact: true })
    .getByRole('radio', { name: THEME_LABELS[theme], exact: true })
    .check();
  await panel
    .getByRole('group', { name: en['shell.colorModeLabel'], exact: true })
    .getByRole('radio', { name: MODE_LABELS[mode], exact: true })
    .check();

  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect(trigger).toHaveAttribute('aria-expanded', 'false');
  await expect(root).toHaveAttribute('data-theme', theme);
  await expect(root).toHaveAttribute('data-color-mode', mode);
}

export async function capture(page: Page, name: string): Promise<void> {
  const path = decodeURIComponent(new URL(`${name}.jpg`, IMAGES_DIR).pathname);
  await page.screenshot({ path, type: 'jpeg', quality: 85, fullPage: false });
}

export async function captureInAppearances(page: Page, name: string): Promise<void> {
  for (const appearance of APPEARANCES) {
    await setAppearance(page, appearance.theme, appearance.mode);
    await capture(page, `${name}-${appearance.suffix}`);
  }
  await setAppearance(page, 'notebook', 'light');
}

export async function signUp(page: Page, account: Account): Promise<void> {
  await page.goto('/#/sign-up');
  await page.locator('input[name="email"]').fill(account.email);
  await page.locator('input[name="username"]').fill(account.username);
  await page.locator('input[name="password"]').fill(account.password);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await expect(page).toHaveURL(/#\/maps$/);
}

export function mapIdFromHash(url: string): string {
  const segments = new URL(url).hash.split('/');
  const id = segments[2];
  if (!id) {
    throw new Error(`No map id in ${url}`);
  }
  return id;
}

export async function createMap(page: Page, name: string, visibility: 'private' | 'public'): Promise<string> {
  await page.goto('/#/maps');
  await page.getByLabel('Map name').fill(name);
  await page.getByLabel('Who can see it').selectOption(visibility);
  await page.getByRole('button', { name: 'Create map', exact: true }).click();
  await expect(page).toHaveURL(/#\/maps\/[^/]+\/plan$/);
  return mapIdFromHash(page.url());
}
