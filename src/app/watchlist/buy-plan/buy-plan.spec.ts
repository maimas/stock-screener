import {LIMIT_NAME, buildBuyPlan, BuyPlanInput, evaluateAmounts, PlanCandidate, signedMoney, WatchWord} from './buy-plan';
import {LIMIT_LABEL} from '../sizing';

// The Buy Plan engine: which candidates, how much of each, how much to keep, and a why for every number.
// Made-up symbols and amounts. Scores worked out by hand (fit 50 for all: each moved with the owned fund at 0.5;
// context 50 for all): AAA 60.85, BBB 54.41, CCC = DDD 51.96, EEE 43.21, GGG 45.66.
// The Portfolio view's strip said "All at their bad case +$0" of a portfolio that holds nothing: this helper gave a
// plus to zero, and to every amount that rounds to it.
describe('signedMoney, in whole dollars', () => {
  it('signs a gain and a loss, and gives no sign to what rounds to nothing', () => {
    expect([signedMoney(1234.4), signedMoney(-1234.6), signedMoney(0.5), signedMoney(-0.5)]).toEqual(['+$1,234', '−$1,235', '+$1', '−$1']);
    expect([signedMoney(0), signedMoney(-0), signedMoney(0.4), signedMoney(-0.4)]).toEqual(['$0', '$0', '$0', '$0']);
  });
});

