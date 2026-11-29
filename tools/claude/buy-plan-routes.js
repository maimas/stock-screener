'use strict';
/**
 * The Buy plan's own AI (the recipe is buy-plan-review.js), served beside the other /claude routes by the store's own
 * server, so the same checks on who is asking apply. It must be listed before the reading routes (reader-routes.js),
 * which take every other address under /claude as their own.
 *
 *   POST /claude/buy-plan-review         ask for a review of one portfolio's plan: {portfolio, portfolioValue,
 *                                        cashToUse, lossBudget, invested, limitPercent?, holdings, picks, leftOut, mix}
 *                                        (every field is described and checked in buy-plan-review.js)
 *   GET  /claude/buy-plan-review/<id>?plan=<fingerprint>
 *                                        the review kept for that portfolio and that plan, whether it is being asked
 *                                        now, or why its last ask got no answer
 *
 * One ask at a time (a second one is answered "busy"); while Claude is busy with something else (a view of a stock,
 * a reading of a portfolio) the question waits and is asked again. The run goes on when the page is closed. What is
 * kept is under the store key "buy-plan-reviews", by the page's id of the portfolio: its newest reviews, each with
 * the fingerprint of the plan it was made for (planFingerprint, e.g. "AAA:1200|BBB:800"). A plan whose picks or
 * amounts changed is another plan, with no review until one is asked for; a new review of the same plan replaces the
 * one before.
 *
 * The question carries what the Watchlist's AI said of each stock: the page sends its fixed word and place, and this
 * server adds that AI's own few words from what it keeps (the store key "claude-views", read and never changed). The
 * owner, 2026-11-29: "the intent for the portfolio is to show the watchlist best picks and then reason on the
 * selections". It goes one way only: the Watchlist's AI is never told anything of a portfolio.
 */
const {send, receive} = require('../store/store-server');
const {runRecipe} = require('./claude-cli');
const {installedCheck} = require('./reader-routes');
const {SYMBOL, testedHeadline} = require('./claude-view');
const {buyPlanReviewRecipe, MAX_PICKS, PORTFOLIO, reviewRequestFrom, reviewPrompt, reviewFrom, planFingerprint, withWatchSaid} = require('./buy-plan-review');
const {localDay} = require('../store/day');

/** Where the Watchlist's AI keeps its views (view-routes.js KEY). */
const VIEWS_KEY = 'claude-views';

const KEY = 'buy-plan-reviews';
const ROUTE = '/claude/buy-plan-review';
/** As many reviews as are kept for one portfolio: the newest ones, each of another plan. */
const MOST_REVIEWS = 10;
/** A fingerprint as planFingerprint makes it: 1 to 8 picks, each "SYMBOL:DOLLARS", joined by "|". */
const PICK = `${SYMBOL.source.slice(1, -1)}:\\d{1,10}`;
const PLAN = new RegExp(`^${PICK}(?:\\|${PICK}){0,${MAX_PICKS - 1}}$`);

/** The figures the backtests record, or nothing when they are not there: then nothing is quoted as tested. */
function recordedFigures() {
  try {
    return require('../signal-backtest/quoted_figures.json');
  } catch {
    return {};
  }
}

const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

/**
 * @param storage    where reviews are kept (the same storage the store answers from)
 * @param review     answers the question about a plan with what runRecipe resolves to; only tests replace it
 * @param available  whether Claude Code can be reached (a boolean, or a promise of one)
 * @param figures    the figures the backtests record; only tests replace them
 * @param retryMs    how long a question waits when Claude is busy with something else, and
 * @param maxRetries how many times it is asked again before it is given up (60 times 5 s: another run can take five minutes)
 */
