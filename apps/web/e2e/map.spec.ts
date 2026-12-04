// End-to-end map view tests: markers and canvas render, route lines are drawn, and the unavailable state shows without WebGL. Uses the API through page.request for setup, with the backend fixture geocoder and router. Run through pnpm test:e2e.
import { expect, test, type APIResponse, type Locator, type Page } from '@playwright/test';
import { capture, createMap, newAccount, openPage, signUp } from './helpers';

const MAP_READY_TIMEOUT_MS = 60_000;
const PIXEL_TIMEOUT_MS = 30_000;
const MIN_DISTINCT_COLOURS = 10;
const WRITE_HEADERS = { 'X-WayTogether-Client': 'web' };
const WEBGL_BLOCK_SCRIPT = `
  const original = HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
    return /^(webgl|webgl2|experimental-webgl)$/.test(type) ? null : original.call(this, type, ...rest);
  };
`;
const STOP_QUERIES = ['Lisbon', 'Belem Tower', 'Alfama'] as const;
const VEHICLE_AND_WALK_ROUTES = 2;
const LOOP_ERROR_NAME = 'effect_update_depth_exceeded';

interface GeocodeResponse {
  results: { candidateToken: string }[];
}

interface IdResponse {
  id: string;
}

interface RouteListResponse {
  items: { geometry: unknown | null }[];
}

interface PageMessages {
  pageErrors: string[];
  consoleErrors: string[];
}

const watchedPages: PageMessages[] = [];

function watchPage(page: Page): void {
  const messages: PageMessages = { pageErrors: [], consoleErrors: [] };
  page.on('pageerror', (error) => {
    messages.pageErrors.push(`${page.url()}\n${error.stack ?? error.message}`);
  });
  page.on('console', (message) => {
    if (message.type() === 'error') {
      messages.consoleErrors.push(message.text());
    }
  });
  watchedPages.push(messages);
}

async function json<T>(response: APIResponse): Promise<T> {
  expect(response.ok(), `${response.url()} returned ${response.status()}`).toBeTruthy();
  return (await response.json()) as T;
}

async function addStop(page: Page, mapId: string, query: string): Promise<string> {
  const geocoded = await json<GeocodeResponse>(await page.request.get('/v1/geocode', { params: { q: query } }));
  const candidate = geocoded.results[0];
  if (!candidate) {
    throw new Error(`Geocoding returned no results for ${query}`);
  }
  const place = await json<IdResponse>(
    await page.request.post('/v1/places', { data: { candidateToken: candidate.candidateToken }, headers: WRITE_HEADERS }),
  );
  const stop = await json<IdResponse>(
    await page.request.post(`/v1/maps/${mapId}/stops`, {
      data: { placeId: place.id, label: query },
      headers: WRITE_HEADERS,
    }),
  );
  return stop.id;
}

async function distinctColours(page: Page, canvas: Locator): Promise<number> {
  const png = await canvas.screenshot({ type: 'png' });
  return page.evaluate(async (dataUrl: string) => {
    const image = new Image();
    image.src = dataUrl;
    await image.decode();
    const surface = document.createElement('canvas');
    surface.width = image.width;
    surface.height = image.height;
    const context = surface.getContext('2d');
    if (!context) {
      throw new Error('2D canvas is unavailable');
    }
    context.drawImage(image, 0, 0);
    const pixels = context.getImageData(0, 0, surface.width, surface.height).data;
    const buckets = new Set<number>();
    for (let index = 0; index < pixels.length; index += 4) {
      const red = (pixels[index] ?? 0) >> 4;
      const green = (pixels[index + 1] ?? 0) >> 4;
      const blue = (pixels[index + 2] ?? 0) >> 4;
      buckets.add((red << 8) | (green << 4) | blue);
    }
    return buckets.size;
  }, `data:image/png;base64,${png.toString('base64')}`);
}

