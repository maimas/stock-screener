import {Locator, Page} from '@playwright/test';
import {Book, expect, openPortfolio, test} from './fixtures';

/**
 * "This week's buy", first on the Portfolio view, with made-up portfolios and today's prices. Which stocks are marked
 * DIP BUY depends on the day: on a day with none the box says "Buy nothing this week" and why, and the checks that
 * need a stock to buy are skipped with that reason.
 */
async function moveOrSkip(page: Page): Promise<Locator> {
  await openPortfolio(page);
  const box = page.locator('app-buy-move');
  const nothing = box.locator('ul.headline li.nothing');
  if (await nothing.count()) {
    test.skip(true, `Nothing to buy today: ${await nothing.first().innerText()}`);
  }
  await expect(box.locator('table.lines tbody tr').first()).toBeVisible();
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

const rowsOf = (box: Locator) => box.locator('table.lines tbody tr:not(.angles-row)');
const symbolsOf = async (box: Locator) => (await rowsOf(box).locator('th .symbol').allInnerTexts()).map(s => s.trim());
const dollars = (text: string) => Number(text.replace(/[^\d.]/g, ''));

test('the box comes first on the view, names itself, and stands above the plan and "Could add"', async ({page}) => {
  await openPortfolio(page);
  const box = page.locator('app-buy-move');
  await expect(box.getByRole('heading', {level: 2, name: 'This week\'s buy'})).toBeVisible();
  const top = (await box.boundingBox())!.y;
  expect(top).toBeLessThan((await page.locator('app-positions-card').boundingBox())!.y);
  expect(top).toBeLessThan((await page.locator('app-could-add').boundingBox())!.y);
  await expect(page.locator('app-buy-plan')).toHaveCount(0);
});

test('the answer comes first: how much, where, the cash kept; then the bad case and where the picks came from, each with its why at the keyboard', async ({page}) => {
  const box = await moveOrSkip(page);
  const answer = box.locator('ul.headline li.answer .line');
  await expect(answer).toHaveText(/^Buy \$[\d,]+ in Practice · keep \$[\d,]+ as cash$/);
  await expect(box.locator('ul.headline li[data-key="risk"] .line').first()).toHaveText(/^Bad case −\$[\d,]+, (within|over) your \$[\d,]+ loss budget$/);
  await expect(box.locator('ul.headline li[data-key="risk"] .also .tag')).toHaveText('Tested');
  // Here the Watchlist's AI was not asked (the e2e page answers /claude with 404).
  await expect(box.locator('ul.headline li[data-key="from"] .line')).toHaveText(/^Picked from all \d+ DIP BUYs?: the Watchlist AI was not asked about them in the past week$/);
  for (const line of await box.locator('ul.headline .line').all()) {
    await line.focus();
    const tip = page.locator('.mat-mdc-tooltip, .mdc-tooltip').last();
    await expect(tip).toBeVisible();
    expect((await tip.innerText()).trim().length).toBeGreaterThan(20);
  }
  await expect(box.locator('ul.headline li.answer .tag')).toHaveText(/^(Tested|Estimate|Context|AI)$/);
});

test('the AI\'s move comes first: asked with portfolio ids, its answer used, the engine\'s split beside it, one key uses either', async ({page}) => {
  // Stands in for the server and Claude Code: nothing is asked of either. Made-up reason, idea and source.
  let asked: any;
  await page.route(/\/claude\/buy-move/, async route => {
    const request = route.request();
    if (request.method() === 'POST') {
      asked = request.postDataJSON();
      return route.fulfill({status: 202, json: {store: 'watchlist', state: 'asking', asking: {portfolio: asked.portfolio, move: 'x'}}});
    }
    const move = new URL(request.url()).searchParams.get('move');
    if (!asked) {
      return route.fulfill({json: {store: 'watchlist', state: 'none'}});
    }
    const first = asked.lines[0];
    return route.fulfill({json: {store: 'watchlist', state: 'done', answer: {
      asked: '2026-11-29T15:10:00.000Z', move, decision: 'BUY', idea: 'A made-up idea for the test. It buys one stock and keeps the rest as cash.',
      buys: [{portfolio: first.account, symbol: first.symbol, amount: 500, why: 'A made-up reason for the test.'}],
      watch: ['A made-up risk.'], sources: [{title: 'Example news', url: 'https://news.example.com/a'}],
    }}});
  });
  const box = await moveOrSkip(page);
  const ai = box.locator('ul.headline li').first();
  await expect(ai).toHaveClass(/\bai\b/);
  await expect(ai).toContainText('The AI has not decided this week\'s buy yet.');
  await expect(ai.locator('.tag')).toHaveText('AI · not tested');
  await ai.getByRole('button', {name: 'Ask the AI'}).click();
  expect(asked.accounts.map((a: { id: string }) => a.id)).toEqual(['e2e-1']);
  expect(JSON.stringify(asked)).not.toContain('Practice');
  expect(asked.stocks.length).toBeGreaterThan(0);
  expect(Object.keys(asked.stocks[0].facts).length, 'every figure of the stock').toBeGreaterThan(3);

  await expect(ai).toContainText('A made-up idea for the test.', {timeout: 15_000});
  await expect(ai.locator('a.source')).toHaveAttribute('href', 'https://news.example.com/a');
  const answer = box.locator('ul.headline li.answer');
  await expect(answer.locator('.line')).toHaveText(/^Buy \$500 in Practice \(the AI's amounts\) · keep \$[\d,]+ as cash$/);
  await expect(answer.locator('.tag')).toHaveText('AI');
  await expect(box.locator('table.lines thead th.beside-head')).toHaveText('Engine');
  await expect(rowsOf(box).first().locator('td.why')).toContainText('A made-up reason for the test.');

  const use = box.locator('ul.headline li.other button.use');
  await expect(box.locator('ul.headline li.other .line')).toHaveText(/^The engine's split: buy \$[\d,]+ in Practice · keep \$[\d,]+ as cash$/);
  await use.focus();
  await page.keyboard.press('Enter');
  await expect(answer.locator('.tag')).toHaveText('Estimate');
  await expect(box.locator('ul.headline li.other .line')).toHaveText(/^The AI's move: buy \$500 in Practice · keep \$[\d,]+ as cash$/);
  await expect(box.locator('table.lines thead th.beside-head')).toHaveText('AI');
  await expect(use).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(answer.locator('.tag')).toHaveText('AI');
  await expect(use).toBeFocused();
});

test('each portfolio shows its cash to use, what it buys, the cash kept and its bad case against its loss budget', async ({page}) => {
  const box = await moveOrSkip(page);
  const part = box.locator('section.account').first();
  await expect(part.locator('.fact dt')).toHaveText(['Cash to use', 'Buy', 'Cash kept', 'Bad case', 'Loss budget']);
  const cash = dollars(await part.locator('.fact').nth(0).locator('.value').innerText());
  const buy = dollars(await part.locator('.fact').nth(1).locator('.value').innerText());
  const kept = dollars(await part.locator('.fact').nth(2).locator('.value').innerText());
  expect(Math.abs(cash - buy - kept)).toBeLessThanOrEqual(1);
  await expect(part.locator('.fact .of')).toHaveText(/^of \$[\d,]+$/);
  expect(await tipOf(page, part.locator('.fact').nth(3).locator('.value'))).toContain('loss budget for this purchase');
});

test('every stock has its dollars, shares, one short why, and "more" says why this stock, this amount and this portfolio', async ({page}) => {
  const box = await moveOrSkip(page);
  const rows = rowsOf(box);
  for (let i = 0; i < await rows.count(); i++) {
    const row = rows.nth(i);
    const symbol = (await row.locator('th .symbol').innerText()).trim();
    expect(Number(await row.locator('td.amount input').inputValue()), symbol).toBeGreaterThan(0);
    await expect(row.locator('td.shares span'), symbol).toHaveText(/^\d+(\.\d\d)?$/);
    const why = row.locator('td.why');
    expect((await why.innerText()).trim(), symbol).toMatch(/^[A-Z0-9]/);
    await why.locator('button.toggle').click();
    await expect(why, symbol).toContainText('sized so that');
  }
});

test('every angle on a stock opens with one click or one key, each figure under what it rests on, with its why on focus', async ({page}) => {
  const box = await moveOrSkip(page);
  const toggle = rowsOf(box).first().locator('button.angles-toggle');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await toggle.focus();
  await page.keyboard.press('Enter');
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(toggle).toBeFocused();
  const panel = box.locator(`#${await toggle.getAttribute('aria-controls')}`);
  await expect(panel.locator('.angle-group h4 .tag')).toHaveText([/^Tested$/, /^Estimate$/, /^Context$/]);
  for (const label of ['Mark', 'Bad case', 'Swing class', 'Group', 'Share of the risk', 'Past-year range', 'Next results']) {
    await expect(panel.locator('.angle dt', {hasText: new RegExp(`^${label}$`)}), label).toHaveCount(1);
  }
  const first = panel.locator('.angle dd span[tabindex]').first();
  await first.focus();
  const tip = page.locator('.mat-mdc-tooltip, .mdc-tooltip').last();
  await expect(tip).toBeVisible();
  expect((await tip.innerText()).trim()).toMatch(/^Tested: .{20,}/);
  await toggle.click();
  await expect(panel).toHaveCount(0);
  await expect(toggle).toBeFocused();
});

test('a stock left out goes to "Not in the buy" with its reason, stays in sight, and comes back', async ({page}) => {
  const box = await moveOrSkip(page);
  const [first] = await symbolsOf(box);
  await box.getByRole('button', {name: `Leave ${first} out of this week's buy`}).click();
  await expect(rowsOf(box).locator('th .symbol', {hasText: new RegExp(`^${first}$`)})).toHaveCount(0);
  await expect(box.locator('p.left-by-you')).toContainText(`You left out ${first}.`);
  await box.locator('summary', {hasText: 'Not in the buy'}).click();
  await expect(box.locator('.left-out li', {hasText: first})).toContainText('You left it out.');
  await box.locator('p.left-by-you').getByRole('button', {name: `Put ${first} back into this week's buy`}).click();
  await expect(rowsOf(box).locator('th .symbol', {hasText: new RegExp(`^${first}$`)})).toHaveCount(1);
});

// The owner, 2026-11-29: the Watchlist's AI picks, the portfolio reasons on them. Made-up views, answered here.
test('the move picks from the Watchlist AI\'s "buy some", and a stock it would wait on can be put back', async ({page}) => {
  const box = await moveOrSkip(page);
  const symbols = await symbolsOf(box);
  test.skip(symbols.length < 2, 'too few picks today');
  const [waitOn, ...buy] = symbols;
  const now = new Date();
  const day = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const said = (view: string, short: string) => ({[day]: {view, short, why: `${short}.`, sources: [], asked: `${day}T10:00:00.000Z`}});
  const views = Object.fromEntries([[waitOn, said('WAIT', 'Results next week')], ...buy.map(s => [s, said('BUY SOME', 'Strong orders')])]);
  await page.route('**/claude/views', route => route.fulfill({json: {store: 'watchlist', views, failed: {}}}));
  await page.reload();
  await expect(rowsOf(box).first()).toBeVisible({timeout: 120_000});
  await expect(box.locator('ul.headline li[data-key="from"] .line')).toHaveText(/^Picked from the Watchlist AI's "buy some": \d+ of \d+ DIP BUYs?$/);
  const row = (symbol: string) => rowsOf(box).filter({has: page.locator('th .symbol', {hasText: new RegExp(`^${symbol}$`)})});
  await expect(row(waitOn)).toHaveCount(0);
  await expect(row(buy[0]).locator('td.watch')).toHaveText('Buy some');
  await box.locator('summary', {hasText: 'Not in the buy'}).click();
  const item = box.locator('.left-out li', {hasText: waitOn});
  await expect(item).toContainText('The Watchlist\'s AI says wait: results next week');
  await item.getByRole('button', {name: `Put ${waitOn} back into this week's buy`}).click();
  await expect(row(waitOn).locator('td.watch')).toHaveText(/^Wait\s*·\s*put back$/);
});

test('an amount typed over is checked and kept as typed; "Back to the engine\'s split" undoes it', async ({page}) => {
  const box = await moveOrSkip(page);
  const part = box.locator('section.account').first();
  const cash = dollars(await part.locator('.fact').nth(0).locator('.value').innerText());
  const input = part.locator('td.amount input').first();
  const before = await input.inputValue();
  await input.fill(String(Math.round(cash + 1_000)));
  await input.press('Tab');
  await expect(box.locator('p.own')).toContainText('Figures of your amounts');
  await expect(box.locator('ul.headline li.answer .line')).toContainText('(your amounts)');
  await expect(box.locator('p.flag').first()).toHaveText(/^Practice: \$[\d,]+ is \$[\d,]+ more than its \$[\d,]+ of cash to use\.$/);
  await expect(input).toHaveValue(String(Math.round(cash + 1_000)));
  await box.getByRole('button', {name: 'Back to the engine\'s split'}).click();
  await expect(box.locator('p.own')).toHaveCount(0);
  await expect(box.locator('p.flag')).toHaveCount(0);
  await expect(input).toHaveValue(before);
});

test('the keyboard keeps its place: Tab after an amount, a ×, and "Put back"', async ({page}) => {
  const box = await moveOrSkip(page);
  const symbols = await symbolsOf(box);
  test.skip(symbols.length < 3, 'too few picks today');
  const first = box.locator('td.amount input').first();
  await first.click();
  await first.fill('700');
  await page.keyboard.press('Tab');
  await expect(box.locator('p.own')).toContainText('Figures of your amounts');
  await expect(rowsOf(box).first().locator('td.shares span')).toBeFocused();
  await box.getByRole('button', {name: 'Back to the engine\'s split'}).click();

  const [, second, third] = await symbolsOf(box);
  await box.getByRole('button', {name: `Leave ${second} out of this week's buy`}).focus();
  await page.keyboard.press('Enter');
  await expect(box.getByRole('button', {name: `Leave ${third} out of this week's buy`})).toBeFocused();
  await box.locator('p.left-by-you').getByRole('button', {name: `Put ${second} back into this week's buy`}).click();
  await expect(box.getByRole('button', {name: `Leave ${second} out of this week's buy`})).toBeFocused();
});

test('a smaller loss budget buys less, and one it cannot take is changed with a reason', async ({page}) => {
  const box = await moveOrSkip(page);
  const part = box.locator('section.account').first();
  const bought = async () => dollars(await part.locator('.fact').nth(1).locator('.value').innerText());
  const before = await bought();
  const budget = part.locator('.budget input');
  await budget.fill('0.5');
  await budget.press('Tab');
  await expect.poll(bought).toBeLessThan(before);
  await budget.fill('0');
  await budget.press('Tab');
  await expect(part.locator('p.budget-note')).toHaveText('A loss budget is a share above 0%: it stays at 0.5%.');
  await expect(budget).toHaveValue('0.5');
  await budget.fill('60');
  await budget.press('Tab');
  await expect(part.locator('p.budget-note')).toHaveText('At most 50% of the portfolio: it is 50%.');
  await expect(budget).toHaveValue('50');
});

test('the keyboard reaches the headings and orders the rows', async ({page}) => {
  const box = await moveOrSkip(page);
  const heading = box.getByRole('button', {name: /^Bad case/});
  await heading.focus();
  await page.keyboard.press('Enter');
  await expect(box.locator('table.lines th[aria-sort]')).toHaveCount(await box.locator('table.lines').count());
  await expect(heading).toBeFocused();
});

// The page is read in a window that fills a desktop monitor first; the box never makes it scroll sideways, with a
// real scroll bar (W - 15) or without, with every part of it opened.
for (const width of [2560, 1920, 1440, 1366, 1280, 1100, 1024, 768, 390].flatMap(w => [w, w - 15])) {
  test(`the box adds no sideways scroll at ${width}px`, async ({page}) => {
    await page.setViewportSize({width, height: 1000});
    await openPortfolio(page);
    const box = page.locator('app-buy-move');
    await box.locator('details').evaluateAll(ds => ds.forEach(d => (d as HTMLDetailsElement).open = true));
    for (const toggle of await box.locator('button.angles-toggle').all()) {
      await toggle.click();
    }
    const edge = await box.evaluate(b => ({right: b.getBoundingClientRect().right, wider: b.scrollWidth - b.clientWidth}));
    expect(edge.right).toBeLessThanOrEqual(width);
    expect(edge.wider, 'something inside the box is wider than it').toBeLessThanOrEqual(0);
    if (width >= 1280) {
      const scrolls = await box.locator('.table-scroll').evaluateAll(els => els
        .filter(e => e.scrollWidth > e.clientWidth + 1)
        .map(e => `${e.querySelector('table')?.className}: ${e.scrollWidth} in ${e.clientWidth}`));
      expect(scrolls, 'a table of the box scrolls sideways').toEqual([]);
    }
    const overflow = await page.evaluate(() => {
      document.querySelector<HTMLElement>('header')!.style.display = 'none';
      return document.documentElement.scrollWidth - document.documentElement.clientWidth;
    });
    expect(overflow).toBeLessThanOrEqual(0);
  });
}

/** Two made-up portfolios, each with cash: the one shown counts the other, which buys whole shares only. */
const TWO: Book = {
  v: 2, active: 'e2e-1',
  portfolios: [
    {id: 'e2e-1', name: 'Practice', cash: 9_000, countWith: ['e2e-2'], positions: {SPY: {symbol: 'SPY', shares: 60, price: 500, day: '2026-01-03'}}},
    {id: 'e2e-2', name: 'Savings', cash: 4_000, positions: {SPY: {symbol: 'SPY', shares: 20, price: 480, day: '2026-01-10'}}},
  ],
};

test.describe('with two portfolios', () => {
  test.use({book: TWO});

  /** The store as the page writes it: the book saved last is the book read next. */
  async function keepWrites(page: Page): Promise<() => any> {
    let kept: any = TWO;
    await page.route('**/store/portfolios', async route => {
      if (route.request().method() === 'GET') {
        await route.fulfill({json: {store: 'watchlist', value: kept, lasting: false}});
      } else {
        const body = route.request().postDataJSON() as { value?: unknown };
        kept = body?.value ?? body;
        await route.fulfill({json: {store: 'watchlist', saved: true, lasting: false}});
      }
    });
    return () => kept;
  }

  test('one move across both: each stock in one portfolio, each within its own cash and loss budget', async ({page}) => {
    const box = await moveOrSkip(page);
    await expect(box.locator('ul.headline li.answer .line')).toHaveText(/^Buy \$[\d,]+ in (Practice and Savings|Practice|Savings) · keep \$[\d,]+ as cash$/);
    await expect(box.locator('section.account .account-name')).toHaveText(['Practice', 'Savings']);
    const symbols = await symbolsOf(box);
    expect(new Set(symbols).size, `bought once each: ${symbols.join(', ')}`).toBe(symbols.length);
    for (const [i, cash] of [[0, 9_000], [1, 4_000]] as const) {
      const part = box.locator('section.account').nth(i);
      expect(dollars(await part.locator('.fact').nth(0).locator('.value').innerText())).toBe(cash);
      if (await part.locator('table.lines').count()) {
        expect(dollars(await part.locator('.fact').nth(1).locator('.value').innerText())).toBeLessThanOrEqual(cash);
        await expect(part.locator('.fact').nth(3).locator('.value')).not.toHaveClass(/loss/);
        // Where both buy, "more" says why a stock is in this portfolio.
        if (symbols.length > 1 && await box.locator('table.lines').count() === 2) {
          await part.locator('td.why button.toggle').first().click();
          await expect(part.locator('td.why').first()).toContainText(/In (Practice|Savings): /);
        }
      } else {
        await expect(part.locator('p.none')).not.toBeEmpty();
      }
    }
  });

  test('"Whole shares only" and the loss budget are kept with each portfolio, and come back on a reload', async ({page}) => {
    const kept = await keepWrites(page);
    const box = await moveOrSkip(page);
    const savings = box.locator('section.account[data-account="e2e-2"]');
    await savings.getByRole('checkbox', {name: 'Whole shares only'}).check();
    await expect.poll(() => JSON.stringify(kept().portfolios[1])).toContain('"wholeShares":true');
    for (const shares of await savings.locator('td.shares span').allInnerTexts()) {
      expect(shares.trim()).toMatch(/^\d+$/);
    }
    const budget = savings.locator('.budget input');
    await budget.fill('4');
    await budget.press('Tab');
    await expect.poll(() => JSON.stringify(kept().portfolios[1])).toContain('"planBudgetPercent":4');
    expect(JSON.stringify(kept().portfolios[0])).not.toContain('wholeShares');
    await page.reload();
    await openPortfolio(page);
    await expect(page.locator('app-buy-move section.account[data-account="e2e-2"]').getByRole('checkbox', {name: 'Whole shares only'})).toBeChecked();
    await expect(page.locator('app-buy-move section.account[data-account="e2e-2"] .budget input')).toHaveValue('4');
    await expect(page.locator('app-buy-move').getByRole('checkbox', {name: 'Savings'})).toBeChecked();
  });

  test('"Add these" records the purchases in the portfolio they were bought in', async ({page}) => {
    const kept = await keepWrites(page);
    const box = await moveOrSkip(page);
    const part = box.locator('section.account', {has: page.locator('table.lines')}).last();
    const id = await part.getAttribute('data-account');
    const symbols = (await part.locator('tbody tr:not(.angles-row) th .symbol').allInnerTexts()).map(s => s.trim());
    await part.getByRole('button', {name: /^Add these to /}).click();
    await part.getByRole('button', {name: 'Record these purchases'}).click();
    await expect.poll(() => Object.keys(kept().portfolios.find((p: any) => p.id === id).positions).sort())
      .toEqual(['SPY', ...symbols].sort());
    const other = kept().portfolios.find((p: any) => p.id !== id);
    expect(Object.keys(other.positions)).toEqual(['SPY']);
  });
});
