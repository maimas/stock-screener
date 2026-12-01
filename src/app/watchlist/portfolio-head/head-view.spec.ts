import type {TestedCases} from '../sizing';
import type {TiedGroups} from '../tied-groups';
import type {PlanStep} from '../plan';
import {headOf, HeadSources, notesOf, shareKeys, sharesOf} from './head-view';

const cases = (lossPercent: number, gainPercent = lossPercent * 2): TestedCases => ({group: 'volatile', lossPercent, typicalPercent: 4, gainPercent});
const tied: TiedGroups = {
  groups: [{letter: 'A', index: 0, symbols: ['AAA', 'BBB', 'FFF'], level: 0.8, sector: ''}],
  alone: ['CCC', 'DDD', 'EEE'], unknown: [],
};
// Worth $43,900: AAA is over an 8% limit ($3,512: its bad case is $5,848), group A is 45% of the portfolio.
const sources = (over: Partial<HeadSources> = {}): HeadSources => ({
  holdings: [
    {symbol: 'AAA', value: 13600, cases: cases(43)},
    {symbol: 'BBB', value: 6200, cases: cases(41)},
    {symbol: 'CCC', value: 9800, cases: cases(23)},
    {symbol: 'DDD', value: 4300},
  ],
  cash: 10000, limitPercent: 8, buys: [{symbol: 'EEE', amount: 2400, badPercent: 23}], budget: 2195, tied, ...over,
});
const figure = (s: HeadSources, key: string) => headOf(s)!.figures.find(f => f.key === key)!;

