// @ts-check
// Home page: the current weather badge follows the weather app's settings, and the
// search box sends searches to DuckDuckGo. Outside services are stubbed or blocked.
const { test, expect } = require('@playwright/test');

const CHICAGO = { lat: 41.85, lon: -87.65, name: 'Chicago, Illinois, United States' };
const DENVER = { lat: 39.74, lon: -104.99, name: 'Denver, Colorado, United States' };

/** Stub outside services; returns the weather requests made, for checking units and place. */
async function stub(context, { weatherCode = 2, failWeather = false } = {}) {
  const weatherRequests = [];
  await context.route(url => !['127.0.0.1', 'localhost'].includes(url.hostname), route => {
    const url = new URL(route.request().url());
    if (url.hostname === 'api.open-meteo.com') {
      weatherRequests.push(url);
      if (failWeather) return route.fulfill({ status: 503, body: '' });
      const celsius = url.searchParams.get('temperature_unit') === 'celsius';
      return route.fulfill({ json: { current: { temperature_2m: celsius ? 16.2 : 61.4, weather_code: weatherCode, is_day: 1 } } });
    }
    if (url.hostname === 'nominatim.openstreetmap.org') return route.fulfill({ json: { address: { city: 'Portland', state: 'Oregon' } } });
    if (url.hostname === 'duckduckgo.com') return route.fulfill({ contentType: 'text/html', body: '<title>DuckDuckGo</title>' });
    return route.abort();
  });
  return weatherRequests;
}

/** Open the home page with the weather app's settings already saved. Values are stored as
 *  the app stores them: JSON for places, plain strings for units. */
async function openHome(page, storage = {}) {
  await page.goto('/weather/manifest.json');
  await page.evaluate(items => {
    localStorage.clear();
    for (const [key, value] of Object.entries(items)) localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
  }, storage);
  await page.goto('/');
}

const badge = page => page.locator('#weather-badge');

test.describe('current weather badge', () => {
  test('a new visitor sees Washington D.C. in °F', async ({ page, context }) => {
    const requests = await stub(context);
    await openHome(page);
    await expect(page.locator('#wb-place')).toHaveText('Washington D.C.');
    await expect(page.locator('#wb-temp')).toHaveText('61°');
    await expect(page.locator('#wb-desc')).toHaveText('Partly cloudy');
    expect(requests[0].searchParams.get('temperature_unit')).toBe('fahrenheit');
    await expect(badge(page)).toHaveAttribute('aria-label', 'Washington D.C.: 61°F, Partly cloudy. Open Greataction.org Weather');
    await expect(badge(page)).toHaveAttribute('href', 'weather/');
  });

  test('uses °C when the weather app is set to Celsius', async ({ page, context }) => {
    const requests = await stub(context);
    await openHome(page, { tempUnit: 'celsius' });
    await expect(page.locator('#wb-temp')).toHaveText('16°');
    expect(requests[0].searchParams.get('temperature_unit')).toBe('celsius');
  });

  test('shows the last used place', async ({ page, context }) => {
    const requests = await stub(context);
    await openHome(page, { lastLocation: CHICAGO });
    await expect(page.locator('#wb-place')).toHaveText('Chicago');
    expect(requests[0].searchParams.get('latitude')).toBe(String(CHICAGO.lat));
  });

  test('a default place saved in the app wins over the last used place', async ({ page, context }) => {
    await stub(context);
    await openHome(page, { defaultLocation: DENVER, lastLocation: CHICAGO });
    await expect(page.locator('#wb-place')).toHaveText('Denver');
  });

  test('if the forecast fails it still links to the app', async ({ page, context }) => {
    await stub(context, { failWeather: true });
    await openHome(page, { lastLocation: CHICAGO });
    await expect(page.locator('#wb-desc')).toHaveText('Open forecast');
    await expect(page.locator('#wb-place')).toHaveText('Chicago');
    await expect(badge(page)).toHaveAttribute('href', 'weather/');
  });

  test.describe('with location permission', () => {
    test.use({ geolocation: { latitude: 45.52, longitude: -122.68 }, permissions: ['geolocation'] });

    test('with no default saved it shows the device location', async ({ page, context }) => {
      const requests = await stub(context);
      await openHome(page, { lastLocation: CHICAGO });
      await expect(page.locator('#wb-place')).toHaveText('Portland');
      expect(requests[0].searchParams.get('latitude')).toBe('45.52');
    });

    test('"last used" saved in the app wins over the device location', async ({ page, context }) => {
      await stub(context);
      await openHome(page, { defaultLocation: { last: true }, lastLocation: CHICAGO });
      await expect(page.locator('#wb-place')).toHaveText('Chicago');
    });
  });
});

test.describe('search', () => {
  test('searches DuckDuckGo', async ({ page, context }) => {
    await stub(context);
    await openHome(page);
    await page.getByRole('searchbox', { name: 'Search the web with DuckDuckGo' }).fill('great action');
    await page.getByRole('button', { name: 'Search' }).click();
    await page.waitForURL(/duckduckgo\.com/);
    const url = new URL(page.url());
    expect(url.origin + url.pathname).toBe('https://duckduckgo.com/');
    expect(url.searchParams.get('q')).toBe('great action');
  });

  test('an empty search goes nowhere', async ({ page, context }) => {
    await stub(context);
    await openHome(page);
    await page.getByRole('searchbox').press('Enter');
    await expect(page).toHaveURL(/127\.0\.0\.1:\d+\/$/);
  });
});
