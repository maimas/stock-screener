'use strict';
/**
 * The recorder's weekly shadow step (tools/recorder/record-day.js calls it after a day is recorded, with the
 * stocks it loaded): reads the shadow books and the saved portfolios, records the week where one is due
 * (record-week.js) and writes the books back only when something was added. Its outcome is kept under its own key,
 * `shadow-status`, in fixed words: a failure here never makes the day's recording fail.
 */
const {emptyBooks, scoreboard} = require('./books');
const {recordWeek, REFERENCE} = require('./record-week');
/** Where the AI's reviews of the Buy plan are kept. */
const {KEY: REVIEWS_KEY} = require('../claude/buy-plan-routes');
/** Where the Watchlist's AI keeps its views: the plan from its picks is a rule of its own ("watch-ai"). */
const VIEWS_KEY = 'claude-views';
/** Where the AI's buy moves across the portfolios are kept: each portfolio's part is a rule of its own ("ai-move"). */
const MOVES_KEY = 'buy-move-answers';

const BOOKS_KEY = 'shadow-books';
const STATUS_KEY = 'shadow-status';
const FAILED = 'The weekly shadow purchase could not be worked out.';

async function recordShadow({storage, day, stocks, spy, now = new Date(), record = recordWeek}) {
  let status;
  try {
    const saved = (await storage.read(BOOKS_KEY)).value;
    const books = saved && Array.isArray(saved.batches) ? saved : emptyBooks();
    const portfolios = (await storage.read('portfolios')).value;
    const reviews = (await storage.read(REVIEWS_KEY)).value;
    const views = (await storage.read(VIEWS_KEY)).value;
    const moves = (await storage.read(MOVES_KEY)).value;
    const after = record({books, day, stocks, spy, portfolios, reviews, views, moves});
    const added = after.batches.length - books.batches.length;
    if (added > 0) {
      await storage.write(BOOKS_KEY, after);
    }
    // The made-up reference book's scoreboard, scored from the daily log, for the page's "Rule scoreboard".
    const log = (await storage.read('log')).value ?? {v: 1, days: {}};
    status = {ranAt: now.toISOString(), ok: true, day, added, batches: after.batches.length, scoreboard: scoreboard(after, log, day, REFERENCE)};
  } catch {
    status = {ranAt: now.toISOString(), ok: false, day, message: FAILED};
  }
  try {
    await storage.write(STATUS_KEY, status);
  } catch {
    // the status is a convenience: the day's recording stands without it
  }
  return status;
}

module.exports = {recordShadow, BOOKS_KEY, STATUS_KEY};
