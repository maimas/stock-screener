import {expect, Page, test as base} from '@playwright/test';

/**
 * Every test page answers the page's store and its AI itself:
 * - /store/portfolios with a made-up portfolio (`book`), every other key as empty, every write as saved;
 * - /claude/* as not there, so the page offers no AI and nothing starts Claude Code;
 * - anything aimed at port 4200 (the app with the real records) is refused, should a link ever point there.
 * Prices come from the data source through the development server, as on the page itself.
 */
export type Book = { v: 2, active: string, portfolios: unknown[] };

/** A made-up portfolio: a broad fund and cash to spend. */
export const PRACTICE: Book = {
  v: 2,
  active: 'e2e-1',
  portfolios: [{
    id: 'e2e-1', name: 'Practice', cash: 9_000, lossBudgetPercent: 3,
    positions: {SPY: {symbol: 'SPY', shares: 60, price: 500, day: '2026-01-03'}},
  }],
};

export async function answerStore(page: Page, book: Book = PRACTICE): Promise<void> {
  await page.context().route(/^https?:\/\/[^/]+:4200\//, route => route.abort());
  await page.route('**/store/**', async route => {
    const request = route.request();
    if (request.method() !== 'GET') {
      await route.fulfill({json: {store: 'watchlist', saved: true, lasting: false}});
      return;
    }
    const key = new URL(request.url()).pathname.replace(/^\/store\//, '');
    await route.fulfill({json: {store: 'watchlist', value: key === 'portfolios' ? book : null, lasting: false}});
  });
  await page.route('**/claude/**', route => route.fulfill({status: 404, body: ''}));
}

export const test = base.extend<{ book: Book }>({
  book: [PRACTICE, {option: true}],
  page: async ({page, book}, use) => {
    await answerStore(page, book);
    await use(page);
  },
});

/** Opens the Portfolio view and waits until the prices have arrived and "This week's buy" is worked out. */
export async function openPortfolio(page: Page): Promise<void> {
  await page.goto('/portfolio');
  const box = page.locator('app-buy-move');
  await expect(box).toBeVisible();
  await expect(box.locator('.waiting')).toHaveCount(0);
  await expect(box.locator('ul.headline li.answer')).toBeVisible();
}

export {expect};
