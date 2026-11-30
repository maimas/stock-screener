/**
 * The AI's buy move, on the page's side (tools/claude/buy-move.js is the question and its checks). The page asks with
 * every portfolio counted by its id, never its name (what it is worth, its cash to use, its loss budget for this
 * purchase, its limit for one stock, whole shares only, what it holds), every stock marked DIP BUY with every figure of
 * its details, and the engine's own move. The AI answers with the idea and an amount per portfolio per stock, each with
 * its reason, or "buy nothing". Its amounts are re-checked by the engine (checkMove) and shown flagged, never fixed.
 * No Angular.
 */
import type {Stock} from '../../api/microsoft-money.service';
import {money} from '../buy-plan/buy-plan';
import {factsFor, FactsContext, localDay, shortDay, viewFailureText} from '../claude-view';
import {budgetOf} from './move';
import type {Move, MoveAmount, MoveInput} from './move';

/** What asking for the AI's move came to: started, another run is going, no Claude Code here, or refused. */
export type AiStep = 'asking' | 'busy' | 'not-installed' | 'failed';

/** The AI's move as the server keeps it (`buy-move-answers`) and answers it. */
export type AiMove = {
  asked: string
  /** The fingerprint of the engine's move it was asked about (moveFingerprintOf). */
  move: string
  decision: 'BUY' | 'NOTHING'
  /** What to do this week and why, in a few sentences. */
  idea: string
  buys: { portfolio: string, symbol: string, amount: number, why: string }[]
  /** Risks to the purchase the figures miss. */
  watch: string[]
  sources: { title: string, url: string }[]
};

/** As many of each as the server takes (tools/claude/buy-move.js). */
const MOST = {accounts: 6, stocks: 25, holdings: 30, lines: 16};

/** The same order as the server's: plain character codes, not the locale's. */
function byCharacter(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * Which move an answer is of, as the server names it: each portfolio's cash to use in whole hundreds ("p1=60" for
 * $6,000), by id, then each of the engine's picks as "id:SYMBOL" by id then symbol, joined by "|"; "none" for no pick.
 */
export function moveFingerprintOf(accounts: { id: string, cashToUse: number }[], lines: { account: string, symbol: string }[]): string {
  const cash = [...accounts].sort((a, b) => byCharacter(a.id, b.id)).map(a => `${a.id}=${Math.floor(Math.round(a.cashToUse) / 100)}`).join(',');
  const picks = [...lines].sort((a, b) => byCharacter(a.account, b.account) || byCharacter(a.symbol, b.symbol))
    .map(l => `${l.account}:${l.symbol}`).join('|');
  return `${cash}|${picks || 'none'}`;
}

/** A score part as the question takes it: a whole number from 0 to 100. */
function part(x: number): number {
  return Math.max(0, Math.min(100, Math.round(x)));
}

export type AiRequestSources = {
  /** The id of the portfolio shown: where the answer is kept. */
  shown: string
  stocks: ReadonlyMap<string, Stock>
  names: Record<string, string>
  now: Date
  context?: FactsContext
};

/**
 * What the page asks the AI about this week's buy, and the fingerprint of the move asked about; nothing while no
 * portfolio has cash to use or no stock is marked DIP BUY.
 */
export function aiMoveRequestOf(engine: Move, input: MoveInput, s: AiRequestSources): { body: Record<string, unknown>, fingerprint: string } | undefined {
  const accounts = input.accounts.filter(a => a.value > 0).slice(0, MOST.accounts);
  if (!accounts.some(a => a.cashToUse >= 1) || !input.candidates.length) {
    return undefined;
  }
  const nameOf = (symbol: string) => s.names[symbol] || s.stocks.get(symbol)?.quote?.displayName || symbol;
  const sentAccounts = accounts.map(a => {
    const value = Math.round(a.value);
    return {
      id: a.id, value,
      cashToUse: Math.min(value, Math.max(0, Math.round(a.cashToUse))),
      // What is left of it this week: the buys of this week take their bad case from it.
      lossBudget: Math.min(value, Math.round(budgetOf(a))),
      ...(a.limitPercent > 0 && a.limitPercent <= 100 ? {limitPercent: a.limitPercent} : {}),
      ...(a.wholeShares ? {wholeShares: true} : {}),
      holdings: Object.entries(a.held).filter(([, dollars]) => dollars > 0).sort((x, y) => y[1] - x[1]).slice(0, MOST.holdings)
        .map(([symbol, dollars]) => ({symbol, name: nameOf(symbol), share: Math.round(Math.min(100, dollars / a.value * 100) * 10) / 10})),
    };
  });
  const sent = new Set(sentAccounts.map(a => a.id));
  const lines = engine.accounts.filter(a => sent.has(a.id))
    .flatMap(a => a.lines.map(l => ({account: a.id, symbol: l.symbol, amount: Math.round(l.amount)}))).slice(0, MOST.lines);

  const picks = new Map(engine.plan.picks.map(p => [p.symbol, p]));
  const leftOut = new Map(engine.plan.leftOut.map(l => [l.symbol, l]));
  const unplaced = new Set(engine.unplaced.map(u => u.symbol));
  const underAShare = new Set(engine.accounts.flatMap(a => a.notBought.map(n => n.symbol)));
  const bought = new Set(lines.map(l => l.symbol));
  // The stocks bought first, then the other picks, then the ones left out: the server takes 25.
  const order = (symbol: string) => bought.has(symbol) ? 0 : picks.has(symbol) ? 1 : 2;
  const candidates = [...input.candidates].sort((a, b) => order(a.symbol) - order(b.symbol)).slice(0, MOST.stocks);
  const stocks = candidates.map(c => {
    const pick = picks.get(c.symbol), out = leftOut.get(c.symbol);
    const score = pick?.score ?? out?.score;
    const stock = s.stocks.get(c.symbol);
    const price = input.prices[c.symbol];
    const reason = out?.reason ?? (bought.has(c.symbol) ? undefined : unplaced.has(c.symbol) ? 'limit' : underAShare.has(c.symbol) ? 'share' : undefined);
    const riskShare = engine.mix.riskShares[c.symbol];
    return {
      symbol: c.symbol, name: nameOf(c.symbol),
      ...(price > 0 ? {price} : {}),
      cases: {bad: c.cases.bad, good: c.cases.good},
      ...(c.volatility !== undefined ? {swings: c.volatility} : {}),
      ...(c.tied ? {group: c.tied} : {}),
      ...(score ? {score: {total: part(score.total), fit: part(score.fit), tested: part(score.tested), context: part(score.context)}} : {}),
      ...(riskShare !== undefined && bought.has(c.symbol) ? {riskShare: Math.max(0, Math.min(1, riskShare))} : {}),
      ...(c.watch ? {watch: {word: c.watch.word, ...(c.watch.place && c.watch.place > 0 ? {place: c.watch.place} : {})}} : {}),
      ...(input.putBack?.includes(c.symbol) ? {putBack: true} : {}),
      ...(reason ? {reason} : {}),
      facts: stock ? factsFor(stock, s.now, undefined, s.context ?? {}) : {},
    };
  });
  const mix = engine.mix;
  const body = {
    portfolio: s.shown, accounts: sentAccounts, stocks, lines,
    ...(lines.length ? {mix: {bad: Math.round(mix.bad.value), good: Math.round(mix.good.value), plainBad: Math.round(mix.plainBad.value)}} : {}),
  };
  return {body, fingerprint: moveFingerprintOf(sentAccounts, lines)};
}

