// End-to-end page tour: signs up, builds a public map with a poll, chat message, and invitation, and saves JPEG screenshots of each page in docs/pages.md into docs/images/.
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { capture, captureInAppearances, createMap, newAccount, openPage, signUp } from './helpers';

test.describe.configure({ mode: 'serial' });
test.setTimeout(300_000);

const account = newAccount();
let context: BrowserContext;
let page: Page;
let mapId = '';
let inviteHash = '';

test.beforeAll(async ({ browser }) => {
  context = await browser.newContext();
  page = await context.newPage();
});

test.afterAll(async () => {
  await context.close();
});

test('signed-out pages', async () => {
  await openPage(page, '');
  await captureInAppearances(page, 'landing');

  const publicPages: ReadonlyArray<readonly [string, string]> = [
    ['#/sign-up', 'sign-up'],
    ['#/sign-in', 'sign-in'],
    ['#/terms', 'terms'],
    ['#/privacy', 'privacy'],
    ['#/discover', 'discover'],
    ['#/404', 'not-found'],
  ];
  for (const [hash, name] of publicPages) {
    await openPage(page, hash);
    await capture(page, name);
  }
});

test('sign up and create a public map', async () => {
  await signUp(page, account);
  mapId = await createMap(page, 'Lisbon weekend', 'public');
  expect(mapId).not.toBe('');
});

test('signed-in account and map pages', async () => {
  await openPage(page, '#/maps');
  await captureInAppearances(page, 'maps');

  await openPage(page, `#/maps/${mapId}/plan`);
  await captureInAppearances(page, 'plan');

  await openPage(page, `#/maps/${mapId}/map`);
  await captureInAppearances(page, 'map');

  await openPage(page, `#/maps/${mapId}/routes`);
  await captureInAppearances(page, 'routes');

  await openPage(page, `#/maps/${mapId}/polls`);
  await page.getByLabel('Question', { exact: true }).fill('Where should we eat?');
  await page.getByLabel('Option 1', { exact: true }).fill('Alfama');
  await page.getByLabel('Option 2', { exact: true }).fill('Belem');
  await page.getByRole('button', { name: 'Create poll', exact: true }).click();
  const pollLink = page.getByRole('link', { name: 'Where should we eat?', exact: true });
  await expect(pollLink).toBeVisible();
  await captureInAppearances(page, 'polls');

  await pollLink.click();
  await expect(page).toHaveURL(/\/polls\/[^/]+$/);
  await capture(page, 'poll');

  await openPage(page, `#/maps/${mapId}/chat`);
  await page.getByRole('textbox', { name: /^Message\b/ }).fill('Dinner on Friday?');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.getByText('Dinner on Friday?')).toBeVisible();
  await captureInAppearances(page, 'chat');

  await openPage(page, `#/maps/${mapId}/members`);
  await page.getByRole('button', { name: 'Create invitation', exact: true }).click();
  const inviteLink = page.getByLabel('Invitation link (shown once)', { exact: true });
  await expect(inviteLink).toHaveValue(/#\/invite\//);
  inviteHash = new URL(await inviteLink.inputValue()).hash;
  await capture(page, 'members');

  await openPage(page, `#/maps/${mapId}/roles`);
  await capture(page, 'roles');

  await openPage(page, `#/maps/${mapId}/settings`);
  await capture(page, 'map-settings');

  await openPage(page, `#/maps/${mapId}/trash`);
  await capture(page, 'trash');

  await openPage(page, `#/maps/${mapId}/audit`);
  await capture(page, 'audit');

  await openPage(page, `#/maps/${mapId}`);
  await capture(page, 'map-overview');

  await openPage(page, '#/settings');
  await capture(page, 'settings');

  await openPage(page, '#/settings/ownership-offers');
  await capture(page, 'ownership-offers');
});

test('visitor pages in a signed-out context', async ({ browser }) => {
  const visitor = await browser.newContext();
  const visitorPage = await visitor.newPage();
  try {
    await openPage(visitorPage, inviteHash);
    await capture(visitorPage, 'invite');

    await openPage(visitorPage, `#/maps/${mapId}`);
    await capture(visitorPage, 'map-public');

    await openPage(visitorPage, `#/maps/${mapId}/guest`);
    await capture(visitorPage, 'guest-sign-in');
  } finally {
    await visitor.close();
  }
});
