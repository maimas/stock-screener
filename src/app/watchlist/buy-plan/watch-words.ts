/**
 * What the Watchlist's AI said of the Buy plan's candidates, as the plan reads it (buy-plan.ts `WatchWord`): its word,
 * its few words of why as the Watchlist's column shows them, the day, and its place in its order among the stocks of
 * the group it compared. Only views of the past week count, as the Watchlist shows them without "from <day>"; the
 * place is the one of the group the stock is in today (claude-view.ts `pickIn`). No Angular: the recorder's shadow
 * books read it too.
 *
 * The owner, 2026-11-29: "this info in the AI column should be factored in the portfolio picks - the intent for the
 * portfolio is to show the watchlist best picks and then reason on the selections". It goes one way only: what the
 * Watchlist's AI said reaches the plan; that AI is still never told what is owned.
 */
import {pickIn, shortSaid, ViewsState} from '../claude-view';
import type {TiedGroups} from '../tied-groups';
import type {WatchWord} from './buy-plan';

/** A view counts for the plan while it is at most this many days old (the Watchlist's STALE_AFTER_DAYS). */
export const WATCH_DAYS = 7;

export function watchWordsOf(state: ViewsState, today: string, tied: TiedGroups, symbols: readonly string[]): Record<string, WatchWord> {
  const out: Record<string, WatchWord> = {};
  for (const symbol of symbols) {
    const view = state.views[symbol];
    if (!view || daysBetween(view.day, today) > WATCH_DAYS) {
      continue;
    }
    const pick = pickIn(symbol, state, today, tied);
    out[symbol] = {
      word: view.view, short: shortSaid(view), day: view.day,
      ...(pick && pick.letterNow ? {place: pick.place, of: pick.letterNow} : {}),
    };
  }
  return out;
}

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86_400_000);
}