// The owner, 2026-11-30, of the header prototype: "now and after to be more informative".
describe('headOf: what the drawing says of itself', () => {
  it('leads the figures with what it is all worth, then its cash, how it is spread, and what can go wrong', () => {
    const head = headOf(sources())!;
    expect(head.figures.map(f => f.key)).toEqual(['worth', 'cash', 'group', 'limit', 'bad', 'budget']);
    const worth = head.figures[0];
    expect([worth.label, worth.now, worth.after, worth.change]).toEqual(['Worth', '$43,900', '$43,900', 'same']);
  });

  // The practice account, 2026-11-30: buys waited at Alpaca, and the head called the account worth only its free cash.
  it('counts the money set aside for buys waiting at the broker in what it is worth, and names it after the cash', () => {
    const head = headOf(sources({aside: 6100}))!;
    expect(head.figures.map(f => f.key)).toEqual(['worth', 'cash', 'aside', 'group', 'limit', 'bad', 'budget']);
    const [worth, cash, aside] = head.figures;
    expect([worth.now, worth.after]).toEqual(['$50,000', '$50,000']);
    expect(worth.tip).toContain('$6,100 set aside for buys waiting at Alpaca');
    expect(cash.now).withContext('the cash is what is free').toBe('$10,000');
    expect([aside.label, aside.now, aside.after, aside.change, aside.tag]).toEqual(['In waiting orders', '$6,100', '$6,100', 'same', 'Context']);
    expect(headOf(sources({aside: 0}))!.figures.map(f => f.key)).toEqual(headOf(sources())!.figures.map(f => f.key));
  });

  // An audit, 2026-12-01: "Worth" counted the money set aside while the limit, the shares and the bars did not. A
  // holding at its limit was told to SELL SOME only because a buy was waiting, and the bar said "cash 100%" beside
  // "In waiting orders". Every share is of the one worth now.
  it('takes the limit, the shares and the bars of what the account is worth, the money set aside counted', () => {
    // An account of $100,000 at a 10% limit: XXX $24,000 (bad case 41% = $9,840, within $10,000), $12,000 in orders.
    const x = {symbol: 'XXX', value: 24_000, cases: cases(41)};
    const waits = headOf(sources({holdings: [x], cash: 64_000, aside: 12_000, limitPercent: 10, buys: []}))!;
    expect(figure(sources({holdings: [x], cash: 64_000, aside: 12_000, limitPercent: 10, buys: []}), 'limit').now)
      .withContext('of $88,000 its limit was $8,800 and the plan said SELL SOME').toBe('none');
    expect(waits.steps.sell).toEqual([]);
    expect(waits.now.segments.map(part => [part.symbol, Math.round(part.percent)])).toEqual([['XXX', 24], ['Cash', 64], ['In orders', 12]]);
    expect(waits.now.segments.reduce((sum, part) => sum + part.percent, 0)).toBeCloseTo(100, 6);
    const keys = shareKeys(waits);
    expect(keys.map(key => key.key)).toEqual(['alone', 'cash', 'aside']);
    expect(sharesOf(waits.now, keys).map(share => [share.name, Math.round(share.percent)])).toEqual([['no group', 24], ['cash', 64], ['in orders', 12]]);
    // All of it in orders and nothing held: still a head, where the page said "Enter your cash".
    const all = headOf(sources({holdings: [], cash: 0, aside: 100_000, buys: []}))!;
    expect(all.figures.slice(0, 3).map(f => f.now)).toEqual(['$100,000', '$0', '$100,000']);
    expect(all.now.segments.map(part => [part.symbol, part.percent])).toEqual([['In orders', 100]]);
    // After the steps the money set aside is still there, unchanged and not new.
    const buys = headOf(sources({holdings: [x], cash: 64_000, aside: 12_000, limitPercent: 10, buys: [{symbol: 'EEE', amount: 4000, badPercent: 23}]}))!;
    const still = buys.after.segments.find(part => part.aside)!;
    expect([still.value, still.change, still.fresh]).toEqual([12_000, undefined, undefined]);
    expect(buys.after.segments.reduce((sum, part) => sum + part.percent, 0)).toBeCloseTo(100, 6);
  });

  // A group is stocks that move together: a single holding at half the portfolio was called "Group A is 50% of the
  // portfolio … close to one bet", and a buy of one stock of a letter read "Biggest group none → A 5%" in red.
  it('calls a letter a group only when two of its stocks are there', () => {
    const one = headOf(sources({holdings: [{symbol: 'AAA', value: 20_000, cases: cases(43)}, {symbol: 'CCC', value: 9_800}], buys: []}))!;
    expect(one.figures.find(f => f.key === 'group')).toBeUndefined();
    expect(one.chips.map(chip => chip.key)).not.toContain('group');
    const two = headOf(sources({holdings: [{symbol: 'AAA', value: 20_000, cases: cases(43)}, {symbol: 'BBB', value: 6_200}], buys: []}))!;
    expect(two.figures.find(f => f.key === 'group')!.now).toBe('A 72%');
  });

  it('says the least it is worth when a stock held has no price', () => {
    const worth = figure(sources({unpriced: true}), 'worth');
    expect([worth.now, worth.after]).toEqual(['at least $43,900', 'at least $43,900']);
    expect(worth.tip).toContain('has no price today and is not counted');
    expect(figure(sources(), 'worth').now).toBe('$43,900');
  });

  // "Over your limit … → none" was printed whatever the amounts: a buy typed over the limit is over it after the steps.
  it('names after the steps the stock a typed buy puts over the limit', () => {
    // Limit 8% of $43,900 = $3,512, a tenth over $3,863: EEE $10,000 at a bad case of 41% is $4,100.
    const typed = figure(sources({buys: [{symbol: 'EEE', amount: 10_000, badPercent: 41}]}), 'limit');
    expect([typed.now, typed.after, typed.change]).toEqual(['AAA', 'EEE', 'same']);
    const plain = figure(sources(), 'limit');
    expect([plain.now, plain.after, plain.change]).toEqual(['AAA', 'none', 'better']);
    expect(plain.tip).toContain('by more than a tenth');
  });

  it('keeps the shares after the steps adding up to 100% when the buys cost more than the cash', () => {
    const head = headOf(sources({limitPercent: 20, buys: [{symbol: 'EEE', amount: 11_500, badPercent: 23}]}))!;
    expect(head.after.cash).toBeLessThan(0);
    expect(head.after.segments.reduce((sum, part) => sum + part.percent, 0)).toBeCloseTo(100, 6);
    expect(head.now.segments.reduce((sum, part) => sum + part.percent, 0)).toBeCloseTo(100, 6);
  });

  it('marks today the stock the plan says to sell down, and after the steps what they add or take and what is new', () => {
    const head = headOf(sources())!;
    const now = (symbol: string) => head.now.segments.find(part => part.symbol === symbol)!;
    const after = (symbol: string) => head.after.segments.find(part => part.symbol === symbol)!;
    expect(now('AAA').over).toBeTrue();
    expect(now('BBB').over).toBeUndefined();
    expect(Math.round(after('AAA').change!)).withContext('sold down to the limit').toBe(-5433);
    expect(after('BBB').change).withContext('untouched').toBeUndefined();
    expect(after('EEE').fresh).withContext('not held today').toBeTrue();
    expect(after('EEE').change).toBeUndefined();
    expect(Math.round(after('Cash').change!)).withContext('what the sale frees, less what the buy costs').toBe(3033);
  });

  it('says what each group comes to on each side, with one list for both, in the order of the bars', () => {
    const head = headOf(sources())!;
    const keys = shareKeys(head);
    expect(keys).toEqual([{key: 'A', name: 'A', cls: 'g0'}, {key: 'alone', name: 'no group', cls: 'alone'}, {key: 'cash', name: 'cash', cls: 'cash'}]);
    const said = (side: typeof head.now) => sharesOf(side, keys).map(share => `${share.name} ${Math.round(share.percent)}% ${Math.round(share.value)}`);
    expect(said(head.now)).toEqual(['A 45% 19800', 'no group 32% 14100', 'cash 23% 10000']);
    expect(said(head.after)).toEqual(['A 33% 14367', 'no group 38% 16500', 'cash 30% 13033']);
    expect(sharesOf(head.now, keys)[0].symbols).toEqual(['AAA', 'BBB']);
  });

  it('gives a side a zero for a group only the other side has, and no cash where there is none', () => {
    const groups: TiedGroups = {...tied, groups: [...tied.groups, {letter: 'B', index: 1, symbols: ['EEE', 'GGG'], level: 0.8, sector: ''}], alone: ['CCC', 'DDD']};
    const head = headOf(sources({tied: groups, cash: 2400, limitPercent: 50}))!;
    const keys = shareKeys(head);
    expect(keys.map(key => key.key)).toEqual(['A', 'B', 'alone', 'cash']);
    expect(Math.round(sharesOf(head.now, keys)[1].percent)).withContext('group B is bought, not held').toBe(0);
    expect(Math.round(sharesOf(head.after, keys)[3].value)).withContext('the cash is spent').toBe(0);
  });
});

