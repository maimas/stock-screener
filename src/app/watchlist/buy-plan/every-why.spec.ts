import {buildBuyPlan, BuyPlan, BuyPlanInput, evaluateAmounts, PlanCandidate} from './buy-plan';
import {viewOf} from './buy-plan-view';

// The owner, 2026-11-28: "any result needs to explain the why". Every number of a plan, in every state the engine
// can be in, carries its reason: a figure its `why`, a pick why this stock and why this amount, a stock left out why,
// another way to split its rule; and the box prints each of them. Made-up symbols and amounts.

/** Where a plan holds a number without its reason, as paths ("plan.mix.bad"); none when every number has one. */
function missingWhys(plan: BuyPlan): string[] {
  const out: string[] = [];
  const reason = (x: unknown) => typeof x === 'string' && x.trim().length >= 20;
  const walk = (x: unknown, path: string): void => {
    if (Array.isArray(x)) {
      x.forEach((it, i) => walk(it, `${path}[${i}]`));
    } else if (x && typeof x === 'object') {
      const o = x as Record<string, unknown>;
      if (typeof o['value'] === 'number' && !reason(o['why'])) {
        out.push(path);
      }
      Object.entries(o).forEach(([k, v]) => walk(v, `${path}.${k}`));
    }
  };
  walk(plan, 'plan');
  plan.picks.forEach((p, i) => {
    if (!reason(p.why)) out.push(`plan.picks[${i}].why`);
    if (!reason(p.amountWhy)) out.push(`plan.picks[${i}].amountWhy`);
  });
  plan.leftOut.forEach((l, i) => !reason(l.why) && l.why !== 'You left it out.' && out.push(`plan.leftOut[${i}].why`));
  plan.alternatives.forEach((a, i) => !reason(a.rule) && out.push(`plan.alternatives[${i}].rule`));
  if (plan.empty !== undefined && !reason(plan.empty)) out.push('plan.empty');
  return out;
}

describe('every number of the Buy plan has its why', () => {
  const candidates: PlanCandidate[] = [
    {symbol: 'AAA', cases: {bad: 23, typical: 4.3, good: 41}, volatility: 30, context: {targetPercent: 30, rating: 1.8}},
    {symbol: 'BBB', cases: {bad: 31, typical: -0.1, good: 56}, volatility: 40, context: {resultsInDays: 3}},
    {symbol: 'CCC', cases: {bad: 41, typical: 2.4, good: 85}, volatility: 50, tied: 'A', context: {highDebt: true}},
    {symbol: 'DDD', cases: {bad: 41, typical: 2.4, good: 85}, volatility: 80, tied: 'A', context: {}},
    {symbol: 'EEE', cases: {bad: 47, typical: 2.4, good: 85}, volatility: 110, beyondTests: true, losingMoney: true, context: {}},
    {symbol: 'FFF', cases: {bad: 23, typical: 4.3, good: 41}, volatility: 25, held: 3_000, context: {marginsAboveIndustry: true}},
  ];
  const input: BuyPlanInput = {
    portfolioValue: 70_000, cashToUse: 9_000, keep: 1_500, lossBudget: 3_500, limitPercent: 6, candidates,
    holdings: [{symbol: 'FND', value: 50_000}, {symbol: 'FFF', value: 3_000}],
    correlation: (a, b) => a === 'FND' || b === 'FND' ? 0.6 : 0.25, owned: s => s === 'AAA' ? 6_000 : 0,
    market: {symbol: 'SPY', volatility: 18, centrePercent: 4},
  };

  it('finds a number without its reason (the check itself can fail)', () => {
    const plan = buildBuyPlan(input);
    const broken = {...plan, mix: {...plan.mix, bad: {...plan.mix.bad, why: ''}}, picks: [{...plan.picks[0], amountWhy: ''}, ...plan.picks.slice(1)]};
    expect(missingWhys(broken)).toEqual(['plan.mix.bad', 'plan.picks[0].amountWhy']);
  });

  const states: [string, Partial<BuyPlanInput>][] = [
    ['as it comes', {}],
    ['held back by the loss budget', {lossBudget: 400}],
    ['held back by the cash', {lossBudget: 1e9, cashToUse: 2_000}],
    ['held back by the limit for one stock', {limitPercent: 1}],
    ['with stocks left out by the owner', {leaveOut: ['AAA', 'CCC']}],
    ['with other portfolios counted', {ownedBase: 200_000, ownedWhere: 'the 3 portfolios counted'}],
    ['with few positions allowed', {config: {maxPositions: 3, minShare: 0.2}}],
    ['with nothing to pick from', {candidates: []}],
    ['with no cash to use', {cashToUse: 0}],
  ];
  states.forEach(([name, over]) => {
    it(`in the engine, ${name}`, () => {
      expect(missingWhys(buildBuyPlan({...input, ...over}))).toEqual([]);
    });

    it(`in the box, ${name}`, () => {
      const plan = buildBuyPlan({...input, ...over});
      const amounts = Object.fromEntries(plan.picks.map((p, i) => [p.symbol, i === 0 ? p.amount + 500 : p.amount]));
      for (const view of [viewOf(plan), viewOf(plan, {amounts, mix: evaluateAmounts({...input, ...over}, amounts)})]) {
        view.figures.forEach(f => expect(f.tip.length).withContext(f.label).toBeGreaterThanOrEqual(20));
        view.rows.forEach(r => {
          expect(r.amountWhy.length).withContext(r.symbol).toBeGreaterThanOrEqual(20);
          expect(r.scoreTip.length).withContext(r.symbol).toBeGreaterThanOrEqual(20);
          expect(r.more.length).withContext(r.symbol).toBeGreaterThan(r.brief.length);
        });
        view.leftOut.forEach(l => expect(l.why.length).withContext(l.symbol).toBeGreaterThan(10));
        view.alternatives.forEach(a => expect(a.rule.length).withContext(a.name).toBeGreaterThanOrEqual(20));
      }
    });
  });
});
