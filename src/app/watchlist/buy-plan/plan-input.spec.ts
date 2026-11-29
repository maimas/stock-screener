import type {Stock} from '../../api/microsoft-money.service';
import type {StockCase} from '../case-against';
import type {Recommendation, SizingInput} from '../recommendations';
import {DEFAULT_BUDGET_PERCENT, elsewhereOf, lookThroughOf, planInputFor, PlanSources} from './plan-input';

// From what the Portfolio view already has to what the Buy Plan engine works from. Made-up symbols and amounts.
describe('planInputFor', () => {
  const days = Array.from({length: 90}, (_, i) => new Date(Date.UTC(2026, 0, 1 + i)).toISOString());
  const wave = (k: number) => days.map((_, i) => 100 + 10 * Math.sin(i / k) + i * 0.1);
  const stock = (symbol: string, price: number, extra: Record<string, unknown> = {}, prices?: number[]): Stock => ({
    instrumentId: symbol, quote: {symbol, price}, equity: extra['equity'] ?? {}, forecast: {}, keyRatios: {},
    ...(prices ? {chart: {timeStamps: days, prices}} : {}),
    ...(extra['fund'] ? {fund: extra['fund']} : {}),
  } as unknown as Stock);
  const calm = {group: 'calm' as const, lossPercent: 23, typicalPercent: 4.3, gainPercent: 41};
  const volatile = {group: 'volatile' as const, lossPercent: 47, typicalPercent: 2.4, gainPercent: 85, losingMoney: true as const};

  const stocks = new Map<string, Stock>([
    ['AAA', stock('AAA', 50, {equity: {analysis: {
      estimate: {medianPriceTarget: 65, numberOfPriceTargets: 12, recommendationRate: 1.6, numberOfAnalysts: 20},
      companyMetrics: {debtEquityRatio: 2.5, averageGrossMargin5Year: 60},
      industryMetrics: {averageGrossMargin5Year: 40},
    }}}, wave(3))],
    ['BBB', stock('BBB', 20, {equity: {analysis: {estimate: {medianPriceTarget: 30, numberOfPriceTargets: 2}}}}, wave(3))],
    ['HLD', stock('HLD', 10, {}, wave(7))],
    ['FND', stock('FND', 100, {fund: {holdings: [{entity: {symbol: 'AAA'}, percentage: 8}]}}, wave(11))],
  ]);
  const sizing: SizingInput = {portfolioValue: 40_000, limitPercent: 3, holdings: [
    {symbol: 'FND', value: 25_000}, {symbol: 'HLD', value: 3_000, cases: calm},
  ]};
  const recommendations: Recommendation[] = [{symbol: 'AAA', cases: calm}, {symbol: 'BBB', cases: volatile}];
  const cases = {
    AAA: {volatility: 28, beyondTests: false},
    BBB: {volatility: 70, beyondTests: true},
  } as unknown as Record<string, StockCase>;
  const tied = {groups: [{letter: 'A', index: 0, symbols: ['AAA', 'HLD']}], alone: ['BBB'], unknown: []} as unknown as PlanSources['tied'];
  const sources = (over: Partial<PlanSources> = {}): PlanSources => ({
    sizing, cash: 11_500, keep: 2_000, recommendations, stocks, cases, tied, ...over,
  });

  it('spends the cash above what is kept outside stocks, within a loss budget of 5% of the portfolio by default', () => {
    const input = planInputFor(sources());
    expect(DEFAULT_BUDGET_PERCENT).toBe(5);
    expect(input.portfolioValue).toBe(40_000);
    expect(input.cashToUse).toBe(9_500);
    expect(input.keep).toBe(2_000);
    expect(input.lossBudget).toBe(2_000);
    expect(input.limitPercent).toBe(3);
    expect(planInputFor(sources({budgetPercent: 8})).lossBudget).toBe(3_200);
    expect(planInputFor(sources({cash: 1_000, keep: 2_000})).cashToUse).toBe(0);
    expect(planInputFor(sources({cash: undefined, keep: null})).cashToUse).toBe(0);
  });

  it('hands on what the Watchlist\'s AI said of each candidate, and the stocks the owner put back', () => {
    const watch = {AAA: {word: 'BUY SOME' as const, short: 'Strong orders', day: '2026-11-28'}, HLD: {word: 'WAIT' as const, short: '', day: '2026-11-28'}};
    const input = planInputFor(sources({watch, putBack: ['HLD']}));
    expect(input.candidates.find(c => c.symbol === 'AAA')!.watch).toEqual(watch.AAA);
    expect(input.candidates.find(c => c.symbol === 'HLD')!.watch).toEqual(watch.HLD);
    expect(input.candidates.find(c => c.symbol === 'BBB')!.watch).toBeUndefined();
    expect(input.putBack).toEqual(['HLD']);
    // Without them (the shadow books' "buy-plan" rule), no candidate carries a word.
    expect(planInputFor(sources()).candidates.every(c => !c.watch)).toBeTrue();
  });

  it('offers the stocks marked DIP BUY, held or not, with their tested cases', () => {
    const input = planInputFor(sources());
    expect(input.candidates.map(c => c.symbol)).toEqual(['AAA', 'BBB', 'HLD']);
    const [aaa, bbb, hld] = input.candidates;
    expect(aaa.cases).toEqual({bad: 23, typical: 4.3, good: 41});
    expect(bbb.cases).toEqual({bad: 47, typical: 2.4, good: 85});
    expect(bbb.losingMoney).toBeTrue();
    expect(bbb.beyondTests).toBeTrue();
    expect(bbb.volatility).toBe(70);
    expect(hld.held).toBe(3_000);
    expect(aaa.held).toBeUndefined();
  });

  it('gives each its tied group\'s letter', () => {
    const input = planInputFor(sources());
    expect(input.candidates.map(c => c.tied)).toEqual(['A', undefined, 'A']);
  });

  it('reads analysts\' target and rating only where enough analysts gave one, and the debt and margins', () => {
    const [aaa, bbb] = planInputFor(sources()).candidates;
    expect(aaa.context.targetPercent).toBeCloseTo(30, 6);
    expect(aaa.context.rating).toBe(1.6);
    expect(aaa.context.highDebt).toBeTrue();
    expect(aaa.context.marginsAboveIndustry).toBeTrue();
    expect(bbb.context.targetPercent).toBeUndefined();
    expect(bbb.context.rating).toBeUndefined();
    expect(bbb.context.highDebt).toBeFalse();
  });

  it('counts what funds hold of a stock as owned, and measures how stocks moved together', () => {
    const input = planInputFor(sources());
    expect(input.owned('AAA')).toBeCloseTo(2_000, 6);
    expect(input.owned('HLD')).toBe(3_000);
    expect(input.owned('ZZZ')).toBe(0);
    expect(input.holdings).toEqual([{symbol: 'FND', value: 25_000}, {symbol: 'HLD', value: 3_000}]);
    expect(input.correlation('AAA', 'BBB')).toBeCloseTo(1, 6);
    expect(input.correlation('AAA', 'FND')!).toBeLessThan(0.99);
    expect(input.correlation('AAA', 'ZZZ')).toBeUndefined();
  });

  it('counts what the other portfolios counted hold, as a share of them all', () => {
    const input = planInputFor(sources({elsewhere: {count: 2, value: 60_000, holdings: [{symbol: 'AAA', value: 9_000}, {symbol: 'HLD', value: 1_000}]}}));
    expect(input.owned('AAA')).toBeCloseTo(11_000, 6);
    expect(input.owned('HLD')).toBe(4_000);
    expect(input.ownedBase).toBe(100_000);
    expect(input.ownedWhere).toBe('the 3 portfolios counted');
    // How a stock moved with what is owned takes in the other portfolios' holdings too.
    expect(input.holdings).toEqual([{symbol: 'FND', value: 25_000}, {symbol: 'HLD', value: 4_000}, {symbol: 'AAA', value: 9_000}]);
    // This portfolio's own value, cash and limit are not changed by what is counted elsewhere.
    expect(input.portfolioValue).toBe(40_000);
    expect(input.cashToUse).toBe(9_500);
  });

  it('counts this portfolio alone when no other portfolio counts', () => {
    const input = planInputFor(sources());
    expect(input.ownedBase).toBeUndefined();
    expect(input.ownedWhere).toBeUndefined();
  });

  it('passes on the stocks the owner left out', () => {
    expect(planInputFor(sources({leaveOut: ['BBB']})).leaveOut).toEqual(['BBB']);
  });

  it('opens up the funds held, for "What you really own"', () => {
    const seen = lookThroughOf(sources());
    expect(seen.funds).toEqual([{symbol: 'FND', value: 25_000, seenPercent: 8}]);
    expect(seen.exposures.find(e => e.symbol === 'AAA')!.viaFunds).toEqual([{fund: 'FND', dollars: 2_000}]);
  });

  describe('elsewhereOf', () => {
    const others = [
      {id: 'p2', name: 'Second', value: 30_000, holdings: [{symbol: 'AAA', value: 5_000}, {symbol: 'FND', value: 10_000}]},
      {id: 'p3', name: 'Third', value: 20_000, holdings: [{symbol: 'AAA', value: 1_000}]},
    ];

    it('adds up the other portfolios the owner counts', () => {
      expect(elsewhereOf(others, ['p2', 'p3'])).toEqual({count: 2, value: 50_000, holdings: [
        {symbol: 'AAA', value: 5_000}, {symbol: 'FND', value: 10_000}, {symbol: 'AAA', value: 1_000},
      ]});
    });

    it('counts none that is not ticked, and none that is gone', () => {
      expect(elsewhereOf(others, ['p3', 'gone'])).toEqual({count: 1, value: 20_000, holdings: [{symbol: 'AAA', value: 1_000}]});
      expect(elsewhereOf(others, [])).toBeUndefined();
    });
  });
});