describe('headOf: the portfolio now and after the steps', () => {
  it('says nothing for a portfolio worth nothing', () => {
    expect(headOf(sources({holdings: [], cash: 0, buys: []}))).toBeUndefined();
  });

  it('draws the portfolio today: a part a stock, largest group first, cash last, shares of all the money', () => {
    const now = headOf(sources())!.now;
    expect(now.worth).toBe(43900);
    expect(now.segments.map(s => s.symbol)).toEqual(['AAA', 'BBB', 'CCC', 'DDD', 'Cash']);
    expect(now.segments[0].group).toEqual({letter: 'A', index: 0});
    expect(now.segments[2].group).toBeUndefined();
    expect(now.segments[4].cash).toBeTrue();
    expect(Math.round(now.segments.reduce((sum, s) => sum + s.percent, 0))).toBe(100);
  });

  it('draws it after the steps: sold down to the limit, the buys added, worth the same', () => {
    const after = headOf(sources())!.after;
    expect(after.worth).toBe(43900);
    const of = (symbol: string) => Math.round(after.segments.find(s => s.symbol === symbol)!.value);
    expect(of('AAA')).toBe(8167);          // $3,512 / 43%
    expect(of('EEE')).toBe(2400);
    expect(of('Cash')).toBe(13033);        // 10,000 + 5,433 freed − 2,400 bought
  });

  it('names the steps it counted: what to sell down, what to buy', () => {
    const steps = headOf(sources())!.steps;
    expect(steps.sell.map(s => s.symbol)).toEqual(['AAA']);
    expect(Math.round(steps.sell[0].free)).toBe(5433);
    expect(steps.buys.map(b => b.symbol)).toEqual(['EEE']);
  });

  it('gives the biggest group as a share of the portfolio, today and after, better when it falls', () => {
    const f = figure(sources(), 'group');
    expect(f.label).toBe('Biggest group');
    expect(f.now).toBe('A 45%');
    expect(f.after).toBe('A 33%');
    expect(f.change).toBe('better');
    expect(f.tag).toBe('Estimate');
    expect(f.meter).toBeCloseTo(32.7, 0);
  });

  it('counts a buy in a group toward that group', () => {
    const f = figure(sources({buys: [{symbol: 'FFF', amount: 4000, badPercent: 43}]}), 'group');
    expect(f.after).toBe('A 42%');
  });

  it('says which stocks are over the limit today and that none is after', () => {
    const f = figure(sources(), 'limit');
    expect(f.label).toBe('Over your limit');
    expect(f.now).toBe('AAA');
    expect(f.after).toBe('none');
    expect(f.change).toBe('better');
    expect(f.tag).toBe('Tested');
  });

  it('adds up the tested bad cases, today and after, and says so when buying makes it worse', () => {
    const f = figure(sources(), 'bad');
    expect(f.label).toBe('All at their bad case');
    expect(f.now).toBe('−$10,644');       // 5,848 + 2,542 + 2,254
    expect(f.after).toBe('−$8,860');      // 3,512 + 2,542 + 2,254 + 552
    expect(f.change).toBe('better');
    const onlyBuys = figure(sources({limitPercent: 20}), 'bad');
    expect(onlyBuys.after).toBe('−$11,196');
    expect(onlyBuys.change).toBe('worse');
  });

  // Seen on a portfolio of cash alone with a buy proposed: "All at their bad case +$0 → −$7,465". Nothing is no gain.
  it('says nothing at stake today as $0, without a sign', () => {
    const cashOnly = figure(sources({holdings: []}), 'bad');
    expect([cashOnly.now, cashOnly.after]).toEqual(['$0', '−$552']);
  });

  it('sets the purchase against its loss budget, and says when it is over', () => {
    const f = figure(sources(), 'budget');
    expect(f.label).toBe('Loss budget');
    expect(f.after).toBe('−$552 of $2,195');
    expect(f.over).toBeFalse();
    expect(f.meter).toBeCloseTo(25.1, 0);
    expect(figure(sources({budget: 500}), 'budget').over).toBeTrue();
    expect(headOf(sources({buys: []}))!.figures.some(it => it.key === 'budget')).toBeFalse();
  });

  // The buy holds an estimate against its loss budget (the stocks do not all fall together); the head said every stock
  // at its tested bad case at once, a larger figure, and could call a purchase "over" that the buy's own rows called
  // within. Given the buy's figure, the head says that one, as the table under it does.
  it('holds the buy\'s own estimate against the loss budget when it is given it', () => {
    const f = figure(sources({bad: -410, budget: 500}), 'budget');
    expect(f.after).toBe('−$410 of $500');
    expect([f.over, f.tag]).toEqual([false, 'Estimate']);
    expect(f.meter).toBeCloseTo(82, 0);
    expect(f.tip).toContain('Every one at its bad case at once: −$552.');
    expect(figure(sources({bad: -510, budget: 500}), 'budget').over).toBeTrue();
    expect(figure(sources(), 'budget').tag).withContext('without it, as before').toBe('Tested');
  });

  // The table under the head shows each stock's bad case in whole dollars and adds those: the head adds the same.
  it('adds the bad cases as the whole dollars each row shows', () => {
    const odd = sources({holdings: [{symbol: 'AAA', value: 1001, cases: cases(33)}, {symbol: 'BBB', value: 1001, cases: cases(33)}, {symbol: 'CCC', value: 1001, cases: cases(33)}], buys: []});
    // 330.33 each: three rows of $330 add to $990, not to the $991 of the unrounded sum.
    expect(figure(odd, 'bad').now).toBe('−$990');
  });

  it('says the cash today and after, without calling it better or worse', () => {
    const f = figure(sources(), 'cash');
    expect(f.now).toBe('$10,000');
    expect(f.after).toBe('$13,033');
    expect(f.change).toBe('same');
  });

  // A review, 2026-11-30: amounts typed over the cash left "$1,500" where the cash after the buys was 1,500 below zero.
  it('keeps the minus of cash that the buys take below zero, and says by how much', () => {
    const f = figure(sources({limitPercent: 20, buys: [{symbol: 'EEE', amount: 11500, badPercent: 23}]}), 'cash');
    expect([f.now, f.after, f.change, f.over]).toEqual(['$10,000', '−$1,500', 'worse', true]);
    expect(f.tip).toContain('The buys cost $1,500 more than there is cash.');
  });

  // The same review: with a stock that has no price the plan says NO PRICE and no SELL SOME (the worth is not
  // known), while the head still drew the sale and named the stock over the limit.
  it('counts no sale and names no stock over the limit while a stock held has no price', () => {
    const head = headOf(sources({unpriced: true}))!;
    expect(head.steps.sell).toEqual([]);
    expect(head.after.cash).withContext('the cash less the buy: nothing is freed').toBe(7600);
    const limit = head.figures.find(f => f.key === 'limit')!;
    expect([limit.now, limit.after, limit.change]).toEqual(['not known', 'not known', 'same']);
    expect(limit.tip).toContain('has no price today');
    expect(head.chips.map(chip => chip.key)).not.toContain('limit-AAA');
    expect(head.after.segments.find(part => part.symbol === 'AAA')!.value).toBe(13600);
  });

  it('adds what the buy could lose as the whole dollars each of its rows shows', () => {
    // 41% of $2,250 and of $1,150 are 922.5 and 471.5 dollars: the rows show 923 and 472.
    const buys = [{symbol: 'EEE', amount: 2250, badPercent: 41}, {symbol: 'FFF', amount: 1150, badPercent: 41}];
    expect(figure(sources({buys, bad: -900}), 'budget').tip).toContain('Every one at its bad case at once: −$1,395.');
  });

  it('says "today" figures alone when no step changes anything', () => {
    const view = headOf(sources({limitPercent: 20, buys: []}))!;
    expect(view.changes).toBeFalse();
    expect(view.figures.every(f => f.after === f.now || f.change === 'same')).toBeTrue();
  });
});

