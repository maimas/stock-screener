import {Stock} from "../../api/microsoft-money.service";
import {LineRow, MoveView} from "../buy-move/move-view";
import {ViewsState} from "../claude-view";
import {HoldingPlan} from "../plan";
import {Reading} from "../portfolio-ai";
import {headOf} from "../portfolio-head/head-view";
import {PortfolioView, PositionRow} from "../portfolio-view";
import {sizingFor, toSell} from "../recommendations";
import {riskOf, summarize, TestedCases} from "../sizing";
import {viewOf} from "../positions";
import {NO_GROUPS, TiedGroups} from "../tied-groups";
import {makeStock} from "../testing/fixtures";
import {FILTERS, tableOf, TableRow, TableSources, TableView} from "./table-view";

/**
 * Made-up stocks and figures only: this repository is public. A portfolio worth $50,000: $40,000 in four stocks and
 * $10,000 in cash, a limit of 8% ($4,000). AAA is marked DIP BUY and its bad case is over the limit.
 */
const TODAY = '2026-11-29';
const CASES: TestedCases = {lossPercent: 40, typicalPercent: 5, gainPercent: 55, group: 'volatile', count: 100} as unknown as TestedCases;

function position(symbol: string, shares: number, paid: number, now: number, o: { day?: string, cases?: TestedCases, verdict?: string, index?: number } = {}): PositionRow {
  const view = viewOf({symbol, shares, price: paid, ...(o.day ? {day: o.day} : {})}, {
    price: now, portfolioValue: 50_000, today: TODAY, ...(o.index !== undefined ? {indexThen: 100, indexNow: 100 * (1 + o.index / 100)} : {}),
  });
  const risk = riskOf(view, o.cases, 4000, 50_000);
  return {symbol, view, ...(o.verdict ? {verdict: o.verdict as PositionRow['verdict']} : {}), ...(o.cases ? {cases: o.cases} : {}), ...(risk ? {risk} : {})};
}

function ownOf(rows: PositionRow[]): PortfolioView {
  const risks = new Map(rows.flatMap(row => row.risk ? [[row.symbol, row.risk] as const] : []));
  return {rows, summary: summarize(rows.map(row => row.view), risks, 50_000), portfolioValue: 50_000, budget: 4000, limitPercent: 8, limitIsDefault: false};
}

const ROWS = [
  position('AAA', 100, 150, 200, {day: '2026-09-01', cases: CASES, verdict: 'DIP BUY', index: 10}),   // $20,000, +33.3%, bad −$8,000: over
  position('BBB', 100, 100, 110, {day: '2026-03-01', index: 12}),                                       // $11,000, +10%, behind
  position('CCC', 50, 100, 120, {day: '2026-10-01', cases: {...CASES, lossPercent: 30, gainPercent: 40} as TestedCases, verdict: 'DIP BUY', index: 5}), // $6,000
  position('DDD', 30, 100, 100),                                                                        // $3,000, no date
];
const PLANS = new Map<string, HoldingPlan>([
  ['AAA', {kind: 'trim', verb: 'SELL SOME', text: 'This stock could lose more than your $4,000 limit. Keep only the amount shown.', amount: 'keep $10,000'}],
  ['BBB', {kind: 'review', verb: 'YOUR CALL', text: 'Keep or sell: your call.'}],
  ['CCC', {kind: 'hold', verb: 'KEEP', text: 'Keep this one for 6 months.', add: {verb: 'BUY', label: 'add 2.0% ($1,000)', text: 'You own less of it than its size.'}}],
  ['DDD', {kind: 'outside', verb: 'NO OPINION', text: 'The plan does not cover this stock.'}],
]);
const TIED: TiedGroups = {groups: [{letter: 'A', index: 0, symbols: ['AAA', 'BBB', 'EEE'], level: 0.8, sector: ''}], alone: ['CCC', 'DDD', 'FFF'], unknown: []};
const NO_VIEWS: ViewsState = {views: {}, history: {}, failed: {}};
const stocks = (symbols: string[]): Map<string, Stock> => new Map(symbols.map(symbol => [symbol, makeStock({symbol, price: 100})]));

const line = (symbol: string, amount: number, bad: number, good: number, more: Partial<LineRow> = {}): LineRow => ({
  symbol, amount, amountText: `$${amount}`, sharesText: '5', sharesTip: '5 shares at today\'s $100.', partShare: false,
  bad: `−$${-bad}`, good: `+$${good}`, brief: 'Moves apart from what you hold', more: 'Moves apart from what you hold. Sized to carry the same risk.',
  against: {text: '—', tip: '', count: 0}, n: {amount, shares: 5, bad, good, watch: 99, against: 0}, ...more,
});

function moveView(rows: LineRow[], more: Partial<MoveView['accounts'][number]> = {}): MoveView {
  const invested = rows.reduce((sum, row) => sum + row.amount, 0);
  return {
    answer: {text: `Buy $${invested}`, tag: 'Estimate', tip: ''},
    accounts: [{
      id: 'p1', name: 'Brokerage', cashText: '$10,000', cashTip: 'Context: the cash Brokerage can spend.', investedText: `$${invested.toLocaleString('en-US')}`,
      keptText: `$${(10_000 - invested).toLocaleString('en-US')}`, keptTip: 'Context: the rest keeps the bad case within the budget.', badText: '−$900', budgetText: '$1,500',
      within: true, riskTip: 'Estimate: 1 in 10 half-years would end below −$900.', budgetPercent: 3, rows, notBought: [], ...more,
    }],
    leftOut: [], alternatives: [], flags: [],
  };
}

function sources(more: Partial<TableSources> = {}): TableSources {
  return {
    shown: {id: 'p1', name: 'Brokerage'}, own: ownOf(ROWS), cash: 10_000, plans: PLANS, stocks: stocks(['AAA', 'BBB', 'CCC', 'DDD', 'EEE', 'FFF']),
    names: {AAA: 'Alpha Chips Inc', EEE: 'Echo Power Corp'}, tied: TIED, views: NO_VIEWS, worths: {p1: 50_000}, engine: {}, left: [], notes: {},
    fresh: new Set<string>(), today: TODAY, ...more,
  };
}

const rowOf = (view: TableView, key: string): TableRow => view.sections.flatMap(section => section.rows).find(row => row.key === key)!;
const dollars = (text: string): number => Number(text.replace(/[^0-9.−-]/g, '').replace('−', '-'));