/** The AI's amounts, as the engine re-checks them; none when it would buy nothing. */
export function aiAmountsOf(ai: AiMove): MoveAmount[] {
  return ai.decision === 'NOTHING' ? [] : ai.buys.map(b => ({account: b.portfolio, symbol: b.symbol, amount: b.amount}));
}

/** The AI's reason for each of its amounts, by "id:SYMBOL". */
export function aiWhysOf(ai: AiMove): Record<string, string> {
  return Object.fromEntries(ai.buys.map(b => [`${b.portfolio}:${b.symbol}`, b.why]));
}

/** The AI's line at the top of the box: its idea, or where its answer stands; and whether "Ask the AI" is offered. */
export type AiLine = { text: string, tip: string, asked?: string, sources: { title: string, url: string }[], canAsk: boolean };

export const AI_TIP = 'The AI weighs every figure of each stock marked DIP BUY, what each portfolio holds and the engine\'s split, ' +
  'searches the news, and decides the buy. Not tested: a record kept week by week shows how its moves do. The engine re-checks ' +
  'each amount against the portfolio\'s cash, its "Most I can lose on one stock", its loss budget and one share, and ' +
  'says what breaks a rule, never changing it. The AI is told each portfolio by a number, never its name.';

const WAITING: Record<AiStep | 'none', [string, boolean]> = {
  'none': ['The AI has not decided this week\'s buy yet.', true],
  'asking': ['The AI is deciding this week\'s buy: it can take seven minutes.', false],
  'busy': ['The AI is answering another question: it takes one question at a time. Ask again in a minute.', true],
  'not-installed': ['No AI move: Claude Code is not set up on this computer.', false],
  'failed': ['The AI did not answer. Ask again.', true],
};

export function aiLineOf(ai: AiMove | undefined, step: AiStep | undefined, reason?: string): AiLine {
  if (ai && step !== 'asking') {
    const risks = ai.watch.length ? ` What could go wrong: ${ai.watch.join(' ')}` : '';
    return {text: `${ai.idea}${risks}`, tip: AI_TIP, sources: ai.sources, canAsk: false, asked: `Asked ${shortDay(askedDay(ai.asked))}`};
  }
  const [waiting, canAsk] = WAITING[step ?? 'none'];
  const text = step === 'failed' && reason ? viewFailureText(reason) : waiting;
  return {text, tip: AI_TIP, sources: [], canAsk};
}

/**
 * The day an answer was asked, on this computer's calendar: the first ten characters of its time are the day in
 * London, which is tomorrow's for an evening here (the head said "Asked Nov 30" beside a table that said Nov 29).
 */
function askedDay(asked: string): string {
  const when = new Date(asked);
  return isNaN(when.getTime()) ? asked.slice(0, 10) : localDay(when);
}

/** The move not in use, in one line beside the one in use: "The engine's split: buy $5,100 in A and B · keep $2,400 as cash". */
export function otherMoveText(move: Move, whose: string): string {
  const buying = move.accounts.filter(a => a.lines.length > 0);
  if (move.nothing || !buying.length) {
    return `${whose}: buy nothing this week`;
  }
  const names = buying.map(a => a.name);
  const listed = names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
  return `${whose}: buy ${money(move.invested)} in ${listed} · keep ${money(move.kept)} as cash`;
}
