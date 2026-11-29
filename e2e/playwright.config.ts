import {defineConfig} from '@playwright/test';

/**
 * Browser tests of the page on the development server: `npm start` in the repository serves it on port 4201 with
 * made-up data, and keeps nothing. The tests answer the page's store (/store) and its AI (/claude) themselves, with
 * made-up portfolios: nothing they do reaches a database or starts Claude Code.
 *
 * They never run against port 4200, the app in Docker that holds the owner's real records.
 *
 * The browser is the Chrome installed on this computer: CHROME_BIN when it is set, else Playwright's "chrome"
 * channel. Nothing is downloaded.
 */
const baseURL = process.env.E2E_BASE_URL ?? 'http://localhost:4201';
if (new URL(baseURL).port === '4200') {
  throw new Error('The e2e tests never run against port 4200: that is the app with the real records. Use the development server (npm start, port 4201).');
}

export default defineConfig({
  testDir: './tests',
  timeout: 120_000,
  expect: {timeout: 60_000},
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL,
    // The page is read in a browser window that fills a desktop monitor: that first.
    viewport: {width: 1920, height: 1080},
    ...(process.env.CHROME_BIN ? {launchOptions: {executablePath: process.env.CHROME_BIN}} : {channel: 'chrome'}),
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
});
