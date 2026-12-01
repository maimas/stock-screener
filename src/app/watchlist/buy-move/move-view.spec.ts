import {buildMove, MoveAccount, MoveInput, moveWith, checkMove} from './move';
import {boughtSentence, moveViewOf, MOVE_TITLE, NOTHING} from './move-view';
import type {PlanCandidate} from '../buy-plan/buy-plan';
import {FIGURES} from '../evidence.generated';

// What the box "This week's buy" prints. Made-up portfolios, symbols and amounts.
describe('moveViewOf', () => {
  const calm = {bad: 23, typical: 4.3, good: 41};
  const volatile = {bad: 41, typical: 2.4, good: 85};
  const candidates: PlanCandidate[] = [
    {symbol: 'AAA', cases: calm, volatility: 30, context: {}},
    {symbol: 'BBB', cases: volatile, volatility: 60, context: {}},
    {symbol: 'CCC', cases: volatile, volatility: 70, tied: 'A', context: {}},
  ];
  const one: MoveAccount = {id: 'p1', name: 'First', value: 40_000, cashToUse: 8_000, budgetPercent: 5, limitPercent: 100, held: {}};
  const two: MoveAccount = {id: 'p2', name: 'Second', value: 20_000, cashToUse: 4_000, budgetPercent: 5, limitPercent: 100, held: {}, wholeShares: true};
  const input = (over: Partial<MoveInput> = {}): MoveInput => ({
    accounts: [one, two], candidates, holdings: [], correlation: () => 0.3, owned: () => 0,
    prices: {AAA: 50, BBB: 120, CCC: 700}, ...over,
  });

  it('is called "This week\'s buy"', () => {
    expect(MOVE_TITLE).toBe('This week\'s buy');
  });

  it('answers first: how much to buy, in which portfolios, and the cash kept', () => {
    const move = buildMove(input());
    const view = moveViewOf(move, {flags: []});
    expect(view.answer.text).toBe(`Buy $${move.invested.toLocaleString('en-US', {maximumFractionDigits: 0})} in First and Second · keep ` +
      `$${Math.round(move.kept).toLocaleString('en-US')} as cash`);
    expect(view.answer.tag).toBe('Estimate');
    expect(view.risk!.text).toMatch(/^Bad case −\$[\d,]+ in all, each portfolio within its loss budget$/);
  });

  // Two blind reviews, 2026-11-29: "Bad case −$719 in all" beside "All at their bad case −$1,175", and parts adding to
  // −$766: three answers to one question. One figure in sight; the tooltip says how the others relate to it.
  it('shows one bad case for the buy, and says in its tooltip what the parts add to and what all at once would be', () => {
    const move = buildMove(input());
    const view = moveViewOf(move, {flags: []});
    expect(view.risk!.also).toBeUndefined();
    const money = (x: number) => `\u2212$${Math.round(-x).toLocaleString('en-US')}`;
    const parts = move.accounts.filter(a => a.lines.length).reduce((sum, a) => sum + a.bad, 0);
    expect(view.risk!.tip).toContain(`The portfolios' own bad cases add to ${money(parts)}`);
    expect(view.risk!.tip).toContain(`If every stock fell to its own tested bad case at once: ${money(move.mix.plainBad.value)} (Tested).`);
  });

  // A blind review, 2026-11-29: "keep $4,392 as cash" never said why so much stays cash.
  it('says at the headline why the cash kept stays cash, a portfolio at a time', () => {
    const move = buildMove(input());
    const view = moveViewOf(move, {flags: []});
    const keeping = move.accounts.filter(a => a.kept >= 1);
    expect(keeping.length).toBeGreaterThan(0);
    expect(view.answer.tip).toMatch(/^Why \$[\d,]+ stays as cash: /);
    keeping.forEach(a => expect(view.answer.tip).toContain(`${a.name}: ${a.keptWhy}`));
  });

  // The owner, 2026-11-29: "worst and best case should be sufficient". A row has no typical case to show.
  it('shows a pick\'s bad and good case, and no typical one', () => {
    const row = moveViewOf(buildMove(input()), {flags: []}).accounts[0].rows[0];
    expect(row.bad).toMatch(/^−\$[\d,]+$/);
    expect(row.good).toMatch(/^\+\$[\d,]+$/);
    expect(Object.keys(row).filter(k => /typical/i.test(k))).toEqual([]);
    expect(Object.keys(row.n)).not.toContain('typical');
  });

  it('gives each portfolio its stocks, dollars and shares, cash kept, and bad case against its own loss budget', () => {
    const move = buildMove(input());
    const view = moveViewOf(move, {flags: []});
    expect(view.accounts.map(a => a.name)).toEqual(['First', 'Second']);
    const second = view.accounts[1];
    second.rows.forEach(r => expect(r.sharesText).toMatch(/^\d+$/));
    const first = view.accounts[0];
    expect(first.cashText).toBe('$8,000');
    expect(first.keptText).toMatch(/^\$[\d,]+$/);
    expect(first.badText).toMatch(/^−\$[\d,]+$/);
    expect(first.budgetText).toBe('$2,000');
    expect(first.within).toBe(true);
    first.rows.forEach(r => {
      expect(r.amountText).toMatch(/^\$[\d,]+$/);
      expect(r.brief.length).toBeGreaterThan(5);
      expect(r.more).toContain(r.brief);
    });
  });

  // No "Whole shares only" on the page (the owner, 2026-11-29): a part of a share is said at the pointer, with nothing to tick.
  it('says at the pointer that less than one share takes a broker selling parts of a share, and asks for no tick', () => {
    const rows = moveViewOf(buildMove(input({accounts: [{...one, cashToUse: 600}]})), {flags: []}).accounts[0].rows;
    const part = rows.find(r => r.partShare)!;
    expect(part).withContext(rows.map(r => r.sharesText).join(', ')).toBeDefined();
    expect(part.sharesTip).toMatch(/^0\.\d\d shares at today's \$[\d,]+\.\d\d\. Less than one share: it takes a broker that sells parts of a share\.$/);
  });

  // A review, 2026-11-29: once recorded, the box said nothing of it and proposed the same buy again.
  it('says what a portfolio bought this week and how much of its loss budget that took', () => {
    const bought = {...two, bought: [{symbol: 'EEE', amount: 250, badPercent: 41}, {symbol: 'FFF', amount: 262, badPercent: 23}]};
    const view = moveViewOf(buildMove(input({accounts: [one, bought]})), {flags: []});
    // The sign stays with its amount when the line wraps (it broke as "−" / "$225" at 1920 in a real browser).
    expect(view.accounts[1].bought).toBe('Bought this week: EEE $250 and FFF $262. At their tested bad case −\u2060$163: counted against ' +
      'the week\'s loss budget with what is bought now.');
    expect(view.accounts[0].bought).toBeUndefined();
    expect(view.accounts[1].boughtOf).withContext('the same, as figures: the table words it again where orders still wait')
      .toEqual({list: [{symbol: 'EEE', amount: 250}, {symbol: 'FFF', amount: 262}], bad: view.accounts[1].boughtOf!.bad});
    expect(boughtSentence(view.accounts[1].boughtOf!.list, view.accounts[1].boughtOf!.bad)).toBe(view.accounts[1].bought!);
  });

  // The owner, 2026-11-30, with orders waiting at Alpaca and none filled: the page said "Bought this week".
  it('a buy still waiting at the broker is ordered, not bought', () => {
    const list = [{symbol: 'EEE', amount: 250}, {symbol: 'FFF', amount: 262}];
    const tail = ' At their tested bad case −⁠$163: counted against the week\'s loss budget with what is bought now.';
    expect(boughtSentence(list, -163, new Set(['EEE', 'FFF']))).toBe('Ordered this week, waiting at Alpaca: EEE $250 and FFF $262.' + tail);
    expect(boughtSentence(list, -163, new Set(['FFF']))).toBe('Bought this week: EEE $250. Ordered, waiting at Alpaca: FFF $262.' + tail);
    expect(boughtSentence(list, -163, new Set(['ZZZ']))).withContext('an order of another stock').toBe('Bought this week: EEE $250 and FFF $262.' + tail);
  });

  // A review, 2026-11-29: two bad cases for the same buy in one box. "App's split" keeps its own name: it is the
  // split the forward test (#13) compares with, and the box it was named after ("Could add") is folded away.
  it('opens the other ways to split with the move shown, the same figures as the headline, then the others by name', () => {
    const move = buildMove(input());
    const view = moveViewOf(move, {flags: []});
    const first = view.alternatives[0];
    expect(first.name).toBe('The engine\'s split');
    expect(first.plan).toBeTrue();
    expect(view.risk!.text).toContain(`Bad case ${first.bad} in all`);
    expect(view.risk!.tip).toContain(`at once: ${first.plainBad}`);
    expect(view.alternatives.map(a => a.name)).toContain('App\'s split');
    expect(view.alternatives.some(a => /Could add/.test(a.name) || /Could add/.test(a.rule))).toBeFalse();
    expect(view.alternatives.map(a => a.name)).not.toContain('This plan');
  });

  // A blind review, 2026-11-29: the plan's tested strip said DIP BUYs trailed the market right under "Buy $3,108" of
  // them, and nothing in the box said so or what the buy adds. The newest test, beside where the picks came from.
  it('says beside where the picks came from how DIP BUYs did against the market in the newest test, and what the buy adds', () => {
    const view = moveViewOf(buildMove(input()), {flags: []});
    const t = FIGURES.seventh;
    const signed = (x: number) => `${x >= 0 ? '+' : '\u2212'}${Math.abs(x).toFixed(1)}%`;
    expect(view.from!.also!.text).toBe(`DIP BUY, on average ${signed(t.profit.mean)} in 6 months · the market ${signed(t.market.sp500)}`);
    expect(view.from!.also!.tag).toBe('Tested');
    expect(view.from!.also!.tip).toContain(`${t.stocks} stocks never used to build the rule`);
    expect(view.from!.also!.tip).toContain('What this buy adds is the size');
    expect(view.from!.also!.tip).toContain(t.market.beats ? 'did better than the market' : 'not a way to beat the market');
  });

  it('says "Buy nothing this week" with its reason', () => {
    const watched = candidates.map(c => ({...c, watch: {word: 'WAIT' as const, short: 'too early', day: '2026-11-27'}}));
    const view = moveViewOf(buildMove(input({candidates: watched})), {flags: []});
    expect(view.answer.text).toBe(NOTHING);
    expect(NOTHING).toBe('Buy nothing this week');
    expect(view.nothing).toContain('none');
    expect(view.risk).toBeUndefined();
    expect(view.leftOut.length).toBe(3);
    expect(view.leftOut.every(l => l.putBack)).toBe(true);
  });

  it('puts the plan\'s step against buying more first in "Against", and says how the plan\'s "add" stands beside the move', () => {
    const move = buildMove(input());
    const [a, b] = move.accounts.flatMap(acc => acc.lines.map(l => l.symbol));
    const view = moveViewOf(move, {flags: [], plan: {
      [a]: {against: {tag: 'plan: sell some', text: 'First\'s plan says SELL SOME: over your limit.'}},
      [b]: {add: 'add 1.4% ($1,439)'},
    }});
    const row = (s: string) => view.accounts.flatMap(acc => acc.rows).find(r => r.symbol === s)!;
    expect(row(a).against.text).toBe('plan: sell some');
    expect(row(a).against.tip).toBe('First\'s plan says SELL SOME: over your limit.');
    expect(row(a).n.against).toBe(1);
    expect(row(b).more).toContain('"What you own" says "add 1.4% ($1,439)": that is its size alone; here the picks share the cash.');
  });

  it('with amounts typed or the AI\'s, says whose they are and shows the flags in sight', () => {
    const base = buildMove(input());
    const amounts = [{account: 'p2', symbol: 'AAA', amount: 9_000}];
    const other = moveWith(input(), base, amounts);
    const view = moveViewOf(other, {flags: checkMove(input(), amounts), whose: 'your amounts'});
    expect(view.answer.text).toContain('(your amounts)');
    expect(view.flags).toContain('Second: $9,000 is $5,000 more than its $4,000 of cash to use.');
    expect(view.accounts[1].within).toBe(false);
  });

  // A look at 1920 (2026-11-29): amounts over a loss budget were said three times, in the bad-case line, in a red flag
  // under it and in the portfolio's red bad case. The bad-case line is the flag now: red, naming the portfolio.
  it('says a broken loss budget once, in the bad-case line, red, and not again as a flag; other flags stay', () => {
    const base = buildMove(input());
    const amounts = [{account: 'p2', symbol: 'CCC', amount: 3_500}, {account: 'p1', symbol: 'AAA', amount: 8_500}];
    const flags = checkMove(input(), amounts);
    expect(flags.map(f => f.rule)).toContain('budget');
    const view = moveViewOf(moveWith(input(), base, amounts), {flags, whose: 'your amounts'});
    expect(view.risk!.text).toMatch(/^Bad case −\$[\d,]+ in all: over the loss budget in Second$/);
    expect(view.risk!.over).toBe(true);
    expect(view.flags.some(f => f.includes('loss budget'))).withContext(view.flags.join(' | ')).toBe(false);
    expect(view.flags).toContain('First: $8,500 is $500 more than its $8,000 of cash to use.');
    expect(moveViewOf(base, {flags: []}).risk!.over).toBe(false);
  });

  it('the AI\'s move: each row says the AI\'s reason, the engine\'s amount beside it, and what the engine buys that the AI does not', () => {
    const engine = buildMove(input());
    const kept = engine.accounts[0].lines[0];
    const dropped = engine.accounts.flatMap(a => a.lines.map(l => ({account: a.id, l}))).find(it => it.l.symbol !== kept.symbol)!;
    const amounts = [{account: 'p1', symbol: kept.symbol, amount: 1000}];
    const move = moveWith(input(), engine, amounts);
    const beside = Object.fromEntries(engine.accounts.flatMap(a => a.lines.map(l => [`${a.id}:${l.symbol}`, l.amount])));
    const view = moveViewOf(move, {
      flags: checkMove(input(), amounts), whose: 'the AI\'s amounts',
      whys: {[`p1:${kept.symbol}`]: 'Its tested bad case is the smallest.'},
      beside: {label: 'Engine', whose: 'The engine', amounts: beside},
    });
    expect(view.answer.tag).toBe('AI');
    expect(view.answer.text).toContain('(the AI\'s amounts)');
    expect(view.beside).toBe('Engine');
    const row = view.accounts[0].rows[0];
    expect(row.brief).toBe('Its tested bad case is the smallest');
    expect(row.more).toMatch(/^Its tested bad case is the smallest\. The engine: /);
    expect(row.beside).toEqual({text: `$${Math.round(kept.amount).toLocaleString('en-US')}`, n: kept.amount});
    // What the engine buys and the AI does not: one sentence a portfolio, never one a stock; a comparison, so not among
    // the warnings of what is not bought (a look at 1920 found it orange beside them).
    const where = view.accounts.find(a => a.id === dropped.account)!;
    expect(where.notBought.filter(it => /engine/.test(it))).toEqual([]);
    const said = [where.otherBuys ?? '', where.none ?? ''].filter(it => /engine/.test(it));
    expect(said.length).toBe(1);
    expect(said[0]).toContain(`${dropped.l.symbol} $${Math.round(dropped.l.amount).toLocaleString('en-US')}`);
    expect(said[0]).toMatch(where.rows.length ? /^The engine also buys .+ here\.$/ : /^The AI buys nothing here; the engine buys .+\.$/);
  });

  it('the AI\'s "buy nothing": the answer says so, tagged AI, its reason at the pointer and not said twice', () => {
    const engine = buildMove(input());
    const move = moveWith(input(), engine, []);
    const view = moveViewOf(move, {flags: [], whose: 'the AI\'s amounts', nothingWhy: 'Results are close for every pick: wait a week.'});
    expect(view.answer).toEqual(jasmine.objectContaining({text: NOTHING, tag: 'AI', tip: 'Results are close for every pick: wait a week.'}));
    expect(view.nothing).toBeUndefined('the AI\'s line above says why');
  });
});
