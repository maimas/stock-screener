import {Stock} from "../api/microsoft-money.service";
import {againstCell, CASE_COLUMNS, CASE_HELP, caseLine, caseOf, FactKey, StockCase} from "./case-against";
import {EVIDENCE, inTen, VOLATILITY_COLUMN_NOTE, VOLATILITY_GROUPS_NOTE, volatilityNote} from "./evidence";
import {signedWholePercent} from "./format";
import {trendFor} from "./market-math";
import {computeSignal, TESTED_DEPTH_P95, TESTED_VOL_P95} from "./signal";
import {resultsSoonLine} from "./results-soon";
import {SnapshotLog} from "./snapshot-log";
import {factsOf} from "./stock-facts";
import {flatCloses, makeStock, NOW, reportedQuarters, StockSpec, weeklyPattern} from "./testing/fixtures";

// The owner of the page, of "Could add": "I need the risk analysis to be surfaced so that I can pick the risky
// one. Also there should be some sort of way of comparing them against each other". A stock's risk stood only in
// its details on the Watchlist. Here it is worked out for a row of the table (how much the price swings; what
// speaks against the stock) and for a block that sets the ticked stocks side by side, a row a fact.

const SWINGS_69 = [0.10, -1 / 11];        // about 68.8% a year: volatile
const SWINGS_40 = [0.057, -0.0539];       // about 40.0% a year: between calm and volatile

/** Weekly returns that swing a little more than `percent` a year (the tests' 95th percentile moves when they are re-run). */
function swingsOver(percent: number): number[] {
  let up = 0.01;
  while ((up + up / (1 + up)) / 2 * Math.sqrt(52) * 100 < percent + 3) {
    up += 0.005;
  }
  return [up, -up / (1 + up)];
}

/** A made-up company marked DIP: sales up 20% on a year ago, the price `below` % under its highest of the past year. */
function marked(o: { below?: number, swings?: number[] } & StockSpec = {}): Stock {
  const {below = 20, swings, ...rest} = o;
  return makeStock({
    symbol: 'ACME', price: 100 - below, high52: 100,
    quarters: reportedQuarters(8, {baseRevenue: 100, latestRevenue: 120}),
    closes: swings ? weeklyPattern(250, swings) : flatCloses(250, 100 - below),
    ...rest,
  });
}

function caseAt(stock: Stock, o: { log?: SnapshotLog, today?: string } = {}): StockCase {
  return caseOf(stock, {signal: computeSignal(stock, NOW), now: NOW, ...o})!;
}

function tags(stock: Stock): string[] {
  return caseAt(stock).against.map(it => it.tag);
}

/** A report that is `days` days after the fixed "today" of these tests. */
function reportsIn(stock: Stock, days: number): Stock {
  Object.assign(stock.forecast!, {ExpectedReportDate: new Date(NOW.getTime() + days * 86_400_000).toISOString()});
  return stock;
}

