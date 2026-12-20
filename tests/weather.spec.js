// @ts-check
// Which place the weather app opens on, and how the default location setting behaves.
//
// External services are stubbed or blocked so the tests run offline and give the
// same result every time: place searches return canned results, the forecast request
// fails (the place name is shown before the forecast loads), and the map is blocked.
const { test, expect } = require('@playwright/test');

const DC = 'Washington D.C.';
const CHICAGO = { lat: 41.85, lon: -87.65, name: 'Chicago, Illinois, United States' };
const BOSTON = { lat: 42.36, lon: -71.06, name: 'Boston, Massachusetts, United States' };
const DENVER = { lat: 39.74, lon: -104.99, name: 'Denver, Colorado, United States' };
const DEVICE = { latitude: 45.52, longitude: -122.68 }; // Portland, OR

const GEOCODE = {
  chicago: { name: 'Chicago', admin1: 'Illinois', country: 'United States', latitude: CHICAGO.lat, longitude: CHICAGO.lon },
};

test.beforeEach(async ({ context }) => {
  await context.route(url => !['127.0.0.1', 'localhost'].includes(url.hostname), route => {
    const url = new URL(route.request().url());
    if (url.hostname === 'geocoding-api.open-meteo.com') {
      const hit = GEOCODE[(url.searchParams.get('name') || '').toLowerCase()];
      return route.fulfill({ json: hit ? { results: [hit] } : {} });
    }
    if (url.hostname === 'nominatim.openstreetmap.org') {
      return route.fulfill({ json: { address: { city: 'Portland', state: 'Oregon' } } });
    }
    return route.abort();
  });
});

/** Open the app with this localStorage already in place (as on a later visit). */
async function openWith(page, storage = {}) {
  await page.goto('/weather/manifest.json'); // same origin, without running the app
  await page.evaluate(items => {
    localStorage.clear();
    for (const [key, value] of Object.entries(items)) localStorage.setItem(key, JSON.stringify(value));
  }, storage);
  await page.goto('/weather/');
}

const opensTo = page => page.locator('#current-location');

async function defaultLabel(page) {
  await page.locator('[data-open-settings]').first().click();
  const label = page.locator('#default-name');
  await expect(label).toBeVisible();
  return label;
}

test.describe('without location permission', () => {
  test('a new visitor opens on Washington D.C.', async ({ page }) => {
    await openWith(page);
    await expect(opensTo(page)).toHaveText(DC);
    await expect(await defaultLabel(page)).toHaveText(`Last used location (${DC})`);
  });

  test('a searched place becomes the place it opens on', async ({ page }) => {
    await openWith(page);
    await expect(opensTo(page)).toHaveText(DC);
    await page.locator('#location-input').fill('Chicago');
    await page.locator('#location-input').press('Enter');
    await expect(opensTo(page)).toHaveText('Chicago');

    await page.reload();
    await expect(opensTo(page)).toHaveText('Chicago');
    await expect(await defaultLabel(page)).toHaveText('Last used location (Chicago)');
  });

  test('a place picked from recents becomes the place it opens on', async ({ page }) => {
    await openWith(page, { lastLocation: CHICAGO, recentLocations: [BOSTON] });
    await expect(opensTo(page)).toHaveText('Chicago');
    await page.locator('#recent-locations button', { hasText: 'Boston' }).click();
    await expect(opensTo(page)).toHaveText('Boston');

    await page.reload();
    await expect(opensTo(page)).toHaveText('Boston');
  });

  test('a visitor from before "last used" existed opens on their latest recent place', async ({ page }) => {
    await openWith(page, { recentLocations: [CHICAGO, BOSTON] });
    await expect(opensTo(page)).toHaveText('Chicago');
  });

  test('a fixed default place wins over the last used place', async ({ page }) => {
    await openWith(page, { defaultLocation: DENVER, lastLocation: CHICAGO });
    await expect(opensTo(page)).toHaveText('Denver');
    await expect(await defaultLabel(page)).toHaveText(DENVER.name);
  });

  test('clearing a fixed default goes back to the last used place', async ({ page }) => {
    await openWith(page, { defaultLocation: DENVER, lastLocation: CHICAGO });
    await expect(opensTo(page)).toHaveText('Denver');
    await page.locator('[data-open-settings]').first().click();
    await page.locator('#clear-default').click();
    await expect(page.locator('#default-name')).toHaveText('Last used location (Denver)');

    await page.reload();
    await expect(opensTo(page)).toHaveText('Denver'); // Denver was the last place shown
  });
});

