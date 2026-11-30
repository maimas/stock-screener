'use strict';
/**
 * The Portfolio view's own AI (the recipes are portfolio-ai.js), served beside the other /claude routes by the
 * store's own server, so the same checks on who is asking apply.
 *
 *   POST /claude/portfolio/stands  ask about one portfolio as it stands and each stock it could add:
 *                                  {portfolio, holdings, cashShare, limitPercent?, bets?, candidates} (1 to 20 candidates)
 *   POST /claude/portfolio/mix     ask about 2 to 10 ticked stocks to add together:
 *                                  {portfolio, holdings, cashShare, limitPercent?, bets?, ticked}
 *   GET  /claude/portfolio         what is kept ({readings: {[portfolio]: {[day]: reading}}, mixes: {[portfolio]:
 *                                  {[day]: [mix, ...]}}), what is being asked now, and why the last ask of a
 *                                  portfolio got no answer
 *
 * One ask at a time (a second one is answered "busy"); while Claude is busy with something else (a view of a stock,
 * a reading of a fall) the question waits and is asked again. The run goes on when the page is closed. What is kept
 * is under the store key "portfolio-ai", by the page's id of the portfolio and then by day; older days stay. A
 * reading of the same portfolio on the same day replaces the one before; the mixes of a day are kept side by side.
 * Nothing here is shared with the Watchlist's AI (claude-views): the owner keeps the two views apart.
 */
const {send, receive} = require('../store/store-server');
const {localDay} = require('../store/day');
const {runRecipe} = require('./claude-cli');
const {installedCheck} = require('./reader-routes');
const {testedHeadline} = require('./claude-view');
const {standsRecipe, mixRecipe, standsRequestFrom, mixRequestFrom, standsPrompt, mixPrompt, standsFrom, mixFrom} = require('./portfolio-ai');

const KEY = 'portfolio-ai';
const ROUTE = '/claude/portfolio';
/** As many readings of mixes as are kept for one portfolio on one day: the newest ones. */
const MOST_MIXES_A_DAY = 20;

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
 * @param storage    where readings are kept (the same storage the store answers from)
 * @param stands     answers the question about a portfolio with what runRecipe resolves to; only tests replace it
 * @param mix        the same for the question about ticked stocks
 * @param available  whether Claude Code can be reached (a boolean, or a promise of one)
 * @param figures    the figures the backtests record; only tests replace them
 * @param retryMs    how long a question waits when Claude is busy with something else, and
 * @param maxRetries how many times it is asked again before it is given up (60 times 5 s: another run can take five minutes)
 */
function portfolioRoutes({
  storage, stands = question => runRecipe(standsRecipe, question), mix = question => runRecipe(mixRecipe, question),
  available = installedCheck(), now = () => new Date(), log = console, figures = recordedFigures(), retryMs = 5000, maxRetries = 60,
}) {
  let asking;                                       // {portfolio, kind, symbols} while a question is being asked
  const failed = new Map();                         // portfolio -> {kind, reason} of its last ask that got no answer

  const untilFree = async (ask, question) => {
    let outcome = await ask(question);
    for (let tries = 0; outcome?.reason === 'busy' && tries < maxRetries; tries++) {
      await wait(retryMs);
      outcome = await ask(question);
    }
    return outcome;
  };

  /** Asks, keeps what came back, and resolves to why nothing was kept, or nothing. */
  const askAndKeep = async (kind, request) => {
    const headline = testedHeadline(figures);
    const outcome = kind === 'stands'
      ? await untilFree(stands, standsPrompt(request, headline, localDay(now())))
      : await untilFree(mix, mixPrompt(request, headline));
    if (!outcome?.ok) {
      return outcome?.reason ?? 'failed';
    }
    const made = kind === 'stands' ? standsFrom(outcome.output, outcome.links, request, now()) : mixFrom(outcome.output, outcome.links, request, now());
    if (!made.ok) {
      return made.reason;
    }
    const by = {model: outcome.model, version: outcome.version};
    const day = localDay(now());
    try {
      let patch;
      if (kind === 'stands') {
        patch = {v: 1, readings: {[request.portfolio]: {[day]: {...made.reading, ...by}}}};
      } else {
        const there = (await storage.read(KEY)).value?.mixes?.[request.portfolio]?.[day];
        const earlier = Array.isArray(there) ? there : [];
        patch = {v: 1, mixes: {[request.portfolio]: {[day]: [...earlier, {...made.mix, ...by}].slice(-MOST_MIXES_A_DAY)}}};
      }
      const kept = await storage.merge(KEY, patch);
      return kept.saved ? undefined : 'not-saved';
    } catch {
      return 'not-saved';
    }
  };

  const start = (kind, request) => {
    const symbols = (kind === 'stands' ? request.candidates : request.ticked).map(it => it.symbol);
    asking = {portfolio: request.portfolio, kind, symbols};
    failed.delete(request.portfolio);
    const started = Date.now();
    askAndKeep(kind, request).catch(() => 'failed').then(reason => {
      const seconds = Math.round((Date.now() - started) / 1000);
      if (reason) {
        failed.set(request.portfolio, {kind, reason});
        log.warn(`[claude] no ${kind} reading of a portfolio: ${reason} (${seconds}s)`);
      } else {
        log.log(`[claude] read a portfolio (${kind}, ${symbols.length} stocks, ${seconds}s)`);
      }
    }).finally(() => {
      asking = undefined;
    });
  };

  const state = async () => {
    const kept = (await storage.read(KEY)).value;
    return {
      readings: kept?.readings ?? {},
      mixes: kept?.mixes ?? {},
      ...(asking ? {asking: {...asking, symbols: [...asking.symbols]}} : {}),
      failed: Object.fromEntries(failed),
    };
  };

  return (req, res) => {
    const route = String(req.url).split('?')[0];
    if (route !== ROUTE && route !== `${ROUTE}/stands` && route !== `${ROUTE}/mix`) {
      return false;
    }
    if (route === ROUTE && req.method === 'GET') {
      state().then(body => send(res, 200, body), error => {
        log.warn(`[claude] could not ask the store: ${error?.message}`);
        send(res, 503, {error: 'The database is not answering.'});
      });
    } else if (route !== ROUTE && req.method === 'POST') {
      const kind = route === `${ROUTE}/stands` ? 'stands' : 'mix';
      receive(req, res, async body => {
        const checked = kind === 'stands' ? standsRequestFrom(body) : mixRequestFrom(body);
        if (!checked.ok) {
          return [400, {error: checked.error}];
        }
        if (!(await available())) {
          return [503, {state: 'failed', reason: 'not-installed'}];
        }
        if (asking) {
          return [429, {state: 'busy'}];
        }
        start(kind, checked.request);
        return [202, {state: 'asking', asking: {...asking, symbols: [...asking.symbols]}}];
      });
    } else {
      send(res, 405, {error: route === ROUTE ? 'Only GET here.' : 'Only POST here.'});
    }
    return true;
  };
}

module.exports = {portfolioRoutes};