describe('caseOf (a stock\'s risk, for a row of "This week\'s buy")', () => {
  describe('how much the price swings', () => {
    it('is a whole percent, with the group it puts a stock marked DIP in', () => {
      const volatile = caseAt(marked({swings: SWINGS_69}));
      expect(volatile.swings).toBe('69%');
      expect(volatile.group).toBe('volatile');
      expect(volatile.volatility).toBeCloseTo(68.8, 0);
      expect(caseAt(marked()).group).toBe('calm');
      const between = caseAt(marked({swings: SWINGS_40}));
      expect([between.swings, between.group]).toEqual(['40%', 'middle']);
    });

    it('says under the pointer what the tests found for stocks that swing like it', () => {
      const stock = marked({swings: SWINGS_69});
      expect(caseAt(stock).swingsTip).toBe(volatilityNote('high', computeSignal(stock, NOW)!.volatility!));
      expect(caseAt(marked({swings: SWINGS_40})).swingsTip)
        .toBe(`Swings of about 40% a year (from weekly returns over the past year). ${VOLATILITY_GROUPS_NOTE}`);
    });

    it('marks a stock that dropped further than 19 in 20 of the tested ones, with the reason under the pointer', () => {
      const deep = marked({below: TESTED_DEPTH_P95 + 3, swings: SWINGS_69});
      const signal = computeSignal(deep, NOW)!;
      expect(caseAt(deep).beyondTests).toBeTrue();
      expect(caseAt(deep).swingsTip).toBe(`${volatilityNote('high', signal.volatility!)}\n${signal.rareInTests}`);
      expect(caseAt(marked({swings: SWINGS_69})).beyondTests).toBeFalse();
    });

    it('has no group for a stock that is not marked DIP: only those were measured', () => {
      const watch = caseAt(marked({below: 5, swings: SWINGS_69}));
      expect([watch.swings, watch.group, watch.beyondTests]).toEqual(['69%', undefined, false]);
    });
  });

  describe('what speaks against it (facts no test could use, or that made no difference)', () => {
    it('is nothing when none of its context is marked against it', () => {
      const plain = caseAt(marked());
      expect(plain.against).toEqual([]);
      expect(plain.againstTip).toBe('');
    });

    it('tags a company that makes no profit, with the sentence its details use', () => {
      expect(caseAt(marked({providerEpsTtm: -1.25})).against).toEqual([
        {tag: 'no profit', text: 'Not profitable: profit per share over the past year -1.25 (made no difference in tests).'},
      ]);
    });

    it('tags high debt and a price that is high for the profit', () => {
      const stock = marked();
      Object.assign(stock.quote!, {peRatio: 40});
      Object.assign(stock.equity!.analysis!.companyMetrics!, {pE5YearLowRatio: 10, pE5YearHighRatio: 30, debtEquityRatio: 3});
      expect(tags(stock)).toEqual(['high debt', 'high P/E']);
    });

    // The owner, 2026-12-28: analysts' ratings and targets count for nothing, since they cannot be tested.
    it('tags nothing for what analysts think, weak or strong', () => {
      expect(tags(marked({recommendationRate: 3.2, medianTarget: 70}))).toEqual([]);
      expect(tags(marked({recommendationRate: 1.4, medianTarget: 120}))).toEqual([]);
    });

    it('tags a company whose sales grow while its profit falls', () => {
      const falling = marked({nextEps: -3});
      expect(tags(falling)).toEqual(['profit falling']);
      expect(caseAt(falling).facts.growing?.against).toBeTrue();
    });

    it('tags results that are due within two weeks, in the words of the details', () => {
      expect(caseAt(reportsIn(marked(), 5)).against).toEqual([{tag: 'results in 5d', text: resultsSoonLine(5)}]);
      expect(tags(reportsIn(marked(), 0))).toEqual(['results today']);
      expect(tags(reportsIn(marked(), 1))).toEqual(['results tomorrow']);
      expect(tags(reportsIn(marked(), 30))).withContext('a month away').toEqual([]);
    });

    it('does not tag a target that analysts cut, and keeps the cut among the facts', () => {
      const log: SnapshotLog = {v: 1, days: {'2026-10-31': {s: {ACME: {p: 80, v: 'D', t: 120}}}}};
      const cut = caseAt(marked({medianTarget: 96}), {log, today: '2026-11-21'});
      expect(cut.against).toEqual([]);
      expect(cut.facts.targetChange?.value).toMatch(/^cut −20% since /);
    });

    it('tags a line it has no word for with that line\'s own first words, so that none is dropped', () => {
      const stock = marked();
      const signal = {...computeSignal(stock, NOW)!, factors: [
        {points: -1, reason: 'Shrinking sales: down for three quarters (made no difference in tests)'},
        {points: 1, reason: 'Something that speaks for it'},
      ]};
      expect(caseOf(stock, {signal, now: NOW})!.against).toEqual([
        {tag: 'shrinking sales', text: 'Shrinking sales: down for three quarters (made no difference in tests).'},
      ]);
    });

    it('puts the company first, then the calendar, and says every sentence under the pointer', () => {
      const stock = reportsIn(marked({providerEpsTtm: -2, recommendationRate: 3.2, medianTarget: 70}), 5);
      Object.assign(stock.equity!.analysis!.companyMetrics!, {debtEquityRatio: 3});
      const all = caseAt(stock);
      expect(all.against.map(it => it.tag)).toEqual(['no profit', 'high debt', 'results in 5d']);
      expect(all.againstTip).toBe(all.against.map(it => it.text).join('\n'));
    });
  });

  it('has nothing to say about a stock the page cannot judge', () => {
    const young = makeStock({quarters: reportedQuarters(1), closes: flatCloses(2)});
    expect(caseOf(young, {signal: computeSignal(young, NOW), now: NOW})).toBeUndefined();
    expect(caseOf(undefined)).toBeUndefined();
  });

  it('names the two columns, and says of each what it is', () => {
    expect(CASE_COLUMNS).toEqual({swings: 'Swings', against: 'Against'});
    expect(CASE_HELP.swings).toContain(VOLATILITY_COLUMN_NOTE);
    expect(CASE_HELP.swings).toContain('19 in 20');
    expect(CASE_HELP.against).toContain('not a tested reason');
    // A review of the page's words (2026-11-28): 70 and 55 words under the two headings.
    expect(CASE_HELP.swings).toBe(`${VOLATILITY_COLUMN_NOTE} ⚠ beyond 19 in 20 tested.`);
    expect(CASE_HELP.against).toBe('Facts against the stock that no test could use or found to matter: it makes no profit, owes a ' +
      'lot, is priced high for its profit, its profit is falling while its sales grow, or its results are due. ' +
      'Context, not a tested reason to leave one out.');
    for (const help of [CASE_HELP.swings, CASE_HELP.against]) {
      expect(help.split(/\s+/).length).withContext(help).toBeLessThanOrEqual(50);
    }
  });
});

