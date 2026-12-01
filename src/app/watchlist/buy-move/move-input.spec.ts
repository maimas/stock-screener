import {moveInputFor, MovePortfolio, MoveSources} from './move-input';
import {buildMove} from './move';
import {EVIDENCE} from '../evidence';
import {NO_GROUPS} from '../tied-groups';
import type {TestedCases} from '../sizing';

// From the portfolios counted (their plans, as the page works them out) to what the move is worked out from.
// Made-up portfolios, symbols and amounts.
describe('moveInputFor', () => {
  const calm: TestedCases = {group: 'calm', lossPercent: 23, typicalPercent: 4.3, gainPercent: 41};
  const volatile: TestedCases = {group: 'volatile', lossPercent: 41, typicalPercent: 2.4, gainPercent: 85};
  const first: MovePortfolio = {
    id: 'p1', name: 'First', cash: 6_000, budgetPercent: 4,
    sizing: {portfolioValue: 20_000, limitPercent: 10, holdings: [{symbol: 'HLD', value: 9_000}, {symbol: 'BBB', value: 5_000, cases: volatile}]},
    recommendations: [{symbol: 'AAA', cases: calm}, {symbol: 'CCC', cases: volatile}],
  };
  const second: MovePortfolio = {
    id: 'p2', name: 'Second', cash: 3_000, keep: 1_000,
    sizing: {portfolioValue: 8_000, limitPercent: 20, holdings: [{symbol: 'AAA', value: 5_000, cases: calm}]},
    recommendations: [{symbol: 'BBB', cases: volatile}, {symbol: 'CCC', cases: volatile}],
  };
  const sources = (over: Partial<MoveSources> = {}): MoveSources => ({
    portfolios: [first, second], stocks: new Map(), cases: {}, tied: NO_GROUPS, ...over,
  });

  // Parts of a share in every portfolio: "Whole shares only" is gone from the page (the owner, 2026-11-29).
  it('gives each portfolio its own cash to use, loss budget, limit and what it holds; parts of a share in each', () => {
    const input = moveInputFor(sources());
    expect(input.accounts.map(a => [a.id, a.name, a.value, a.cashToUse, a.budgetPercent, a.limitPercent, !!a.wholeShares])).toEqual([
      ['p1', 'First', 20_000, 6_000, 4, 10, false],
      ['p2', 'Second', 8_000, 2_000, 5, 20, false],
    ]);
    expect(input.accounts[1].keep).toBe(1_000);
    expect(input.accounts[0].held).toEqual({HLD: 9_000, BBB: 5_000});
    expect(input.accounts[1].held).toEqual({AAA: 5_000});
  });

  it('offers every stock marked DIP BUY once, held or not, and counts what every portfolio holds', () => {
    const input = moveInputFor(sources());
    expect(input.candidates.map(c => c.symbol).sort()).toEqual(['AAA', 'BBB', 'CCC']);
    expect(input.holdings.map(h => [h.symbol, h.value]).sort()).toEqual([['AAA', 5_000], ['BBB', 5_000], ['HLD', 9_000]]);
    expect(input.owned('AAA')).toBe(5_000);
    expect(input.owned('CCC')).toBe(0);
  });

  // A review, 2026-11-29: the box proposed again what was just recorded.
  it('passes on what each portfolio bought this week, with its tested bad case, and offers none of it again', () => {
    const bought: MovePortfolio = {...second, boughtThisWeek: [{symbol: 'AAA', dollars: 400}, {symbol: 'ZZZ', dollars: 100}]};
    const input = moveInputFor(sources({portfolios: [first, bought]}));
    // ZZZ is no longer marked DIP BUY and the page has no quote of it: it was one when it was bought, so it still
    // takes a bad case from the week's loss budget, the worst of the tested ones for want of its own. (It took none,
    // and the page said "At their tested bad case +$0".)
    const worst = Math.max(...Object.values(EVIDENCE.cases).map(tested => tested.bad));
    expect(input.accounts[1].bought).toEqual([
      jasmine.objectContaining({symbol: 'AAA', amount: 400, badPercent: 23}), jasmine.objectContaining({symbol: 'ZZZ', amount: 100, badPercent: worst}),
    ]);
    // Each with the tested cases it is counted with in the week's mix: its own, and the worst tested ones for want of them.
    expect(input.accounts[1].bought!.map(b => b.cases!.bad)).toEqual([23, worst]);
    expect(input.accounts[0].bought).toBeUndefined();
    // The portfolio a broker keeps is sized in whole shares: its orders are whole shares.
    expect(moveInputFor(sources({portfolios: [first, {...second, wholeShares: true}]})).accounts.map(a => !!a.wholeShares)).toEqual([false, true]);
    expect(input.candidates.map(c => c.symbol)).not.toContain('AAA');
    expect(input.candidates.map(c => c.symbol).sort()).toEqual(['BBB', 'CCC']);
  });

  it('leaves out a portfolio worth nothing, and passes on the owner\'s left out and put back', () => {
    const empty: MovePortfolio = {id: 'p3', name: 'Empty', recommendations: []};
    const input = moveInputFor(sources({portfolios: [first, second, empty], leaveOut: ['CCC'], putBack: ['BBB']}));
    expect(input.accounts.map(a => a.id)).toEqual(['p1', 'p2']);
    expect(input.leaveOut).toEqual(['CCC']);
    expect(input.putBack).toEqual(['BBB']);
  });

  it('gives the move today\'s prices for shares', () => {
    const stock = (symbol: string, price: number) => [symbol, {quote: {symbol, price}}] as [string, any];
    const input = moveInputFor(sources({stocks: new Map([stock('AAA', 50), stock('CCC', 735)])}));
    expect(input.prices).toEqual({AAA: 50, CCC: 735});
    expect(buildMove(input).accounts.length).toBe(2);
  });
});
