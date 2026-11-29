import {buildBuyPlan, BuyPlanInput, evaluateAmounts, money, PlanCandidate, signedMoney} from './buy-plan';
import {BUY_PLAN, exposuresOf, lessThanAShare, viewOf} from './buy-plan-view';
import {lookThrough} from './look-through';

// What the Buy plan box prints: figures with their names and tags, the picks as rows, and a reason under the pointer
// for every number. Made-up symbols and amounts.
// The box's name lives in this pure module, so a pure module elsewhere (the plan card's steps) can name the box
// without pulling in the component and its services; the component hands on the same name.
describe("the Buy plan box's name", () => {
  it('is "Buy plan"', () => {
    expect(BUY_PLAN).toBe('Buy plan');
  });
});

describe('viewOf', () => {
  const candidates: PlanCandidate[] = [
    {symbol: 'AAA', cases: {bad: 23, typical: 4.3, good: 41}, volatility: 30, context: {}},
    {symbol: 'BBB', cases: {bad: 31, typical: -0.1, good: 56}, volatility: 40, context: {}},
    {symbol: 'CCC', cases: {bad: 41, typical: 2.4, good: 85}, volatility: 50, tied: 'A', context: {}},
    {symbol: 'DDD', cases: {bad: 41, typical: 2.4, good: 85}, volatility: 80, tied: 'A', context: {}},
  ];
  const input: BuyPlanInput = {
    portfolioValue: 62_000, cashToUse: 14_500, lossBudget: 3_100, limitPercent: 100, candidates,
    holdings: [{symbol: 'FND', value: 50_000}], correlation: (a, b) => a === 'FND' || b === 'FND' ? 0.5 : 0.3, owned: () => 0,
  };
  const plan = buildBuyPlan(input);

  // The plan's headline is three lines: what to buy and how much, the main risk against the budget, and where the AI
  // differs (that line comes from the AI's review, aiLineOf). Each with its tag and its reason.
  // In the table's order (a review, 2026-11-29: the line listed the picks by amount and the table by score).
  it('heads the box with what to buy and how much, in the table\'s order, and the bad case against the loss budget', () => {
    const view = viewOf(plan);
    const [from, buy, risk] = view.lines;
    const largest = plan.picks.map(p => `${p.symbol} ${money(p.amount)}`).join(', ');
    expect(view.lines.length).toBe(3);
    // The Watchlist's AI was not asked about these lately: the plan picks from every stock marked DIP BUY, and says so.
    expect(from).toEqual(jasmine.objectContaining({key: 'from', text: 'Picked from all 4 DIP BUYs: the Watchlist AI was not asked about them in the past week', tag: 'Context'}));
    expect(buy).toEqual({key: 'buy', text: `Buy ${largest}: ${money(plan.invested)} of your $14,500`, tag: plan.kept.tag, tip: plan.kept.why});
    expect(risk.key).toBe('risk');
    expect(risk.text).toBe(`Bad case ${signedMoney(plan.mix.bad.value)}, within your $3,100 loss budget`);
    expect(risk.tag).toBe('Estimate');
    expect(risk.tip).toContain(plan.mix.bad.why);
    expect(risk.tip).toContain(plan.mix.budget.why);
    // A review found the budget checked against the model's bad case only, with the tested sum 1.65 times over it in
    // the same row: the line says both, each with its own tag. A later one (2026-11-29) read "within" and "over the
    // budget" as two verdicts on one line: the verdict is the plan's, the tested sum a figure with its reason.
    expect(risk.also).toEqual({text: `All at their bad case ${signedMoney(plan.mix.plainBad.value)}`, tag: 'Tested', tip: plan.mix.plainBad.why});
    expect(-plan.mix.plainBad.value).withContext('the case of a tested sum over the budget').toBeGreaterThan(3_100);
    expect(view.lines.map(l => `${l.text} ${l.also?.text ?? ''}`).join(' ')).not.toContain('over');
  });

  // The owner, 2026-11-29: "show the watchlist best picks and then reason on the selections".
  describe('from the Watchlist AI\'s picks', () => {
    const day = '2026-11-28';
    const watched = buildBuyPlan({
      ...input,
      candidates: candidates.map(c => ({
        ...c, watch: c.symbol === 'BBB' ? {word: 'WAIT' as const, short: 'until results come out', day}
          : c.symbol === 'DDD' ? {word: 'BUY SOME' as const, short: 'Best orders', day, place: 1, of: 'A'}
            : {word: 'BUY SOME' as const, short: 'Strong orders', day, ...(c.symbol === 'CCC' ? {place: 2, of: 'A'} : {})},
      })),
    });

    it('heads the box with where the picks came from: the Watchlist AI\'s "buy some"', () => {
      const [from] = viewOf(watched).lines;
      expect(from.key).toBe('from');
      expect(from.text).toBe('Picked from the Watchlist AI\'s "buy some": 3 of 4 DIP BUYs');
      expect(from.tag).toBe('AI');
      expect(from.tip).toContain('asked about each stock on its own');
      expect(from.tip).toContain('wait 1');
      const back = viewOf(buildBuyPlan({...input, candidates: candidates.map(c => ({...c, watch: {word: 'WAIT' as const, short: '', day}})), putBack: ['AAA']}));
      expect(back.lines[0].text).toBe('Picked from the 1 you put back: the Watchlist AI says "buy some" of none of the 4 DIP BUYs');
      const plus = viewOf(buildBuyPlan({
        ...input, putBack: ['BBB'],
        candidates: candidates.map(c => ({...c, watch: c.symbol === 'BBB' ? {word: 'WAIT' as const, short: '', day} : {word: 'BUY SOME' as const, short: '', day}})),
      }));
      expect(plus.lines[0].text).toBe('Picked from the Watchlist AI\'s "buy some": 3 of 4 DIP BUYs, plus 1 you put back');
    });

    it('shows the Watchlist AI\'s word and its place in each row, with its reason under the pointer', () => {
      const rows = viewOf(watched).rows;
      const ddd = rows.find(r => r.symbol === 'DDD')!;
      expect(ddd.watch).toEqual({word: 'Buy some', place: '1st of A', tip: 'The Watchlist\'s AI says buy some, 1st of group A: best orders (Nov 28).'});
      expect(rows.find(r => r.symbol === 'AAA')!.watch).toEqual({word: 'Buy some', place: '', tip: 'The Watchlist\'s AI says buy some: strong orders (Nov 28).'});
      // An order by the column: buy some before wait, the AI's places in order.
      expect(ddd.n.watch).toBeLessThan(rows.find(r => r.symbol === 'CCC')!.n.watch);
      expect(rows.find(r => r.symbol === 'CCC')!.n.watch).toBeLessThan(rows.find(r => r.symbol === 'AAA')!.n.watch);
    });

    it('marks a stock the owner put back, and offers every stock the AI left out to be put back', () => {
      const view = viewOf(watched);
      const bbb = view.leftOut.find(l => l.symbol === 'BBB')!;
      expect(bbb.why).toContain('says wait');
      expect(bbb.putBack).toBeTrue();
      const back = viewOf(buildBuyPlan({
        ...input, putBack: ['BBB'],
        candidates: candidates.map(c => ({...c, watch: c.symbol === 'BBB' ? {word: 'WAIT' as const, short: 'until results', day} : {word: 'BUY SOME' as const, short: '', day}})),
      }));
      expect(back.rows.find(r => r.symbol === 'BBB')!.watch).toEqual(jasmine.objectContaining({word: 'Wait', place: 'put back'}));
    });

    it('lists the stocks to put back when the AI says buy some of none', () => {
      const none = buildBuyPlan({...input, candidates: candidates.map(c => ({...c, watch: {word: 'WAIT' as const, short: '', day}}))});
      const view = viewOf(none);
      expect(view.empty).toContain('buy some of none');
      expect(view.leftOut.map(l => l.symbol)).toEqual(['AAA', 'BBB', 'CCC', 'DDD']);
      expect(view.leftOut.every(l => l.putBack)).toBeTrue();
    });
  });

  it('heads the box with the amounts typed over, and says when they go over the loss budget', () => {
    const amounts = {CCC: 10_000, DDD: 4_500, AAA: 0};
    const mix = evaluateAmounts(input, amounts);
    expect(-mix.bad.value).withContext('the case needs amounts over the budget').toBeGreaterThan(3_100);
    const [, buy, risk] = viewOf(plan, {amounts, mix}).lines;
    expect(buy.text).toBe('Buy CCC $10,000, DDD $4,500 (your amounts): $14,500 of your $14,500');
    expect(buy.tag).toBe('Context');
    expect(risk.text).toBe(`Bad case ${signedMoney(mix.bad.value)}, over your $3,100 loss budget`);
  });

  // A review typed 99,999 for one stock and read "$102,091 of your $6,000", "Keep as cash $0" and nothing more.
  it('warns when the amounts typed add up to more than the cash to use', () => {
    const amounts = {AAA: 20_000, BBB: 1_000};
    expect(viewOf(plan, {amounts, mix: evaluateAmounts(input, amounts)}).flags)
      .toEqual(['Your amounts add up to $21,000, $6,500 more than the $14,500 of cash to use.']);
    expect(viewOf(plan).flags).toEqual([]);
    // ... and "Keep as cash" says what is missing rather than "$0".
    const kept = viewOf(plan, {amounts, mix: evaluateAmounts(input, amounts)}).figures.find(f => f.key === 'kept')!;
    expect([kept.value, kept.tone]).toEqual(['−$6,500', 'loss']);
    expect(kept.tip).toBe('Your amounts spend $6,500 more than the cash to use.');
  });

  it('names each figure once, with its tag, and its reason under the pointer', () => {
    const view = viewOf(plan);
    // "Invest", the bad case and "All at their bad case" are said by the headline's lines: reviews found the strip
    // repeating them (the bad case last, 2026-11-29).
    expect(view.figures.map(f => f.label)).toEqual(['Keep as cash', 'Typical', 'Good case', 'Loss budget for this purchase', 'Most risk in']);
    expect(view.figures.find(f => f.key === 'typical')!.tag).toBe('Tested');
    expect(view.figures.find(f => f.key === 'good')!.tone).toBe('gain');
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
    expect(first.score).toBe(String(Math.round(pick.adjusted)));
    // A group's deduction can take a score below 0: it has a minus sign, as every other figure.
    expect(viewOf({...plan, picks: [{...pick, adjusted: -2.4}]}).rows[0].score).toBe('−2');
    expect(first.bad).toMatch(/^−\$/);
    expect(first.why).toBe(pick.why);
    expect(first.amountWhy).toBe(pick.amountWhy);
    expect(first.scoreTip).toContain('Fit');
    // The row's short reason: the fact of the part that set it apart most from the other picks, weighed as the score
    // weighs it, in plain words (a review read "Best on context 81" as jargon). The rest follows behind "more".
    expect(first.brief).toBe('Tested bad case −23%');
    expect(first.more.startsWith(first.brief + '. ')).toBeTrue();
    expect(first.more).toContain(pick.amountWhy);
    expect(view.rows.find(r => r.symbol === 'CCC')?.group ?? 'A').toBe('A');
  });

  // The bar of each pick's share of the risk: the largest share fills it, so equal shares read as equal bars and a
  // pick held back by the limit, or an amount typed over, reads as a shorter or longer one.
  it('draws each share of the risk as a bar, and works the shares and cases out for amounts typed over', () => {
    const view = viewOf(plan);
    const largest = Math.max(...plan.picks.map(p => p.riskShare));
    view.rows.forEach((r, i) => expect(r.riskBar).withContext(r.symbol).toBeCloseTo(plan.picks[i].riskShare / largest * 100, 5));
    expect(view.rows[0].riskTip).toBe(plan.picks[0].amountWhy);
    const aaa = plan.picks.find(p => p.symbol === 'AAA')!;
    const amounts = {...Object.fromEntries(plan.picks.map(p => [p.symbol, p.amount])), AAA: aaa.amount * 3};
    const mine = viewOf(plan, {amounts, mix: evaluateAmounts(input, amounts)}).rows;
    const row = mine.find(r => r.symbol === 'AAA')!;
    expect(row.riskBar).toBe(100);
    expect(Number.parseInt(row.riskShare, 10)).toBeGreaterThan(Math.round(aaa.riskShare * 100));
    expect(row.n.risk).toBeGreaterThan(aaa.riskShare);
    expect(row.bad).toBe(signedMoney(aaa.bad * 3));
    expect(row.good).toBe(signedMoney(aaa.good * 3));
    expect(row.riskTip).toContain('your amounts');
    mine.filter(r => r.symbol !== 'AAA').forEach(r => expect(r.riskBar).withContext(r.symbol).toBeLessThan(100));
  });

  // The score a row shows is the one the picks stand in order of: after the deduction for its group, said at the
  // pointer.
  it('shows each pick\'s score after the deduction for its group, and says the deduction at the pointer', () => {
    const deducted = viewOf(plan).rows.find(r => r.symbol === 'DDD');
    const ddd = plan.picks.find(p => p.symbol === 'DDD');
    if (ddd && ddd.adjusted < ddd.score.total) {
      expect(deducted!.score).toBe(String(Math.round(ddd.adjusted)));
      expect(deducted!.n.score).toBe(ddd.adjusted);
      expect(deducted!.scoreTip).toContain(`${Math.round(ddd.score.total)} −${Math.round(ddd.score.total - ddd.adjusted)} = ${Math.round(ddd.adjusted)}`);
    } else {
      fail('the case needs DDD picked after CCC, both of group A');
    }
  });

  // A review found "+$0" in red: the colour follows the figure as printed.
  it('colours a typical result by the whole dollars it shows', () => {
    const rows = viewOf({...plan, picks: plan.picks.map((p, i) => ({...p, typical: [-0.4, 0.4, -3, 3][i % 4]}))}).rows;
    expect(rows.map(r => r.typicalTone)).toEqual([undefined, undefined, 'loss', 'gain'].slice(0, rows.length) as (('loss' | 'gain') | undefined)[]);
  });

  // The bars of the plan's own shares are all one length by design: a review read them as dashes. They show when the
  // shares differ (amounts typed over, a pick held down by the limit).
  it('draws the bars only when the shares of the risk differ', () => {
    expect(viewOf(plan).riskBars).toBeFalse();
    const amounts = {...Object.fromEntries(plan.picks.map(p => [p.symbol, p.amount])), AAA: plan.picks.find(p => p.symbol === 'AAA')!.amount * 3};
    expect(viewOf(plan, {amounts, mix: evaluateAmounts(input, amounts)}).riskBars).toBeTrue();
  });

  // A review found $271 of a $735 share in the plan, and "Add these" filling in 0.3685 shares, with nothing said.
  it('says which amounts are less than one share, and that they need a broker selling parts of a share', () => {
    expect(lessThanAShare({AAA: 271, BBB: 2_000, CCC: 0}, {AAA: 735.31, BBB: 50}))
      .toBe('Less than one share: AAA $271 (a share is $735). Buying it takes a broker that sells parts of a share.');
    expect(lessThanAShare({AAA: 271, BBB: 40}, {AAA: 735.31, BBB: 50}))
      .toBe('Less than one share: AAA $271 (a share is $735), BBB $40 (a share is $50). Buying them takes a broker that sells parts of a share.');
    expect(lessThanAShare({AAA: 2_000}, {AAA: 735.31})).toBeUndefined();
    expect(lessThanAShare({AAA: 200}, {})).toBeUndefined();
  });

  it('lists what was left out with its reason, and the other ways to split the same money', () => {
    const view = viewOf(plan);
    expect(view.leftOut.length).toBe(plan.leftOut.length);
    expect(view.alternatives[0]).toEqual(jasmine.objectContaining({name: 'This plan', plan: true}));
    expect(view.alternatives.slice(1).map(a => a.name)).toEqual(plan.alternatives.map(a => a.name));
    view.alternatives.forEach(a => expect(a.rule.length).toBeGreaterThan(10));
  });

  it('works out the owner\'s own amounts beside the plan\'s', () => {
    const amounts = {AAA: 5_000, BBB: 4_000};
    const view = viewOf(plan, {amounts, mix: evaluateAmounts(input, amounts)});
    const mine = view.alternatives.find(a => a.mine)!;
    expect(mine.name).toBe('Your amounts');
    expect(mine.plainBad).toBe('−$2,390');
    expect(view.lines.find(l => l.key === 'risk')!.tip).toContain('your amounts');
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

  describe('exposuresOf', () => {
    it('gives the largest exposures now and after the purchase, with what is held through funds', () => {
      const seen = lookThrough([{symbol: 'FND', value: 10_000}, {symbol: 'AAA', value: 1_000}],
        {FND: [{symbol: 'AAA', percentage: 20}, {symbol: 'BBB', percentage: 5}]}, 20_000);
      const rows = exposuresOf(seen, {BBB: 3_000}, 20_000);
      expect(rows.map(r => r.symbol)).toEqual(['BBB', 'AAA']);
      expect(rows[0]).toEqual({symbol: 'BBB', now: '2.5%', after: '17.5%', through: '$500 through FND', bought: true});
      expect(rows[1]).toEqual({symbol: 'AAA', now: '15%', after: '15%', through: '$2,000 through FND', bought: false});
    });

    it('leaves out a fund it opened up, and says how much of each fund was seen', () => {
      const seen = lookThrough([{symbol: 'FND', value: 10_000}], {FND: [{symbol: 'AAA', percentage: 20}]}, 10_000);
      expect(exposuresOf(seen, {}, 10_000).map(r => r.symbol)).toEqual(['AAA']);
    });
  });
});
