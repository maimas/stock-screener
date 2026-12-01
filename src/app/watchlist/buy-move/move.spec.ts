import {buildMove, checkMove, MoveAccount, MoveInput, moveWith} from './move';
import {buildBuyPlan, PlanCandidate} from '../buy-plan/buy-plan';

// The buy move: one purchase across the owner's portfolios. Made-up portfolios, symbols, prices and amounts.
describe('buildMove', () => {
  const calm = {bad: 23, typical: 4.3, good: 41};
  const middle = {bad: 31, typical: -0.1, good: 56};
  const volatile = {bad: 41, typical: 2.4, good: 85};
  const candidates: PlanCandidate[] = [
    {symbol: 'AAA', cases: calm, volatility: 30, context: {}},
    {symbol: 'BBB', cases: middle, volatility: 40, context: {}},
    {symbol: 'CCC', cases: volatile, volatility: 50, tied: 'A', context: {}},
    {symbol: 'DDD', cases: volatile, volatility: 80, tied: 'A', context: {}},
  ];
  const correlation = (a: string, b: string): number | undefined => {
    if (a === 'FND' || b === 'FND') {
      return 0.5;
    }
    const inA = (s: string) => ['CCC', 'DDD'].includes(s);
    return inA(a) && inA(b) ? 0.7 : 0.3;
  };
  const prices = {AAA: 50, BBB: 120, CCC: 735, DDD: 20};
  const one: MoveAccount = {id: 'p1', name: 'First', value: 60_000, cashToUse: 14_000, budgetPercent: 5, limitPercent: 100, held: {}};
  const two: MoveAccount = {id: 'p2', name: 'Second', value: 30_000, cashToUse: 9_000, budgetPercent: 5, limitPercent: 100, held: {}};
  const input = (over: Partial<MoveInput> = {}): MoveInput => ({
    accounts: [one, two], candidates, holdings: [{symbol: 'FND', value: 60_000}], correlation, owned: () => 0, prices,
    ...over,
  });
  const linesOf = (move: ReturnType<typeof buildMove>) => move.accounts.flatMap(a => a.lines.map(l => ({account: a.id, ...l})));

  it('with one portfolio, buys what the Buy plan buys for it', () => {
    const move = buildMove(input({accounts: [one]}));
    const plan = buildBuyPlan({
      portfolioValue: one.value, cashToUse: one.cashToUse, lossBudget: one.value * 0.05, limitPercent: 100,
      candidates, holdings: [{symbol: 'FND', value: 60_000}], correlation, owned: () => 0,
    });
    expect(move.accounts[0].lines.map(l => [l.symbol, l.amount])).toEqual(plan.picks.map(p => [p.symbol, p.amount]));
    expect(move.accounts[0].lines.every(l => l.placeWhy === '')).toBe(true);
    expect(move.nothing).toBeUndefined();
  });

  it('buys each stock in one portfolio only, while each has room', () => {
    const move = buildMove(input());
    const symbols = linesOf(move).map(l => l.symbol);
    expect(symbols.length).toBeGreaterThan(1);
    expect(new Set(symbols).size).toBe(symbols.length);
    expect(move.accounts.every(a => a.lines.length > 0)).toBe(true);
    linesOf(move).forEach(l => expect(l.placeWhy).toMatch(/^In (First|Second): its cash and loss budget have room for \d of the \d picks/));
    expect(checkMove(input(), linesOf(move).map(l => ({account: l.account, symbol: l.symbol, amount: l.amount})))).toEqual([]);
  });

  it('shares the picks out by room: the portfolio with more cash and loss budget buys more of them', () => {
    const move = buildMove(input());
    expect(move.accounts[0].lines.length).toBeGreaterThan(move.accounts[1].lines.length);
    // The best pick goes where there is the most room.
    expect(move.accounts[0].lines[0].symbol).toBe(move.plan.picks[0].symbol);
  });

  it('never buys a stock in two portfolios: one left without a pick keeps its cash and says why', () => {
    const move = buildMove(input({config: {maxPositions: 1, minPositions: 1}}));
    expect(linesOf(move).map(l => [l.account, l.symbol])).toEqual([['p1', 'AAA']]);
    expect(move.accounts[1].none).toBe('The picks went to First, which had more room; buying one of them in Second too would put more on one stock.');
    expect(move.accounts[1].kept).toBe(two.cashToUse);
  });

  it('adds to a stock in the portfolio that holds it, while it has room, so it stays in one portfolio', () => {
    const holding = {...two, held: {AAA: 1_000}};
    const move = buildMove(input({accounts: [one, holding], holdings: [{symbol: 'FND', value: 60_000}, {symbol: 'AAA', value: 1_000}]}));
    const aaa = linesOf(move).filter(l => l.symbol === 'AAA');
    expect(aaa.map(l => l.account)).toEqual(['p2']);
    expect(aaa[0].placeWhy).toBe('In Second: it already holds AAA, so AAA stays in one portfolio.');
  });

  it('says why a stock held in a portfolio with no room is bought in another', () => {
    const holding = {...two, cashToUse: 0, held: {AAA: 1_000}};
    const move = buildMove(input({accounts: [one, holding], holdings: [{symbol: 'FND', value: 60_000}, {symbol: 'AAA', value: 1_000}]}));
    const aaa = linesOf(move).filter(l => l.symbol === 'AAA');
    expect(aaa.map(l => l.account)).toEqual(['p1']);
    expect(aaa[0].placeWhy).toBe('In First: Second holds AAA too, but has no cash to use for more.');
  });

  it('passes over a portfolio that already holds as much of a stock as its limit allows', () => {
    const full: MoveAccount = {...one, limitPercent: 1, held: {AAA: 5_000}};
    const move = buildMove(input({accounts: [full, two], config: {maxPositions: 1, minPositions: 1}}));
    expect(linesOf(move).map(l => [l.account, l.symbol])).toEqual([['p2', 'AAA']]);
  });

  it('keeps every portfolio within its own cash, limit and loss budget', () => {
    const tight: MoveAccount = {...two, limitPercent: 3, held: {AAA: 1_000}};
    const move = buildMove(input({accounts: [one, tight]}));
    expect(checkMove(input({accounts: [one, tight]}), linesOf(move).map(l => ({account: l.account, symbol: l.symbol, amount: l.amount})))
      .filter(f => f.rule !== 'twice')).toEqual([]);
    move.accounts.forEach(a => {
      expect(a.invested).toBeLessThanOrEqual(a.cashToUse + 0.01);
      expect(-a.bad).toBeLessThanOrEqual(a.budget + 1);
      expect(a.invested + a.kept).toBeCloseTo(a.cashToUse, 1);
    });
  });

  it('gives a portfolio with no cash nothing, and says why', () => {
    const move = buildMove(input({accounts: [one, {...two, cashToUse: 0}]}));
    expect(move.accounts[1].lines).toEqual([]);
    expect(move.accounts[1].none).toBe('No cash to use.');
    expect(move.accounts[1].kept).toBe(0);
  });

  it('holds a portfolio down to its own loss budget, keeping the rest as cash, and says so', () => {
    const careful: MoveAccount = {...two, budgetPercent: 0.5};
    const move = buildMove(input({accounts: [one, careful]}));
    const second = move.accounts[1];
    expect(-second.bad).toBeLessThanOrEqual(second.budget + 1);
    expect(second.kept).toBeGreaterThan(0);
  });

  describe('whole shares only', () => {
    const whole = (a: MoveAccount): MoveAccount => ({...a, wholeShares: true});

    it('rounds each amount down to whole shares and keeps the rest as cash', () => {
      const move = buildMove(input({accounts: [whole(one)]}));
      move.accounts[0].lines.forEach(l => {
        expect(Number.isInteger(l.shares)).toBe(true);
        expect(l.shares).toBeGreaterThanOrEqual(1);
        expect(l.amount).toBeCloseTo(l.shares * prices[l.symbol as keyof typeof prices], 2);
      });
    });

    it('does not buy a stock under one share there, and says so', () => {
      // A small portfolio: CCC at $735 a share gets less than one share.
      const smallWhole: MoveAccount = {id: 'p3', name: 'Small', value: 4_000, cashToUse: 2_000, budgetPercent: 5, limitPercent: 100, held: {}, wholeShares: true};
      const move = buildMove(input({accounts: [smallWhole]}));
      const account = move.accounts[0];
      expect(account.lines.map(l => l.symbol)).not.toContain('CCC');
      expect(account.notBought.map(n => n.symbol)).toContain('CCC');
      expect(account.notBought.find(n => n.symbol === 'CCC')!.why).toContain('less than one share ($735)');
    });

    it('marks an amount under one share where parts of a share can be bought', () => {
      const smallParts: MoveAccount = {id: 'p3', name: 'Small', value: 4_000, cashToUse: 2_000, budgetPercent: 5, limitPercent: 100, held: {}};
      const move = buildMove(input({accounts: [smallParts]}));
      const ccc = move.accounts[0].lines.find(l => l.symbol === 'CCC')!;
      expect(ccc.partShare).toBe(true);
      expect(ccc.shares).toBeLessThan(1);
    });
  });

  describe('buy nothing', () => {
    it('says why when the Watchlist\'s AI says buy some of none', () => {
      const watched = candidates.map(c => ({...c, watch: {word: 'WAIT' as const, short: 'too early', day: '2026-11-27'}}));
      const move = buildMove(input({candidates: watched}));
      expect(move.nothing).toContain('The Watchlist\'s AI says buy some of none');
      expect(move.invested).toBe(0);
      expect(move.accounts.every(a => a.lines.length === 0)).toBe(true);
      expect(move.kept).toBe(one.cashToUse + two.cashToUse);
    });

    it('says why when no portfolio has cash to use', () => {
      const move = buildMove(input({accounts: [{...one, cashToUse: 0}, {...two, cashToUse: 0, keep: 500}]}));
      expect(move.nothing).toContain('No cash to use in any portfolio counted');
      expect(move.invested).toBe(0);
    });

    it('says why when every pick is under one share in a portfolio that buys whole shares', () => {
      const tiny: MoveAccount = {id: 'p3', name: 'Tiny', value: 300, cashToUse: 200, budgetPercent: 50, limitPercent: 100, held: {}, wholeShares: true};
      const pricey = {AAA: 900, BBB: 900, CCC: 900, DDD: 900};
      const move = buildMove(input({accounts: [tiny], prices: pricey}));
      expect(move.invested).toBe(0);
      expect(move.nothing).toContain('less than one share');
    });
  });

  // A review, 2026-11-29: once a purchase was recorded, the box proposed the same buy again, with a fresh loss budget.
  describe('bought this week', () => {
    it('holds what a portfolio bought this week and what it buys now to its loss budget together, and lists what it bought', () => {
      const bought = {...two, bought: [{symbol: 'EEE', amount: 1_000, badPercent: 41}, {symbol: 'FFF', amount: 500, badPercent: 23}]};
      const move = buildMove(input({accounts: [one, bought]}));
      const second = move.accounts[1];
      expect(second.budget).withContext('5% of $30,000: the week\'s whole budget').toBeCloseTo(1_500, 6);
      expect(second.bought).toEqual([{symbol: 'EEE', amount: 1_000, badPercent: 41}, {symbol: 'FFF', amount: 500, badPercent: 23}]);
      expect(second.boughtBad).toBeCloseTo(-525, 6);
      expect(-second.bad).withContext('a bad half-year of what was bought and what is bought now, together').toBeLessThanOrEqual(second.budget + 1);
      expect(-second.bad).withContext('what was bought is in it').toBeGreaterThan(400);
      expect(move.accounts[0].bought).toEqual([]);
    });

    // An audit, 2026-12-01: each purchase was taken off the budget at its own bad case, far more than the same stock
    // took while it was planned in the mix. Bought row by row (the only way at a broker), the plan shrank: of four
    // picks of $1,237 the page had three of $952 left after the first, then two of $665.
    it('keeps the rest of the plan when one of its picks is bought: the week is one mix', () => {
      const tested = {bad: 31, typical: 3, good: 56};
      const picks = ['AAA', 'BBB', 'CCC', 'DDD'].map(symbol => ({symbol, cases: tested, context: {}}));
      const account: MoveAccount = {id: 'p1', name: 'First', value: 20_000, cashToUse: 10_000, budgetPercent: 5, limitPercent: 50, held: {}};
      const week: MoveInput = {accounts: [account], candidates: picks, holdings: [], correlation: () => 0.2, owned: () => 0,
        prices: {AAA: 10, BBB: 10, CCC: 10, DDD: 10}};
      const plan = buildMove(week);
      const planned = Object.fromEntries(plan.accounts[0].lines.map(l => [l.symbol, l.amount]));
      expect(Object.keys(planned).sort()).toEqual(['AAA', 'BBB', 'CCC', 'DDD']);
      expect(plan.accounts[0].kept).withContext('the budget, not the cash, sets the size').toBeGreaterThan(1_000);
      let now = week;
      for (const symbol of ['AAA', 'BBB', 'CCC']) {
        // The stock is bought at the amount its row shows: it leaves the candidates and is one of the week's buys.
        const before = now.accounts[0];
        now = {...now, candidates: now.candidates.filter(c => c.symbol !== symbol), accounts: [{
          ...before, cashToUse: before.cashToUse - planned[symbol],
          bought: [...(before.bought ?? []), {symbol, amount: planned[symbol], badPercent: tested.bad, cases: tested}],
        }]};
        const after = buildMove(now).accounts[0];
        expect(after.lines.length).withContext(`after ${symbol}`).toBe(now.candidates.length);
        after.lines.forEach(l => expect(Math.abs(l.amount - planned[l.symbol])).withContext(`${l.symbol} after ${symbol}`).toBeLessThan(planned[l.symbol] * 0.02));
        expect(-after.bad).withContext(`after ${symbol}`).toBeLessThanOrEqual(1_000 + 1);
        expect(after.budget).toBe(1_000);
      }
    });

    it('buys nothing more in a portfolio whose loss budget this week\'s buys have taken, and says so', () => {
      const spent = {...two, bought: [{symbol: 'EEE', amount: 4_000, badPercent: 41}]};
      const move = buildMove(input({accounts: [one, spent]}));
      expect(move.accounts[1].budget).withContext('the week\'s whole budget; the $1,640 bought is over it').toBe(1_500);
      expect(move.accounts[1].lines).toEqual([]);
      expect(move.accounts[1].none).toBe('Nothing more this week: its loss budget is used.');
      expect(move.accounts[0].lines.length).toBeGreaterThan(0);
    });
  });

  // A review, 2026-11-29: "Other ways to split" gave the plan's bad case for all the portfolios together, not the
  // headline's. The other ways split the move's own money over the move's own stocks.
  it('splits the move\'s own money over its own stocks for the other ways to split', () => {
    const move = buildMove(input());
    const bought = linesOf(move).map(l => l.symbol).sort();
    expect(move.alternatives.length).toBeGreaterThan(0);
    move.alternatives.filter(a => a.name !== 'The market fund').forEach(a => {
      expect(Object.keys(a.amounts).sort()).withContext(a.name).toEqual(bought);
      expect(Object.values(a.amounts).reduce((x, y) => x + y, 0)).withContext(a.name).toBeCloseTo(move.invested, -1);
    });
  });

  it('counts what every portfolio holds when it scores a stock', () => {
    const owned = (s: string) => s === 'AAA' ? 20_000 : 0;
    const move = buildMove(input({owned}));
    const scoreOfAAA = [...move.plan.picks, ...move.plan.leftOut].find(x => x.symbol === 'AAA')!.score!;
    expect(scoreOfAAA.notes.fit.join(' ')).toContain('of the 2 portfolios counted already in it');
  });
});

