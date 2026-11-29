import {expect, test} from './fixtures';

// The Portfolio view with a made-up portfolio: the test's own answers to the store reach the page.
test('the Portfolio view shows the made-up portfolio and no real one', async ({page}) => {
  await page.goto('/portfolio');
  await expect(page.locator('app-positions-card')).toContainText('Practice');
  await expect(page.locator('app-positions-card')).toContainText('SPY');
  await expect(page.locator('app-could-add')).toBeVisible();
});