describe('the one table of the Portfolio view', () => {
  it('has a row a stock held, with its value, its share, its result, the market since and how far it is against it', () => {
    const table = tableOf(sources());
    const held = table.sections[0];
    expect([held.key, held.title, held.facts]).toEqual(['held', 'Your positions', '4 stocks · $40,000']);
    expect(held.rows.map(row => row.symbol)).toEqual(['AAA', 'BBB', 'CCC', 'DDD']);
    const a = rowOf(table, 'held:p1:AAA');
    expect([a.value, a.percent, a.result, a.market, a.versus]).toEqual(['$20,000', '40.0%', '+33.3%', '+10.0%', '+23.3%']);
    expect([a.resultTone, a.versusTone]).toEqual(['gain', 'gain']);
    expect(a.name).toBe('Alpha Chips Inc');
    expect(a.valueTip).toContain('100 shares · paid 150.00 a share · 200.00 now');
    const b = rowOf(table, 'held:p1:BBB');
    expect([b.result, b.market, b.versus, b.versusTone]).toEqual(['+10.0%', '+12.0%', '−2.0%', 'loss']);
    // No purchase date: nothing to compare with.
    const d = rowOf(table, 'held:p1:DDD');
    expect([d.result, d.market, d.versus, d.versusTone]).toEqual(['0.0%', '—', '—', '']);
    expect(table.hasMarket).toBeTrue();
    expect(table.hasGroups).toBeTrue();
  });

  // The owner, 2026-12-02, could not see how a stock with a loss was ahead of the market: the two columns became one.
  it('says how far a stock is from the market as the two figures shown give it, and both in a sentence', () => {
    // Paid 100, 98.64 now: −1.36%, shown −1.4%. The market −4.24%, shown −4.2%. Unrounded +2.88; shown, +2.8.
    const eex = position('EEX', 10, 100, 98.64, {day: '2026-09-01', index: -4.24});
    const table = tableOf(sources({own: ownOf([...ROWS, eex]), stocks: stocks(['AAA', 'BBB', 'CCC', 'DDD', 'EEX'])}));
    const a = rowOf(table, 'held:p1:EEX');
    expect([a.result, a.market, a.versus, a.versusTone]).toEqual(['−1.4%', '−4.2%', '+2.8%', 'gain']);
    expect(a.versusTip).toBe('−1.4% since you bought it, against the market\'s −4.2% over the same time: 2.8 points ahead of it.');
    expect(rowOf(table, 'held:p1:BBB').versusTip).toBe('+10.0% since you bought it, against the market\'s +12.0% over the same time: 2.0 points behind it.');
    expect(rowOf(table, 'held:p1:DDD').versusTip).toBe('No purchase date: what the market did since is not known.');
  });

  it('says in dollars what a stock held has gained, and what the same money in the market would have', () => {
    const table = tableOf(sources());
    // AAA: paid $15,000, worth $20,000; the market +10% of $15,000 is +$1,500.
    const a = rowOf(table, 'held:p1:AAA');
    expect([a.gain, a.gainTone, a.n.gain]).toEqual(['+$5,000', 'gain', 5000]);
    expect(a.gainTip).toBe('Paid $15,000, worth $20,000 now. The same money in the market from the same day: +$1,500. $3,500 ahead of it.');
    // BBB: paid $10,000, worth $11,000; the market +12% is +$1,200.
    const b = rowOf(table, 'held:p1:BBB');
    expect([b.gain, b.gainTone]).toEqual(['+$1,000', 'gain']);
    expect(b.gainTip).toBe('Paid $10,000, worth $11,000 now. The same money in the market from the same day: +$1,200. $200 behind it.');
    // DDD: no purchase date, so no market to put beside it.
    const d = rowOf(table, 'held:p1:DDD');
    expect([d.gain, d.gainTone]).toEqual(['$0', '']);
    expect(d.gainTip).toBe('Paid $3,000, worth $3,000 now. No purchase date: what the market did since is not known.');
    // The sum adds the whole dollars the rows show: paid $33,000 for $40,000.
    const sum = table.sections[0].total!;
    expect([sum.gain, sum.gainTone]).toEqual(['+$7,000', 'gain']);
    expect(table.sections[0].rows.reduce((total, row) => total + dollars(row.gain), 0)).toBe(dollars(sum.gain));
  });

  it('says the same money in the market for all of them once every stock has a purchase date', () => {
    const sum = tableOf(sources({own: ownOf(ROWS.slice(0, 3))})).sections[0].total!;
    // +$7,000 gained; the market: $1,500 + $1,200 + $250.
    expect(sum.gain).toBe('+$7,000');
    expect(sum.gainTip).toBe('Paid $30,000, worth $37,000 now. The same money in the market, each stock from the day it was bought (one bought in parts, from the average day of its money): +$2,950. ' +
      '$4,050 ahead of it.');
  });

  it('says no gain for a stock not held', () => {
    const table = tableOf(sources({moveView: moveView([line('EEE', 2000, -800, 1100)]), left: [{symbol: 'FFF', why: 'Moves with AAA.', putBack: true}]}));
    for (const key of ['add:p1:EEE', 'later:p1:FFF']) {
      const row = rowOf(table, key);
      expect([row.gain, row.gainTone, row.n.gain]).withContext(key).toEqual(['—', '', undefined]);
    }
    expect(table.sections.find(section => section.part === 'add')!.total!.gain).toBe('');
  });

  it('says a bad and a good case only for a stock marked DIP BUY, and never an estimate for another', () => {
    const table = tableOf(sources());
    const a = rowOf(table, 'held:p1:AAA'), b = rowOf(table, 'held:p1:BBB');
    expect([a.bad, a.good, a.over]).toEqual(['−$8,000', '+$11,000', true]);
    expect(a.badTip).toContain('over your limit of $4,000');
    expect([b.bad, b.good, b.over]).toEqual(['—', '—', false]);
    expect(b.badTip).toBe('Only stocks marked DIP BUY were measured in the tests; this one is not marked now.');
  });

  it('says the plan\'s step in a stock\'s own row: what to sell and what to keep, as the head of the view counts them', () => {
    const own = ownOf(ROWS);
    const table = tableOf(sources({own}));
    const a = rowOf(table, 'held:p1:AAA').plan;
    const sell = toSell(sizingFor(own))[0];
    expect([sell.symbol, sell.keep, sell.free]).toEqual(['AAA', 10_000, 10_000]);
    expect([a.verb, a.kind, a.asks, a.amount]).toEqual(['SELL SOME', 'trim', true, '$10,000']);
    expect(a.notes).toEqual([{text: 'keep $10,000', kind: 'plain'}]);
    expect(a.tip).toContain('SELL SOME: This stock could lose more than your $4,000 limit.');
    expect(a.tip).toContain('Selling $10,000 of it leaves $10,000');
    // The head draws the portfolio after the same sale: the cash grows by what the row says to sell.
    const head = headOf({holdings: sizingFor(own)!.holdings, cash: 10_000, limitPercent: 8, buys: [], tied: TIED})!;
    expect(head.after.cash - head.now.cash).toBe(dollars(a.amount!));

    expect(rowOf(table, 'held:p1:BBB').plan).toEqual(jasmine.objectContaining({verb: 'YOUR CALL', asks: true, notes: []}));
    const c = rowOf(table, 'held:p1:CCC').plan;
    expect([c.verb, c.asks]).toEqual(['KEEP', false]);
    expect(c.notes).toEqual([{text: 'add 2.0% ($1,000)', kind: 'buy'}]);
    expect(rowOf(table, 'held:p1:DDD').plan.verb).toBe('NO OPINION');
  });

  it('names no stock over the limit, and nothing to sell, while a holding has no price', () => {
    const rows = [...ROWS.slice(0, 3), position('GONE', 5, 20, NaN)];
    const table = tableOf(sources({own: ownOf(rows)}));
    const a = rowOf(table, 'held:p1:AAA');
    expect(a.over).toBeFalse();
    expect(a.plan.amount).toBeUndefined();
    expect(a.is.over).toBeFalse();
    expect(rowOf(table, 'held:p1:GONE').value).toBe('—');
  });

  it('sums up what is held: its worth and share, its result against the market, the cases of the marked stocks', () => {
    const table = tableOf(sources({cashAfter: 13_000}));
    const sum = table.sections[0].total!;
    expect([sum.label, sum.value, sum.percent]).toEqual(['All 4', '$40,000', '80.0%']);
    // Paid $33,000 for what is worth $40,000.
    expect(sum.result).toBe('+21.2%');
    // One stock has no purchase date: the market since is not said for "all" of them, and the tip says for which it is.
    expect([sum.market, sum.versus]).toEqual(['—', '—']);
    expect(sum.compareTip).toContain('3 of your 4 priced stocks can be compared with the market');
    // The two marked DIP BUY: −$8,000 and −$1,800; +$11,000 and +$2,400.
    expect([sum.bad, sum.good]).toEqual(['−$9,800', '+$13,400']);
    expect(sum.says).toBe('the 2 marked DIP BUY, if each had its bad, or its good, half-year at once');
    // The sums are the sums of their columns.
    const rows = table.sections[0].rows;
    expect(rows.filter(row => row.bad !== '—').reduce((total, row) => total + dollars(row.bad), 0)).toBe(dollars(sum.bad));
    expect(rows.filter(row => row.good !== '—').reduce((total, row) => total + dollars(row.good), 0)).toBe(dollars(sum.good));
    expect(table.sections[0].cash).toEqual({value: '$10,000', percent: '20.0%', after: '$13,000 after the steps'});
  });

  it('compares all of them with the market once every stock has a purchase date', () => {
    const table = tableOf(sources({own: ownOf(ROWS.slice(0, 3))}));
    const sum = table.sections[0].total!;
    // Paid $30,000 for $37,000; the same money in the market: $15,000 at +10%, $10,000 at +12%, $5,000 at +5%.
    expect([sum.result, sum.market, sum.versus, sum.versusTone]).toEqual(['+23.3%', '+9.8%', '+13.5%', 'gain']);
    expect(sum.compareTip).toMatch(/^\+23\.3% together, against the market's \+9\.8% over the same time: 13\.5 points ahead of it\. The same money/);
    expect(sum.says).toBe('the 2 marked DIP BUY, if each had its bad, or its good, half-year at once');
  });

  it('says what the portfolio\'s AI suggests beside the plan, and where it would do something else', () => {
    const reading: Reading = {
      asked: '2026-11-29T17:00:00.000Z', holdings: ['AAA', 'BBB', 'CCC', 'DDD'], candidates: [], rows: {}, sources: [],
      stands: {leans: 'chips', lacks: 'defence', why: 'It leans on chips.'},
      held: {
        AAA: {word: 'WATCH', short: 'Passing fall', why: 'I would wait for its results.', act: 'WAIT', until: '2026-12-20'},
        BBB: {word: 'FINE', short: 'Still growing', why: 'I would keep it.', act: 'KEEP'},
        CCC: {word: 'RETHINK', short: 'Repeats AAA', why: 'It repeats AAA.'},
        DDD: {word: 'FINE', short: 'Steady', why: 'It is steady.'},
      },
    };
    const table = tableOf(sources({reading}));
    expect(table.hasAi).toBeTrue();
    const a = rowOf(table, 'held:p1:AAA').ai!;
    expect([a.text, a.short, a.tone]).toEqual(['wait until Dec 20', 'Passing fall', 'differs']);
    expect(a.tip).toContain('not tested');
    expect(a.tip).toContain('The plan\'s step stays as it is: the stock is over your limit for as long as you wait.');
    // The row is still over the limit, and still among what there is to decide.
    expect(rowOf(table, 'held:p1:AAA').is).toEqual(jasmine.objectContaining({over: true, decide: true, differs: true}));
    expect(rowOf(table, 'held:p1:BBB').ai).toEqual(jasmine.objectContaining({text: 'keep', tone: 'plain'}));
    expect(rowOf(table, 'held:p1:CCC').ai).toEqual(jasmine.objectContaining({text: 'rethink', tone: 'differs'}));
    expect(rowOf(table, 'held:p1:DDD').ai).toEqual(jasmine.objectContaining({text: 'fine', tone: 'plain'}));
    expect(table.filters.find(f => f.key === 'differs')!.count).toBe(2);
    // Its word is drawn as a pill of the colour of what it means: green to keep, amber to wait, red to rethink.
    expect(['AAA', 'BBB', 'CCC', 'DDD'].map(symbol => rowOf(table, `held:p1:${symbol}`).ai!.cls)).toEqual(['wait', 'go', 'stop', 'go']);

    // Asked when it held other stocks: its words are said as old.
    const old = tableOf(sources({reading, readingOld: 'asked without DDD'}));
    expect(rowOf(old, 'held:p1:AAA').ai).toEqual(jasmine.objectContaining({old: true}));
    expect(rowOf(old, 'held:p1:AAA').ai!.tip).toMatch(/^asked without DDD: this word was for those\./);
    // No reading: no word, and no "AI differs" to point out.
    const none = tableOf(sources());
    expect(none.hasAi).toBeFalse();
    expect(none.filters.map(f => f.key)).not.toContain('differs');
  });

  it('counts what "Point out" would keep in sight, each from the same figures as the rows', () => {
    const table = tableOf(sources());
    const count = (key: string) => table.filters.find(f => f.key === key)!.count;
    expect(table.filters.map(f => f.key)).toEqual(FILTERS.filter(f => !f.ai).map(f => f.key));
    expect(count('decide')).withContext('SELL SOME and YOUR CALL').toBe(2);
    expect(count('over')).toBe(1);
    expect(count('behind')).withContext('BBB, −2.0% against the market').toBe(1);
    expect(count('big')).withContext('AAA and BBB are group A, 62% of the portfolio').toBe(2);
    expect(count('soon')).toBe(0);
  });

  it('adds what this week\'s buy buys, with the dollars in use, their share after, and the cases at that amount', () => {
    const view = moveView([line('EEE', 2000, -700, 1100), line('FFF', 1000, -300, 500)]);
    const table = tableOf(sources({moveView: view, engine: {'p1:EEE': 2000, 'p1:FFF': 1000}, fresh: new Set(['FFF'])}));
    const add = table.sections[1];
    expect([add.key, add.title, add.tag]).toEqual(['add:p1', 'New additions', 'Estimate']);
    expect(add.facts).toBe('2 stocks · buy $3,000 of $10,000 cash to use · keep $7,000');
    const e = rowOf(table, 'add:p1:EEE');
    // The Value cell says what is added: the dollars its order and the row of sums go by.
    expect([e.value, e.percent, e.amount, e.bad, e.good]).toEqual(['+$2,000', '4.0% after', 2000, '−$700', '+$1100']);
    expect(e.valueTip).toBe('What this week\'s buy adds. The portfolio that buys it holds none of it today.');
    expect(e.n.value).toBe(2000);
    expect([e.plan.verb, e.plan.asks, e.plan.notes]).toEqual(['BUY', true, []]);
    expect(e.name).toBe('Echo Power Corp');
    expect(e.group).toEqual({letter: 'A', index: 0});
    // Why it was picked is said at the pointer on its BUY.
    expect(e.plan.tip).toContain('Moves apart from what you hold.');
    expect(rowOf(table, 'add:p1:FFF').fresh).toBeTrue();
    expect(e.ai).withContext('the AI was not asked').toBeUndefined();
    // The part summed up: the dollars, the cases added, and the figure the buy holds against its loss budget.
    const sum = add.total!;
    expect([sum.label, sum.value, sum.percent, sum.bad, sum.good]).toEqual(['Both', '+$3,000', '6.0% after', '−$1,000', '+$1,600']);
    expect(sum.says).toBe('together about −$900 of your $1,500 loss budget');
    expect([sum.over, sum.tag]).toEqual([false, 'Estimate']);
    expect(tableOf(sources({moveView: moveView([line('EEE', 2000, -700, 1100)], {within: false})})).sections[1].total!.over).toBeTrue();
    // A stock held already: the purchase adds to what is held.
    const more = tableOf(sources({moveView: moveView([line('CCC', 1000, -300, 400)]), engine: {'p1:CCC': 1000}}));
    expect([rowOf(more, 'add:p1:CCC').value, rowOf(more, 'add:p1:CCC').percent]).toEqual(['+$1,000', '14.0% after']);
    expect(rowOf(more, 'add:p1:CCC').valueTip).toContain('holds $6,000 of it today');
  });

  // A review, 2026-11-30: the sum of "% after" was the dollars bought over the worth (2.0% + 4.0% under rows that said
  // 14.0% and 4.0%), and the Value cells said "holds $6,000" over a sum of the dollars bought.
  it('sums each column of the additions from what its rows say', () => {
    const view = moveView([line('CCC', 1000, -300, 400), line('EEE', 2000, -700, 1100)]);
    const add = tableOf(sources({moveView: view, engine: {'p1:CCC': 1000, 'p1:EEE': 2000}})).sections[1];
    expect(add.rows.map(row => [row.value, row.percent])).toEqual([['+$1,000', '14.0% after'], ['+$2,000', '4.0% after']]);
    expect([add.total!.value, add.total!.percent]).toEqual(['+$3,000', '18.0% after']);
    expect(add.rows.reduce((total, row) => total + dollars(row.value), 0)).toBe(dollars(add.total!.value));
  });

  it('keeps the minus of cash that the buys take below zero', () => {
    const cash = tableOf(sources({cashAfter: -500})).sections[0].cash!;
    expect(cash.after).toBe('−$500 after the steps');
    expect(cash.short).toBe('The buys cost $500 more than there is cash.');
    // And says the cash row also when there is none today and less than none after.
    expect(tableOf(sources({cash: 0, cashAfter: -500})).sections[0].cash).toEqual(jasmine.objectContaining({value: '$0', after: '−$500 after the steps'}));
    expect(tableOf(sources({cash: 0})).sections[0].cash).toBeUndefined();
  });

  // The same review: "keep" the AI gave to a YOUR CALL stood beside a SELL SOME the plan said a day later.
  it('says what the AI would do about a step only while the plan says that step, and a wait only before its day', () => {
    const held = (act: 'SELL NOW' | 'WAIT' | 'KEEP' | 'SELL', until?: string) => ({word: 'WATCH' as const, short: 'A few words', why: 'Why.', act, ...(until ? {until} : {})});
    const reading = (rows: Reading['held']): Reading => ({
      asked: '2026-11-29T17:00:00.000Z', holdings: ['AAA', 'BBB', 'CCC', 'DDD'], candidates: [], rows: {}, sources: [],
      stands: {leans: 'chips', lacks: 'defence', why: 'It leans on chips.'}, held: rows,
    });
    const said = (table: TableView, symbol: string) => rowOf(table, `held:p1:${symbol}`).ai!;
    // AAA is SELL SOME, BBB is YOUR CALL, CCC is KEEP.
    const crossed = tableOf(sources({reading: reading({AAA: held('KEEP'), BBB: held('WAIT', '2026-12-20'), CCC: held('SELL')})}));
    expect(['AAA', 'BBB', 'CCC'].map(symbol => said(crossed, symbol).text)).toEqual(['watch', 'watch', 'watch']);
    expect(said(crossed, 'BBB').tip).not.toContain('for as long as you wait');
    const fits = tableOf(sources({reading: reading({AAA: held('SELL NOW'), BBB: held('SELL')})}));
    expect([said(fits, 'AAA').text, said(fits, 'AAA').tone, said(fits, 'BBB').text]).toEqual(['sell now', 'agrees', 'sell']);
    expect([said(fits, 'AAA').cls, said(fits, 'BBB').cls, said(crossed, 'AAA').cls]).toEqual(['stop', 'stop', 'wait']);
    // A wait until a day that has come is over: its word stays.
    const waits = (until: string) => said(tableOf(sources({reading: reading({AAA: held('WAIT', until)})})), 'AAA').text;
    expect([waits('2026-11-30'), waits('2026-11-29'), waits('2026-11-20')]).toEqual(['wait until Nov 30', 'watch', 'watch']);
  });

  // The same review: "not this one" was said of a stock the AI buys, in the other portfolio counted.
  it('says where the AI would buy a stock it buys none of here', () => {
    const base = moveView([line('EEE', 2000, -700, 1100), line('FFF', 1000, -300, 500)]);
    const view: MoveView = {...base, accounts: [base.accounts[0], {...base.accounts[0], id: 'p2', name: 'Savings', rows: []}]};
    const ai = {amounts: {'p2:EEE': 700}, whys: {'p2:EEE': 'Savings has room for it'}, nothing: false, idea: ''};
    const table = tableOf(sources({moveView: view, engine: {'p1:EEE': 2000, 'p1:FFF': 1000}, ai, worths: {p1: 50_000, p2: 20_000}}));
    const e = rowOf(table, 'add:p1:EEE').ai!;
    expect([e.text, e.tone, e.use]).toEqual(['in Savings: $700', 'differs', undefined]);
    expect(e.tip).toContain('It would buy $700 of it in Savings, none here. Savings has room for it.');
    expect(rowOf(table, 'add:p1:FFF').ai!.text).toBe('not this one');
    expect([e.cls, rowOf(table, 'add:p1:FFF').ai!.cls]).toEqual(['none', 'none']);
  });

  it('adds up the dollars the rows show, also where a case ends on half a dollar', () => {
    // 41% of $2,250 and of $1,150 are 922.5 and 471.5 dollars: shown as 923 and 472, which add to 1,395.
    const view = moveView([line('EEE', 2250, -922.5, 1912.5, {bad: '−$923', good: '+$1,913'}), line('FFF', 1150, -471.5, 977.5, {bad: '−$472', good: '+$978'})]);
    const sum = tableOf(sources({moveView: view})).sections[1].total!;
    expect([sum.bad, sum.good]).toEqual(['−$1,395', '+$2,891']);
  });

  it('says the AI\'s amount beside the plan\'s: more, less, the same, none of it; and lets it be used where it is not in use', () => {
    const view = moveView([line('EEE', 2000, -700, 1100), line('FFF', 1000, -300, 500), line('GGG', 800, -200, 300), line('HHH', 600, -150, 250)]);
    const engine = {'p1:EEE': 2000, 'p1:FFF': 1000, 'p1:GGG': 800, 'p1:HHH': 600};
    const ai = {amounts: {'p1:EEE': 2500, 'p1:FFF': 1010, 'p1:GGG': 400}, whys: {'p1:EEE': 'The calmest pick'}, nothing: false, idea: 'Buy the calm ones.'};
    const table = tableOf(sources({moveView: view, engine, ai, stocks: stocks(['EEE', 'FFF', 'GGG', 'HHH'])}));
    const said = (symbol: string) => rowOf(table, `add:p1:${symbol}`).ai!;
    expect([said('EEE').text, said('EEE').tone, said('EEE').use]).toEqual(['buy more: $2,500', 'differs', {account: 'p1', symbol: 'EEE', amount: 2500}]);
    expect(said('EEE').tip).toContain('It would buy $2,500; the engine\'s split buys $2,000. The calmest pick.');
    expect([said('FFF').text, said('FFF').tone, said('FFF').use]).withContext('$10 apart is the same amount').toEqual(['agrees', 'agrees', undefined]);
    expect([said('GGG').text, said('GGG').use]).toEqual(['buy less: $400', {account: 'p1', symbol: 'GGG', amount: 400}]);
    expect([said('HHH').text, said('HHH').tone, said('HHH').use]).toEqual(['not this one', 'differs', undefined]);
    expect(table.filters.find(f => f.key === 'differs')!.count).toBe(3);
    // To buy, in any amount, is green; none of it is grey.
    expect(['EEE', 'FFF', 'GGG', 'HHH'].map(symbol => said(symbol).cls)).toEqual(['go', 'go', 'go', 'none']);

    // Once the AI's amount is the one in use, the row says so and offers nothing to use.
    const taken = moveView([line('EEE', 2500, -875, 1375), line('FFF', 1000, -300, 500)]);
    const used = rowOf(tableOf(sources({moveView: taken, engine, ai})), 'add:p1:EEE');
    expect([used.ai!.text, used.ai!.inUse, used.ai!.use]).toEqual(['buy more: $2,500', true, undefined]);
    expect(used.plan.notes).withContext('the AI\'s amount is not the owner\'s').toEqual([]);
    expect(used.plan.tip).toContain('The engine\'s split buys $2,000 here.');
    // An amount that is neither the engine's nor the AI's is the owner's.
    const typed = rowOf(tableOf(sources({moveView: moveView([line('EEE', 1500, -525, 825)]), engine, ai})), 'add:p1:EEE');
    expect(typed.plan.notes).toEqual([{text: 'your amount', kind: 'plain'}]);
    expect(typed.ai!.use).toEqual({account: 'p1', symbol: 'EEE', amount: 2500});
    // "Buy nothing this week" is said in every row.
    const nothing = tableOf(sources({moveView: view, engine, ai: {amounts: {}, whys: {}, nothing: true, idea: 'Results are days away.'}}));
    expect(rowOf(nothing, 'add:p1:EEE').ai).toEqual(jasmine.objectContaining({text: 'buy nothing this week', tone: 'differs'}));
  });

  // An audit of the view's figures and words, 2026-12-01.
  it('says a bad case just over the limit as over it, a missing market figure for what it is, and sums losses as its rows show them', () => {
    // The limit is $4,000 and the plan asks for a sale from a tenth over it, $4,400. $10,400 at a bad case of 40% is $4,160.
    const near = position('HHH', 104, 100, 100, {cases: CASES, verdict: 'DIP BUY'});
    // Bought more than a year before the prices of the market the page has: a date, and no market figure.
    const old = position('GGG', 10, 100, 100, {day: '2024-01-15'});
    // Losses of $2.50 and $1.50: their rows say −$3 and −$2.
    const lossA = position('JJJ', 1, 100, 97.5), lossB = position('KKK', 1, 50, 48.5);
    const table = tableOf(sources({own: ownOf([...ROWS, near, old, lossA, lossB]), stocks: stocks(['AAA', 'BBB', 'CCC', 'DDD', 'EEE', 'FFF', 'GGG', 'HHH', 'JJJ', 'KKK'])}));
    const h = rowOf(table, 'held:p1:HHH');
    expect([h.bad, h.over]).toEqual(['−$4,160', false]);
    expect(h.badTip).toContain('which is $160 over your limit of $4,000: the plan asks for a sale only from a tenth over it.');
    expect(rowOf(table, 'held:p1:CCC').badTip).toContain('which is within your limit of $4,000.');
    expect(rowOf(table, 'held:p1:AAA').badTip).toContain('which is over your limit of $4,000.');
    expect(rowOf(table, 'held:p1:GGG').gainTip).toBe('Paid $1,000, worth $1,000 now. What the market did since that day is not known: its prices have not loaded, ' +
      'or do not reach back that far.');
    expect(rowOf(table, 'held:p1:DDD').gainTip).toContain('No purchase date: what the market did since is not known.');
    expect([rowOf(table, 'held:p1:JJJ').gain, rowOf(table, 'held:p1:KKK').gain]).toEqual(['−$3', '−$2']);
    const sum = table.sections[0].total!;
    expect(sum.gain).withContext('+$7,000 less the $3 and the $2 the two rows show').toBe('+$6,995');
    expect(table.sections[0].rows.reduce((total, row) => total + dollars(row.gain), 0)).toBe(dollars(sum.gain));
  });

  it('shows a gain under half a dollar in cents, counts a stock once in a chip, and keeps a dash out of an order', () => {
    // A loss of 45 cents: "$0" stood there without a colour, beside a red "−1.0%".
    const small = position('LLL', 1, 45, 44.55, {day: '2026-10-01', index: 1});
    // AAA is held and left out of the buy: a row among the positions and one under "Not this week".
    const left = [{symbol: 'AAA', why: 'Left out.', putBack: true}];
    const table = tableOf(sources({own: ownOf([...ROWS, small]), stocks: stocks(['AAA', 'BBB', 'CCC', 'DDD', 'EEE', 'FFF', 'LLL']),
      moveView: moveView([line('EEE', 2000, -700, 1100)]), left}));
    const l = rowOf(table, 'held:p1:LLL');
    expect([l.gain, l.gainTone, l.result]).toEqual(['−$0.45', 'loss', '−1.0%']);
    const count = (key: string) => table.filters.find(f => f.key === key)!.count;
    const big = table.sections.flatMap(section => section.rows).filter(row => row.is.big);
    expect(big.map(row => row.key)).withContext('three rows of group A among the positions and "Not this week", AAA twice')
      .toEqual(jasmine.arrayContaining(['held:p1:AAA', 'held:p1:BBB', 'later:p1:AAA']));
    expect(count('big')).withContext('the stocks of those rows, AAA once').toBe(new Set(big.map(row => row.symbol)).size);
    expect(count('big')).toBeLessThan(big.length);
    // DDD has no word of the Watchlist AI: no place in that order, so its row comes last either way.
    expect(rowOf(table, 'held:p1:DDD').n.watch).toBeUndefined();
  });

  // At a broker a sale is whole shares: SELL SOME of less than one share had "Order…", and its panel could only say so.
  it('offers no order for a sale of less than one share on the portfolio a broker keeps', () => {
    // AAA: 100 shares at $200, its bad case $8,000 against a limit of $4,000: the plan frees $10,000, 50 shares.
    const whole = tableOf(sources({broker: {account: 'p1', waiting: []}}));
    expect(rowOf(whole, 'held:p1:AAA').order).toEqual({side: 'sell', dollars: 10_000, held: 100});
    // One share at $20,000: the same $10,000 to free is half a share.
    const one = position('AAA', 1, 15_000, 20_000, {day: '2026-09-01', cases: CASES, verdict: 'DIP BUY', index: 10});
    const under = tableOf(sources({own: ownOf([one, ...ROWS.slice(1)]), broker: {account: 'p1', waiting: []}}));
    const row = rowOf(under, 'held:p1:AAA');
    expect(row.order).toBeUndefined();
    expect(row.plan.notes.map(note => note.text)).toContain('under one share: nothing to order');
    // On a portfolio recorded by hand nothing changes: a sale there can be of a part of a share.
    expect(rowOf(tableOf(sources({own: ownOf([one, ...ROWS.slice(1)])})), 'held:p1:AAA').plan.notes.map(note => note.text)).not.toContain('under one share: nothing to order');
  });

  // The strip names the biggest group at any share; the chip counted none of its stocks until it reached 40%.
  it('points out the stocks of the group the strip names, at any share', () => {
    const rows = [position('AAA', 30, 150, 200, {day: '2026-09-01'}), position('BBB', 60, 100, 110, {day: '2026-03-01'}), position('DDD', 30, 100, 100)];
    const table = tableOf(sources({own: ownOf(rows)}));   // AAA $6,000 and BBB $6,600: group A is 25% of $50,000
    expect(table.filters.find(f => f.key === 'big')!.count).toBe(2);
    // One stock held of a letter is no group: nothing to point out.
    const one = tableOf(sources({own: ownOf([rows[0], rows[2]])}));
    expect(one.filters.find(f => f.key === 'big')!.count).toBe(0);
  });

  // The sum under "Value" was the sum before rounding: $1,000.40, $2,000.40 and $3,000.40 show as $1,000, $2,000 and
  // $3,000 over a total of "$6,001".
  it('adds the column under "Value" as its rows show it, and says the sum to the cent at the pointer', () => {
    const rows = [position('AAA', 1, 900, 1000.4), position('BBB', 1, 1900, 2000.4), position('CCC', 1, 2900, 3000.4), position('DDD', 1, 40, 45.25)];
    const table = tableOf(sources({own: ownOf(rows)}));
    expect(table.sections[0].rows.map(row => row.value)).toEqual(['$1,000', '$2,000', '$3,000', '$45.25']);
    const sum = table.sections[0].total!;
    expect(sum.value).withContext('$1,000 + $2,000 + $3,000 + $45.25, in whole dollars like every sum of $100 or more').toBe('$6,045');
    expect(table.sections[0].facts).toBe('4 stocks · $6,045');
    expect(sum.valueTip).toBe('The rows added up as they show. To the cent your stocks are worth $6,046.45: what "Worth" in the strip counts.');
  });

  it('does not call two small amounts the same because they are $25 apart', () => {
    const view = moveView([line('EEE', 40, -14, 22), line('FFF', 1000, -300, 500)]);
    const engine = {'p1:EEE': 40, 'p1:FFF': 1000};
    const ai = {amounts: {'p1:EEE': 60, 'p1:FFF': 1010}, whys: {}, nothing: false, idea: ''};
    const table = tableOf(sources({moveView: view, engine, ai}));
    expect(rowOf(table, 'add:p1:EEE').ai!.use).withContext('$60 against $40 is half as much again').toEqual({account: 'p1', symbol: 'EEE', amount: 60});
    expect(rowOf(table, 'add:p1:FFF').ai!.use).withContext('$1,010 against $1,000 is the same suggestion').toBeUndefined();
  });

  it('lists the stocks the buy leaves out, each with why, and what the AI would buy of one', () => {
    const left = [{symbol: 'FFF', why: 'The Watchlist AI says wait: results in 8 days.', putBack: true}, {symbol: 'EEE', why: 'Two picks of group A already.', putBack: false}];
    const ai = {amounts: {'p1:EEE': 700}, whys: {'p1:EEE': 'It is the calmest of the group.'}, nothing: false, idea: ''};
    const table = tableOf(sources({moveView: moveView([]), left, ai}));
    const later = table.sections.find(section => section.part === 'later')!;
    expect([later.title, later.facts]).toEqual(['Not this week', '2 more marked DIP BUY on your Watchlist']);
    const f = rowOf(table, 'later:p1:FFF'), e = rowOf(table, 'later:p1:EEE');
    expect([f.plan.verb, f.plan.asks, f.plan.tip, f.putBack, f.value, f.bad]).toEqual(['NOT THIS WEEK', false, 'The Watchlist AI says wait: results in 8 days.', true, 'not held', '—']);
    expect(f.ai).toBeUndefined();
    expect([e.putBack, e.ai!.text, e.ai!.tone]).toEqual([undefined, 'would buy $700', 'differs']);
    expect(e.is.decide).toBeFalse();
    // A stock held that the buy leaves out says what is held, and is ordered by its share like its own row above.
    const heldLeft = rowOf(tableOf(sources({moveView: moveView([]), left: [{symbol: 'CCC', why: 'Not this week.', putBack: false}]})), 'later:p1:CCC');
    expect([heldLeft.value, heldLeft.percent, heldLeft.n.value, heldLeft.n.percent]).toEqual(['holds $6,000', '12.0%', 6000, 12]);
    // Before the portfolio has cash there is no buy: the candidates are still listed.
    expect(tableOf(sources({left})).sections.find(section => section.part === 'later')!.title).toBe('Marked DIP BUY');
  });

  // The three columns said, for a stock not held, its price since the Watchlist marked it. Under "Gain %" that read
  // as a gain. The owner, with orders waiting and nothing held (2026-11-30): "the gain column shows gains where we
  // actualy have not gains": the columns are the position's gain against the market since it was bought, nothing else.
  it('a stock not held has no gain, no market and nothing against it; since it was marked is said at the pointer', () => {
    const snap = (p: number, v: 'D' | 'W') => ({p, v});
    const log = {v: 1 as const, days: {
      '2026-11-10': {spy: 500, s: {EEE: snap(120, 'W'), FFF: snap(50, 'D')}},
      '2026-11-14': {spy: 510, s: {EEE: snap(110, 'D'), FFF: snap(48, 'D')}},
      '2026-11-29': {spy: 535.5, s: {EEE: snap(100, 'D'), FFF: snap(100, 'D')}},
    }};
    const table = tableOf(sources({moveView: moveView([line('EEE', 2000, -700, 1100), line('FFF', 1000, -300, 500)]), log}));
    const e = rowOf(table, 'add:p1:EEE');
    expect([e.result, e.resultTone, e.market, e.versus, e.versusTone]).toEqual(['—', '', '—', '—', '']);
    // Marked on Nov 14 at 110, 100 today; the market 510 then, 535.5 today: a sentence at the pointer, not a figure.
    expect(e.resultTip).toBe('Not held here, so no gain of yours. Since the Watchlist marked it DIP BUY on Nov 14, 2026, 15 days ago: ' +
      '−9.1%; the market +5.0% over the same days.');
    expect([e.n.result, e.n.market, e.n.versus]).withContext('not ordered by a figure it has not').toEqual([undefined, undefined, undefined]);
    expect(e.is.behind).withContext('"Behind the market" is about what is held').toBeFalse();
    // FFF was marked on the first day the log knows it: that may be the day it was bought, so nothing is said.
    const f = rowOf(table, 'add:p1:FFF');
    expect([f.result, f.market, f.versus]).toEqual(['—', '—', '—']);
    expect(f.resultTip).toBe('Not held here, so no gain of yours.');
    // The same for a stock left out of the buy and for an order that waits at the broker.
    const others = tableOf(sources({
      moveView: moveView([line('FFF', 1000, -300, 500)]), log, left: [{symbol: 'EEE', why: 'Left out.', putBack: true}],
      broker: {account: 'p1', waiting: [{id: 'o1', symbol: 'EEE', side: 'buy' as const, qty: 2, limitPrice: 100, filledQty: 0}]},
    }));
    for (const key of ['later:p1:EEE', 'ordered:p1:o1']) {
      const row = rowOf(others, key);
      expect([row.result, row.market, row.versus, row.is.behind]).withContext(key).toEqual(['—', '—', '—', false]);
    }
  });

  it('shows the Watchlist AI\'s word as its own column keeps it, old views quieter with their day', () => {
    const view = (word: 'BUY SOME' | 'WAIT' | 'AVOID', day: string) => ({view: word, short: 'Strong growth', why: 'Its sales grow fast.', sources: [], asked: `${day}T10:00:00.000Z`, day});
    const views: ViewsState = {views: {AAA: view('BUY SOME', '2026-11-27'), BBB: view('AVOID', '2026-11-01')}, history: {}, failed: {}};
    const table = tableOf(sources({views}));
    const a = rowOf(table, 'held:p1:AAA').watch!;
    expect([a.word, a.cls, a.stale, a.from]).toEqual(['BUY SOME', 'buy', false, '']);
    expect(a.tip).toContain('asked about this stock alone (never about what you own); not tested');
    expect(a.tip).toContain('Its sales grow fast.');
    const b = rowOf(table, 'held:p1:BBB').watch!;
    expect([b.word, b.cls, b.stale, b.from]).toEqual(['AVOID', 'avoid', true, 'from Nov 1']);
    expect(rowOf(table, 'held:p1:CCC').watch).toBeUndefined();
  });

  it('does not sum up one stock: its row says its figures once', () => {
    const table = tableOf(sources({own: ownOf([ROWS[0]])}));
    expect(table.sections[0].rows.length).toBe(1);
    expect(table.sections[0].total).toBeUndefined();
    expect(table.sections[0].cash).toEqual(jasmine.objectContaining({value: '$10,000'}));
  });

  it('says what a counted portfolio holds of a stock it buys more of, from that portfolio\'s own holdings', () => {
    const view = moveView([line('EEE', 1000, -300, 500)], {id: 'p2', name: 'Savings'});
    const table = tableOf(sources({moveView: view, worths: {p1: 50_000, p2: 20_000}, heldBy: {p1: {EEE: 9000}, p2: {EEE: 3000}}}));
    const row = rowOf(table, 'add:p2:EEE');
    expect([row.value, row.percent]).toEqual(['+$1,000', '20.0% after']);
    expect(row.valueTip).toContain('holds $3,000 of it today');
    expect(table.sections.find(section => section.key === 'add:p2')!.title).toBe('New additions in Savings');
  });

  it('has no part for a portfolio that buys nothing while the whole buy buys nothing, and says "not this week" only of a buy', () => {
    const nothing: MoveView = {...moveView([], {none: 'No cash to use.'}), nothing: 'No cash to use in any portfolio counted.'};
    const left = [{symbol: 'EEE', why: 'Marked DIP BUY. Nothing is bought this week.', putBack: false}];
    const table = tableOf(sources({moveView: nothing, left}));
    expect(table.sections.map(section => section.key)).toEqual(['held', 'later']);
    expect(rowOf(table, 'later:p1:EEE').plan.verb).toBe('NOT THIS WEEK');
    // What it bought this week is still said, in a part of its own.
    const bought = tableOf(sources({moveView: {...nothing, accounts: [{...nothing.accounts[0], bought: 'Bought this week: EEE $500.'}]}}));
    expect(bought.sections.find(section => section.part === 'add')!.notes).toContain('Bought this week: EEE $500.');
    // On the portfolio a broker keeps, a buy that still waits there is said as ordered, not as bought.
    const account = {...nothing.accounts[0], bought: 'Bought this week: EEE $500.', boughtOf: {list: [{symbol: 'EEE', amount: 500}], bad: -100}};
    const waits = {account: 'p1', waiting: [{id: 'o1', symbol: 'EEE', side: 'buy' as const, qty: 5, limitPrice: 100, filledQty: 0}]};
    const ordered = tableOf(sources({moveView: {...nothing, accounts: [account]}, broker: waits}));
    expect(ordered.sections.find(section => section.part === 'add')!.notes[0]).toMatch(/^Ordered this week, waiting at Alpaca: EEE \$500\. At their tested bad case /);
    const filled = tableOf(sources({moveView: {...nothing, accounts: [account]}, broker: {account: 'p1', waiting: []}}));
    expect(filled.sections.find(section => section.part === 'add')!.notes[0]).toBe('Bought this week: EEE $500.');
    // An order partly filled: 2 of its 5 shares have filled ($200 bought), 3 still wait at $100 ($300 ordered).
    const part = {account: 'p1', waiting: [{id: 'o1', symbol: 'EEE', side: 'buy' as const, qty: 5, limitPrice: 100, filledQty: 2}]};
    const split = tableOf(sources({moveView: {...nothing, accounts: [account]}, broker: part}));
    expect(split.sections.find(section => section.part === 'add')!.notes[0]).toMatch(/^Bought this week: EEE \$200\. Ordered, waiting at Alpaca: EEE \$300\. /);
    // A portfolio whose picks went to another one says so, while the buy as a whole buys.
    const elsewhere = tableOf(sources({moveView: moveView([], {none: 'The picks went to Savings.'})}));
    expect(elsewhere.sections.find(section => section.part === 'add')!.notes).toEqual(['The picks went to Savings.']);
    // Before there is a buy at all (no cash yet): no word of the plan in the row, the reason beside it.
    const before = rowOf(tableOf(sources({left})), 'later:p1:EEE');
    expect([before.plan.verb, before.plan.asks, before.plan.tip]).toEqual(['—', false, 'Marked DIP BUY. Nothing is bought this week.']);
  });

  it('has nothing to show for a portfolio that holds nothing and has nothing to buy', () => {
    const table = tableOf(sources({own: ownOf([]), cash: 0}));
    expect(table.sections).toEqual([]);
    expect(tableOf(sources({own: undefined})).sections).toEqual([]);
    expect(tableOf(sources({tied: NO_GROUPS})).hasGroups).toBeFalse();
  });
});

// The owner's practice account at Alpaca as the portfolio shown (2026-11-30): where the amount in force asks for a buy
// or a sale, the row can be ordered there; an order still waiting stands in the button's place.
describe('the table of the portfolio a broker keeps', () => {
  const view = (more: Partial<TableSources> = {}) => tableOf(sources({
    moveView: moveView([line('EEE', 700, -100, 200)]), engine: {'p1:EEE': 700}, broker: {account: 'p1', waiting: []}, ...more,
  }));

  it('a stock to add in the broker\'s portfolio can be bought for the amount in use', () => {
    const row = rowOf(view(), 'add:p1:EEE');
    expect(row.kept).toBeTrue();
    expect(row.order).toEqual({side: 'buy', dollars: 700});
  });

  it('a SELL SOME in the broker\'s portfolio can be sold for what the plan frees, held shares given', () => {
    const row = rowOf(view(), 'held:p1:AAA');
    expect(row.order!.side).toBe('sell');
    expect(row.order!.held).toBe(100);
    expect(Math.round(row.order!.dollars)).withContext('the amount the row itself says').toBe(dollars(row.plan.amount!));
    expect(row.order!.dollars).toBeGreaterThan(0);
  });

  it('ORDER PRICE, KEEP and the other portfolios\' rows get no order', () => {
    const kept = view();
    expect(['BBB', 'CCC', 'DDD'].map(symbol => rowOf(kept, `held:p1:${symbol}`).order)).toEqual([undefined, undefined, undefined]);
    expect(rowOf(kept, 'held:p1:BBB').kept).withContext('still a row of the broker\'s portfolio').toBeTrue();
    const level = new Map(PLANS).set('CCC', {kind: 'order', verb: 'ORDER PRICE', text: 'Place a sell order at the level.'} as HoldingPlan);
    expect(rowOf(view({plans: level}), 'held:p1:CCC').order).toBeUndefined();
    const byHand = view({broker: {account: 'p9', waiting: []}});
    expect([rowOf(byHand, 'held:p1:AAA').kept, rowOf(byHand, 'held:p1:AAA').order, rowOf(byHand, 'add:p1:EEE').order]).toEqual([undefined, undefined, undefined]);
    const none = tableOf(sources({moveView: moveView([line('EEE', 700, -100, 200)]), engine: {'p1:EEE': 700}}));
    expect([rowOf(none, 'held:p1:AAA').kept, rowOf(none, 'add:p1:EEE').order]).toEqual([undefined, undefined]);
  });

  it('a waiting order is put on its symbol\'s row', () => {
    const waiting = [
      {id: 'o2', symbol: 'EEE', side: 'buy' as const, qty: 2, limitPrice: 300, filledQty: 0},
      {id: 'o1', symbol: 'EEE', side: 'buy' as const, qty: 1, limitPrice: 290, filledQty: 0},
    ];
    const table = view({broker: {account: 'p1', waiting}});
    expect(rowOf(table, 'add:p1:EEE').waiting).withContext('the newest of its orders').toEqual(waiting[0]);
    expect(rowOf(table, 'held:p1:AAA').waiting).toBeUndefined();
  });

  // Found on the stand-in server: a buy that was placed is proposed no more (it is one of the week's buys), so its
  // row is gone, and the order could neither be seen nor cancelled. They were one line over the table at first; the
  // owner, with their orders in that line (2026-11-30): "I am not seeing my alpaca orders". Each is a row now.
  it('a waiting order that no row shows has a row of its own under "Waiting at Alpaca", for the broker\'s own table only', () => {
    const waiting = [
      {id: 'o3', symbol: 'ZZZ', side: 'buy' as const, qty: 3, limitPrice: 50, filledQty: 0},      // no row of the table is about ZZZ
      {id: 'o2', symbol: 'EEE', side: 'buy' as const, qty: 2, limitPrice: 300, filledQty: 0},     // on the row of EEE
      {id: 'o1', symbol: 'EEE', side: 'buy' as const, qty: 1, limitPrice: 290, filledQty: 0},     // an older one of EEE: the row shows the newest
      {id: 'o0', symbol: 'YYY', side: 'buy' as const, qty: 8, limitPrice: 150.25, filledQty: 3},  // partly filled: 5 are left
    ];
    const table = view({broker: {account: 'p1', waiting}});
    expect(table.sections.map(section => section.part)).withContext('after what is held, before what to add').toEqual(['held', 'ordered', 'add']);
    const ordered = table.sections[1];
    expect([ordered.key, ordered.title, ordered.facts]).toEqual(['ordered:p1', 'Waiting at Alpaca', '3 orders · $1,191 set aside for them']);
    expect(ordered.rows.map(row => row.key)).toEqual(['ordered:p1:o3', 'ordered:p1:o1', 'ordered:p1:o0']);
    const [first, , part] = ordered.rows;
    expect([first.symbol, first.part, first.kept, first.waiting, first.value, first.plan.verb, first.plan.notes.map(note => note.text)])
      .toEqual(['ZZZ', 'ordered', true, waiting[0], '$150', 'ORDERED', ['buy 3 at $50.00']]);
    expect(first.valueTip).toContain('set aside');
    expect([first.order, first.amount, first.putBack]).withContext('nothing to order, type or put back on it').toEqual([undefined, undefined, undefined]);
    expect([part.value, part.plan.notes.map(note => note.text)]).toEqual(['$751', ['buy 5 at $150.25', '3 of 8 filled']]);
    expect(first.n.value).withContext('ordered by its dollars under "Value"').toBe(150);

    const has = (it: TableView) => it.sections.some(section => section.part === 'ordered');
    expect(has(view())).toBe(false);
    expect(has(view({broker: {account: 'p9', waiting}}))).withContext('another portfolio is shown').toBe(false);
    expect(tableOf(sources({own: undefined, broker: {account: 'p1', waiting}})).sections.find(section => section.part === 'ordered')!.rows.length)
      .withContext('nothing held yet: every order has a row').toBe(4);
    // A sale that waits sets nothing aside.
    const sale = view({broker: {account: 'p1', waiting: [{id: 's1', symbol: 'ZZZ', side: 'sell' as const, qty: 2, limitPrice: 40, filledQty: 0}]}}).sections[1];
    expect([sale.facts, sale.rows[0].plan.notes.map(note => note.text)]).toEqual(['1 order', ['sell 2 at $40.00']]);
  });
});
