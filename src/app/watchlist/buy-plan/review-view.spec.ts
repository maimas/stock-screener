import {buildBuyPlan, BuyPlanInput, PlanCandidate} from './buy-plan';
import {aiAmountsOf, PlanReview} from './review-view';

// The AI's reviews of the Buy plan, kept from before "This week's buy" replaced that box: the shadow books still apply
// them to each week's plan as the rule "ai" (tools/shadow/record-week.js). Made-up symbols and amounts.
describe('the AI review of the Buy plan', () => {
  const candidates: PlanCandidate[] = [
    {symbol: 'AAA', cases: {bad: 23, typical: 4.3, good: 41}, volatility: 30, context: {}},
    {symbol: 'BBB', cases: {bad: 31, typical: -0.1, good: 56}, volatility: 40, context: {}},
    {symbol: 'CCC', cases: {bad: 41, typical: 2.4, good: 85}, volatility: 50, tied: 'A', context: {}},
    {symbol: 'DDD', cases: {bad: 41, typical: 2.4, good: 85}, volatility: 80, tied: 'A', context: {}},
  ];
  const input: BuyPlanInput = {
    portfolioValue: 62_000, cashToUse: 14_500, lossBudget: 3_100, limitPercent: 10, candidates,
    holdings: [{symbol: 'FND', value: 50_000}], correlation: (a, b) => a === 'FND' || b === 'FND' ? 0.5 : 0.3, owned: () => 0,
    leaveOut: ['DDD'],
  };
  const plan = buildBuyPlan(input);
  const amountOf = (symbol: string) => plan.picks.find(p => p.symbol === symbol)!.amount;
  const review = (over: Partial<PlanReview> = {}): PlanReview => ({
    asked: '2026-11-28T18:00:00.000Z', plan: 'AAA:1|BBB:1|CCC:1', verdict: 'ADJUST', summary: 'Less in the swingy one.',
    picks: [
      {symbol: 'AAA', action: 'MORE', changePercent: 20, why: 'The calmest of them.'},
      {symbol: 'CCC', action: 'DROP', changePercent: 0, why: 'Results next week.'},
    ],
    add: [], watch: ['Results of CCC'], sources: [], ...over,
  });

  it('applies the AI\'s changes to the plan\'s amounts; a pick it did not answer stays as it was', () => {
    const amounts = aiAmountsOf(plan, review());
    expect(amounts['AAA']).toBe(Math.round(amountOf('AAA') * 1.2));
    expect(amounts['CCC']).toBe(0);
    expect(amounts['BBB']).toBe(amountOf('BBB'));
    expect(aiAmountsOf(plan, review({picks: [{symbol: 'BBB', action: 'LESS', changePercent: -25, why: 'x'}]}))['BBB']).toBe(Math.round(amountOf('BBB') * 0.75));
  });
});