describe('moveWith', () => {
  const cases = {bad: 30, typical: 3, good: 60};
  const candidates: PlanCandidate[] = [{symbol: 'AAA', cases, context: {}}, {symbol: 'BBB', cases, context: {}}];
  const first: MoveAccount = {id: 'p1', name: 'First', value: 10_000, cashToUse: 2_000, budgetPercent: 5, limitPercent: 50, held: {}, wholeShares: true};
  const second: MoveAccount = {id: 'p2', name: 'Second', value: 5_000, cashToUse: 1_000, budgetPercent: 5, limitPercent: 50, held: {}};
  const input: MoveInput = {accounts: [first, second], candidates, holdings: [], correlation: () => 0.3, owned: () => 0, prices: {AAA: 40, BBB: 300}};

  it('shows the amounts given, in the portfolio given, with shares and cash kept, and keeps the engine\'s reasons', () => {
    const base = buildMove(input);
    const other = moveWith(input, base, [{account: 'p1', symbol: 'BBB', amount: 900}, {account: 'p2', symbol: 'AAA', amount: 250}]);
    expect(other.accounts.map(a => a.lines.map(l => [l.symbol, l.amount, l.shares]))).toEqual([[['BBB', 900, 3]], [['AAA', 250, 6.25]]]);
    expect(other.accounts[0].kept).toBe(1_100);
    expect(other.invested).toBe(1_150);
    expect(other.accounts[0].lines[0].bad).toBeCloseTo(-270, 6);
    expect(other.nothing).toBeUndefined();
  });

  // An audit, 2026-12-01: beside a typed $3,000 the row still said "$1,237: sized so that it carries the same share
  // of the risk as every pick".
  it('keeps the engine\'s reason only beside the engine\'s own amount', () => {
    const base = buildMove(input);
    const at = base.accounts.findIndex(a => a.lines.length > 0);
    const id = base.accounts[at].id, line = base.accounts[at].lines[0];
    const same = moveWith(input, base, [{account: id, symbol: line.symbol, amount: line.amount}]);
    expect(same.accounts[at].lines[0].amountWhy).toBe(line.amountWhy);
    const other = moveWith(input, base, [{account: id, symbol: line.symbol, amount: line.amount + 500}]);
    expect(other.accounts[at].lines[0].amountWhy).toMatch(/^Not the engine's amount: its split buys \$[\d,]+ here\.$/);
  });

  it('keeps an amount that breaks a rule as it is: the flags say so, the amounts are not fixed', () => {
    const base = buildMove(input);
    const over = moveWith(input, base, [{account: 'p2', symbol: 'AAA', amount: 5_000}]);
    expect(over.accounts[1].lines[0].amount).toBe(5_000);
    expect(over.accounts[1].kept).toBe(0);
  });

  it('says "buy nothing" for amounts that buy nothing', () => {
    expect(moveWith(input, buildMove(input), []).nothing).toBe('These amounts buy nothing.');
  });
});

describe('checkMove', () => {
  const cases = {bad: 30, typical: 3, good: 60};
  const candidates: PlanCandidate[] = [{symbol: 'AAA', cases, context: {}}, {symbol: 'BBB', cases, context: {}}];
  const account: MoveAccount = {id: 'p1', name: 'First', value: 10_000, cashToUse: 2_000, budgetPercent: 5, limitPercent: 10,
    held: {BBB: 2_000}, wholeShares: true};
  const input: MoveInput = {
    accounts: [account, {...account, id: 'p2', name: 'Second', wholeShares: false}], candidates, holdings: [],
    correlation: () => 0.3, owned: () => 0, prices: {AAA: 500, BBB: 20},
  };

  it('flags cash, limit, loss budget, one share, a stock not marked and a stock bought twice, and changes nothing', () => {
    const amounts = [
      {account: 'p1', symbol: 'AAA', amount: 400},
      {account: 'p1', symbol: 'BBB', amount: 2_500},
      {account: 'p1', symbol: 'ZZZ', amount: 100},
      {account: 'p2', symbol: 'AAA', amount: 300},
    ];
    const copy = JSON.parse(JSON.stringify(amounts));
    const flags = checkMove(input, amounts);
    expect(amounts).toEqual(copy);
    const rules = flags.map(f => `${f.account}:${f.symbol ?? ''}:${f.rule}`).sort();
    expect(rules).toEqual([':AAA:twice', 'p1::budget', 'p1::cash', 'p1:AAA:share', 'p1:BBB:limit', 'p1:ZZZ:unknown']);
    expect(flags.find(f => f.rule === 'cash')!.text).toBe('First: $3,000 is $1,000 more than its $2,000 of cash to use.');
    expect(flags.find(f => f.rule === 'limit')!.text).toContain('with the $2,000 it holds');
    expect(flags.find(f => f.rule === 'share')!.text).toContain('less than one share ($500)');
  });

  it('finds nothing to flag in amounts within every rule', () => {
    expect(checkMove(input, [{account: 'p2', symbol: 'AAA', amount: 1_000}])).toEqual([]);
  });
});
