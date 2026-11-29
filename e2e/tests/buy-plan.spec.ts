import {Locator, Page} from '@playwright/test';
import {expect, openPortfolio, test} from './fixtures';

/**
 * The Buy plan box on the Portfolio view, with a made-up portfolio and today's prices. Which stocks are marked
 * DIP BUY depends on the day: on a day with none the box says why, and the checks that need a plan are skipped
 * with that reason.
 */
async function planOrSkip(page: Page): Promise<Locator> {
  await openPortfolio(page);
  const box = page.locator('app-buy-plan');
  const empty = box.locator('p.empty');
  if (await empty.count()) {
    test.skip(true, `No plan today: ${await empty.first().innerText()}`);
  }
  await expect(box.locator('table.picks tbody tr').first()).toBeVisible();
  return box;
}

/** The tooltip the page shows for an element under the pointer. */
async function tipOf(page: Page, element: Locator): Promise<string> {
  await element.hover();
  const tip = page.locator('.mat-mdc-tooltip, .mdc-tooltip').last();
  await expect(tip).toBeVisible();
  const text = (await tip.innerText()).trim();
  await page.mouse.move(0, 0);
  await expect(tip).toBeHidden();
  return text;
}

test('the box stands above "Could add" and names itself', async ({page}) => {
  await openPortfolio(page);
  const box = page.locator('app-buy-plan');
  await expect(box.getByRole('heading', {name: 'Buy plan'})).toBeVisible();
  const boxTop = (await box.boundingBox())!.y;
  const couldAddTop = (await page.locator('app-could-add').boundingBox())!.y;
  expect(boxTop).toBeLessThan(couldAddTop);
});

test('every figure of the plan has its name, what it rests on and a reason under the pointer', async ({page}) => {
  const box = await planOrSkip(page);
  const facts = box.locator('.fact');
  const count = await facts.count();
  // Keep as cash, the three cases and the loss budget, and "Most risk in" when a group or a stock carries the most
  // ("Invest" and "All at their bad case" are the headline's).
  // Keep as cash, Typical, Good case, the loss budget (the bad case and Invest are the headline's), and "Most risk in"
  // when the picks fall in groups.
  expect(count).toBeGreaterThanOrEqual(4);
  for (let i = 0; i < count; i++) {
    const fact = facts.nth(i);
    await expect(fact.locator('dt')).not.toBeEmpty();
    await expect(fact.locator('.tag')).toHaveText(/^(Tested|Estimate|Context|AI)$/);
    const why = await tipOf(page, fact.locator('.value'));
    expect(why.length, `the reason of "${await fact.locator('dt').innerText()}"`).toBeGreaterThan(20);
  }
});

test('every pick says why this stock and why this amount', async ({page}) => {
  const box = await planOrSkip(page);
  const rows = box.locator('table.picks tbody tr');
  const count = await rows.count();
  for (let i = 0; i < count; i++) {
    const row = rows.nth(i);
    const symbol = (await row.locator('th .symbol').innerText()).trim();
    const amountWhy = await tipOf(page, row.locator('td.amount input'));
    expect(amountWhy, symbol).toMatch(/^\$[\d,]+: /);
    const scoreWhy = await tipOf(page, row.locator('td.num span[tabindex]').nth(1));
    expect(scoreWhy, symbol).toContain(`${symbol} scores`);
    // The short reason shows; "more" opens why this stock and why this amount.
    const why = row.locator('td.why');
    // In plain words, the stock's strongest fact (it was "Best on context 81").
    expect((await why.innerText()).trim(), symbol).toMatch(/^[A-Z0-9]/);
    await expect(why).not.toContainText('Best on');
    await why.locator('button.toggle').click();
    await expect(why).toContainText('sized so that');
  }
});

