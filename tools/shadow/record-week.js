'use strict';
/**
 * The weekly shadow purchase: what each rule would buy at one day's prices, worked out by the page's own Buy plan
 * engine (src/app/watchlist/buy-plan/, loaded the way the recorder loads the app's code), for the made-up $10,000
 * reference and for each portfolio with cash to use. Kept in the shadow books (books.js).
 *
 * The rules, all on the same money (cash kept counts):
 *   buy-plan   the plan's picks and amounts; what it does not invest stays cash
 *   equal, by-swings, one-bet   the plan's picks split by the other rules, at the amount the plan invests
 *   app-split  every stock marked DIP BUY, each sized so that its own bad case costs the same, all the cash
 *   market     all the cash in the market fund (SPY, the daily log's `spy`)
 *   ai         for a portfolio the AI reviewed in the past week: the plan with the AI's changes (KEEP, MORE or LESS
 *              by its percent, DROP), applied to that week's plan as the page applies them (review-view.ts)
 *   watch-ai   the plan from the Watchlist AI's picks, as the page shows it since 2026-11-29: only the stocks that AI
 *              says buy some of (in a view of the past week), its order kept within a group; all cash when it says buy
 *              some of none. Recorded only once that AI was asked about any of the stocks marked DIP BUY.
 * The "buy-plan" rule never reads the Watchlist's AI: pre-registered #13 judges the plan without it.
 * A day without a stock marked DIP BUY records nothing: every rule but the market would hold cash.
 */
const path = require('node:path');
const {loadApp} = require('../recorder/app-code');
const {addBatch, weekIsDue, MARKET} = require('./books');

const REFERENCE = 'reference';
const REFERENCE_CASH = 10_000;
const WATCHLIST = path.join(__dirname, '..', '..', 'src', 'app', 'watchlist');
const ALTERNATIVE_RULES = {'Equal dollars': 'equal', 'By own swings': 'by-swings', 'One bet per group': 'one-bet'};

/** The parts of the page's code this job uses. */
function loadEngine() {
  loadApp();
  const load = file => require(path.join(WATCHLIST, file));
  const {buildBuyPlan} = load('buy-plan/buy-plan.ts');
  const {planInputFor} = load('buy-plan/plan-input.ts');
  const {signalFor} = load('signal.ts');
  const {casesFor, DEFAULT_LIMIT_PERCENT} = load('sizing.ts');
  const {tiedGroups} = load('tied-groups.ts');
  const {caseOf} = load('case-against.ts');
  const {aiAmountsOf} = load('buy-plan/review-view.ts');
  const {watchWordsOf} = load('buy-plan/watch-words.ts');
  const {parseViews} = load('claude-view.ts');
  return {buildBuyPlan, planInputFor, signalFor, casesFor, DEFAULT_LIMIT_PERCENT, tiedGroups, caseOf, aiAmountsOf, watchWordsOf, parseViews};
}

/** The stocks marked DIP BUY today, with their tested cases, as the page finds them. */
function dipBuysWith(engine) {
  return stocks => stocks.flatMap(stock => {
    const cases = stock.quote?.symbol ? engine.casesFor(engine.signalFor(stock)) : undefined;
    return cases ? [{symbol: stock.quote.symbol, cases}] : [];
  });
}

/** Each rule's dollars by symbol, for one book: none when the plan has nothing to buy. */
function purchases({engine, stocks, bySymbol, recommendations, held, sizing, cash, keep, views, day}) {
  const marked = new Set([...recommendations.map(r => r.symbol), ...sizing.holdings.filter(h => h.cases).map(h => h.symbol)]);
  const cases = {};
  for (const symbol of marked) {
    try {
      const found = engine.caseOf(bySymbol.get(symbol));
      if (found) cases[symbol] = found;
    } catch {
      // a stock whose case cannot be worked out is sized without it
    }
  }
  const tied = engine.tiedGroups(stocks.filter(s => marked.has(s.quote?.symbol)));
  const sources = {sizing, cash, keep, recommendations, stocks: bySymbol, cases, tied};
  const input = engine.planInputFor(sources);
  const plan = engine.buildBuyPlan(input);
  if (plan.empty || plan.picks.length === 0) {
    return undefined;
  }
  const rules = {'buy-plan': Object.fromEntries(plan.picks.map(p => [p.symbol, p.amount]))};
  for (const a of plan.alternatives) {
    if (ALTERNATIVE_RULES[a.name]) rules[ALTERNATIVE_RULES[a.name]] = a.amounts;
  }
  const all = [...recommendations, ...held];
  const weights = all.map(r => 1 / r.cases.lossPercent);
  const sum = weights.reduce((a, b) => a + b, 0);
  rules['app-split'] = Object.fromEntries(all.map((r, i) => [r.symbol, Math.floor(weights[i] / sum * input.cashToUse)]));
  rules.market = {[MARKET]: Math.floor(input.cashToUse)};
  // The plan from the Watchlist AI's picks, once that AI was asked lately about any of the stocks marked DIP BUY.
  const watch = views ? engine.watchWordsOf(views, day, tied, [...marked]) : {};
  if (Object.keys(watch).length) {
    const fromWatch = engine.buildBuyPlan(engine.planInputFor({...sources, watch}));
    rules['watch-ai'] = Object.fromEntries(fromWatch.picks.map(p => [p.symbol, p.amount]));
  }
  return {rules, cashToUse: input.cashToUse, plan};
}

