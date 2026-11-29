import {buildBuyPlan, BuyPlanInput, PlanCandidate} from './buy-plan';
import {aiAmountsOf, aiLineOf, fingerprintOf, PlanReview, reviewRequestOf, reviewViewOf} from './review-view';

// The AI's review of the Buy plan, on the page's side: what the page asks it (the plan's picks and amounts, never an
// account's name), and how its proposals are shown: worked out by the engine, tagged AI, with a flag when they spend
// more than the cash or break the loss budget. Made-up symbols and amounts.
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

  it('fingerprints the plan as the server does: whole dollars, in plain character order', () => {
    expect(fingerprintOf(plan)).toBe([...plan.picks].map(p => p.symbol).sort().map(s => `${s}:${Math.round(amountOf(s))}`).join('|'));
    const odd = {...plan, picks: [{...plan.picks[0], symbol: 'AB.C', amount: 10.6}, {...plan.picks[0], symbol: 'AB', amount: 5}, {...plan.picks[0], symbol: 'A1', amount: 1}]};
    expect(fingerprintOf(odd)).toBe('A1:1|AB:5|AB.C:11');
  });

  it('asks with the portfolio\'s id, the plan\'s figures and the reason each stock was left out', () => {
    const body = reviewRequestOf('e2e-1', plan, input, new Map([['AAA', 'Aaa Corp']]))!;
    expect(body['portfolio']).toBe('e2e-1');
    expect(body['portfolioValue']).toBe(62_000);
    expect(body['cashToUse']).toBe(14_500);
    expect(body['lossBudget']).toBe(3_100);
    expect(body['limitPercent']).toBe(10);
    expect(body['invested']).toBe(plan.invested);
    expect(body['holdings']).toEqual([{symbol: 'FND', share: 50_000 / 62_000 * 100}]);
    const picks = body['picks'] as { symbol: string, name?: string, amount: number, cases: unknown, swings?: number, group?: string, score: Record<string, number> }[];
    expect(picks.map(p => p.symbol)).toEqual(plan.picks.map(p => p.symbol));
    const aaa = picks.find(p => p.symbol === 'AAA')!;
    expect(aaa.name).toBe('Aaa Corp');
    expect(aaa.amount).toBe(amountOf('AAA'));
    expect(aaa.cases).toEqual({bad: 23, typical: 4.3, good: 41});
    expect(aaa.swings).toBe(30);
    expect(Object.keys(aaa.score).sort()).toEqual(['context', 'fit', 'tested', 'total']);
    Object.values(aaa.score).forEach(x => expect(x >= 0 && x <= 100).toBeTrue());
    expect(picks.find(p => p.symbol === 'CCC')!.group).toBe('A');
    expect(body['leftOut']).toEqual([jasmine.objectContaining({symbol: 'DDD', reason: 'owner'})]);
    expect(body['mix']).toEqual({bad: plan.mix.bad.value, typical: plan.mix.typical.value, good: plan.mix.good.value, plainBad: plan.mix.plainBad.value});
    expect(JSON.stringify(body)).not.toMatch(/Practice|Brokerage/);
  });

  // The owner, 2026-11-29: "show the watchlist best picks and then reason on the selections": the review is told what the
  // Watchlist's AI said, as fixed words and places only (the server adds that AI's own few words from what it keeps).
  it('tells the AI what the Watchlist\'s AI said of each pick and each stock left out, in fixed words only', () => {
    const day = '2026-11-28';
    const watched = {
      ...input, leaveOut: [], putBack: ['BBB'],
      candidates: candidates.map(c => ({
        ...c, watch: c.symbol === 'BBB' ? {word: 'WAIT' as const, short: 'until results', day}
          : c.symbol === 'DDD' ? {word: 'AVOID' as const, short: 'losing money', day, place: 0, of: 'A'}
            : {word: 'BUY SOME' as const, short: 'strong orders', day, ...(c.symbol === 'CCC' ? {place: 1, of: 'A'} : {})},
      })),
    };
    const body = reviewRequestOf('e2e-1', buildBuyPlan(watched), watched)!;
    const picks = body['picks'] as { symbol: string, watch?: unknown, putBack?: boolean }[];
    expect(picks.find(p => p.symbol === 'CCC')!.watch).toEqual({word: 'BUY SOME', place: 1});
    expect(picks.find(p => p.symbol === 'AAA')!.watch).toEqual({word: 'BUY SOME'});
    expect(picks.find(p => p.symbol === 'BBB')).toEqual(jasmine.objectContaining({watch: {word: 'WAIT'}, putBack: true}));
    const left = (body['leftOut'] as { symbol: string, reason: string, watch?: unknown }[]).find(l => l.symbol === 'DDD')!;
    expect(left.reason).toBe('ai');
    expect(left.watch).toEqual({word: 'AVOID'});
    expect(JSON.stringify(body)).not.toContain('strong orders');
    expect(JSON.stringify(body)).not.toContain('losing money');
  });

  it('asks nothing of a plan with no picks', () => {
    expect(reviewRequestOf('e2e-1', buildBuyPlan({...input, candidates: []}), input)).toBeUndefined();
  });

  const review = (over: Partial<PlanReview> = {}): PlanReview => ({
    asked: '2026-11-28T18:00:00.000Z', plan: fingerprintOf(plan), verdict: 'ADJUST', summary: 'Less in the swingy one.',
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

  it('shows the AI\'s amounts worked out by the engine, with what it said of each pick', () => {
    const view = reviewViewOf(review(), plan, input)!;
    expect(view.verdict).toBe('The AI would change it');
    expect(view.summary).toBe('Less in the swingy one.');
    expect(view.asked).toBe('2026-11-28');
    const aaa = view.rows.find(r => r.symbol === 'AAA')!;
    expect(aaa.action).toBe('More +20%');
    expect(aaa.aiAmount).toBe(`$${Math.round(amountOf('AAA') * 1.2).toLocaleString('en-US')}`);
    expect(aaa.why).toBe('The calmest of them.');
    expect(view.rows.find(r => r.symbol === 'CCC')!.action).toBe('Drop');
    expect(view.rows.find(r => r.symbol === 'BBB')!.action).toBe('Keep');
    expect(view.figures.map(f => f.label)).toEqual(['Invest', 'Bad case', 'Typical', 'Good case']);
    expect(view.figures.find(f => f.key === 'bad')!.value).toMatch(/^−\$/);
    expect(view.flags).toEqual([]);
    expect(reviewViewOf(review({verdict: 'AGREE', picks: []}), plan, input)!.verdict).toBe('The AI agrees with the plan');
  });

  // The third line of the box's headline: where the AI differs from the plan, or where its review stands.
  describe('the AI line of the headline', () => {
    it('names each pick where the AI differs from the plan, with what it would do', () => {
      expect(aiLineOf(reviewViewOf(review(), plan, input))).toEqual(
        {key: 'ai', text: 'Where the AI differs: AAA more +20%, CCC drop', tag: 'AI', tip: 'Less in the swingy one.'});
    });

    it('says when the AI agrees, and when its amounts are flagged', () => {
      expect(aiLineOf(reviewViewOf(review({verdict: 'AGREE', picks: []}), plan, input)).text).toBe('The AI agrees with the plan');
      const greedy = review({picks: plan.picks.map(p => ({symbol: p.symbol, action: 'MORE' as const, changePercent: 50, why: 'More.'}))});
      const flagged = aiLineOf(reviewViewOf(greedy, plan, {...input, cashToUse: plan.invested + 100}));
      expect(flagged.text).toMatch(/^Where the AI differs: .*; its amounts are flagged$/);
    });

    // A review found the Watchlist's AI saying Wait on four of the picks while the plan said only "Not reviewed by the
    // AI yet": until the plan has a review of its own, the line names them.
    it('names the picks the Watchlist\'s AI would wait on or avoid, until the plan has a review of its own', () => {
      const watch = [
        {symbol: 'RIVN', view: 'WAIT' as const, short: 'Results next week'},
        {symbol: 'GEV', view: 'AVOID' as const, short: 'Debt'},
        {symbol: 'ORCL', view: 'WAIT' as const, short: 'Too fast'},
        {symbol: 'AAA', view: 'BUY SOME' as const, short: 'Fine'},
      ];
      const line = aiLineOf(undefined, undefined, watch);
      expect(line.text).toBe("Not reviewed by the AI yet; the Watchlist's AI says wait on RIVN, ORCL, avoid GEV");
      expect(line.tip).toContain('RIVN: wait, results next week');
      expect(line.tip).toContain('GEV: avoid, debt');
      expect(aiLineOf(undefined, 'asking', watch).text).toBe("The AI is reviewing the plan; the Watchlist's AI says wait on RIVN, ORCL, avoid GEV");
      expect(aiLineOf(reviewViewOf(review(), plan, input), undefined, watch).text).toBe('Where the AI differs: AAA more +20%, CCC drop');
      expect(aiLineOf(undefined, undefined, [watch[3]]).text).toBe('Not reviewed by the AI yet');
    });

    it('says where the review stands before there is one', () => {
      expect(aiLineOf(undefined).text).toBe('Not reviewed by the AI yet');
      expect(aiLineOf(undefined, 'asking').text).toBe('The AI is reviewing the plan');
      expect(aiLineOf(undefined, 'busy').text).toBe('The AI is answering another question');
      expect(aiLineOf(undefined, 'not-installed').text).toBe('No AI review: Claude Code is not set up');
      expect(aiLineOf(undefined, 'failed').text).toBe('The AI could not review the plan this time');
      [undefined, 'asking', 'busy', 'not-installed', 'failed'].forEach(step => {
        const line = aiLineOf(undefined, step as Parameters<typeof aiLineOf>[1]);
        expect(line.tag).toBe('AI');
        expect(line.tip.length).withContext(String(step)).toBeGreaterThanOrEqual(20);
      });
    });
  });

  it('flags proposals that spend more than the cash or break the loss budget, and shows them all the same', () => {
    const greedy = review({picks: plan.picks.map(p => ({symbol: p.symbol, action: 'MORE' as const, changePercent: 50, why: 'More.'}))});
    const view = reviewViewOf(greedy, plan, {...input, cashToUse: plan.invested + 100, lossBudget: -plan.mix.bad.value + 10})!;
    expect(view.flags.length).toBe(2);
    expect(view.flags[0]).toContain('more than the');
    expect(view.flags[1]).toContain('loss budget');
    expect(view.rows.every(r => r.action === 'More +50%')).toBeTrue();
  });
});
