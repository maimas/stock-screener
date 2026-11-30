/**
 * The one "Ask the AI" of the Portfolio view (the owner, 2026-11-29: "AI native, AI driven"). The view has two AIs,
 * each told something else: the buy's (what to buy, across the portfolios counted) and the portfolio's (a word on each
 * stock held). One button asks whichever can be asked; its label and tip say which, and what a click costs. No Angular.
 */

/** Whether one of the two can be asked now. `why`: the reason it cannot, in a few words; '' while it can. */
export type AskState = { can: boolean, busy: boolean, why: string };

export type OneAsk = {
  can: boolean
  busy: boolean
  label: string
  tip: string
  /** Which of the two a click asks. */
  move: boolean
  stands: boolean
};

export const ASK_BOTH = 'Ask the AI';
export const ASK_HOLDINGS = 'Ask the AI about your holdings';
export const NOT_ASKABLE: AskState = {can: false, busy: false, why: ''};

const MOVE_COST = 'what to buy this week across the portfolios counted (up to about $3 and several minutes)';
const STANDS_COST = 'a word on each stock you hold (about 20 cents, under a minute)';
const UNTESTED = 'Not tested. It runs through Claude Code on this computer; the engine re-checks every amount it gives.';

/** Said first at the button while the page asks by itself (the owner, 2026-11-29: "AI needs to trigger automatically"). */
export const ASKS_ITSELF = 'The page asks the AI by itself when what it was asked about has changed: a new day, another stock held, ' +
  'another buy (at most 3 times a day for each).';

export function oneAsk(move: AskState, stands: AskState, itself = false): OneAsk {
  const busy = move.busy || stands.busy;
  const askMove = move.can && !busy, askStands = stands.can && !busy;
  const can = move.can || stands.can;
  const asks = [move.can ? MOVE_COST : '', stands.can ? STANDS_COST : ''].filter(it => !!it);
  const not = [!move.can && move.why ? `The buy: ${move.why}.` : '', !stands.can && stands.why ? `Your holdings: ${stands.why}.` : ''].filter(it => !!it);
  const lead = itself ? [ASKS_ITSELF] : [];
  const tip = can
    ? [...lead, `A click asks${itself ? ' now' : ''}: ${asks.join(', and ')}.`, ...not, UNTESTED].join(' ')
    : [...lead, not.length ? `Nothing to ask now. ${not.join(' ')}` : 'Nothing to ask now.', UNTESTED].join(' ');
  return {can, busy, label: !move.can && stands.can ? ASK_HOLDINGS : ASK_BOTH, tip, move: askMove, stands: askStands};
}
