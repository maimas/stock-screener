'use strict';
/**
 * The buy move's own AI (the recipe is buy-move.js), served beside the other /claude routes by the store's own server,
 * so the same checks on who is asking apply. It must be listed before the reading routes (reader-routes.js), which take
 * every other address under /claude as their own.
 *
 *   POST /claude/buy-move                 ask for the AI's move: {portfolio, accounts, stocks, lines, mix?}
 *                                         (every field is described and checked in buy-move.js)
 *   GET  /claude/buy-move/<id>?move=<fingerprint>
 *                                         the AI's move kept for the portfolio shown and that move, whether it is
 *                                         being asked now, or why its last ask got no answer
 *
 * One ask at a time (a second one is answered "busy"); while Claude is busy with something else the question waits and
 * is asked again. The run goes on when the page is closed. What is kept is under the store key "buy-move-answers", by
 * the page's id of the portfolio shown: its newest answers, each with the fingerprint of the move it was made for
 * (moveFingerprint, e.g. "p1=60,p2=15|p1:AAA|p2:BBB"). The weekly shadow books read it (tools/shadow, rule "ai-move").
 *
 * The question carries what the Watchlist's AI said of each stock: the page sends its fixed word and place, and this
 * server adds that AI's own few words from what it keeps ("claude-views", read and never changed). It goes one way only:
 * the Watchlist's AI is never told anything of a portfolio.
 */
const {send, receive} = require('../store/store-server');
const {runRecipe} = require('./claude-cli');
const {installedCheck} = require('./reader-routes');
const {testedHeadline} = require('./claude-view');
const {withWatchSaid} = require('./buy-plan-review');
const {buyMoveRecipe, PORTFOLIO, MOVE_RECIPE, moveRequestFrom, movePrompt, moveFrom, moveFingerprint} = require('./buy-move');
const {localDay} = require('../store/day');

const VIEWS_KEY = 'claude-views';
const KEY = 'buy-move-answers';
const ROUTE = '/claude/buy-move';
/** As many answers as are kept for one portfolio shown: the newest ones, each of another move. */
const MOST_ANSWERS = 10;
/** A fingerprint as moveFingerprint makes it: ids, whole hundreds, symbols, and the marks between them. */
const MOVE = /^[A-Za-z0-9_-]{1,40}=\d{1,9}(?:,[A-Za-z0-9_-]{1,40}=\d{1,9}){0,5}\|[A-Za-z0-9_.:|-]{1,700}$/;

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
 * @param storage    where answers are kept (the same storage the store answers from)
 * @param ask        answers the question with what runRecipe resolves to; only tests replace it
 * @param available  whether Claude Code can be reached (a boolean, or a promise of one)
 * @param figures    the figures the backtests record; only tests replace them
 * @param retryMs    how long a question waits when Claude is busy with something else, and
 * @param maxRetries how many times it is asked again before it is given up
 */
function buyMoveRoutes({
  storage, ask = question => runRecipe(buyMoveRecipe, question), available = installedCheck(), now = () => new Date(),
  log = console, figures = recordedFigures(), retryMs = 5000, maxRetries = 60,
}) {
  let asking;                                       // {portfolio, move} while an answer is being asked for
  const failed = new Map();                         // portfolio -> {move, reason} of its last ask that got no answer

  const untilFree = async question => {
    let outcome = await ask(question);
    for (let tries = 0; outcome?.reason === 'busy' && tries < maxRetries; tries++) {
      await wait(retryMs);
      outcome = await ask(question);
    }
    return outcome;
  };

  const keptOf = async portfolio => {
    const there = (await storage.read(KEY)).value?.answers?.[portfolio];
    return Array.isArray(there) ? there : [];
  };

  /** The request with the Watchlist AI's few words beside its words; as it was when they cannot be read. */
  const withWatch = async request => {
    try {
      const {picks} = withWatchSaid({picks: request.stocks, leftOut: []}, (await storage.read(VIEWS_KEY)).value, localDay(now()));
      return {...request, stocks: picks};
    } catch {
      return request;
    }
  };

  /** Asks, keeps what came back, and resolves to why nothing was kept, or nothing. */
  const askAndKeep = async request => {
    const outcome = await untilFree(movePrompt(await withWatch(request), testedHeadline(figures)));
    if (!outcome?.ok) {
      return outcome?.reason ?? 'failed';
    }
    const made = moveFrom(outcome.output, outcome.links, request, now());
    if (!made.ok) {
      return made.reason;
    }
    const kept = {...made.move, model: outcome.model, version: outcome.version};
    try {
      const earlier = (await keptOf(request.portfolio)).filter(it => it?.move !== kept.move);
      const saved = await storage.merge(KEY, {v: 1, answers: {[request.portfolio]: [...earlier, kept].slice(-MOST_ANSWERS)}});
      return saved.saved ? undefined : 'not-saved';
    } catch {
      return 'not-saved';
    }
  };

  const start = request => {
    asking = {portfolio: request.portfolio, move: request.move};
    failed.delete(request.portfolio);
    const started = Date.now();
    askAndKeep(request).catch(() => 'failed').then(reason => {
      const seconds = Math.round((Date.now() - started) / 1000);
      if (reason) {
        failed.set(request.portfolio, {move: request.move, reason});
        log.warn(`[claude] no buy move: ${reason} (${seconds}s)`);
      } else {
        log.log(`[claude] made a buy move (${request.accounts.length} portfolios, ${request.stocks.length} stocks, ${seconds}s)`);
      }
    }).finally(() => {
      asking = undefined;
    });
  };

  /** What the page is told of one move: asking, failed (with the earlier answer, if any), done, or none; and what is asked now. */
  const stateOf = async (portfolio, move) => {
    const now_ = asking ? {asking: {...asking}} : {};
    // Only an answer of the recipe in use: an earlier one could name a typical case (MOVE_RECIPE). It stays kept.
    const answer = (await keptOf(portfolio)).findLast(it => it?.move === move && (it.recipe ?? 1) >= MOVE_RECIPE);
    const with_ = answer ? {answer} : {};
    if (asking?.portfolio === portfolio && asking.move === move) {
      return {state: 'asking', ...with_, ...now_};
    }
    const failure = failed.get(portfolio);
    if (failure?.move === move) {
      return {state: 'failed', reason: failure.reason, ...with_, ...now_};
    }
    return {state: answer ? 'done' : 'none', ...with_, ...now_};
  };

  /** The move named in a request's address, or nothing when it is not a fingerprint. */
  const moveOf = url => {
    try {
      const move = new URL(String(url), 'http://localhost').searchParams.get('move');
      return move && MOVE.test(move) ? move : undefined;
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
        const checked = moveRequestFrom(body);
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
    const one = /^\/claude\/buy-move\/([^/]+)$/.exec(route);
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
    const move = moveOf(req.url);
    if (!PORTFOLIO.test(portfolio)) {
      send(res, 400, {error: 'Name the portfolio by its id.'});
    } else if (!move) {
      send(res, 400, {error: 'Name the move by its fingerprint.'});
    } else {
      stateOf(portfolio, move).then(body => send(res, 200, body), error => {
        log.warn(`[claude] could not ask the store: ${error?.message}`);
        send(res, 503, {error: 'The database is not answering.'});
      });
    }
    return true;
  };
}

module.exports = {buyMoveRoutes, moveFingerprint, KEY, ROUTE, MOST_ANSWERS};