describe('headOf: the risks, as chips', () => {
  const chips = (s: HeadSources) => headOf(s)!.chips;

  it('puts a stock over the limit first, hot, with its numbers at the pointer', () => {
    const chip = chips(sources())[0];
    expect(chip.text).toBe('AAA over your limit');
    expect(chip.level).toBe('hot');
    expect(chip.tag).toBe('Tested');
    expect(chip.tip).toContain('$5,848');
    expect(chip.tip).toContain('$3,512');
    expect(chip.symbols).toEqual(['AAA']);
  });

  it('flags a group from two fifths of the portfolio, hot from half', () => {
    const chip = chips(sources()).find(c => c.key === 'group')!;
    expect(chip.text).toBe('Group A is 45% of the portfolio');
    expect(chip.level).toBe('amber');
    expect(chip.symbols).toEqual(['AAA', 'BBB']);
    expect(chip.tip).toContain('not a tested reason to sell');
    const half = chips(sources({cash: 2000})).find(c => c.key === 'group')!;
    expect(half.level).toBe('hot');
    expect(chips(sources({cash: 40000})).some(c => c.key === 'group')).toBeFalse();
  });

  it('keeps the notes handed in, after its own', () => {
    const all = chips(sources({notes: [{key: 'results', text: 'Results soon: BBB 10d', level: 'amber', tag: 'Context', tip: 'An event risk.', symbols: ['BBB']}]}));
    expect(all[all.length - 1].text).toBe('Results soon: BBB 10d');
  });

  it('has none for a portfolio with nothing to flag', () => {
    expect(chips(sources({limitPercent: 20, cash: 40000}))).toEqual([]);
  });
});