describe('buildBuyPlan', () => {
  const calm = {bad: 23, typical: 4.3, good: 41};
  const middle = {bad: 31, typical: -0.1, good: 56};
  const volatile = {bad: 41, typical: 2.4, good: 85};
  const candidates: PlanCandidate[] = [
    {symbol: 'AAA', cases: calm, volatility: 30, context: {}},
    {symbol: 'BBB', cases: middle, volatility: 40, context: {}},
    {symbol: 'CCC', cases: volatile, volatility: 50, tied: 'A', context: {}},
    {symbol: 'DDD', cases: volatile, volatility: 80, tied: 'A', context: {}},
    {symbol: 'EEE', cases: volatile, volatility: 110, tied: 'A', beyondTests: true, context: {}},
  ];
  const correlation = (a: string, b: string): number | undefined => {
    if (a === 'FND' || b === 'FND') {
      return 0.5;
    }
    const inA = (s: string) => ['CCC', 'DDD', 'EEE'].includes(s);
    return inA(a) && inA(b) ? 0.7 : 0.3;
  };
  const input = (over: Partial<BuyPlanInput> = {}): BuyPlanInput => ({
    portfolioValue: 62_000, cashToUse: 14_500, lossBudget: 3_100, limitPercent: 100,
    candidates, holdings: [{symbol: 'FND', value: 50_000}], correlation, owned: () => 0,
    ...over,
  });

  describe('which stocks', () => {
    it('picks the best-scored candidates, at most the most positions allowed', () => {
      const plan = buildBuyPlan(input({config: {maxPositions: 3}}));
      expect(plan.picks.map(p => p.symbol)).toEqual(['AAA', 'BBB', 'CCC']);
      expect(plan.leftOut.map(l => l.symbol).sort()).toEqual(['DDD', 'EEE']);
    });

    it('counts against a stock each pick already in its tied group, and says so when it is left out', () => {
      const withG = [...candidates, {symbol: 'GGG', cases: middle, volatility: 40, beyondTests: true, context: {}}];
      const plan = buildBuyPlan(input({candidates: withG, config: {maxPositions: 4}}));
      expect(plan.picks.map(p => p.symbol)).toEqual(['AAA', 'BBB', 'CCC', 'GGG']);
      expect(plan.leftOut.find(l => l.symbol === 'DDD')!.why).toContain('group A');
      expect(plan.leftOut.find(l => l.symbol === 'DDD')!.reason).toBe('group');
      expect(plan.leftOut.find(l => l.symbol === 'EEE')!.reason).toBe('group');
      // BBB has no group: left out on its score alone.
      expect(buildBuyPlan(input({config: {maxPositions: 1, minPositions: 1}})).leftOut.find(l => l.symbol === 'BBB')!.reason).toBe('score');
    });

    it('counts what is owned as a share of every portfolio counted, when other portfolios count too', () => {
      // 10,000 of AAA already owned: 16% of this portfolio, but 5% of the 200,000 counted in all.
      const owned = (s: string) => s === 'AAA' ? 10_000 : 0;
      const alone = buildBuyPlan(input({owned, config: {maxPositions: 5}}));
      const counted = buildBuyPlan(input({owned, ownedBase: 200_000, ownedWhere: 'the 3 portfolios counted', config: {maxPositions: 5}}));
      const scoreOfAAA = (p: typeof alone) => [...p.picks, ...p.leftOut].find(x => x.symbol === 'AAA')!.score!;
      expect(scoreOfAAA(alone).notes.fit.join(' ')).toContain('16% of the portfolio already in it');
      expect(scoreOfAAA(counted).fit).toBeGreaterThan(scoreOfAAA(alone).fit);
      const heavier = buildBuyPlan(input({owned: (s: string) => s === 'AAA' ? 20_000 : 0, ownedBase: 200_000, ownedWhere: 'the 3 portfolios counted'}));
      expect(scoreOfAAA(heavier).notes.fit.join(' ')).toContain('10% of the 3 portfolios counted already in it');
    });

    it('leaves out what the owner left out, saying so', () => {
      const plan = buildBuyPlan(input({leaveOut: ['AAA'], config: {maxPositions: 3}}));
      expect(plan.picks.map(p => p.symbol)).not.toContain('AAA');
      expect(plan.leftOut.find(l => l.symbol === 'AAA')!.why).toContain('You left it out');
      expect(plan.leftOut.find(l => l.symbol === 'AAA')!.reason).toBe('owner');
    });

    it('drops a pick too small to matter while more than three remain', () => {
      const plan = buildBuyPlan(input({config: {maxPositions: 5, minShare: 0.3}}));
      expect(plan.picks.length).toBe(3);
      expect(plan.leftOut.filter(l => l.why.includes('too small')).length).toBe(2);
      expect(plan.leftOut.filter(l => l.reason === 'small').length).toBe(2);
    });
  });

  describe('how much of each', () => {
    it('sizes the picks so that each carries the same share of the mix\'s risk', () => {
      const plan = buildBuyPlan(input({config: {maxPositions: 3}}));
      plan.picks.forEach(p => expect(p.riskShare).toBeCloseTo(1 / 3, 2));
      expect(plan.picks[0].amount).toBeGreaterThan(plan.picks[2].amount);
    });

    it('keeps a pick within the owner\'s limit for one stock, and says so', () => {
      // 1% of 62,000 = 620 at stake per stock: at most 620 / 0.41 = 1,512 in a volatile one.
      const plan = buildBuyPlan(input({limitPercent: 1, lossBudget: 1e9, config: {maxPositions: 3}}));
      const ccc = plan.picks.find(p => p.symbol === 'CCC')!;
      expect(ccc.amount).toBeLessThanOrEqual(1_513);
      expect(ccc.capped).toBeTrue();
      expect(ccc.amountWhy).toContain('limit');
    });

    it('counts what is already held of a stock against its limit', () => {
      const held = candidates.map(c => c.symbol === 'AAA' ? {...c, held: 2_000} : c);
      const plan = buildBuyPlan(input({candidates: held, limitPercent: 1, lossBudget: 1e9, config: {maxPositions: 3}}));
      // 620 / 0.23 = 2,696 in all, 2,000 of it held already.
      expect(plan.picks.find(p => p.symbol === 'AAA')!.amount).toBeLessThanOrEqual(697);
    });
  });

  describe('how much to invest', () => {
    it('invests so that the plan\'s bad case meets the loss budget when the cash is more than that needs', () => {
      const plan = buildBuyPlan(input({lossBudget: 1_500, config: {maxPositions: 3}}));
      expect(plan.invested).toBeLessThan(14_500);
      expect(-plan.mix.bad.value).toBeCloseTo(1_500, -1);
      expect(plan.kept.value).toBe(14_500 - plan.invested);
      expect(plan.kept.why).toContain('budget');
    });

    it('invests all the cash when the budget allows more', () => {
      const plan = buildBuyPlan(input({lossBudget: 1e9, config: {maxPositions: 3}}));
      expect(plan.invested).toBeCloseTo(14_500, -1);
      expect(plan.kept.value).toBeLessThan(10);
      expect(plan.kept.why).toContain('All');
    });

    it('has nothing to plan without candidates or without cash, and says why', () => {
      expect(buildBuyPlan(input({candidates: []})).empty).toContain('DIP BUY');
      expect(buildBuyPlan(input({cashToUse: 0})).empty).toContain('cash');
    });
  });

  describe('the why', () => {
    it('gives every pick, amount, stock left out, the cash kept and each figure of the mix a reason', () => {
      const plan = buildBuyPlan(input({config: {maxPositions: 4}}));
      plan.picks.forEach(p => {
        expect(p.why).toContain(p.symbol);
        expect(p.amountWhy.length).toBeGreaterThan(20);
      });
      plan.leftOut.forEach(l => expect(l.why.length).toBeGreaterThan(10));
      expect(plan.kept.why.length).toBeGreaterThan(20);
      const {riskShares, ...figures} = plan.mix;
      for (const figure of Object.values(figures)) {
        expect(figure!.why.length).toBeGreaterThan(20);
      }
      // The shares of the risk, for the bar in each row: one a pick, adding up to the whole.
      expect(Object.keys(riskShares).sort()).toEqual(plan.picks.map(p => p.symbol).sort());
      expect(Object.values(riskShares).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 6);
      plan.alternatives.forEach(a => expect(a.rule.length).toBeGreaterThan(10));
      expect(plan.assumptions.length).toBeGreaterThan(0);
    });

    it('tags each figure with what it rests on', () => {
      const plan = buildBuyPlan(input({config: {maxPositions: 3}}));
      expect(plan.mix.bad.tag).toBe('Estimate');
      expect(plan.mix.typical.tag).toBe('Tested');
      expect(plan.mix.plainBad.tag).toBe('Tested');
      expect(plan.picks[0].tag).toBe('Tested');
    });

    it('names the tied group that carries the most risk', () => {
      const plan = buildBuyPlan(input({config: {maxPositions: 5}}));
      expect(plan.mix.topGroup!.why).toContain('group A');
      expect(plan.mix.topGroup!.name).toBe('Group A');
    });

    // A review typed 99,999 into one stock of group B and read "Most risk in Group A, 0%": the figure now names
    // whatever holds the most risk, a group or a stock on its own.
    it('names a stock on its own when it carries more of the risk than any group', () => {
      const mix = evaluateAmounts(input(), {AAA: 50_000, CCC: 500, DDD: 500});
      expect(mix.topGroup!.name).toBe('AAA');
      expect(mix.topGroup!.value).toBeGreaterThan(0.9);
      expect(mix.topGroup!.why).toContain('AAA alone');
    });

    it('names no stock on its own while no group is in the mix and the shares are about even', () => {
      expect(evaluateAmounts(input(), {AAA: 3_000, BBB: 3_000}).topGroup).toBeUndefined();
    });

    // The plan's own setting and the plan card's limit are two different things: the reason says which is which.
    it('sets the loss budget for this purchase apart from the limit for one stock, naming both', () => {
      const why = buildBuyPlan(input({limitPercent: 10})).mix.budget.why;
      expect(why).toContain('this purchase');
      expect(why).toContain('"Most I can lose on one stock"');
      expect(why).toContain('$6,200');
      expect(LIMIT_NAME).withContext('the plan card labels its field so').toBe(LIMIT_LABEL);
    });
  });

  // A review found GEV shown at 71 but listed last, under 63, with "against 56 for GEV" under "Not in the plan": a
  // pick carries the score it was picked on, after the deduction for its group, and its reason says the deduction.
  it('hands on each pick\'s score after the deduction for its group, the order the picks stand in', () => {
    const plan = buildBuyPlan(input({config: {maxPositions: 5, minPositions: 5}}));
    const seen = new Map<string, number>();
    plan.picks.forEach(p => {
      const before = p.tied ? seen.get(p.tied) ?? 0 : 0;
      expect(p.adjusted).withContext(p.symbol).toBe(p.score.total - 15 * before);
      if (p.tied) {
        seen.set(p.tied, before + 1);
      }
    });
    const adjusted = plan.picks.map(p => p.adjusted);
    expect(adjusted).toEqual([...adjusted].sort((a, b) => b - a));
    const ddd = plan.picks.find(p => p.symbol === 'DDD')!;
    expect(ddd.adjusted).toBeLessThan(ddd.score.total);
    expect(ddd.why).toContain(`${Math.round(ddd.adjusted)} after −15 as stock 2 of group A`);
  });

  // Two blind reviews, 2026-11-29: "Scored 36 against 54 for VST, the last pick ... (-30 points)" and "(tested 81,
  // fit 50, context 81)" read as an engine's language. The same figures, in words.
  it('says in words why a stock was not picked, and what its score is made of', () => {
    const withG = [...candidates, {symbol: 'GGG', cases: middle, volatility: 40, beyondTests: true, context: {}}];
    const plan = buildBuyPlan(input({candidates: withG, config: {maxPositions: 4}}));
    const ddd = plan.leftOut.find(l => l.symbol === 'DDD')!.why;
    expect(ddd).toMatch(/^Not picked: it scores [−-]?\d+, below [−-]?\d+ for [A-Z]+, the last of at most 4 picks\. /);
    expect(ddd).toMatch(/It would be the (2nd|3rd|4th) stock of group A, which moves together: that costs it \d+ points\.$/);
    plan.leftOut.forEach(l => expect(l.why).withContext(l.symbol).not.toMatch(/^Scored |points\)/));
    plan.picks.forEach(p => {
      expect(p.why).withContext(p.symbol).toMatch(/ scores \d+ of 100 \(its tests \d+, how it fits what you own \d+, what is known of it \d+\)/);
    });
  });

  it('lines up the same picks under other rules, each at the same total', () => {
    const plan = buildBuyPlan(input({config: {maxPositions: 3}}));
    expect(plan.alternatives.map(a => a.name)).toEqual(['App\'s split', 'Equal dollars', 'By own swings', 'One bet per group']);
    plan.alternatives.forEach(a => {
      const total = Object.values(a.amounts).reduce((x, y) => x + y, 0);
      expect(total).toBeCloseTo(plan.invested, -1);
      expect(a.bad).toBeLessThan(0);
    });
  });

  it('gives the same plan every time', () => {
    expect(buildBuyPlan(input())).toEqual(buildBuyPlan(input()));
  });

  // The owner, 2026-11-29: "this info in the AI column should be factored in the portfolio picks - the intent for the
  // portfolio is to show the watchlist best picks and then reason on the selections".
  describe('the Watchlist AI\'s picks', () => {
    const said = (word: WatchWord['word'], short: string, extra: Partial<WatchWord> = {}): WatchWord =>
      ({word, short, day: '2026-11-28', ...extra});
    const watched = (words: Record<string, WatchWord>): PlanCandidate[] =>
      candidates.map(c => words[c.symbol] ? {...c, watch: words[c.symbol]} : c);

    it('picks only from the stocks the Watchlist\'s AI says buy some of, leaving out the rest with its reason', () => {
      const plan = buildBuyPlan(input({
        candidates: watched({
          AAA: said('BUY SOME', 'Strong orders'), BBB: said('WAIT', 'until results come out'), CCC: said('BUY SOME', 'Growing fast'),
          DDD: said('AVOID', 'Losing money on each sale'),
        }),
      }));
      expect(plan.picks.map(p => p.symbol).sort()).toEqual(['AAA', 'CCC']);
      const bbb = plan.leftOut.find(l => l.symbol === 'BBB')!;
      expect(bbb.reason).toBe('ai');
      expect(bbb.why).toContain('The Watchlist\'s AI says wait: until results come out');
      expect(bbb.why).toContain('Nov 28');
      expect(plan.leftOut.find(l => l.symbol === 'DDD')!.why).toContain('says avoid: losing money on each sale');
      // EEE was not asked about lately: left out too, and the reason says so.
      const eee = plan.leftOut.find(l => l.symbol === 'EEE')!;
      expect(eee.reason).toBe('unasked');
      expect(eee.why).toContain('not asked');
      expect(plan.shortlist).toEqual({candidates: 5, buySome: 2, wait: 1, avoid: 1, unasked: 1, putBack: 0});
    });

    it('says the Watchlist AI\'s word first in a pick\'s why, with its place in its group', () => {
      const plan = buildBuyPlan(input({
        candidates: watched({AAA: said('BUY SOME', 'Strong orders'), CCC: said('BUY SOME', 'Growing fast', {place: 1, of: 'A'})}),
      }));
      const ccc = plan.picks.find(p => p.symbol === 'CCC')!;
      expect(ccc.why).toMatch(/^The Watchlist's AI says buy some, 1st of group A: growing fast \(Nov 28\)\. CCC scores/);
      expect(ccc.watch!.word).toBe('BUY SOME');
      expect(plan.picks.find(p => p.symbol === 'AAA')!.why).toMatch(/^The Watchlist's AI says buy some: strong orders/);
    });

    it('keeps the Watchlist AI\'s order within a group, whatever the scores say', () => {
      // CCC and DDD score the same and A to Z puts CCC first; the AI put DDD first in group A.
      const words = {
        AAA: said('BUY SOME', 'Strong orders'), CCC: said('BUY SOME', 'Cheaper', {place: 2, of: 'A'}),
        DDD: said('BUY SOME', 'Best orders', {place: 1, of: 'A'}),
      };
      const plan = buildBuyPlan(input({candidates: watched(words), config: {maxPositions: 2, minPositions: 1}}));
      expect(plan.picks.map(p => p.symbol)).toEqual(['AAA', 'DDD']);
      expect(plan.leftOut.find(l => l.symbol === 'CCC')!.reason).toBe('group');
      // With room for both, the AI's second carries the group's deduction.
      const both = buildBuyPlan(input({candidates: watched(words)}));
      expect(both.picks.find(p => p.symbol === 'CCC')!.adjusted).toBe(both.picks.find(p => p.symbol === 'CCC')!.score.total - 15);
      expect(both.picks.find(p => p.symbol === 'DDD')!.adjusted).toBe(both.picks.find(p => p.symbol === 'DDD')!.score.total);
    });

    it('plans with a stock the owner put back, and says they did', () => {
      const plan = buildBuyPlan(input({
        candidates: watched({AAA: said('BUY SOME', 'Strong orders'), BBB: said('WAIT', 'until results come out')}),
        putBack: ['BBB', 'EEE'],
      }));
      expect(plan.picks.map(p => p.symbol).sort()).toEqual(['AAA', 'BBB', 'EEE']);
      const bbb = plan.picks.find(p => p.symbol === 'BBB')!;
      expect(bbb.putBack).toBeTrue();
      expect(bbb.why).toMatch(/^You put it back: the Watchlist's AI says wait: until results come out \(Nov 28\)\./);
      expect(plan.picks.find(p => p.symbol === 'EEE')!.why).toMatch(/^You put it back: the Watchlist's AI was not asked about it/);
      expect(plan.shortlist!.putBack).toBe(2);
    });

    it('buys nothing when the Watchlist\'s AI says buy some of none, and lists them to put back', () => {
      const plan = buildBuyPlan(input({
        candidates: watched({AAA: said('WAIT', 'a'), BBB: said('WAIT', 'b'), CCC: said('AVOID', 'c'), DDD: said('WAIT', 'd'), EEE: said('WAIT', 'e')}),
      }));
      expect(plan.picks).toEqual([]);
      expect(plan.empty).toContain('The Watchlist\'s AI says buy some of none of the 5 stocks marked DIP BUY');
      expect(plan.empty).toContain('wait on 4, avoid 1');
      expect(plan.leftOut.map(l => l.symbol).sort()).toEqual(['AAA', 'BBB', 'CCC', 'DDD', 'EEE']);
      expect(plan.leftOut.every(l => l.reason === 'ai')).toBeTrue();
    });

    it('picks from every candidate as before when the Watchlist\'s AI was not asked about any of them lately', () => {
      const plan = buildBuyPlan(input());
      expect(plan.shortlist).toBeUndefined();
      expect(plan.leftOut.some(l => l.reason === 'unasked' || l.reason === 'ai')).toBeFalse();
      expect(plan.picks.every(p => !p.why.startsWith('The Watchlist'))).toBeTrue();
    });
  });

  describe('evaluateAmounts', () => {
    it('works out the owner\'s own amounts with the same figures and reasons', () => {
      const mix = evaluateAmounts(input(), {AAA: 3_000, CCC: 3_000});
      expect(mix.plainBad.value).toBeCloseTo(-(690 + 1_230), 6);
      expect(mix.bad.value).toBeGreaterThan(mix.plainBad.value);
      expect(mix.typical.value).toBeCloseTo(129 + 72, 6);
      expect(mix.bad.why.length).toBeGreaterThan(20);
    });
  });
});
