// @ts-check
const { defineConfig, devices } = require('@playwright/test');

// Serves the repo root as a static site, the same way greataction.org is hosted.
const PORT = 8765;

module.exports = defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.js',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    // The weather app's service worker serves pages cache-first; keep it out of tests.
    serviceWorkers: 'block',
    trace: 'on-first-retry',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `python3 -m http.server ${PORT} --bind 127.0.0.1`,
    url: `http://127.0.0.1:${PORT}/weather/`,
    reuseExistingServer: !process.env.CI,
    stderr: 'ignore', // http.server logs every request there
  },
});
