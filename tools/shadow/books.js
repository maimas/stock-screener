'use strict';
/**
 * The shadow books: each week, what each way of buying would have bought with the same money, kept under the store
 * key `shadow-books` (never in the daily log, which other parts of the page read symbol by symbol), and scored
 * forward from the daily log's prices. No rule of the Buy plan was tested before it was built; this is how the app
 * learns which one does better, out of sample, as the weeks pass (pre-registered as #13 in
 * tools/signal-backtest/quality_rules.py).
 *
 * A batch is one rule's purchase for one book on one day: its cash and the dollars it put in each stock at that day's
 * prices. A book is "reference" (a made-up $10,000 in cash, the same for every week) or a portfolio's id. A batch is
 * scored on all its money, cash kept included, so a rule that keeps cash is not judged on less: at 4 and 13 weeks as
 * a reading that is too early to judge by, at 26 weeks (the tests' half-year) for good.
 */

/** The rules, in the order the scoreboard shows them. */
const RULES = ['buy-plan', 'watch-ai', 'ai', 'ai-move', 'app-split', 'equal', 'by-swings', 'one-bet', 'market'];
/** The market's symbol: its price is the daily log's `spy`. */
const MARKET = 'SPY';
const DAY = 86_400_000;
/** The readings of a batch, in days after its purchase. */
const HORIZONS = {at4: 28, at13: 91, at26: 182};
/** Scored batches a rule needs before its figures are more than "too early". */
const ENOUGH = 8;

function emptyBooks() {
  return {v: 1, batches: []};
}

/**
 * Adds one rule's purchase, unless that day, book and rule already have one. A stock without a price that day is
 * left out and its dollars stay cash.
 * @param o {{day: string, book: string, rule: string, cash: number, amounts: Record<string, number>, prices: Record<string, number>}}
 */
function addBatch(books, o) {
  if (books.batches.some(b => b.day === o.day && b.book === o.book && b.rule === o.rule)) {
    return books;
  }
  const positions = Object.keys(o.amounts).sort()
    .filter(symbol => o.amounts[symbol] > 0 && o.prices[symbol] > 0)
    .map(symbol => ({symbol, dollars: o.amounts[symbol], price: o.prices[symbol]}));
  const invested = positions.reduce((sum, p) => sum + p.dollars, 0);
  const batch = {day: o.day, book: o.book, rule: o.rule, cash: o.cash - invested, positions};
  return {...books, batches: [...books.batches, batch]};
}

function addDays(day, days) {
  return new Date(Date.parse(day) + days * DAY).toISOString().slice(0, 10);
}

function priceIn(entry, symbol) {
  return symbol === MARKET ? entry?.spy : entry?.s?.[symbol]?.p;
}

/**
 * A batch's readings so far: at 4, 13 and 26 weeks, each with its return and its worst fall on all its money (in %),
 * whether it lost money, and whether it is too early to judge by (4 and 13 weeks always are). A reading is there
 * once its day has come and the log has a day at or after it.
 */
function scoreBatch(batch, log, today) {
  const days = Object.keys(log.days ?? {}).filter(d => d > batch.day && d <= today).sort();
  const start = batch.cash + batch.positions.reduce((sum, p) => sum + p.dollars, 0);
  const last = Object.fromEntries(batch.positions.map(p => [p.symbol, p.price]));
  const out = {};
  let worst = 0;
  let value = start;
  let at = 0;
  for (const [name, horizon] of Object.entries(HORIZONS)) {
    const end = addDays(batch.day, horizon);
    if (today < end || !days.some(d => d >= end)) {
      break;
    }
    for (; at < days.length && days[at] <= end; at++) {
      const entry = log.days[days[at]];
      for (const p of batch.positions) {
        const price = priceIn(entry, p.symbol);
        if (typeof price === 'number' && price > 0) {
          last[p.symbol] = price;
        }
      }
      value = batch.cash + batch.positions.reduce((sum, p) => sum + p.dollars * last[p.symbol] / p.price, 0);
      worst = Math.min(worst, value / start - 1);
    }
    const returnPercent = (value / start - 1) * 100;
    out[name] = {returnPercent, worstPercent: worst * 100, lostMoney: returnPercent < 0, tooEarly: name !== 'at26'};
  }
  return out;
}

function median(xs) {
  return quantile(xs, 0.5);
}

/** The q-quantile of the figures, between the two nearest by linear interpolation. */
function quantile(xs, q) {
  const sorted = [...xs].sort((a, b) => a - b);
  const at = (sorted.length - 1) * q;
  const lo = Math.floor(at), hi = Math.ceil(at);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (at - lo);
}

/**
 * Each rule's figures over its batches scored at 26 weeks: how many, the average, typical (middle) and 1-in-10
 * return, the share that lost money and the average gap to the market's batch of the same day and book. "Too early"
 * until 8 are scored; `interim` counts the batches with a reading at 4 or 13 weeks only.
 */
function scoreboard(books, log, today, book) {
  const batches = books.batches.filter(b => book === undefined || b.book === book);
  const scores = new Map(batches.map(b => [b, scoreBatch(b, log, today)]));
  const marketOf = new Map(batches.filter(b => b.rule === 'market').map(b => [`${b.day}|${b.book}`, scores.get(b).at26]));
  return RULES.map(rule => {
    const own = batches.filter(b => b.rule === rule);
    const scored = own.filter(b => scores.get(b).at26);
    const returns = scored.map(b => scores.get(b).at26.returnPercent);
    const gaps = scored.flatMap(b => {
      const market = marketOf.get(`${b.day}|${b.book}`);
      return market ? [scores.get(b).at26.returnPercent - market.returnPercent] : [];
    });
    const row = {
      rule, batches: own.length, scored: scored.length, tooEarly: scored.length < ENOUGH,
      interim: own.filter(b => !scores.get(b).at26 && (scores.get(b).at4 || scores.get(b).at13)).length,
    };
    if (returns.length === 0) {
      return row;
    }
    return {
      ...row,
      averagePercent: returns.reduce((a, b) => a + b, 0) / returns.length,
      typicalPercent: median(returns),
      oneInTenPercent: quantile(returns, 0.1),
      worstFallPercent: Math.min(...scored.map(b => scores.get(b).at26.worstPercent)),
      lostShare: scored.filter(b => scores.get(b).at26.lostMoney).length / scored.length,
      ...(gaps.length ? {gapToMarketPercent: gaps.reduce((a, b) => a + b, 0) / gaps.length} : {}),
    };
  });
}

/** True when the book has no batch from the last 7 days (a week of trading days). */
function weekIsDue(books, book, day) {
  const since = addDays(day, -7);
  return !books.batches.some(b => b.book === book && b.day > since && b.day <= day);
}

module.exports = {RULES, MARKET, HORIZONS, ENOUGH, emptyBooks, addBatch, scoreBatch, scoreboard, weekIsDue};