test('a stock left out goes to "Not in the plan" with its reason, and comes back', async ({page}) => {
  const box = await planOrSkip(page);
  const first = (await box.locator('table.picks tbody tr th .symbol').first().innerText()).trim();
  await box.getByRole('button', {name: `Leave ${first} out of the plan`}).click();
  await expect(box.locator('table.picks tbody tr th .symbol', {hasText: new RegExp(`^${first}$`)})).toHaveCount(0);
  await box.locator('summary', {hasText: 'Not in the plan'}).click();
  const item = box.locator('.left-out li', {hasText: first});
  await expect(item).toContainText('You left it out.');
  await item.getByRole('button', {name: `Put ${first} back into the plan`}).click();
  await expect(box.locator('table.picks tbody tr th .symbol', {hasText: new RegExp(`^${first}$`)})).toHaveCount(1);
});

// The owner, 2026-11-29: "this info in the AI column should be factored in the portfolio picks - the intent for the
// portfolio is to show the watchlist best picks and then reason on the selections". Made-up views of the Watchlist's
// AI, answered in this browser only: the stock it would wait on leaves the plan, comes back on "Put back" and goes
// out again on its ×, with real clicks.
test('the plan picks from the Watchlist AI\'s "buy some", and a stock it would wait on can be put back', async ({page}) => {
  const box = await planOrSkip(page);
  const symbols = (await box.locator('table.picks tbody tr th .symbol').allInnerTexts()).map(s => s.trim());
  test.skip(symbols.length < 2, 'too few picks today');
  const [waitOn, ...buy] = symbols;
  const now = new Date();
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const said = (view: string, short: string) => ({[day]: {view, short, why: `${short}.`, sources: [], asked: `${day}T10:00:00.000Z`}});
  const views = Object.fromEntries([[waitOn, said('WAIT', 'Results next week')], ...buy.map(s => [s, said('BUY SOME', 'Strong orders')])]);
  await page.route('**/claude/views', route => route.fulfill({json: {store: 'watchlist', views, failed: {}}}));
  await page.reload();
  await expect(box.locator('table.picks tbody tr').first()).toBeVisible({timeout: 120_000});
  await expect(box.locator('ul.headline li[data-key="from"] .line'))
    .toHaveText(/^Picked from the Watchlist AI's "buy some": \d+ of \d+ DIP BUYs?$/);
  await expect(box.locator('table.picks thead th', {hasText: 'Watchlist AI'})).toHaveCount(1);
  const row = (symbol: string) => box.locator('table.picks tbody tr').filter({has: page.locator('th .symbol', {hasText: new RegExp(`^${symbol}$`)})});
  await expect(row(waitOn)).toHaveCount(0);
  await expect(row(buy[0]).locator('td.watch')).toHaveText('Buy some');
  await box.locator('summary', {hasText: 'Not in the plan'}).click();
  const item = box.locator('.left-out li', {hasText: waitOn});
  await expect(item).toContainText('The Watchlist\'s AI says wait: results next week');
  await item.getByRole('button', {name: `Put ${waitOn} back into the plan`}).click();
  await expect(row(waitOn).locator('td.watch')).toHaveText(/^Wait\s*·\s*put back$/);
  await row(waitOn).getByRole('button', {name: `Leave ${waitOn} out of the plan`}).click();
  await expect(row(waitOn)).toHaveCount(0);
  await expect(box.locator('.left-out li', {hasText: waitOn})).toContainText('says wait');
});

// A review (2026-11-29) found the keyboard thrown back to the page itself after an amount typed and after a ×: the box
// worked its plan out anew and built every row anew. Real keys and a real pointer.
test('the keyboard keeps its place: Tab after an amount, a ×, and "Put back"', async ({page}) => {
  const box = await planOrSkip(page);
  const symbols = (await box.locator('table.picks tbody tr th .symbol').allInnerTexts()).map(s => s.trim());
  test.skip(symbols.length < 3, 'too few picks today');
  const first = box.locator('td.amount input').first();
  await first.click();
  await first.fill('700');
  await page.keyboard.press('Tab');
  await expect(box.locator('p.own')).toContainText('Figures of your amounts');
  // Tab from the amount goes on to the row's next stop, the share of the risk, not to the page.
  await expect(box.locator('table.picks tbody tr').first().locator('td.risk .figure')).toBeFocused();
  await box.getByRole('button', {name: 'Back to the plan'}).click();

  const second = (await box.locator('table.picks tbody tr th .symbol').nth(1).innerText()).trim();
  const third = (await box.locator('table.picks tbody tr th .symbol').nth(2).innerText()).trim();
  await box.getByRole('button', {name: `Leave ${second} out of the plan`}).focus();
  await page.keyboard.press('Enter');
  // The next pick now stands where it was: the keyboard is on its ×.
  await expect(box.getByRole('button', {name: `Leave ${third} out of the plan`})).toBeFocused();
  await box.getByRole('button', {name: `Put ${second} back into the plan`}).click();
  await expect(box.getByRole('button', {name: `Leave ${second} out of the plan`})).toBeFocused();
});

test('typed amounts get their own figures, and "Back to the plan" undoes them', async ({page}) => {
  const box = await planOrSkip(page);
  const input = box.locator('td.amount input').first();
  await input.fill('100');
  await input.press('Enter');
  await input.blur();
  await expect(box.locator('p.own')).toContainText('Figures of your amounts');
  await box.locator('summary', {hasText: 'Other ways to split'}).click();
  await expect(box.locator('.ways tr.mine')).toContainText('Your amounts');
  await box.getByRole('button', {name: 'Back to the plan'}).click();
  await expect(box.locator('p.own')).toHaveCount(0);
});

/** What the plan invests, as the headline's first line says it: "…: $9,500 of your $9,500". */
async function investedOf(box: Locator): Promise<number> {
  const text = await box.locator('ul.headline li[data-key="buy"] .line').innerText();
  return Number((/: \$([\d,]+) of your/.exec(text)?.[1] ?? '').replace(/,/g, ''));
}

test('a smaller loss budget invests less', async ({page}) => {
  const box = await planOrSkip(page);
  const before = await investedOf(box);
  const budget = box.locator('.fact[data-key="budget"] input');
  await budget.fill('0.5');
  await budget.press('Enter');
  await budget.blur();
  await expect.poll(() => investedOf(box)).toBeLessThan(before);
});

test('a loss budget it cannot take is changed with a reason, and the field shows the one kept', async ({page}) => {
  const box = await planOrSkip(page);
  const budget = box.locator('.fact[data-key="budget"] input');
  const kept = await budget.inputValue();
  await budget.fill('0');
  await budget.press('Tab');
  await expect(box.locator('p.budget-note')).toHaveText(`A loss budget is a share above 0%: it stays at ${kept}%.`);
  await expect(budget).toHaveValue(kept);
  await budget.fill('60');
  await budget.press('Tab');
  await expect(box.locator('p.budget-note')).toHaveText('At most 50% of the portfolio: it is 50%.');
  await expect(budget).toHaveValue('50');
});

test('a stock left out stays in sight under the table, and "Put back" brings it back', async ({page}) => {
  const box = await planOrSkip(page);
  const first = box.locator('table.picks tbody tr').first();
  const symbol = (await first.locator('th .symbol').innerText()).trim();
  await first.locator('button.leave').click();
  const line = box.locator('p.left-by-you');
  await expect(line).toContainText(`You left out ${symbol}.`);
  await line.getByRole('button', {name: `Put ${symbol} back into the plan`}).click();
  await expect(line).toHaveCount(0);
  await expect(box.locator('table.picks tbody th .symbol', {hasText: new RegExp(`^${symbol.replace('.', '\\.')}$`)})).toHaveCount(1);
});

test('the keyboard reaches the headings and orders the rows', async ({page}) => {
  const box = await planOrSkip(page);
  const heading = box.getByRole('button', {name: /^Score/});
  await heading.focus();
  await expect(heading).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(box.locator('th[aria-sort]')).toHaveCount(1);
  // The reasons are reached by the keyboard too: a figure takes the focus and shows its tooltip.
  const value = box.locator('.fact .value').first();
  await value.focus();
  await expect(page.locator('.mat-mdc-tooltip, .mdc-tooltip').last()).toBeVisible();
});

// The page is read in a window that fills a desktop monitor first; the box never makes it scroll sideways, at any
// width, with a real scroll bar (W - 15) or without. From 1024 up none of its tables scrolls sideways either, with
// every part of it opened (found at 1350 to 1440, where the right column was narrow); below, they scroll inside it.
for (const width of [2560, 1920, 1600, 1440, 1366, 1280, 1024, 768, 390].flatMap(w => [w, w - 15])) {
  test(`the box adds no sideways scroll at ${width}px`, async ({page}) => {
    await page.setViewportSize({width, height: 1000});
    await answerReview(page);
    await openPortfolio(page);
    const box = page.locator('app-buy-plan');
    // With a plan, its AI review (a long reason, answered here) is in the box before anything is measured.
    await expect(box.locator('table.picks, p.empty').first()).toBeVisible();
    if (await box.locator('table.picks').count()) {
      await expect(box.locator('.ai-review table.ai-picks')).toBeVisible();
    }
    const edge = await box.evaluate(b => ({right: b.getBoundingClientRect().right, wider: b.scrollWidth - b.clientWidth}));
    expect(edge.right).toBeLessThanOrEqual(width);
    expect(edge.wider, 'something inside the box is wider than it').toBeLessThanOrEqual(0);
    if (width >= 1024) {
      await box.locator('details').evaluateAll(ds => ds.forEach(d => (d as HTMLDetailsElement).open = true));
      const scrolls = await box.locator('.table-scroll').evaluateAll(els => els
        .filter(e => e.scrollWidth > e.clientWidth + 1)
        .map(e => `${e.querySelector('table')?.className}: ${e.scrollWidth} in ${e.clientWidth}`));
      expect(scrolls, 'a table of the box scrolls sideways').toEqual([]);
    }
    // The page's own header is measured apart (it is not the box's): with it set aside nothing else may stick out.
    const overflow = await page.evaluate(() => {
      document.querySelector<HTMLElement>('header')!.style.display = 'none';
      return document.documentElement.scrollWidth - document.documentElement.clientWidth;
    });
    expect(overflow).toBeLessThanOrEqual(0);
  });
}

/**
 * The AI's review, answered here (no Claude Code starts): the review of the plan the page asked about, the first
 * pick 20% less. Its amounts are worked out by the engine, and one click types them in.
 */
/**
 * A reason as long as the AI writes them (about 40 words): with "Results soon." the width tests never saw a reason
 * widen the review's table past its box, which a long one did until its cells could wrap.
 */
const LONG_REASON = 'Results are due next week and the last two quarters missed what analysts expected, so a smaller ' +
  'amount now leaves room to add after the numbers are out; the drop from its high is large, but most of it came ' +
  'in the past month.';

async function answerReview(page: import('@playwright/test').Page): Promise<void> {
  await page.route('**/claude/buy-plan-review/**', async route => {
    const plan = new URL(route.request().url()).searchParams.get('plan') ?? '';
    const symbols = plan.split('|').filter(Boolean).map(it => it.split(':')[0]);
    await route.fulfill({json: {store: 'watchlist', state: 'done', review: {
      asked: '2026-11-28T18:00:00.000Z', plan, verdict: 'ADJUST', summary: 'A little less in the first one.',
      picks: symbols.slice(0, 1).map(symbol => ({symbol, action: 'LESS', changePercent: -20, why: LONG_REASON})),
      add: [], watch: ['Results of the first pick'], sources: [],
    }}});
  });
}

test('the AI\'s review shows beside the picks, tagged AI, and its amounts type in with one click', async ({page}) => {
  await answerReview(page);
  const box = await planOrSkip(page);
  const review = box.locator('.ai-review');
  await expect(review).toContainText('The AI would change it');
  await expect(review.locator('.tag')).toHaveText('AI');
  // The review names the first pick of the plan's fingerprint (A to Z), whichever row of the plan that is.
  const named = review.locator('tbody tr', {has: page.locator('td.says', {hasText: 'Less −20%'})});
  await expect(named).toHaveCount(1);
  const symbol = (await named.locator('th').innerText()).trim();
  const first = box.locator('table.picks tbody tr', {has: page.locator('th .symbol', {hasText: new RegExp(`^${symbol}$`)})}).locator('td.amount input');
  const before = Number(await first.inputValue());
  await review.getByRole('button', {name: 'Use the AI\'s amounts'}).click();
  await expect(box.locator('p.own')).toBeVisible();
  expect(Number(await first.inputValue())).toBe(Math.round(before * 0.8));
  await box.getByRole('button', {name: 'Back to the plan'}).click();
  expect(Number(await first.inputValue())).toBe(before);
});

test('the headline says what to buy, the bad case against the budget and where the AI differs, each with its why at the keyboard', async ({page}) => {
  await answerReview(page);
  const box = await planOrSkip(page);
  const all = box.locator('ul.headline li');
  await expect(all).toHaveCount(4);
  // First, where the picks came from: here the Watchlist's AI was not asked (the e2e page answers /claude with 404).
  await expect(all.nth(0).locator('.line')).toHaveText(/^Picked from all \d+ DIP BUYs?: the Watchlist AI was not asked about them in the past week$/);
  const lines = box.locator('ul.headline li:not([data-key="from"])');
  await expect(lines.nth(0).locator('.line')).toHaveText(/^Buy [A-Z.]+ \$[\d,]+.*: \$[\d,]+ of your \$[\d,]+$/);
  await expect(lines.nth(1).locator('.line').first()).toHaveText(/^Bad case −\$[\d,]+, (within|over) your \$[\d,]+ loss budget$/);
  await expect(lines.nth(1).locator('.also .line')).toHaveText(/^All at their bad case −\$[\d,]+(, over the budget)?$/);
  await expect(lines.nth(1).locator('.also .tag')).toHaveText('Tested');
  await expect(lines.nth(2).locator('.line')).toHaveText(/^Where the AI differs: [A-Z.]+ less −20%$/);
  for (const [i, tag] of [[0, /^(Tested|Estimate|Context)$/], [1, /^(Tested|Estimate)$/], [2, /^AI$/]] as const) {
    await expect(lines.nth(i).locator('.tag').first()).toHaveText(tag);
  }
  // Under the lines, in sight: how these amounts stand beside the sizes in "Could add".
  expect((await box.locator('p.relation').innerText()).trim()).toMatch(/^Not the "Could add" amounts: there each stock is sized alone, here the picks share your cash\./);
  // Real keys: the lines and the "more" under them come right before the plan's first figure, so Shift+Tab from that
  // figure reaches each in turn, last first, and each line's reason opens. (A click on the title does not set where
  // Tab starts.)
  await box.locator('.fact .value').first().click();
  await page.keyboard.press('Shift+Tab');
  await expect(box.locator('p.relation button.toggle')).toBeFocused();
  const inTurn = [lines.nth(2).locator('.line'), lines.nth(1).locator('.also .line'), lines.nth(1).locator('.line').first(), lines.nth(0).locator('.line')];
  for (const [k, line] of inTurn.entries()) {
    await page.keyboard.press('Shift+Tab');
    await expect(line).toBeFocused();
    const tip = page.locator('.mat-mdc-tooltip, .mdc-tooltip').last();
    await expect(tip).toBeVisible();
    expect((await tip.innerText()).trim().length, `the reason of figure ${k + 1} from the end`).toBeGreaterThan(20);
  }
});

// The plan's own shares are even, so its bars would all be one length: they are drawn once the shares differ.
test('the bars of the risk shares appear once an amount typed over makes the shares differ', async ({page}) => {
  const box = await planOrSkip(page);
  const rows = box.locator('table.picks tbody tr');
  const count = await rows.count();
  test.skip(count < 2, 'one pick: no shares to compare');
  const fills = box.locator('table.picks tbody td.risk .fill');
  await expect(fills).toHaveCount(0);
  const input = rows.first().locator('td.amount input');
  await input.fill(String(Number(await input.inputValue()) * 3));
  await input.press('Tab');
  await expect(box.locator('ul.headline li[data-key="buy"]')).toContainText('(your amounts)');
  await expect(fills).toHaveCount(count);
  const after = await fills.evaluateAll(els => els.map(e => e.getBoundingClientRect().width));
  expect(after[0]).toBeCloseTo(24, 0);
  expect(Math.max(...after.slice(1))).toBeLessThan(23);
});

for (const width of [1920, 1440, 1425, 1366, 1351, 1340, 1280]) {
  test(`the AI's review fits beside or under the picks at ${width}px`, async ({page}) => {
    await page.setViewportSize({width, height: 1000});
    await answerReview(page);
    await openPortfolio(page);
    const box = page.locator('app-buy-plan');
    await expect(box.locator('.ai-review')).toContainText('The AI would change it');
    const edge = await box.evaluate(b => ({right: b.getBoundingClientRect().right, wider: b.scrollWidth - b.clientWidth}));
    expect(edge.right).toBeLessThanOrEqual(width);
    expect(edge.wider).toBeLessThanOrEqual(0);
    // No table of the box scrolls sideways inside it either (a review, 2026-11-29: the picks did by 39px at 1351,
    // while the box as a whole fitted).
    const inside = await box.locator('.table-scroll').evaluateAll(els => els.map(e => e.scrollWidth - e.clientWidth));
    inside.forEach((over, i) => expect(over, `table ${i + 1} of the box`).toBeLessThanOrEqual(0));
    // Two columns from 1440px: the review stands beside the picks, its top level with theirs.
    const picks = await box.locator('table.picks').boundingBox();
    const review = await box.locator('.ai-review').boundingBox();
    if (width >= 1440) {
      expect(review!.x).toBeGreaterThan(picks!.x + picks!.width);
    } else {
      expect(review!.y).toBeGreaterThan(picks!.y + picks!.height);
    }
  });
}

/** Two made-up portfolios: the one shown, with cash, and another that holds a fund. */
const TWO = {
  v: 2 as const, active: 'e2e-1',
  portfolios: [
    {id: 'e2e-1', name: 'Practice', cash: 9_000, positions: {SPY: {symbol: 'SPY', shares: 60, price: 500, day: '2026-01-03'}}},
    {id: 'e2e-2', name: 'Savings', cash: 500, positions: {SPY: {symbol: 'SPY', shares: 20, price: 480, day: '2026-01-10'}}},
  ],
};

test.describe('with a second portfolio', () => {
  test.use({book: TWO});

  test('the ticks of other portfolios and the loss budget are kept with the portfolio, and come back on a reload', async ({page}) => {
    // The store as the page writes it: the book saved last is the book read next.
    let kept: unknown = TWO;
    await page.route('**/store/portfolios', async route => {
      if (route.request().method() === 'GET') {
        await route.fulfill({json: {store: 'watchlist', value: kept, lasting: false}});
      } else {
        kept = (route.request().postDataJSON() as { value?: unknown })?.value ?? route.request().postDataJSON();
        await route.fulfill({json: {store: 'watchlist', saved: true, lasting: false}});
      }
    });
    const box = await planOrSkip(page);
    const tick = box.getByRole('checkbox', {name: 'Savings'});
    await expect(tick).not.toBeChecked();
    await tick.check();
    const budget = box.locator('.fact[data-key="budget"] input');
    await budget.fill('4');
    await budget.press('Tab');
    await expect.poll(() => JSON.stringify(kept)).toContain('"countWith":["e2e-2"]');
    await expect.poll(() => JSON.stringify(kept)).toContain('"planBudgetPercent":4');
    await page.reload();
    await openPortfolio(page);
    await expect(page.locator('app-buy-plan').getByRole('checkbox', {name: 'Savings'})).toBeChecked();
    await expect(page.locator('app-buy-plan .fact[data-key="budget"] input')).toHaveValue('4');
  });
});
