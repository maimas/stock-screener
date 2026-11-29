import {buildBuyPlan, BuyPlanInput, evaluateAmounts, PlanCandidate} from './buy-plan';
import {viewOf} from './buy-plan-view';

// What the Buy plan box prints: figures with their names and tags, the picks as rows, and a reason under the pointer
// for every number. Made-up symbols and amounts.
describe('viewOf', () => {
  const candidates: PlanCandidate[] = [
    {symbol: 'AAA', cases: {bad: 23, typical: 4.3, good: 41}, volatility: 30, context: {}},
    {symbol: 'BBB', cases: {bad: 31, typical: -0.1, good: 56}, volatility: 40, context: {}},
    {symbol: 'CCC', cases: {bad: 41, typical: 2.4, good: 85}, volatility: 50, tied: 'A', context: {}},
    {symbol: 'DDD', cases: {bad: 41, typical: 2.4, good: 85}, volatility: 80, tied: 'A', context: {}},
  ];
  const input: BuyPlanInput = {
    portfolioValue: 62_000, cashToUse: 12_000, lossBudget: 3_100, limitPercent: 100, candidates,
    holdings: [{symbol: 'FND', value: 50_000}], correlation: (a, b) => a === 'FND' || b === 'FND' ? 0.5 : 0.3, owned: () => 0,
  };
  const plan = buildBuyPlan(input);

  it('heads the box with how many stocks and how much of the cash', () => {
    const view = viewOf(plan);
    expect(view.headline).toBe(`${plan.picks.length} stocks, $${Math.round(plan.invested).toLocaleString('en-US')} of your $12,000`);
  });

  it('names each figure once, with its tag, and its reason under the pointer', () => {
    const view = viewOf(plan);
    expect(view.figures.map(f => f.label)).toEqual(['Invest', 'Keep as cash', 'Bad case', 'Typical', 'Good case', 'All at their bad case', 'Loss budget', 'Most risk in']);
    expect(view.figures.find(f => f.key === 'bad')!.tag).toBe('Estimate');
    expect(view.figures.find(f => f.key === 'typical')!.tag).toBe('Tested');
    expect(view.figures.find(f => f.key === 'bad')!.tone).toBe('loss');
    view.figures.forEach(f => {
      expect(f.value).not.toBe('');
      expect(f.tip.length).toBeGreaterThan(20);
    });
    expect(view.figures.find(f => f.key === 'group')!.value).toMatch(/^Group A, \d+%$/);
  });

  it('prints a row for each pick with its amount, its share of the risk and its cases in dollars', () => {
    const view = viewOf(plan);
    expect(view.rows.map(r => r.symbol)).toEqual(plan.picks.map(p => p.symbol));
    const first = view.rows[0], pick = plan.picks[0];
    expect(first.amountText).toBe(`$${pick.amount.toLocaleString('en-US')}`);
    expect(first.riskShare).toBe(`${Math.round(pick.riskShare * 100)}%`);
    expect(first.score).toBe(String(Math.round(pick.score.total)));
    expect(first.bad).toMatch(/^−\$/);
    expect(first.why).toBe(pick.why);
    expect(first.amountWhy).toBe(pick.amountWhy);
    expect(first.scoreTip).toContain('Fit');
    // The row's short reason: the part it scored best on, with its first fact. The rest follows behind "more".
    expect(first.brief).toBe('Best on tested 81: swings 30% a year');
    expect(first.more.startsWith(first.brief + '. ')).toBeTrue();
    expect(first.more).toContain(pick.amountWhy);
    expect(view.rows.find(r => r.symbol === 'CCC')?.group ?? 'A').toBe('A');
  });

  it('lists what was left out with its reason, and the other ways to split the same money', () => {
    const view = viewOf(plan);
    expect(view.leftOut.length).toBe(plan.leftOut.length);
    expect(view.alternatives[0]).toEqual(jasmine.objectContaining({name: 'This plan', plan: true}));
    expect(view.alternatives.slice(1).map(a => a.name)).toEqual(plan.alternatives.map(a => a.name));
    view.alternatives.forEach(a => expect(a.rule.length).toBeGreaterThan(10));
  });

  it('works out the owner\'s own amounts beside the plan\'s', () => {
    const amounts = {AAA: 6_000, BBB: 6_000};
    const view = viewOf(plan, {amounts, mix: evaluateAmounts(input, amounts)});
    const mine = view.alternatives.find(a => a.mine)!;
    expect(mine.name).toBe('Your amounts');
    expect(mine.plainBad).toBe('−$3,240');
    expect(view.figures.find(f => f.key === 'bad')!.tip).toContain('your amounts');
  });

  it('sets a typical result below zero as a loss', () => {
    const amounts = {BBB: 5_000};
    const view = viewOf(plan, {amounts, mix: evaluateAmounts(input, amounts)});
    const typical = view.figures.find(f => f.key === 'typical')!;
    expect(typical.value).toBe('−$5');
    expect(typical.tone).toBe('loss');
  });

  it('says why there is no plan', () => {
    const empty = viewOf(buildBuyPlan({...input, candidates: []}));
    expect(empty.empty).toContain('DIP BUY');
    expect(empty.rows).toEqual([]);
  });
});