describe('notesOf: what the plan and the calendar say of the stocks held', () => {
  const step = (over: Partial<PlanStep>): PlanStep => ({kind: 'level', verb: 'YOUR LEVEL', text: 'Up 15% or more on what you paid: the level you set. Selling is your call.', why: '', items: [], ...over});

  it('names a stock at the level set for taking a profit', () => {
    const notes = notesOf({steps: [step({items: [{symbol: 'BBB', label: 'up 18%'}]})], held: ['AAA', 'BBB']});
    expect(notes).toEqual([jasmine.objectContaining({text: 'BBB up 18%: at your level', level: 'amber', tag: 'Tested', symbols: ['BBB']})]);
  });

  it('names a holding without a price', () => {
    const notes = notesOf({steps: [step({kind: 'missing', verb: 'NO PRICE', text: 'No price today.', items: [{symbol: 'AAA'}]})], held: ['AAA']});
    expect(notes[0]).toEqual(jasmine.objectContaining({text: 'AAA: no price today', level: 'amber'}));
  });

  it('names results within three weeks for the stocks held, the nearest first, in one chip; never a stock not held', () => {
    const notes = notesOf({steps: [], held: ['AAA', 'BBB', 'CCC'], resultsIn: {AAA: 10, BBB: 30, CCC: 2, ZZZ: 3}});
    expect(notes.map(n => n.text)).toEqual(['Results soon: CCC 2d, AAA 10d']);
    expect(notes[0].tag).toBe('Context');
    expect(notes[0].symbols).toEqual(['CCC', 'AAA']);
  });

  it('names the holdings that swing beyond what the tests saw, in one chip', () => {
    const notes = notesOf({steps: [], held: ['BBB', 'AAA'], beyondTests: ['BBB', 'AAA', 'ZZZ']});
    expect(notes.map(n => n.text)).toEqual(['Beyond the tests: AAA, BBB']);
  });
});