test.describe('with location permission', () => {
  test.use({ geolocation: DEVICE, permissions: ['geolocation'] });

  test('with no default saved it opens on the device location', async ({ page }) => {
    await openWith(page, { lastLocation: CHICAGO });
    await expect(opensTo(page)).toHaveText('My Location');
    await expect(page.locator('#current-region')).toHaveText('Portland, Oregon');
    await expect(await defaultLabel(page)).toHaveText('My Location');
  });

  test('"Use Last Used Location" opens on the last place instead', async ({ page }) => {
    await openWith(page, { lastLocation: CHICAGO });
    await expect(opensTo(page)).toHaveText('My Location');
    await page.locator('[data-open-settings]').first().click();
    await page.locator('#default-last').click();
    await expect(page.locator('#default-name')).toHaveText('Last used location (Chicago)');
    await expect(page.locator('#default-last')).toBeDisabled();

    await page.reload();
    await expect(opensTo(page)).toHaveText('Chicago');
  });

  test('viewing My Location does not replace the last used place', async ({ page }) => {
    await openWith(page, { lastLocation: CHICAGO, defaultLocation: { last: true } });
    await expect(opensTo(page)).toHaveText('Chicago');
    await page.locator('#my-location').click();
    await expect(opensTo(page)).toHaveText('My Location');

    await page.reload();
    await expect(opensTo(page)).toHaveText('Chicago');
  });
});

test.describe('removing recent locations', () => {
  const recentNames = page => page.locator('#recent-locations .place span');

  test('a removed place leaves the list and stays gone', async ({ page }) => {
    await openWith(page, { lastLocation: CHICAGO, recentLocations: [CHICAGO, BOSTON, DENVER] });
    await expect(opensTo(page)).toHaveText('Chicago');
    await page.getByRole('button', { name: 'Remove Boston from recent locations' }).click();
    await expect(recentNames(page)).toHaveText([/^Chicago/, /^Denver/]);
    await expect(opensTo(page)).toHaveText('Chicago'); // removing doesn't change the place shown
    // Focus moves to the next remove button, for keyboard users.
    await expect(page.getByRole('button', { name: 'Remove Denver from recent locations' })).toBeFocused();

    await page.reload();
    await expect(recentNames(page)).toHaveText([/^Chicago/, /^Denver/]);
  });

  test('removing the last used place opens on the next recent place', async ({ page }) => {
    await openWith(page, { lastLocation: CHICAGO, recentLocations: [CHICAGO, BOSTON] });
    await page.getByRole('button', { name: 'Remove Chicago from recent locations' }).click();

    await page.reload();
    await expect(opensTo(page)).toHaveText('Boston');
  });

  test('removing every place goes back to Washington D.C.', async ({ page }) => {
    await openWith(page, { lastLocation: CHICAGO, recentLocations: [CHICAGO] });
    await page.getByRole('button', { name: 'Remove Chicago from recent locations' }).click();
    await expect(page.locator('#recent-locations')).toHaveText('No recent locations');
    await expect(page.locator('#my-location')).toBeFocused();

    await page.reload();
    await expect(opensTo(page)).toHaveText(DC);
  });

  test('a default place saved in Settings is kept', async ({ page }) => {
    await openWith(page, { defaultLocation: DENVER, lastLocation: DENVER, recentLocations: [DENVER, CHICAGO] });
    await page.getByRole('button', { name: 'Remove Denver from recent locations' }).click();

    await page.reload();
    await expect(opensTo(page)).toHaveText('Denver');
  });
});