describe('againstCell (what the "Against" cell of a row prints)', () => {
  const three = [{tag: 'no profit', text: 'a'}, {tag: 'high debt', text: 'b'}, {tag: 'results in 5d', text: 'c'}];

  it('prints two tags at most and counts the rest', () => {
    expect(againstCell(three)).toEqual({tags: ['no profit', 'high debt'], more: 1});
    expect(againstCell(three.slice(0, 2))).toEqual({tags: ['no profit', 'high debt'], more: 0});
    expect(againstCell([])).toEqual({tags: [], more: 0});
  });

  it('can be told to print fewer, for a table with less room', () => {
    expect(againstCell(three, 1)).toEqual({tags: ['no profit'], more: 2});
  });
});

describe('the facts of a stock, for the block that sets stocks side by side', () => {
  it('says what was tested: the mark\'s two facts, the swing, and what stocks that swing like it did', () => {
    const stock = marked({swings: SWINGS_69});
    const facts = caseAt(stock).facts, known = factsOf(stock, computeSignal(stock, NOW))!, tested = EVIDENCE.cases.volatile;
    expect(facts.dropped).toEqual({value: known.dropped, tip: known.droppedTip});
    expect(facts.growing).toEqual({value: 'sales +20%', tip: known.growingTip});
    expect(facts.swings?.value).toBe('69% a year · volatile');
    expect(facts.fell?.value).toBe(inTen(EVIDENCE.fresh.fellPercent.volatile));
    expect(facts.bad?.value).toBe(signedWholePercent(-tested.bad));
    // No typical result between the cases (the owner, 2026-11-29: "worst and best case should be sufficient").
    expect(Object.keys(facts)).not.toContain('typical');
    expect(facts.good?.value).toBe(signedWholePercent(tested.good));
    expect(facts.beyond).toBeUndefined();
  });

  it('has no "fell further" figure for a stock between calm and volatile: the tests have none', () => {
    const facts = caseAt(marked({swings: SWINGS_40})).facts;
    expect(facts.swings?.value).toBe('40% a year · between');
    expect(facts.fell).toBeUndefined();
    expect(facts.bad?.value).toBe(signedWholePercent(-EVIDENCE.cases.middle.bad));
    expect(caseAt(marked()).facts.fell?.value).withContext('a calm one').toBe(inTen(EVIDENCE.fresh.fellPercent.calm));
  });

  // Review L: a stock beyond the tests showed its bad case like any other, the caveat three rows below.
  it('says by the cases of a stock beyond what the tests saw that they fit it less well, and why at the pointer', () => {
    const deep = marked({below: TESTED_DEPTH_P95 + 3});
    const rare = computeSignal(deep, NOW)!.rareInTests;
    // The whole sentence is said once, at the Swings cell; the cases of "Could add" give a one-line caveat (a review
    // of the page's words, 2026-11-28, counted 71 words at a case's pointer).
    expect(caseAt(deep).swingsTip).toContain(rare!);
    expect(Object.entries(caseAt(deep)).filter(([key, value]) => key !== 'swingsTip' && value === rare).map(([key]) => key))
      .withContext('nothing else hands the sentence to the cases').toEqual([]);
    for (const key of ['bad', 'good'] as const) {
      expect(caseAt(deep).facts[key]?.value).withContext(key).toMatch(/ · beyond the tests$/);
      expect(caseAt(deep).facts[key]?.tip).withContext(key).toBe(rare);
      expect(caseAt(marked()).facts[key]?.value).withContext(`${key}, within the tests`).not.toContain('beyond the tests');
    }
  });

  it('says in what a stock is beyond what the tests saw', () => {
    const deep = marked({below: TESTED_DEPTH_P95 + 3});
    expect(caseAt(deep).facts.beyond).toEqual({value: 'dropped this far', tip: computeSignal(deep, NOW)!.rareInTests});
    expect(caseAt(marked({swings: swingsOver(TESTED_VOL_P95)})).facts.beyond?.value).toBe('swings this much');
    expect(caseAt(marked({below: TESTED_DEPTH_P95 + 3, swings: swingsOver(TESTED_VOL_P95)})).facts.beyond?.value)
      .toBe('dropped this far, swings this much');
  });

  it('says what no test could use: profit, debt, the price for the profit, the analysts', () => {
    const stock = marked({providerEpsTtm: -2, recommendationRate: 3.2, medianTarget: 120});
    Object.assign(stock.quote!, {peRatio: 40});
    Object.assign(stock.equity!.analysis!.companyMetrics!, {pE5YearLowRatio: 10, pE5YearHighRatio: 30, debtEquityRatio: 3});
    const facts = caseAt(stock).facts, known = factsOf(stock, computeSignal(stock, NOW))!;
    expect(facts.profit?.value).toBe('no');
    expect(facts.debt?.value).toBe('3.0 times · high');
    expect(facts.pe?.value).toBe('40 · above its range');
    expect(facts.target).toEqual({value: '+50%', tip: known.targetTip, n: 50});
    expect(facts.rating?.value).toBe('3.20');
  });

  it('says them for a company in good shape too, without a word against it', () => {
    const stock = marked({providerEpsTtm: 4, recommendationRate: 1.4});
    Object.assign(stock.quote!, {peRatio: 20});
    Object.assign(stock.equity!.analysis!.companyMetrics!, {pE5YearLowRatio: 10, pE5YearHighRatio: 30, debtEquityRatio: 0.44});
    const facts = caseAt(stock).facts;
    expect([facts.profit?.value, facts.debt?.value, facts.pe?.value, facts.rating?.value])
      .toEqual(['yes', '0.4 times', '20 · within its range', '1.40']);
  });

  // The owner, of what stands in "Against": "I want that in red so that we know it's a "no no"". The block sets the
  // same facts in red, so each cell says whether it is one of them: the ones a tag names, no others.
  it('flags the cells that speak against the stock: the facts its tags name', () => {
    const stock = reportsIn(marked({providerEpsTtm: -2, recommendationRate: 3.2, medianTarget: 70}), 5);
    Object.assign(stock.quote!, {peRatio: 40});
    Object.assign(stock.equity!.analysis!.companyMetrics!, {pE5YearLowRatio: 10, pE5YearHighRatio: 30, debtEquityRatio: 3});
    const found = caseAt(stock);
    expect(found.against.map(it => it.tag)).toEqual(['no profit', 'high debt', 'high P/E', 'results in 5d']);
    const flagged = (Object.keys(found.facts) as FactKey[]).filter(key => found.facts[key]!.against);
    expect(flagged.sort()).toEqual(['debt', 'pe', 'profit', 'results']);
  });

  it('flags no change of the analysts\' target, cut or raised', () => {
    const log: SnapshotLog = {v: 1, days: {'2026-10-31': {s: {ACME: {p: 80, v: 'D', t: 120}}}}};
    expect(caseAt(marked({medianTarget: 96}), {log, today: '2026-11-21'}).facts.targetChange?.against).toBeUndefined();
    expect(caseAt(marked({medianTarget: 132}), {log, today: '2026-11-21'}).facts.targetChange?.against).toBeUndefined();
  });

  it('flags nothing of a company in good shape, and nothing of what was tested', () => {
    const stock = reportsIn(marked({below: TESTED_DEPTH_P95 + 3, providerEpsTtm: 4, recommendationRate: 1.4, medianTarget: 120}), 30);
    Object.assign(stock.quote!, {peRatio: 20});
    Object.assign(stock.equity!.analysis!.companyMetrics!, {pE5YearLowRatio: 10, pE5YearHighRatio: 30, debtEquityRatio: 0.44});
    const facts = caseAt(stock).facts;
    expect(facts.beyond?.value).withContext('beyond the tests: tested, so it has the warning sign of "Swings", not this red').toBe('dropped this far');
    expect((Object.keys(facts) as FactKey[]).filter(key => facts[key]!.against)).toEqual([]);
  });

  it('gives the figures that can be the best of several stocks as numbers, as they are printed', () => {
    const stock = marked({swings: SWINGS_69, recommendationRate: 1.4, medianTarget: 120});
    Object.assign(stock.equity!.analysis!.companyMetrics!, {debtEquityRatio: 0.44});
    const facts = caseAt(stock).facts, tested = EVIDENCE.cases.volatile;
    expect([facts.swings?.n, facts.fell?.n, facts.bad?.n, facts.good?.n])
      .toEqual([69, Math.round(EVIDENCE.fresh.fellPercent.volatile / 10), tested.bad, tested.good]);
    expect([facts.debt?.n, facts.target?.n, facts.rating?.n]).toEqual([0.4, 50, 1.4]);
    expect([facts.dropped?.n, facts.growing?.n, facts.trend?.n]).withContext('no best value in these rows').toEqual([undefined, undefined, undefined]);
  });

  it('leaves out what the page does not know', () => {
    const facts = caseAt(marked()).facts;
    const unknown: FactKey[] = ['profit', 'debt', 'pe', 'target', 'rating', 'targetChange', 'owners', 'results'];
    unknown.forEach(key => expect(facts[key]).withContext(key).toBeUndefined());
  });

  it('says how many of its owners are in profit, as "This week\'s buy" does', () => {
    const traded = marked({closes: [...flatCloses(200, 100), ...flatCloses(50, 80)]});
    Object.assign(traded.equity!.analysis!.shareStatistics!, {sharesOutstanding: 50_000_000});
    const known = factsOf(traded, computeSignal(traded, NOW))!;
    expect(known.holders).not.toBe('');
    expect(caseAt(traded).facts.owners).toEqual({value: known.holders, tip: known.holdersTip});
  });

  it('says where the price stands against its average of the past 200 days, and which way that goes', () => {
    const falling = marked({closes: [...flatCloses(200, 100), ...flatCloses(50, 80)]});
    const trend = trendFor(falling)!;
    expect(trend.ma200SlopePercent).toBeLessThan(0);
    expect(caseAt(falling).facts.trend?.value).toBe(`${signedWholePercent(trend.vs200Percent)} · average falling`);
    expect(caseAt(marked()).facts.trend?.value).toBe('0% · average rising');
  });

  it('says how analysts\' target moved since the log\'s reading of three weeks ago', () => {
    const log: SnapshotLog = {v: 1, days: {'2026-10-31': {s: {ACME: {p: 80, v: 'D', t: 120}}}}};
    const when = new Date('2026-10-31T12:00:00').toLocaleDateString(undefined, {month: 'short', day: 'numeric'});
    expect(caseAt(marked({medianTarget: 96}), {log, today: '2026-11-21'}).facts.targetChange?.value).toBe(`cut −20% since ${when}`);
    expect(caseAt(marked({medianTarget: 132}), {log, today: '2026-11-21'}).facts.targetChange?.value).toBe(`raised +10% since ${when}`);
    expect(caseAt(marked({medianTarget: 120}), {log, today: '2026-11-21'}).facts.targetChange).withContext('unchanged').toBeUndefined();
  });

  it('says when the next results are due, near or far', () => {
    expect(caseAt(reportsIn(marked(), 5)).facts.results).toEqual({value: 'in 5 days', tip: resultsSoonLine(5), against: true});
    expect(caseAt(reportsIn(marked(), 0)).facts.results?.value).toBe('today');
    expect(caseAt(reportsIn(marked(), 1)).facts.results?.value).toBe('tomorrow');
    expect(caseAt(reportsIn(marked(), 30)).facts.results).withContext('a month away: no word against it').toEqual({value: 'in 30 days'});
  });

  it('says the biggest one-day fall since the high, or that the price slid', () => {
    const closes = [...flatCloses(200, 100), ...flatCloses(50, 88)];
    const fell = marked({closes});
    const when = new Date(fell.chart!.timeStamps[200]).toLocaleDateString(undefined, {month: 'short', day: 'numeric', timeZone: 'UTC'});
    expect(caseAt(fell).facts.bigDay?.value).toBe(`−12.0% on ${when}`);
    expect(caseAt(marked()).facts.bigDay?.value).toBe('none: a slide');
  });
});

