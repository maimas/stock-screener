import {buildMove, MoveAccount, MoveInput} from './move';
import {holdingNotesOf, planAgainstOf} from './plan-meets-move';
import type {HoldingPlan} from '../plan';
import type {PlanCandidate} from '../buy-plan/buy-plan';

// Where "This week's buy" and the tested plan of "What you own" say different things about one stock: each says so in
// that stock's row, with the move's reason. Made-up portfolios, symbols and amounts.
describe('where the move and the tested plan meet', () => {
  const calm = {bad: 23, typical: 4.3, good: 41};
  const candidates: PlanCandidate[] = [
    {symbol: 'AAA', cases: calm, volatility: 30, context: {}},
    {symbol: 'BBB', cases: calm, volatility: 35, context: {}, watch: {word: 'WAIT', short: 'Results next week', day: '2026-11-27'}},
    {symbol: 'CCC', cases: calm, volatility: 40, context: {}},
  ];
  const first: MoveAccount = {id: 'p1', name: 'First', value: 60_000, cashToUse: 9_000, budgetPercent: 5, limitPercent: 100, held: {AAA: 2_000, BBB: 1_000}};
  const second: MoveAccount = {id: 'p2', name: 'Second', value: 30_000, cashToUse: 6_000, budgetPercent: 5, limitPercent: 100, held: {}};
  const input = (over: Partial<MoveInput> = {}): MoveInput => ({
    accounts: [first, second], candidates: candidates.map(c => c.symbol === 'BBB' ? c : {...c, watch: {word: 'BUY SOME', short: 'Growing', day: '2026-11-27'}}),
    holdings: [{symbol: 'AAA', value: 2_000}, {symbol: 'BBB', value: 1_000}], correlation: () => 0.3, owned: () => 0,
    prices: {AAA: 50, BBB: 40, CCC: 30}, ...over,
  });
  const add = (label: string): HoldingPlan => ({kind: 'hold', verb: 'KEEP', text: 'Keep it.', add: {verb: 'BUY', label, text: 'You could buy more.'}});
  const plans = new Map<string, HoldingPlan>([
    ['AAA', add('add 1.4% ($1,439)')],
    ['BBB', add('add 0.9% ($900)')],
    ['DDD', {kind: 'trim', verb: 'SELL SOME', text: 'Over your limit: sell some.', amount: 'keep $3,000'}],
  ]);

  it('in "What you own", says what the move buys of a held stock, with why its amount is not the plan\'s', () => {
    const move = buildMove(input());
    const aaa = move.accounts.flatMap(a => a.lines).find(l => l.symbol === 'AAA')!;
    const notes = holdingNotesOf(move, plans, {id: 'p1', name: 'First'});
    expect(notes['AAA'].text).toBe(`this week $${Math.round(aaa.amount).toLocaleString('en-US')}`);
    expect(notes['AAA'].tip).toContain('"add 1.4% ($1,439)" is its size alone; this week\'s buy shares the cash of the portfolios counted');
  });

  it('says "not this week" with the move\'s reason when the plan would add to a stock the move leaves out', () => {
    const notes = holdingNotesOf(buildMove(input()), plans, {id: 'p1', name: 'First'});
    expect(notes['BBB'].text).toBe('not this week');
    expect(notes['BBB'].tip).toBe('This week\'s buy leaves BBB out. The Watchlist\'s AI says wait: results next week (Nov 27).');
  });

  it('names the portfolio when the move buys a held stock in another one', () => {
    const move = buildMove(input());
    const notes = holdingNotesOf(move, new Map([['CCC', {kind: 'hold', verb: 'KEEP', text: 'Keep it.'} as HoldingPlan]]), {id: 'p9', name: 'Third'});
    const ccc = move.accounts.find(a => a.lines.some(l => l.symbol === 'CCC'))!;
    expect(notes['CCC'].text).toMatch(new RegExp(`^this week \\$[\\d,]+ in ${ccc.name}$`));
    expect(notes['CCC'].tip).toContain('Here the plan says KEEP: Keep it.');
  });

  it('says nothing where they agree, or while there is no move', () => {
    const notes = holdingNotesOf(buildMove(input()), new Map([['DDD', plans.get('DDD')!]]), {id: 'p1', name: 'First'});
    expect(notes).toEqual({});
    expect(holdingNotesOf(undefined, plans, {id: 'p1', name: 'First'})).toEqual({});
  });

  it('in the move\'s row, names a step of the plan that speaks against buying more', () => {
    expect(planAgainstOf(plans.get('DDD'), 'First')).toEqual({tag: 'plan: sell some', text: 'First\'s plan says SELL SOME: Over your limit: sell some.'});
    expect(planAgainstOf({kind: 'review', verb: 'YOUR CALL', text: 'Past the tests.'}, 'First')!.tag).toBe('plan: your call');
    expect(planAgainstOf(plans.get('AAA'), 'First')).toBeUndefined();
    expect(planAgainstOf(undefined, 'First')).toBeUndefined();
  });
});