/** A review counts for a week when it was asked at most this many days before. */
const REVIEW_DAYS = 7;

/** The newest review of a portfolio asked in the week before the day, from the kept `buy-plan-reviews`; none else. */
function recentReview(reviews, portfolio, day) {
  const kept = reviews?.reviews?.[portfolio];
  if (!Array.isArray(kept)) return undefined;
  const end = Date.parse(`${day}T23:59:59Z`);
  const fresh = kept.filter(r => {
    const asked = Date.parse(r?.asked);
    return Array.isArray(r?.picks) && asked <= end && end - asked <= REVIEW_DAYS * 86_400_000;
  });
  return fresh.sort((a, b) => Date.parse(b.asked) - Date.parse(a.asked))[0];
}

/**
 * Records the week for every book that is due.
 * @param o.books     the shadow books so far
 * @param o.day       the day of the prices (YYYY-MM-DD, New York)
 * @param o.stocks    the day's stocks, as the recorder loads them (quotes, earnings, a year of prices)
 * @param o.spy       the market fund's price that day
 * @param o.portfolios the saved portfolio book, or none
 * @param o.dipBuys   which stocks are marked DIP BUY (the page's own rule unless a test gives one)
 * @param o.reviews   the kept AI reviews of the Buy plan (`buy-plan-reviews`), or none
 * @param o.views     what the Watchlist's AI said, as kept under `claude-views`, or none
 */
function recordWeek({books, day, stocks, spy, portfolios, reviews, views, engine = loadEngine(), dipBuys = dipBuysWith(engine)}) {
  const said = views ? engine.parseViews(views) : undefined;
  const bySymbol = new Map(stocks.filter(s => s.quote?.symbol).map(s => [s.quote.symbol, s]));
  const prices = Object.fromEntries([...bySymbol].map(([symbol, s]) => [symbol, s.quote.price]));
  if (spy > 0) prices[MARKET] = spy;
  const marked = dipBuys(stocks);
  const markedBy = new Map(marked.map(m => [m.symbol, m]));
  const add = (book, cash, rules) => {
    for (const [rule, amounts] of Object.entries(rules)) {
      books = addBatch(books, {day, book, rule, cash, amounts, prices});
    }
  };

  if (weekIsDue(books, REFERENCE, day)) {
    const sizing = {portfolioValue: REFERENCE_CASH, limitPercent: engine.DEFAULT_LIMIT_PERCENT, holdings: []};
    const bought = purchases({engine, stocks, bySymbol, recommendations: marked, held: [], sizing, cash: REFERENCE_CASH, keep: null, views: said, day});
    if (bought) add(REFERENCE, REFERENCE_CASH, bought.rules);
  }

  for (const portfolio of portfolios?.portfolios ?? []) {
    if (!weekIsDue(books, portfolio.id, day)) continue;
    const holdings = Object.values(portfolio.positions ?? {}).flatMap(position => {
      const price = prices[position.symbol];
      return price > 0 ? [{symbol: position.symbol, value: position.shares * price, ...(markedBy.get(position.symbol) ? {cases: markedBy.get(position.symbol).cases} : {})}] : [];
    });
    const cash = portfolio.cash ?? 0;
    const value = cash + holdings.reduce((sum, h) => sum + h.value, 0);
    const keep = portfolio.reservePercent ? value * portfolio.reservePercent / 100 : null;
    if (!(cash - (keep ?? 0) > 0)) continue;
    const sizing = {portfolioValue: value, limitPercent: portfolio.lossBudgetPercent ?? engine.DEFAULT_LIMIT_PERCENT, holdings};
    const recommendations = marked.filter(m => !holdings.some(h => h.symbol === m.symbol));
    const held = holdings.filter(h => h.cases).map(h => ({symbol: h.symbol, cases: h.cases}));
    const bought = purchases({engine, stocks, bySymbol, recommendations, held, sizing, cash, keep, views: said, day});
    if (!bought) continue;
    const review = recentReview(reviews, portfolio.id, day);
    if (review) bought.rules.ai = engine.aiAmountsOf(bought.plan, review);
    add(portfolio.id, bought.cashToUse, bought.rules);
  }
  return books;
}

module.exports = {loadEngine, recordWeek, REFERENCE, REFERENCE_CASH};