test.describe('map view', () => {
  test.use({ viewport: { width: 1920, height: 1080 } });

  test.beforeEach(() => {
    watchedPages.length = 0;
  });

  test.afterEach(async ({}, testInfo) => {
    const allPageErrors = watchedPages.flatMap((messages) => messages.pageErrors);
    const allConsoleErrors = watchedPages.flatMap((messages) => messages.consoleErrors);
    const loopMessages = [...allPageErrors, ...allConsoleErrors].filter((text) => text.includes(LOOP_ERROR_NAME));

    if (allConsoleErrors.length > 0) {
      await testInfo.attach('console-errors.txt', { body: allConsoleErrors.join('\n'), contentType: 'text/plain' });
    }
    expect(loopMessages, `${LOOP_ERROR_NAME} reported by the page`).toEqual([]);
    expect(allPageErrors, 'uncaught page errors (pageerror)').toEqual([]);
  });

  test('renders the canvas, one marker per stop, and visible pixels once ready', async ({ page }) => {
    watchPage(page);
    await signUp(page, newAccount());
    const mapId = await createMap(page, 'Map e2e markers', 'private');
    for (const query of STOP_QUERIES) {
      await addStop(page, mapId, query);
    }

    await openPage(page, `#/maps/${mapId}/map`);
    const frame = page.locator('.map-frame');
    await expect(frame).toHaveAttribute('data-map-state', 'ready', { timeout: MAP_READY_TIMEOUT_MS });
    await expect(frame).toHaveAttribute('data-marker-count', String(STOP_QUERIES.length));

    const canvas = page.locator('canvas.maplibregl-canvas');
    await expect(canvas).toBeVisible();
    await expect(page.locator('.maplibregl-marker')).toHaveCount(STOP_QUERIES.length);

    await expect
      .poll(() => distinctColours(page, canvas), { timeout: PIXEL_TIMEOUT_MS })
      .toBeGreaterThan(MIN_DISTINCT_COLOURS);

    await capture(page, 'map-markers');
  });

  test('draws one route line per walk and vehicle option that has geometry', async ({ page }) => {
    watchPage(page);
    await signUp(page, newAccount());
    const mapId = await createMap(page, 'Map e2e routes', 'private');
    const fromStopId = await addStop(page, mapId, 'Alfama');
    const toStopId = await addStop(page, mapId, 'Belem Tower');

    const created = await page.request.post(`/v1/maps/${mapId}/route-options`, {
      data: { fromStopId, toStopId, modes: ['walk', 'vehicle'] },
      headers: WRITE_HEADERS,
    });
    expect(created.status(), `route request returned ${created.status()}`).toBe(201);

    const listed = await json<RouteListResponse>(
      await page.request.get(`/v1/maps/${mapId}/route-options`, { params: { limit: 100 } }),
    );
    expect(listed.items.filter((route) => route.geometry !== null)).toHaveLength(VEHICLE_AND_WALK_ROUTES);

    await openPage(page, `#/maps/${mapId}/map`);
    const frame = page.locator('.map-frame');
    await expect(frame).toHaveAttribute('data-map-state', 'ready', { timeout: MAP_READY_TIMEOUT_MS });
    await expect(frame).toHaveAttribute('data-marker-count', '2');
    await expect(frame).toHaveAttribute('data-route-count', String(VEHICLE_AND_WALK_ROUTES));

    await capture(page, 'map-routes');
  });

  test('shows the unavailable state without WebGL and draws no canvas', async ({ page, browser }) => {
    watchPage(page);
    await signUp(page, newAccount());
    const mapId = await createMap(page, 'Map e2e unavailable', 'private');

    const context = await browser.newContext({ storageState: await page.context().storageState() });
    try {
      await context.addInitScript(WEBGL_BLOCK_SCRIPT);
      const blocked = await context.newPage();
      watchPage(blocked);
      await openPage(blocked, `#/maps/${mapId}/map`);

      const frame = blocked.locator('.map-frame');
      await expect(frame).toHaveAttribute('data-map-state', 'unavailable');
      await expect(frame).toHaveAttribute('data-marker-count', '0');
      await expect(blocked.locator('canvas.maplibregl-canvas')).toHaveCount(0);
      await expect(blocked.getByText('The map cannot be shown on this device. The plan and lists still work.')).toBeVisible();
    } finally {
      await context.close();
    }
  });
});