/** A full forecast response, so the hourly strip has 24 hours to scroll through. */
function forecast() {
  const days = 12, today = new Date();
  const date = n => new Date(today.getFullYear(), today.getMonth(), today.getDate() + n).toLocaleDateString('en-CA');
  const daily = Array.from({ length: days }, (_, n) => date(n));
  const hours = daily.flatMap(d => Array.from({ length: 24 }, (_, h) => `${d}T${String(h).padStart(2, '0')}:00`));
  const fill = (n, v) => Array(n).fill(v);
  return {
    current_units: { visibility: 'ft' },
    current: {
      time: `${daily[0]}T10:00`, temperature_2m: 61, relative_humidity_2m: 50, apparent_temperature: 60, is_day: 1,
      precipitation: 0, weather_code: 2, wind_speed_10m: 8, wind_direction_10m: 200, pressure_msl: 1015, visibility: 30000,
    },
    hourly: {
      time: hours, temperature_2m: hours.map((_, i) => 50 + (i % 24)), precipitation_probability: fill(hours.length, 10),
      weather_code: fill(hours.length, 2), is_day: hours.map((_, i) => Number(i % 24 >= 7 && i % 24 < 19)),
    },
    daily: {
      time: daily, weather_code: fill(days, 2), temperature_2m_max: fill(days, 70), temperature_2m_min: fill(days, 48),
      apparent_temperature_max: fill(days, 69), apparent_temperature_min: fill(days, 46), precipitation_probability_max: fill(days, 20),
      precipitation_sum: fill(days, 0), wind_speed_10m_max: fill(days, 12), uv_index_max: fill(days, 5),
      sunrise: daily.map(d => `${d}T07:10`), sunset: daily.map(d => `${d}T16:50`),
    },
  };
}

test.describe('hourly forecast with a mouse', () => {
  test.use({ viewport: { width: 900, height: 500 } });

  test.beforeEach(async ({ context, page }) => {
    await context.route('https://api.open-meteo.com/**', route => route.fulfill({ json: forecast() }));
    await openWith(page);
    await expect(page.locator('#hours .hour')).toHaveCount(24);
  });

  const scrollLeft = page => page.locator('#hours').evaluate(el => el.scrollLeft);
  const pageScroll = page => page.evaluate(() => scrollY);

  test('the wheel scrolls the hours sideways, not the page', async ({ page }) => {
    await page.locator('#hours').hover();
    const before = await pageScroll(page);
    await page.mouse.wheel(0, 300);
    await expect.poll(() => scrollLeft(page)).toBeGreaterThan(0);
    expect(await pageScroll(page)).toBe(before);
  });

  test('at the end of the hours the wheel scrolls the page again', async ({ page }) => {
    await page.locator('#hours').evaluate(el => { el.scrollLeft = el.scrollWidth; });
    await page.locator('#hours').hover();
    const before = await pageScroll(page);
    await page.mouse.wheel(0, 300);
    await expect.poll(() => pageScroll(page)).toBeGreaterThan(before);
  });

  test('dragging scrolls the hours', async ({ page }) => {
    const box = await page.locator('#hours').boundingBox();
    const y = box.y + box.height / 2;
    await page.mouse.move(box.x + box.width - 50, y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width - 250, y, { steps: 8 });
    await expect(page.locator('#hours')).toHaveClass(/dragging/);
    await page.mouse.up();
    await expect(page.locator('#hours')).not.toHaveClass(/dragging/);
    expect(await scrollLeft(page)).toBeGreaterThanOrEqual(190);
  });

  test('a thin scrollbar is shown', async ({ page }) => {
    expect(await page.locator('#hours').evaluate(el => getComputedStyle(el).scrollbarWidth)).toBe('thin');
  });
});