// The owner, 2026-12-28: "The case against: one or two lines on the main risk of each stock." In a stock's details.
describe('caseLine (the case against a stock in one line)', () => {
  const line = (stock: Stock) => caseLine(stock, computeSignal(stock, NOW));

  it('names each fact against the stock with its figure, the company first', () => {
    const stock = marked({providerEpsTtm: -2, nextEps: -3, swings: SWINGS_69});
    Object.assign(stock.equity!.analysis!.companyMetrics!, {debtEquityRatio: 3});
    expect(line(stock)).toBe('It lost money over the past year; its profit is falling while its sales grow; it owes 3.0 times what belongs to its owners; ' +
      'its price swings a lot (69% a year).');
  });

  // The yearly report can show a loss while the four quarters since add up to a profit.
  it('does not say it lost money over the past year when only its latest yearly report shows a loss', () => {
    const stock = marked({providerEpsTtm: 2});
    const said = caseLine(stock, {...computeSignal(stock, NOW)!, losingMoney: true});
    expect(said).toContain('Its latest yearly report shows a loss');
    expect(said).not.toContain('over the past year');
  });

  it('does not say of a PASS that it has no mark', () => {
    const stock = marked({});
    const said = caseLine(stock, {...computeSignal(stock, NOW)!, growing: false, verdict: 'PASS'});
    expect(said).toContain('Neither its profit nor its sales grow enough for DIP or WATCH');
  });

  it('counts nothing that analysts say, and names results that are due', () => {
    expect(line(reportsIn(marked({recommendationRate: 4.5, medianTarget: 20}), 5))).toBe('Its results are due in 5 days, and prices often jump then.');
  });

  it('says so where none of the page\'s facts speaks against it, which is not "no risk"', () => {
    expect(line(marked())).toBe('None of the figures on this page speaks against it. That does not make it safe: they do not see news, laws or rivals.');
  });

  it('says nothing of a stock without a mark', () => {
    expect(caseLine(makeStock({}), null)).toBe('');
  });
});
