'use strict';
/**
 * Once a week, the recorder's reading of a fixed broad list (broad-list.js: the newest test's 202 stocks), kept
 * apart from the daily log of your own lists and holdings.
 *
 * Why: the daily log follows the stocks you chose, a few dozen that move together, too few and too hand-picked to
 * test anything new on. A fixed list nobody picked for how it went, read the same way every week, is the only way
 * a new rule (analysts' targets, an order among DIP BUYs) can ever be tested forward. Any such test is written down
 * in tools/signal-backtest/quality_rules.py before its outcome exists.
 *
 * A week's reading is the first recorded day of that week (Monday to Sunday). It never fails the day: what went
 * wrong is left in broad-status, and the next day's run tries again.
 */

const STATUS_KEY = 'broad-status';

/** One store key a year: a key is one document in the database, and a year of weekly readings stays small in it. */
const logKey = day => `broad-log-${day.slice(0, 4)}`;

/** The Monday of a day's week ("YYYY-MM-DD", the log's calendar days). */
function weekOf(day) {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7);
  return date.toISOString().slice(0, 10);
}

/**
 * @param read     the recorder's reading of some symbols: {entry: {spy, vix, s}, missing}; it throws when it cannot
 * @param change   the app's dayChange: the patch that adds a day to a log
 * @returns the status left in broad-status, with `skipped` when this week was read already
 */
async function recordBroad({storage, day, now = new Date(), read, change, symbols = require('./broad-list').BROAD_LIST}) {
  let status;
  try {
    const last = (await storage.read(STATUS_KEY)).value;
    if (last && last.ok && weekOf(last.day) === weekOf(day)) {
      return {...last, skipped: true};
    }
    const reading = await read(symbols);
    const result = await storage.merge(logKey(day), change(day, reading.entry));
    if (!result || !result.saved) {
      throw new Error('the broad log could not be read, so nothing was added to it');
    }
    status = {ranAt: now.toISOString(), ok: true, day, recorded: Object.keys(reading.entry.s).length, missing: reading.missing};
  } catch (error) {
    status = {ranAt: now.toISOString(), ok: false, day, message: error.message};
  }
  try {
    await storage.write(STATUS_KEY, status);
  } catch {
    // the status is a convenience: the day's recording stands without it
  }
  return status;
}

module.exports = {recordBroad, weekOf, logKey, STATUS_KEY};