function buyPlanRoutes({
  storage, review = question => runRecipe(buyPlanReviewRecipe, question), available = installedCheck(), now = () => new Date(),
  log = console, figures = recordedFigures(), retryMs = 5000, maxRetries = 60,
}) {
  let asking;                                       // {portfolio, plan} while a review is being asked for
  const failed = new Map();                         // portfolio -> {plan, reason} of its last ask that got no answer

  const untilFree = async question => {
    let outcome = await review(question);
    for (let tries = 0; outcome?.reason === 'busy' && tries < maxRetries; tries++) {
      await wait(retryMs);
      outcome = await review(question);
    }
    return outcome;
  };

  const keptOf = async portfolio => {
    const there = (await storage.read(KEY)).value?.reviews?.[portfolio];
    return Array.isArray(there) ? there : [];
  };

  /** The request with the Watchlist AI's few words beside its words; as it was when they cannot be read. */
  const withWatch = async request => {
    try {
      return withWatchSaid(request, (await storage.read(VIEWS_KEY)).value, localDay(now()));
    } catch {
      return request;
    }
  };

  /** Asks, keeps what came back, and resolves to why nothing was kept, or nothing. */
  const askAndKeep = async request => {
    const outcome = await untilFree(reviewPrompt(await withWatch(request), testedHeadline(figures)));
    if (!outcome?.ok) {
      return outcome?.reason ?? 'failed';
    }
    const made = reviewFrom(outcome.output, outcome.links, request, now());
    if (!made.ok) {
      return made.reason;
    }
    const kept = {...made.review, model: outcome.model, version: outcome.version};
    try {
      const earlier = (await keptOf(request.portfolio)).filter(it => it?.plan !== kept.plan);
      const saved = await storage.merge(KEY, {v: 1, reviews: {[request.portfolio]: [...earlier, kept].slice(-MOST_REVIEWS)}});
      return saved.saved ? undefined : 'not-saved';
    } catch {
      return 'not-saved';
    }
  };

  const start = request => {
    asking = {portfolio: request.portfolio, plan: request.plan};
    failed.delete(request.portfolio);
    const started = Date.now();
    askAndKeep(request).catch(() => 'failed').then(reason => {
      const seconds = Math.round((Date.now() - started) / 1000);
      if (reason) {
        failed.set(request.portfolio, {plan: request.plan, reason});
        log.warn(`[claude] no review of a buy plan: ${reason} (${seconds}s)`);
      } else {
        log.log(`[claude] reviewed a buy plan (${request.picks.length} picks, ${seconds}s)`);
      }
    }).finally(() => {
      asking = undefined;
    });
  };

  /** What the page is told of one plan: asking, failed (with the earlier review, if any), done, or none; and what is being asked now. */
  const stateOf = async (portfolio, plan) => {
    const now_ = asking ? {asking: {...asking}} : {};
    const review_ = (await keptOf(portfolio)).findLast(it => it?.plan === plan);
    const with_ = review_ ? {review: review_} : {};
    if (asking?.portfolio === portfolio && asking.plan === plan) {
      return {state: 'asking', ...with_, ...now_};
    }
    const failure = failed.get(portfolio);
    if (failure?.plan === plan) {
      return {state: 'failed', reason: failure.reason, ...with_, ...now_};
    }
    return {state: review_ ? 'done' : 'none', ...with_, ...now_};
  };

  /** The plan named in a request's address, or nothing when it is not a fingerprint. */
  const planOf = url => {
    try {
      const plan = new URL(String(url), 'http://localhost').searchParams.get('plan');
      return plan && PLAN.test(plan) ? plan : undefined;
    } catch {
      return undefined;
    }
  };

  return (req, res) => {
    const route = String(req.url).split('?')[0];
    if (route === ROUTE) {
      if (req.method !== 'POST') {
        send(res, 405, {error: 'Only POST here.'});
        return true;
      }
      receive(req, res, async body => {
        const checked = reviewRequestFrom(body);
        if (!checked.ok) {
          return [400, {error: checked.error}];
        }
        if (!(await available())) {
          return [503, {state: 'failed', reason: 'not-installed'}];
        }
        if (asking) {
          return [429, {state: 'busy'}];
        }
        start(checked.request);
        return [202, {state: 'asking', asking: {...asking}}];
      });
      return true;
    }
    const one = /^\/claude\/buy-plan-review\/([^/]+)$/.exec(route);
    if (!one) {
      return false;
    }
    if (req.method !== 'GET') {
      send(res, 405, {error: 'Only GET here.'});
      return true;
    }
    let portfolio = '';
    try {
      portfolio = decodeURIComponent(one[1]);
    } catch {
      // not an id: answered below
    }
    const plan = planOf(req.url);
    if (!PORTFOLIO.test(portfolio)) {
      send(res, 400, {error: 'Name the portfolio by its id.'});
    } else if (!plan) {
      send(res, 400, {error: 'Name the plan by its fingerprint.'});
    } else {
      stateOf(portfolio, plan).then(body => send(res, 200, body), error => {
        log.warn(`[claude] could not ask the store: ${error?.message}`);
        send(res, 503, {error: 'The database is not answering.'});
      });
    }
    return true;
  };
}

module.exports = {buyPlanRoutes, planFingerprint, KEY, ROUTE, MOST_REVIEWS};
