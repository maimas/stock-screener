'use strict';
/**
 * What each portfolio is worth, a line a day, merged into the store key `worth`: {v: 1, days: {<day>: {<portfolio id>:
 * {w, c, in}}}} (src/app/watchlist/worth.ts says what each is, and works it out). By the portfolio's id, never its
 * name. It is kept in the database only. The daily recording calls it with the prices it has just read.
 */
const KEY = 'worth';

/** @returns {{recorded: number, withoutPrice: number}} how many portfolios have a line today, and how many had a stock without a price */
async function recordWorth({storage, app, book, day, readings}) {
  const lines = {};
  let withoutPrice = 0;
  for (const portfolio of book?.portfolios ?? []) {
    const line = app.worthOn(portfolio, symbol => readings[symbol]?.p);
    if (line === 'no-price') {
      withoutPrice++;
    } else if (line) {
      // null takes a figure of an earlier reading of the day out again: cash that is no longer recorded.
      lines[portfolio.id] = {c: null, in: null, ...line};
    }
  }
  const recorded = Object.keys(lines).length;
  if (recorded > 0) {
    const result = await storage.merge(KEY, {v: 1, days: {[day]: lines}});
    if (!result.saved) {
      throw new Error("the portfolios' worth could not be read, so nothing was added to it");
    }
  }
  return {recorded, withoutPrice};
}

module.exports = {recordWorth};
