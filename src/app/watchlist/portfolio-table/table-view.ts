/**
 * The one table of the Portfolio view (the owner, 2026-11-29: "more of a table format with AI sugestions and
 * considerations of the protfolio plus watchlist info - the portfolio needs to clearly show positions plus sugestion
 * and new additions if any"): what the portfolio holds, a stock a row, then what this week's buy adds to it, then the
 * stocks marked DIP BUY it leaves out. Each row says the position, its risk, what the Watchlist says of the stock,
 * what the tested plan says to do and what the portfolio's AI suggests beside it.
 *
 * Nothing is worked out here that the page does not already work out: a holding's figures are `portfolioView`'s, its
 * step the plan's (`holdingPlans`), what to sell `toSell`'s, a purchase's amounts the buy move's (the engine's split,
 * the AI's, the owner's), the Watchlist AI's word the Watchlist's own cell (`cellOf`). This module lays them side by
 * side, so that a figure said twice on the view is the same figure. No Angular.
 */
import type {Stock} from '../../api/microsoft-money.service';
import type {Tag} from '../buy-plan/mix-model';
import type {LineRow, MoveView} from '../buy-move/move-view';
import {boughtSentence} from '../buy-move/move-view';
import type {MoveNote} from '../buy-move/plan-meets-move';
import type {Waiting} from '../broker/broker.service';
import {cellOf, pickIn, ViewsState} from '../claude-view';
import {money, signedPercent, signedWholeMoney} from '../format';
import {asks, HoldingPlan} from '../plan';
import {HeldAi, heldSuggestion, heldToday, planSent, Reading} from '../portfolio-ai';
import type {PortfolioView, PositionRow} from '../portfolio-view';
import {cashText, GROUP_SAID, topGroup} from '../portfolio-head/head-view';
import {sizingFor, toSell} from '../recommendations';
import {daysUntilEarnings, signalFor} from '../signal';
import {LIMIT_LABEL} from '../sizing';
import {dipBuySince, SnapshotLog} from '../snapshot-log';
import {factsOf, StockFacts} from '../stock-facts';
import {groupBySymbol, groupTip, TiedGroups} from '../tied-groups';

/** The columns a row can be ordered by. */
export type TableColumn = 'symbol' | 'group' | 'value' | 'percent' | 'gain' | 'result' | 'market' | 'versus' | 'bad' | 'good' | 'mark' | 'watch'
  | 'holders' | 'plan' | 'ai';
/** The columns a first click orders from the top (A first, the plan's order, "buy some" first). */
export const FROM_THE_TOP: ReadonlySet<TableColumn> = new Set<TableColumn>(['symbol', 'group', 'plan', 'watch', 'ai']);

/** What "Point out" can keep in sight: the rows it is about stay, the others fade. */
export type FilterKey = 'decide' | 'differs' | 'over' | 'behind' | 'soon' | 'big';
export const FILTERS: readonly { key: FilterKey, label: string, tip: string, ai?: true }[] = [
  {key: 'decide', label: 'To decide', tip: 'The rows the plan asks something of: to sell some, your call, to buy.'},
  {key: 'differs', label: 'AI differs from the plan', tip: 'The rows where the portfolio\'s AI would do something else than the plan says. Not tested.', ai: true},
  {key: 'over', label: 'Over your limit', tip: `A stock whose tested bad half-year would cost more than "${LIMIT_LABEL}" by more than a tenth: the plan lets up to a tenth over pass.`},
  {key: 'behind', label: 'Behind the market', tip: 'A result under the market\'s over the same time.'},
  {key: 'soon', label: 'Results within 3 weeks', tip: 'The price often jumps on the day of the results, either way.'},
  {key: 'big', label: 'In your biggest group', tip: 'The stocks you hold of the group with the largest share of this portfolio\'s money: the one the strip names under "Biggest group".'},
];
/** Results this close are an event risk: the same three weeks the head's chip and "This week's buy" use. */
export const SOON_DAYS = 21;

export type Tone = '' | 'gain' | 'loss';

/** What the plan says to do with a row's stock. */
export type PlanSaid = {
  /** "SELL SOME", "KEEP", "BUY", "NOT THIS WEEK"... */
  verb: string
  /** The class the verb is drawn with: the plan's kind of step, or "buy", "later". */
  kind: string
  /** The plan asks for something on this stock: its verb is filled. */
  asks: boolean
  /** The dollars that go with the verb: what to sell. (What to buy is the row's `amount`, a field.) */
  amount?: string
  /** "keep $9,700", "add 8.4% ($840)", "your level: up 18%", "this week $500". */
  notes: { text: string, kind: 'plain' | 'buy' | 'level' | 'move' }[]
  tip: string
};

/** What the portfolio's AI suggests on a row; not tested. */
export type AiSaid = {
  /** "wait until Dec 20", "fine", "buy more: $2,800", "agrees", "not this one". */
  text: string
  /** Its few words of why, for a stock held. */
  short: string
  /** `differs`: it would do something else than the plan says. */
  tone: 'agrees' | 'differs' | 'plain'
  /**
   * The colour of its pill, from what the word means (the owner, 2026-11-30: "pills or colors to know what to do"):
   * `go` keep, fine or buy; `wait` watch or wait; `stop` rethink or sell; `none` nothing to do here.
   */
  cls: AiClass
  /** At the pointer: who says it and that it is not tested, then `why`. */
  tip: string
  /** Its reason alone, for the row's details, where who says it stands over it. */
  why: string
  /** Its amount for a stock to add, where it is not the one in use: "use it" types it in. */
  use?: { account: string, symbol: string, amount: number }
  /** Its amount is the one in use. */
  inUse?: boolean
  /** Asked when the portfolio held other stocks. */
  old?: boolean
};

export type AiClass = 'go' | 'wait' | 'stop' | 'none';

/** The colour of the AI's word on a stock held: what it said of the plan's step first, else its word. */
function heldClass(said: HeldAi): AiClass {
  switch (said.act) {
    case 'SELL NOW':
    case 'SELL':
      return 'stop';
    case 'WAIT':
      return 'wait';
    case 'KEEP':
      return 'go';
    default:
      return said.word === 'RETHINK' ? 'stop' : said.word === 'WATCH' ? 'wait' : 'go';
  }
}

export type WatchSaid = { word: string, cls: 'buy' | 'wait' | 'avoid' | 'none', place: string, from: string, stale: boolean, tip: string, why: string };
export type MarkSaid = { verdict: string, cls: 'dip' | 'watch' | 'pass' | 'none', dropped: string, tip: string };

export type TableRow = {
  /** `${part}:${account}:${symbol}`; a row of "Waiting at Alpaca" is an order's, so its id stands where the symbol does. */
  key: string
  part: 'held' | 'add' | 'later' | 'ordered'
  /** The id of the portfolio the row is about. */
  account: string
  symbol: string
  name: string
  /** Marked DIP BUY today. */
  fresh: boolean
  group?: { letter: string, index: number }
  groupTip: string
  value: string
  valueTip: string
  percent: string
  /** What a stock held has gained in dollars; a dash for a stock not held. */
  gain: string
  gainTone: Tone
  /** What was paid, what it is worth, and what the same money in the market would have gained. */
  gainTip: string
  result: string
  resultTone: Tone
  resultTip: string
  market: string
  versus: string
  versusTone: Tone
  /** The two figures one is made of, in a sentence; or why there is none. */
  versusTip: string
  bad: string
  badTip: string
  /** Over "Most I can lose on one stock". */
  over: boolean
  good: string
  goodTip: string
  mark?: MarkSaid
  watch?: WatchSaid
  holders?: { percent: number, text: string, tip: string }
  plan: PlanSaid
  /** The dollars in use for a stock to add. */
  amount?: number
  /** The row is in the portfolio a broker keeps: nothing in it is recorded by hand. */
  kept?: boolean
  /**
   * What the row asks for at the broker: a buy of the amount in use for a stock to add, a sale of what the plan frees
   * for a stock it says to sell down (with the shares held, which a sale can never pass). No other row has one.
   */
  order?: { side: 'buy' | 'sell', dollars: number, held?: number }
  /** The newest order for the row's stock that is still waiting at the broker: shown in the button's place. */
  waiting?: Waiting
  ai?: AiSaid
  /** A stock left out that can be put back among the picks. */
  putBack?: boolean
  is: Record<FilterKey, boolean>
  n: Partial<Record<TableColumn, number | string>>
};

export type TotalRow = {
  label: string
  value: string
  /** What the sum under "Value" is, where it is not the column's rounded figures added. */
  valueTip?: string
  percent: string
  gain: string
  gainTone: Tone
  gainTip: string
  result: string
  resultTone: Tone
  market: string
  versus: string
  versusTone: Tone
  /** Where the three before it are about fewer stocks than the row counts, or cannot be said. */
  compareTip: string
  bad: string
  good: string
  /** What the two sums are, after them. */
  says: string
  saysTip: string
  /** The purchase is over its loss budget. */
  over: boolean
  tag?: Tag
};

export type TableSection = {
  key: string
  part: 'held' | 'add' | 'later' | 'ordered'
  account: string
  title: string
  /** After the title, quieter: how many, how much. */
  facts: string
  tag?: Tag
  tip: string
  rows: TableRow[]
  total?: TotalRow
  /** The cash of the portfolio, after its holdings: today, its share, and what it is after the steps. */
  cash?: { value: string, percent: string, after: string, short?: string }
  /** Under the section's rows, a sentence each. */
  notes: string[]
};

export type FilterChip = { key: FilterKey, label: string, tip: string, count: number };

export type TableView = {
  sections: TableSection[]
  filters: FilterChip[]
  /** The portfolio's AI has said something of a row. */
  hasAi: boolean
  /** A row has a result to compare with the market's. */
  hasMarket: boolean
  /** A stock of the table is in a group. */
  hasGroups: boolean
};

/** A stock the buy leaves out, as the buy says it. */
export type LeftSource = { symbol: string, why: string, putBack: boolean };

/** The AI's buy, as the table reads it: its dollars and reasons by "id:SYMBOL". */
export type AiBuys = { amounts: Record<string, number>, whys: Record<string, string>, nothing: boolean, idea: string };

export type TableSources = {
  /** The portfolio shown. */
  shown: { id: string, name: string }
  /** What it holds, as "What you own" had it; none while the page has none. */
  own?: PortfolioView
  cash: number
  /** The cash after the steps, as the head of the view draws it. */
  cashAfter?: number
  plans: ReadonlyMap<string, HoldingPlan>
  stocks: ReadonlyMap<string, Stock>
  names: Record<string, string>
  tied: TiedGroups
  /** What the Watchlist's AI said of each stock, as its own column keeps it. */
  views: ViewsState
  /** What the portfolio's AI said of the stocks held; `readingOld`: what it was not told of, when asked of other holdings. */
  reading?: Reading
  readingOld?: string
  /** This week's buy as the box would print it (the amounts in use), the engine's own amounts and the AI's. */
  moveView?: MoveView
  /** What each portfolio counted is worth, by its id. */
  worths: Record<string, number>
  /** The dollars each portfolio counted holds of a stock, by the portfolio's id then the symbol. */
  heldBy?: Record<string, Record<string, number>>
  engine: Record<string, number>
  ai?: AiBuys
  left: LeftSource[]
  /** Where the buy and the plan say different things of a stock held. */
  notes: Record<string, MoveNote>
  /** The stocks that got their mark today. */
  fresh: ReadonlySet<string>
  log?: SnapshotLog
  today: string
  /** The S&P 500 now, for the market since a stock was marked. */
  indexNow?: number
  /** The portfolio a broker keeps (the practice account at Alpaca), by its id, with the orders still waiting there. */
  broker?: { account: string, waiting: Waiting[] }
};

export const DASH = '—';
const NOT_MEASURED = 'Only stocks marked DIP BUY were measured in the tests; this one is not marked now.';
/** The plan's verbs in the order the plan itself lists its steps: what asks for something first. */
const PLAN_ORDER = ['NO PRICE', 'SELL SOME', 'YOUR CALL', 'BUY', 'ORDERED', 'KEEP', 'NO OPINION', 'NOT THIS WEEK'];
const WATCH_ORDER = ['BUY SOME', 'WAIT', 'AVOID'];
/**
 * Two amounts closer than this are the same suggestion: a fiftieth of the larger, or $25 where that is still under a
 * tenth of it. ($25 flat called $40 and $60 the same: the AI "agreed" with an amount half as large again as its own.)
 */
const sameAmount = (a: number, b: number): boolean => {
  const larger = Math.max(a, b);
  return Math.abs(a - b) <= Math.max(larger * 0.02, Math.min(25, larger * 0.1));
};
/** A dollar amount as its cell shows it: its size rounded, so −2.5 is −3 as "−$3" says (Math.round alone gives −2). */
const wholeDollars = (value: number): number => Math.sign(value) * Math.round(Math.abs(value));

const tone = (value: number | undefined): Tone => value === undefined || Math.abs(value) < 0.05 ? '' : value > 0 ? 'gain' : 'loss';
/**
 * A holding's gain as its cell shows it: in whole dollars; one under half a dollar in cents, so that a small loss is
 * not "$0" without a colour beside a red "−1.0%".
 */
const gainSaid = (gain: number | undefined): { text: string, tone: Tone } =>
  gain !== undefined && Math.abs(gain) < 0.5 && Math.abs(gain) >= 0.005
    ? {text: `${gain > 0 ? '+' : '−'}$${Math.abs(gain).toFixed(2)}`, tone: gain > 0 ? 'gain' : 'loss'}
    : {text: signedWholeMoney(gain), tone: dollarTone(gain)};
/** Dollars shown whole: under half a dollar is no gain and no loss. */
const dollarTone = (value: number | undefined): Tone => value === undefined || Math.abs(value) < 0.5 ? '' : value > 0 ? 'gain' : 'loss';
/** "$3,500 ahead of it", "$200 behind it", "level with it": the stocks' dollars against the market's, whole. */
const standsText = (gain: number, marketGain: number): string => {
  const ahead = wholeDollars(gain) - wholeDollars(marketGain);
  return ahead === 0 ? 'Level with it.' : `${money(Math.abs(ahead))} ${ahead > 0 ? 'ahead of' : 'behind'} it.`;
};
/**
 * A result less the market's, from the two as their cells show them: −1.4% against −4.2% is +2.8, also where the
 * unrounded figures give +2.9. The owner (2026-12-02) could not make the one out of the other.
 */
const shownApart = (result: number | undefined, market: number | undefined): number | undefined =>
  result === undefined || market === undefined ? undefined : Number(result.toFixed(1)) - Number(market.toFixed(1));
/** "−1.4% since you bought it, against the market's −4.2% over the same time: 2.8 points ahead of it." */
const apartText = (result: number, market: number, since: string): string => {
  const apart = shownApart(result, market)!;
  const points = Math.abs(apart).toFixed(1);
  return `${signedPercent(result)} ${since}, against the market's ${signedPercent(market)} over the same time: ` +
    (Number(points) === 0 ? 'level with it.' : `${points} points ${apart > 0 ? 'ahead of' : 'behind'} it.`);
};
const percentOf = (value: number | undefined): string => value === undefined ? DASH : `${value.toFixed(1)}%`;
/**
 * A bad case against "Most I can lose on one stock", in words. The plan asks for a sale only from a tenth over the
 * limit (sizing.ts, LIMIT_SLACK); the sentence called everything under that "within your limit", also a loss of
 * $4,160 against a limit of $4,000.
 */
const limitSaid = (loss: number, over: boolean, budget: number | undefined): string => {
  if (over) {
    return `over your limit of ${money(budget)}`;
  }
  const above = budget === undefined ? 0 : Math.round(loss) - Math.round(budget);
  return above > 0 ? `${money(above)} over your limit of ${money(budget)}: the plan asks for a sale only from a tenth over it`
    : `within your limit of ${money(budget)}`;
};
const sentence = (text: string): string => /[.!?…]$/.test(text.trim()) ? text.trim() : `${text.trim()}.`;
/** Who says a thing and that it is not tested, at the pointer; in a row's details that stands over the reason. */
const HELD_AI = 'Portfolio AI, told what this portfolio holds; not tested. ';
const BUY_AI = 'Portfolio AI, told what every portfolio counted holds; not tested. ';
const WATCH_AI = 'Watchlist AI, asked about this stock alone (never about what you own); not tested. ';
const voiced = (lead: string, why: string): { tip: string, why: string } => ({tip: lead + why, why});

export function tableOf(s: TableSources): TableView {
  const groups = groupBySymbol(s.tied);
  const own = s.own;
  const worth = own?.portfolioValue;
  const limitKnown = (own?.summary.unpriced.length ?? 0) === 0;
  const sizing = own ? sizingFor(own) : undefined;
  const selling = new Map((limitKnown ? toSell(sizing) : []).map(it => [it.symbol, it] as const));
  const priced = (own?.rows ?? []).flatMap(row => row.view.value !== undefined && row.view.value > 0 ? [{symbol: row.symbol, value: row.view.value}] : []);
  const top = worth ? topGroup(priced, worth, groups) : undefined;
  // The group the strip names under "Biggest group", at any share: the chip counted none while the strip named one
  // at 35% (it waited for the 40% from which the strip's own chip speaks).
  const bigGroup = top;

  const watchOf = (symbol: string): WatchSaid | undefined => {
    const cell = cellOf(s.views.views[symbol], s.today, false, s.views.failed[symbol], pickIn(symbol, s.views, s.today, s.tied));
    if (!cell.word) {
      return undefined;
    }
    const cls = cell.word === 'BUY SOME' ? 'buy' : cell.word === 'WAIT' ? 'wait' : cell.word === 'AVOID' ? 'avoid' : 'none';
    return {
      word: cell.word.toUpperCase(), cls, place: cell.place ? `${cell.place.at} ${cell.place.of}` : '', from: cell.from, stale: cell.stale,
      ...voiced(WATCH_AI, `${cell.short ? `${sentence(cell.short)} ` : ''}${cell.tip}`),
    };
  };

  // A stock's facts (how far it dropped, how many of its holders are in profit) are worked out once a stock: the
  // second of them reads a year of prices, and a row asks for them three times.
  const factsKept = new Map<Stock, StockFacts | undefined>();
  const factsFor = (stock: Stock | undefined): StockFacts | undefined => {
    if (!stock) {
      return undefined;
    }
    if (!factsKept.has(stock)) {
      factsKept.set(stock, factsOf(stock));
    }
    return factsKept.get(stock);
  };

  const markOf = (stock: Stock | undefined, verdict?: string): MarkSaid | undefined => {
    const signal = stock ? signalFor(stock) : null;
    const said = verdict ?? signal?.verdict;
    const facts = factsFor(stock);
    if (!said && !facts?.dropped) {
      return undefined;
    }
    return {
      verdict: said ?? 'NO MARK', cls: said === 'DIP BUY' ? 'dip' : said === 'WATCH' ? 'watch' : said === 'PASS' ? 'pass' : 'none',
      dropped: facts?.dropped ?? '', tip: [signal?.headline, facts?.droppedTip].filter(Boolean).join(' '),
    };
  };

  const holdersOf = (stock: Stock | undefined): TableRow['holders'] => {
    const facts = factsFor(stock);
    const percent = facts?.holders ? Number(facts.holders.replace('%', '')) : NaN;
    return Number.isFinite(percent) ? {percent, text: facts!.holders, tip: facts!.holdersTip} : undefined;
  };

  const groupOf = (symbol: string) => {
    const g = groups.get(symbol);
    return g ? {letter: g.letter, index: g.index} : undefined;
  };

  const nameOf = (symbol: string): string => {
    const name = s.names[symbol] || s.stocks.get(symbol)?.quote?.displayName || '';
    return name && name !== symbol ? name : '';
  };

  /** Where a stock's word of the Watchlist AI stands in its order; no key for a stock without one (its cell is a dash). */
  const watchKey = (watch: WatchSaid | undefined): { watch?: number } => {
    const at = watch ? WATCH_ORDER.indexOf(watch.word) : -1;
    return !watch ? {} : {watch: at < 0 ? 9 : at};
  };

  // ---- what the portfolio holds ----

  const heldRow = (row: PositionRow): TableRow => {
    const stock = s.stocks.get(row.symbol);
    const plan = s.plans.get(row.symbol);
    const sell = selling.get(row.symbol);
    const v = row.view;
    const over = !!row.risk?.overBudget && limitKnown;
    const resultsIn = stock ? daysUntilEarnings(stock) : undefined;
    const soon = resultsIn !== undefined && resultsIn >= 0 && resultsIn <= SOON_DAYS;
    const group = groupOf(row.symbol);
    const versus = v.gainPercent !== undefined && v.indexPercent !== undefined ? v.gainPercent - v.indexPercent : undefined;
    const note = s.notes[row.symbol];
    const position = v.position;
    const mark = markOf(stock, row.verdict), watch = watchOf(row.symbol), holders = holdersOf(stock);
    const belowHigh = stock ? signalFor(stock)?.belowHigh : undefined;

    const notes: PlanSaid['notes'] = [];
    // Beside the verb, one thing about buying more of it: what this week's buy does with it ("this week $500", "not
    // this week") where the buy speaks of it, else what the plan's size alone would add. Both stood side by side
    // ("add 3.5% ($1,951) · not this week") and read as two answers; the other is at the pointer.
    if (plan?.kind === 'trim' && sell) {
      notes.push({text: `keep ${money(sell.keep)}`, kind: 'plain'});
    }
    // At a broker a sale is whole shares: where what the plan frees is less than one share there is nothing to order.
    // The row said SELL SOME with "Order…", which opened a panel that could only say so.
    const underAShare = s.broker?.account === s.shown.id && plan?.kind === 'trim' && !!sell && sell.free > 0
      && v.price !== undefined && sell.free + 0.5 < v.price;
    if (underAShare) {
      notes.push({text: 'under one share: nothing to order', kind: 'plain'});
    }
    if (plan?.level) {
      notes.push({text: plan.level.label, kind: 'level'});
    }
    if (note) {
      notes.push({text: note.text, kind: 'move'});
    } else if (plan?.add && plan.kind !== 'trim') {
      notes.push({text: plan.add.label, kind: 'buy'});
    }
    const planSaid: PlanSaid = plan ? {
      verb: plan.verb, kind: plan.kind, asks: asks(plan),
      ...(plan.kind === 'trim' && sell ? {amount: money(sell.free)} : {}),
      notes,
      tip: `${plan.verb}: ${plan.text}` + (plan.kind === 'trim' && sell ? `\nSelling ${money(sell.free)} of it leaves ${money(sell.keep)}: the most that fits your limit.` : '') +
        (plan.level ? `\n${plan.level.verb}: ${plan.level.text}` : '') + (plan.add ? `\n${plan.add.verb}: ${plan.add.text}` : '') + (note ? `\n${note.tip}` : ''),
    } : {verb: DASH, kind: 'none', asks: false, notes: [], tip: 'The plan is worked out once every price has loaded.'};

    const answered = s.reading?.held?.[row.symbol];
    const said = answered ? heldToday(answered, planSent(plan), s.today) : undefined;
    let ai: AiSaid | undefined;
    if (said) {
      const suggestion = heldSuggestion(said);
      const differs = suggestion.differs || (said.word === 'RETHINK' && plan?.kind === 'hold');
      const agrees = !differs && (said.act === 'SELL NOW' || (said.word === 'FINE' && plan?.kind === 'hold'));
      ai = {
        text: suggestion.text, short: said.short, tone: differs ? 'differs' : agrees ? 'agrees' : 'plain', cls: heldClass(said),
        ...voiced((s.readingOld ? `${s.readingOld}: this word was for those. ` : '') + HELD_AI, `${sentence(said.short)} ${sentence(said.why)}` +
          (said.act === 'WAIT' ? ' The plan\'s step stays as it is: the stock is over your limit for as long as you wait.' : '')),
        ...(s.readingOld ? {old: true} : {}),
      };
    }

    const paid = [
      `${shares(position.shares)} ${position.shares === 1 ? 'share' : 'shares'}`, `paid ${position.price.toFixed(2)} a share`,
      ...(v.price === undefined ? [] : [`${v.price.toFixed(2)} now`]), ...(position.day ? [`bought ${dayText(position.day)}`] : []),
    ].join(' · ');

    return {
      key: `held:${s.shown.id}:${row.symbol}`, part: 'held', account: s.shown.id, symbol: row.symbol, name: nameOf(row.symbol), fresh: false,
      ...atBroker(s.shown.id, row.symbol, plan?.kind === 'trim' && sell && sell.free > 0 && !underAShare ? {side: 'sell', dollars: sell.free, held: position.shares} : undefined),
      ...(group ? {group} : {}), groupTip: groupTip(row.symbol, s.tied),
      value: money(v.value), valueTip: paid,
      percent: percentOf(v.weightPercent),
      gain: gainSaid(v.gain).text, gainTone: gainSaid(v.gain).tone,
      gainTip: v.gain === undefined || v.value === undefined ? 'No price today.' : `Paid ${money(v.cost)}, worth ${money(v.value)} now. ` + (v.indexPercent === undefined
        ? (v.daysHeld === 0 ? 'Bought today: what the market did since is said from tomorrow, against today\'s close.'
          : position.day ? 'What the market did since that day is not known: its prices have not loaded, or do not reach back that far.'
          : 'No purchase date: what the market did since is not known.')
        : `The same money in the market from the same day: ${signedWholeMoney(v.cost * v.indexPercent / 100)}. ${standsText(v.gain, v.cost * v.indexPercent / 100)}`),
      result: signedPercent(v.gainPercent), resultTone: tone(v.gainPercent),
      resultTip: v.gain === undefined ? 'No price today.' : `As a part of the ${money(v.cost)} you paid.`,
      market: signedPercent(v.indexPercent),
      versus: signedPercent(shownApart(v.gainPercent, v.indexPercent)), versusTone: tone(shownApart(v.gainPercent, v.indexPercent)),
      versusTip: v.gainPercent === undefined ? 'No price today.' : v.indexPercent === undefined
        ? (v.daysHeld === 0 ? 'Bought today: what the market did since is said from tomorrow, against today\'s close.'
          : position.day ? 'What the market did since that day is not known: its prices have not loaded, or do not reach back that far.'
          : 'No purchase date: what the market did since is not known.')
        : apartText(v.gainPercent, v.indexPercent, 'since you bought it'),
      bad: row.risk && row.cases ? signedWholeMoney(-row.risk.loss) : DASH,
      badTip: row.risk && row.cases ? `In tests, 1 in 10 stocks like this lost ${row.cases.lossPercent}% or more after 6 months. Here that would be the amount shown` +
        (row.risk.ofPortfolioPercent === undefined ? '' : ` (${row.risk.ofPortfolioPercent.toFixed(1)}% of this portfolio)`) +
        (row.risk.overBudget === undefined || !limitKnown ? '.' : `, which is ${limitSaid(row.risk.loss, row.risk.overBudget, own?.budget)}.`)
        : NOT_MEASURED,
      over,
      good: row.risk && row.cases ? signedWholeMoney(row.risk.gain) : DASH,
      goodTip: row.risk && row.cases ? `In tests, 1 in 10 stocks like this gained ${row.cases.gainPercent}% or more after 6 months. Here that would be the amount shown.` : NOT_MEASURED,
      ...(mark ? {mark} : {}), ...(watch ? {watch} : {}), ...(holders ? {holders} : {}),
      plan: planSaid,
      ...(ai ? {ai} : {}),
      is: {
        decide: planSaid.asks, differs: ai?.tone === 'differs', over, behind: versus !== undefined && versus < -0.05, soon,
        big: !!bigGroup && group?.letter === bigGroup.letter,
      },
      n: {
        symbol: row.symbol, ...(group ? {group: group.index} : {}),
        ...(v.value !== undefined ? {value: v.value} : {}), ...(v.weightPercent !== undefined ? {percent: v.weightPercent} : {}),
        ...(v.gain !== undefined ? {gain: v.gain} : {}),
        ...(v.gainPercent !== undefined ? {result: v.gainPercent} : {}), ...(v.indexPercent !== undefined ? {market: v.indexPercent} : {}),
        ...(versus !== undefined ? {versus} : {}),
        ...(row.risk && row.cases ? {bad: row.risk.loss, good: row.risk.gain} : {}),
        ...(belowHigh !== undefined ? {mark: belowHigh} : {}),
        ...watchKey(watch), ...(holders ? {holders: holders.percent} : {}),
        // A dash has no place in an order: without a key its row comes last whichever way the column is ordered.
        ...(planSaid.verb === DASH ? {} : {plan: orderOf(PLAN_ORDER, planSaid.verb)}),
        ...(ai ? {ai: ai.tone === 'differs' ? 0 : ai.tone === 'plain' ? 1 : 2} : {}),
      },
    };
  };

  // ---- what this week's buy adds, and what it leaves out ----

  /**
   * Since the Watchlist marked a stock DIP BUY: its price's move and the market's, from the daily log, as a sentence
   * at the pointer on the dash under "Gain %". Not a gain: the stock is not held, so the "Gain" columns say nothing of it (they
   * did until 2026-11-30, and the owner read them as gains: "the gain column shows gains where we actualy have not
   * gains").
   */
  const sinceMarked = (symbol: string): string => {
    const price = s.stocks.get(symbol)?.quote?.price;
    const since = s.log ? dipBuySince(s.log, symbol, s.today) : undefined;
    // Only when the log knew the stock before that day: its first day in the log can be the day it was bought.
    const known = !!since && !!s.log && Object.keys(s.log.days).some(day => day < since.day && !!s.log!.days[day].s[symbol]);
    if (!since || !known || typeof price !== 'number' || !(since.price > 0)) {
      return '';
    }
    const indexNow = s.log?.days[s.today]?.spy ?? s.indexNow;
    const days = Math.round((Date.parse(`${s.today}T12:00:00Z`) - Date.parse(`${since.day}T12:00:00Z`)) / 86_400_000);
    const when = dayText(since.day) + (days === 0 ? ', today' : `, ${days} day${days === 1 ? '' : 's'} ago`);
    const market = since.spy && indexNow ? `; the market ${signedPercent((indexNow / since.spy - 1) * 100)} over the same days` : '';
    return `Since the Watchlist marked it DIP BUY on ${when}: ${signedPercent((price / since.price - 1) * 100)}${market}.`;
  };

  /** What a row of the broker's portfolio is at the broker: kept there, what it can order, what of it is waiting. */
  const atBroker = (account: string, symbol: string, order?: TableRow['order']): Pick<TableRow, 'kept' | 'order' | 'waiting'> => {
    if (s.broker?.account !== account) {
      return {};
    }
    const waiting = s.broker.waiting.find(it => it.symbol === symbol);
    return {kept: true, ...(order ? {order} : {}), ...(waiting ? {waiting} : {})};
  };

  const stockCells = (symbol: string, account: string, part: 'add' | 'later' | 'ordered') => {
    const stock = s.stocks.get(symbol);
    const group = groupOf(symbol);
    const since = sinceMarked(symbol);
    const resultsIn = stock ? daysUntilEarnings(stock) : undefined;
    const soon = resultsIn !== undefined && resultsIn >= 0 && resultsIn <= SOON_DAYS;
    const mark = markOf(stock), watch = watchOf(symbol), holders = holdersOf(stock);
    const NOT_HELD = 'Not held here, so no gain of yours.';
    return {
      soon, group, watch, mark, holders,
      cells: {
        key: `${part}:${account}:${symbol}`, part, account, symbol, name: nameOf(symbol), fresh: s.fresh.has(symbol), ...atBroker(account, symbol),
        ...(group ? {group} : {}), groupTip: groupTip(symbol, s.tied),
        // The three after "Gain $" are the position's gain, the market since it was bought and one against the other:
        // a stock not held has none of them.
        gain: DASH, gainTone: '' as Tone, gainTip: NOT_HELD,
        result: DASH, resultTone: '' as Tone, resultTip: [NOT_HELD, since].filter(Boolean).join(' '),
        market: DASH, versus: DASH, versusTone: '' as Tone, versusTip: NOT_HELD,
        over: false,
        ...(mark ? {mark} : {}), ...(watch ? {watch} : {}), ...(holders ? {holders} : {}),
      },
      n: {
        symbol, ...(group ? {group: group.index} : {}),
        ...(stock && signalFor(stock)?.belowHigh !== undefined ? {mark: signalFor(stock)!.belowHigh} : {}),
        ...watchKey(watch), ...(holders ? {holders: holders.percent} : {}),
      } as TableRow['n'],
    };
  };

  /** Where else the AI would buy a stock: the other portfolios counted, each with its amount. */
  const elsewhere = (accountId: string, symbol: string): { account: string, name: string, amount: number }[] =>
    Object.entries(s.ai?.amounts ?? {}).flatMap(([key, amount]) => {
      const at = key.lastIndexOf(':');
      const account = key.slice(0, at);
      return key.slice(at + 1) === symbol && account !== accountId && amount > 0
        ? [{account, name: s.moveView?.accounts.find(a => a.id === account)?.name ?? 'another portfolio', amount}] : [];
    });

  const addRow = (accountId: string, accountWorth: number, heldThere: number, line: LineRow): TableRow => {
    const base = stockCells(line.symbol, accountId, 'add');
    const key = `${accountId}:${line.symbol}`;
    const engine = s.engine[key] ?? 0;
    const aiAmount = s.ai?.amounts[key];
    let ai: AiSaid | undefined;
    if (s.ai) {
      const why = s.ai.whys[key] ? ` ${sentence(s.ai.whys[key])}` : s.ai.nothing ? ` ${sentence(s.ai.idea)}` : '';
      const amount = aiAmount ?? 0;
      const inUse = amount > 0 && sameAmount(amount, line.amount) && !sameAmount(amount, engine);
      const use = amount > 0 && !sameAmount(amount, line.amount) ? {use: {account: accountId, symbol: line.symbol, amount}} : {};
      const there = amount > 0 || s.ai.nothing ? [] : elsewhere(accountId, line.symbol);
      const thereSum = there.reduce((sum, it) => sum + it.amount, 0);
      const thereName = there.length === 1 ? there[0].name : `${there.length} other portfolios`;
      ai = amount <= 0 && there.length
        ? {text: `in ${thereName}: ${money(thereSum)}`, short: '', tone: 'differs', cls: 'none',
          ...voiced(BUY_AI, `It would buy ${money(thereSum)} of it in ${thereName}, none here.` +
            (s.ai.whys[`${there[0].account}:${line.symbol}`] ? ` ${sentence(s.ai.whys[`${there[0].account}:${line.symbol}`])}` : ''))}
        : amount <= 0
        ? {text: s.ai.nothing ? 'buy nothing this week' : 'not this one', short: '', tone: 'differs', cls: 'none', ...voiced(BUY_AI, `It would buy none of it.${why}`)}
        : engine <= 0
          ? {text: `its own pick: ${money(amount)}`, short: '', tone: 'differs', cls: 'go', ...voiced(BUY_AI, `It would buy ${money(amount)}; the engine's split buys none.${why}`), ...use, ...(inUse ? {inUse} : {})}
          : sameAmount(amount, engine)
            ? {text: 'agrees', short: '', tone: 'agrees', cls: 'go', ...voiced(BUY_AI, `It would buy ${money(amount)}, as the engine's split does.${why}`)}
            : {
              text: `buy ${amount > engine ? 'more' : 'less'}: ${money(amount)}`, short: '', tone: 'differs', cls: 'go',
              ...voiced(BUY_AI, `It would buy ${money(amount)}; the engine's split buys ${money(engine)}.${why}`), ...use, ...(inUse ? {inUse} : {}),
            };
    }
    const mine = !sameAmount(line.amount, engine) && !(aiAmount !== undefined && sameAmount(line.amount, aiAmount));
    return {
      ...base.cells,
      ...atBroker(accountId, line.symbol, line.amount > 0 ? {side: 'buy', dollars: line.amount} : undefined),
      value: `+${money(line.amount)}`,
      valueTip: 'What this week\'s buy adds. ' + (heldThere > 0 ? `The portfolio that buys it holds ${money(heldThere)} of it today.` : 'The portfolio that buys it holds none of it today.'),
      percent: accountWorth > 0 ? `${((heldThere + line.amount) / accountWorth * 100).toFixed(1)}% after` : DASH,
      bad: line.bad, badTip: 'Its own tested bad case at this amount: 1 in 10 half-years ended worse.',
      good: line.good, goodTip: 'Its own tested good case at this amount: 1 in 10 half-years ended better.',
      plan: {
        verb: 'BUY', kind: 'buy', asks: true,
        notes: [
          ...(mine ? [{text: 'your amount', kind: 'plain' as const}] : []),
          ...(line.partShare ? [{text: 'under one share', kind: 'plain' as const}] : []),
        ],
        tip: `${line.more}\n${line.sharesTip}` +
          (engine > 0 && !sameAmount(engine, line.amount) ? `\nThe engine's split buys ${money(engine)} here.` : ''),
      },
      amount: line.amount,
      ...(ai ? {ai} : {}),
      is: {decide: true, differs: ai?.tone === 'differs', over: false, behind: false, soon: base.soon,
        big: !!bigGroup && base.group?.letter === bigGroup.letter},
      n: {
        ...base.n, value: line.amount, ...(accountWorth > 0 ? {percent: (heldThere + line.amount) / accountWorth * 100} : {}),
        bad: -line.n.bad, good: line.n.good, plan: orderOf(PLAN_ORDER, 'BUY'),
        ...(ai ? {ai: ai.tone === 'differs' ? 0 : 2} : {}),
      },
    };
  };

  const laterRow = (left: LeftSource): TableRow => {
    const base = stockCells(left.symbol, s.shown.id, 'later');
    const aiAmount = Object.entries(s.ai?.amounts ?? {}).filter(([key]) => key.endsWith(`:${left.symbol}`)).reduce((sum, [, amount]) => sum + amount, 0);
    const ai: AiSaid | undefined = s.ai && aiAmount > 0 ? {
      text: `would buy ${money(aiAmount)}`, short: '', tone: 'differs', cls: 'go',
      ...voiced(BUY_AI, `It would buy ${money(aiAmount)} of it; the buy in use leaves it out. ` +
        (Object.entries(s.ai.whys).find(([key]) => key.endsWith(`:${left.symbol}`))?.[1] ?? '')),
    } : undefined;
    // A stock the portfolio holds can be left out of the buy too (the plan would add to it, the buy does not): its row
    // here says what is held, as its own row above does.
    const heldRow = own?.rows.find(row => row.symbol === left.symbol);
    const heldValue = heldRow?.view.value ?? 0;
    return {
      ...base.cells,
      value: heldValue > 0 ? `holds ${money(heldValue)}` : 'not held',
      valueTip: heldValue > 0 ? 'What this portfolio holds of it today: its own row is among your positions.' : 'This portfolio holds none of it.',
      percent: heldValue > 0 ? percentOf(heldRow?.view.weightPercent) : DASH,
      bad: DASH, badTip: 'No amount, so no case in dollars. Its tested cases are in its details.',
      good: DASH, goodTip: 'No amount, so no case in dollars. Its tested cases are in its details.',
      // "Not this week" is said of a stock a buy leaves out; while there is no buy at all (no cash yet), nothing is.
      plan: s.moveView ? {verb: 'NOT THIS WEEK', kind: 'later', asks: false, notes: [], tip: left.why} : {verb: DASH, kind: 'none', asks: false, notes: [], tip: left.why},
      ...(ai ? {ai} : {}),
      ...(left.putBack ? {putBack: true} : {}),
      is: {decide: false, differs: !!ai, over: false, behind: false, soon: base.soon,
        big: !!bigGroup && base.group?.letter === bigGroup.letter},
      n: {
        ...base.n, ...(heldValue > 0 ? {value: heldValue} : {}),
        ...(heldValue > 0 && heldRow?.view.weightPercent !== undefined ? {percent: heldRow.view.weightPercent} : {}),
        ...(s.moveView ? {plan: orderOf(PLAN_ORDER, 'NOT THIS WEEK')} : {}), ...(ai ? {ai: 0} : {}),
      },
    };
  };

  /**
   * An order waiting at the broker, as a row: the stock as the Watchlist has it, what is left of the order in dollars,
   * and "ORDERED" with its shares and price limit where the plan's word stands. Nothing on it is typed or recorded.
   */
  const orderedRow = (order: Waiting): TableRow => {
    const base = stockCells(order.symbol, s.shown.id, 'ordered');
    const left = Math.max(0, order.qty - order.filledQty);
    const dollars = left * order.limitPrice;
    const buy = order.side === 'buy';
    const limit = `$${order.limitPrice.toFixed(2)}`;
    const what = `${order.side} ${shares(left)} at ${limit}`;
    const notYet = buy ? 'Not bought yet, so no case in dollars. Its tested cases are in its details.' : 'An order to sell: no case in dollars here.';
    return {
      ...base.cells,
      key: `ordered:${s.shown.id}:${order.id}`, kept: true, waiting: order,
      value: dollars > 0 ? money(dollars) : DASH,
      valueTip: buy ? `${shares(left)} share${left === 1 ? '' : 's'} at a price limit of ${limit}: set aside for this order, not spent yet. It is not in the cash here.`
        : `${shares(left)} share${left === 1 ? '' : 's'} at a price limit of ${limit}: what the sale brings at that price.`,
      percent: DASH,
      bad: DASH, badTip: notYet, good: DASH, goodTip: notYet,
      plan: {
        verb: 'ORDERED', kind: 'ordered', asks: false,
        notes: [{text: what, kind: 'plain'}, ...(order.filledQty > 0 ? [{text: `${shares(order.filledQty)} of ${shares(order.qty)} filled`, kind: 'plain' as const}] : [])],
        tip: `Alpaca has this order and has not filled it yet: ${what}. It fills at that price or better while the market is open, ` +
          'and lapses at the close of the trading day if it has not. "Cancel order" takes it back.',
      },
      is: {decide: false, differs: false, over: false, behind: false, soon: base.soon,
        big: !!bigGroup && base.group?.letter === bigGroup.letter},
      n: {...base.n, ...(dollars > 0 ? {value: dollars} : {}), plan: orderOf(PLAN_ORDER, 'ORDERED')},
    };
  };

  // ---- the sections ----

  const sections: TableSection[] = [];
  if (own && own.rows.length > 0) {
    const rows = own.rows.map(heldRow);
    const sum = own.summary;
    const priceable = own.rows.filter(row => row.view.value !== undefined);
    const compared = priceable.filter(row => row.view.gain !== undefined && row.view.indexPercent !== undefined && row.view.cost > 0);
    const everyCompared = compared.length > 0 && compared.length === priceable.length;
    const cost = compared.reduce((total, row) => total + row.view.cost, 0);
    const marketPercent = cost > 0 ? compared.reduce((total, row) => total + row.view.cost * row.view.indexPercent! / 100, 0) / cost * 100 : undefined;
    const comparedGain = cost > 0 ? compared.reduce((total, row) => total + row.view.gain!, 0) / cost * 100 : undefined;
    const versus = everyCompared && sum.gainPercent !== undefined && marketPercent !== undefined ? sum.gainPercent - marketPercent : undefined;
    const marketGain = cost > 0 ? compared.reduce((total, row) => total + row.view.cost * row.view.indexPercent! / 100, 0) : undefined;
    // The gain adds the whole dollars each row shows, as the two case sums do.
    const gainTogether = priceable.reduce((total, row) => total + wholeDollars(row.view.gain ?? 0), 0);
    const paidTogether = priceable.reduce((total, row) => total + row.view.cost, 0);
    const marked = sum.togetherCount;
    // The two sums add the whole dollars each row shows: a sum of the unrounded cases could be a dollar off the column.
    const cased = own.rows.filter(row => row.risk && row.cases);
    const badTogether = cased.reduce((total, row) => total + Math.round(row.risk!.loss), 0);
    const goodTogether = cased.reduce((total, row) => total + Math.round(row.risk!.gain), 0);
    const count = `${sum.count} stock${sum.count === 1 ? '' : 's'}`;
    // The sum under "Value" adds the rows as they show them, like every other sum of the table (each in whole
    // dollars; one under $100 with its cents): it was the sum before rounding and could be a dollar off the column.
    // To the cent it is said at the pointer, where it differs: that is what "Worth" in the strip counts.
    const valueShown = own.rows.reduce((total, row) => {
      const value = row.view.value;
      return total + (value === undefined ? 0 : Math.abs(value) < 100 ? Math.round(value * 100) / 100 : Math.round(value));
    }, 0);
    const toTheCent = sum.value === undefined ? '' : `$${sum.value.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2})}`;
    sections.push({
      key: 'held', part: 'held', account: s.shown.id, title: 'Your positions',
      facts: sum.value === undefined ? count : `${count} · ${money(valueShown)}`, tip: '', rows,
      // One stock is its own sum: a row that adds it up would say its figures twice.
      ...(sum.value !== undefined && sum.count > 1 ? {
        total: {
          label: sum.count === 2 ? 'Both' : `All ${sum.count}`,
          value: money(valueShown), percent: worth ? percentOf(sum.value / worth * 100) : DASH,
          valueTip: `The rows added up as they show. To the cent your stocks are worth ${toTheCent}: what "Worth" in the strip counts.`,
          gain: signedWholeMoney(gainTogether), gainTone: dollarTone(gainTogether),
          gainTip: `Paid ${money(paidTogether)}, worth ${money(sum.value)} now. ` + (everyCompared && marketGain !== undefined
            ? `The same money in the market, each stock from the day it was bought (one bought in parts, from the average day of its money): ${signedWholeMoney(marketGain)}. ${standsText(gainTogether, marketGain)}`
            : 'The same money in the market needs, for each stock, a purchase date and the market\'s price on that day.'),
          result: signedPercent(sum.gainPercent), resultTone: tone(sum.gainPercent),
          market: everyCompared ? signedPercent(marketPercent) : DASH,
          versus: signedPercent(shownApart(versus === undefined ? undefined : sum.gainPercent, marketPercent)),
          versusTone: tone(shownApart(versus === undefined ? undefined : sum.gainPercent, marketPercent)),
          compareTip: everyCompared && versus !== undefined ? apartText(sum.gainPercent!, marketPercent!, 'together') +
              ' The same money in the market, each stock from the day it was bought (one bought in parts, from the average day of its money).'
            : compared.length === 0 ? 'The market since you bought needs, for each stock, a purchase date and the market\'s price on that day.'
              : `${compared.length} of your ${priceable.length} priced stocks can be compared with the market (a purchase date, and the market\'s price on that day): those are ${signedPercent(comparedGain)} against the market's ${signedPercent(marketPercent)}.`,
          bad: marked > 0 ? signedWholeMoney(-badTogether) : DASH,
          good: marked > 0 ? signedWholeMoney(goodTogether) : DASH,
          says: marked === 0 ? '' : marked === sum.count ? 'if every one had its bad, or its good, half-year at once'
            : `the ${marked} marked DIP BUY, if ${marked === 1 ? 'it' : 'each'} had its bad, or its good, half-year at once`,
          saysTip: 'Only a stock marked DIP BUY has tested cases. ' + (sum.togetherPercent === undefined ? '' : `The bad cases together are ${sum.togetherPercent.toFixed(1)}% of this portfolio.`),
          over: false, tag: 'Tested',
        },
      } : {}),
      ...(worth && (s.cash > 0 || Math.abs(s.cashAfter ?? 0) >= 1) ? {
        cash: {
          value: money(s.cash), percent: percentOf(s.cash / worth * 100),
          after: s.cashAfter !== undefined && Math.abs(s.cashAfter - s.cash) >= 1 ? `${cashText(s.cashAfter)} after the steps` : '',
          ...(s.cashAfter !== undefined && s.cashAfter < -0.5 ? {short: `The buys cost ${money(-s.cashAfter)} more than there is cash.`} : {}),
        },
      } : {}),
      notes: [],
    });
  }

  const several = (s.moveView?.accounts.length ?? 0) > 1;
  (s.moveView?.accounts ?? []).forEach(account => {
    const worthThere = s.worths[account.id] ?? 0;
    const heldThere = (symbol: string): number => account.id === s.shown.id
      ? own?.rows.find(row => row.symbol === symbol)?.view.value ?? 0 : s.heldBy?.[account.id]?.[symbol] ?? 0;
    const rows = account.rows.map(line => addRow(account.id, worthThere, heldThere(line.symbol), line));
    // On the portfolio a broker keeps, a buy that still waits there is one of the week's buys and not bought yet.
    // By stock, the dollars still waiting: of an order partly filled, what has filled is bought and the rest is ordered.
    const waitingBuys = new Map<string, number>();
    (s.broker?.account === account.id ? s.broker.waiting : []).filter(order => order.side === 'buy').forEach(order =>
      waitingBuys.set(order.symbol, (waitingBuys.get(order.symbol) ?? 0) + Math.max(0, order.qty - order.filledQty) * order.limitPrice));
    const bought = account.boughtOf && waitingBuys.size > 0 ? boughtSentence(account.boughtOf.list, account.boughtOf.bad, waitingBuys) : account.bought;
    const notes = [bought, account.none, ...account.notBought, account.otherBuys, account.partShare].filter((it): it is string => !!it);
    // A portfolio that buys nothing while the whole buy buys nothing has nothing of its own to say: why is said once,
    // over the table. (What it bought this week still is.)
    if (!rows.length && (!notes.length || (!!s.moveView?.nothing && !account.bought))) {
      return;
    }
    const invested = rows.reduce((sum, row) => sum + (row.amount ?? 0), 0);
    // The sums add the whole dollars each row shows. A row rounds the size of its amount (a bad case of 922.5 dollars
    // is shown as 923), so the sum rounds each the same way: rounding the signed amount gave a sum a dollar or two off.
    const badSum = -account.rows.reduce((sum, line) => sum + Math.round(Math.abs(line.n.bad)), 0);
    const goodSum = account.rows.reduce((sum, line) => sum + Math.round(Math.abs(line.n.good)), 0);
    const where = several || account.id !== s.shown.id ? ` in ${account.name}` : '';
    sections.push({
      key: `add:${account.id}`, part: 'add', account: account.id, title: `New additions${where}`,
      facts: rows.length ? `${rows.length} stock${rows.length === 1 ? '' : 's'} · buy ${account.investedText} of ${account.cashText} cash to use · keep ${account.keptText}`
        : `${account.cashText} cash to use`,
      tag: 'Estimate', tip: [account.cashTip, account.keptTip].join(' '), rows,
      ...(rows.length ? {
        total: {
          label: rows.length === 1 ? 'This one' : rows.length === 2 ? 'Both' : `All ${rows.length}`,
          value: `+${money(invested)}`,
          // The sum of the column: each stock's share after its purchase, what is held of it counted, as its row says.
          // Each row's share as its cell prints it (toFixed), so that the sum is the column's.
          percent: worthThere > 0 ? `${rows.reduce((sum, row) => sum + Number(Number(row.n.percent ?? 0).toFixed(1)), 0).toFixed(1)}% after` : DASH,
          gain: '', gainTone: '', gainTip: '', result: '', resultTone: '', market: '', versus: '', versusTone: '', compareTip: '',
          bad: signedWholeMoney(badSum), good: signedWholeMoney(goodSum),
          // With what the portfolio bought earlier this week, when it did: the bad case and the budget are the week's.
          says: `${account.boughtOf ? 'with this week\'s earlier buys, together' : 'together'} about ${account.badText} of your ${account.budgetText} loss budget`,
          saysTip: `${account.riskTip} The column adds every stock at its own tested bad case at once: ${signedWholeMoney(badSum)}.`,
          over: !account.within, tag: 'Estimate',
        },
      } : {}),
      notes,
    });
  });

  if (s.left.length > 0) {
    sections.push({
      key: 'later', part: 'later', account: s.shown.id, title: s.moveView ? 'Not this week' : 'Marked DIP BUY',
      facts: `${s.left.length} more marked DIP BUY on your Watchlist`, tip: 'The stocks marked DIP BUY that this week\'s buy leaves out, each with why.',
      rows: s.left.map(laterRow), notes: [],
    });
  }

  // The portfolio a broker keeps, shown: its orders still waiting that no row shows, each as a row of "Waiting at
  // Alpaca", after what is held and before what to add. A buy that was placed is one of the week's buys, so "This
  // week's buy" proposes its stock no more and its row is gone; a row shows only the newest order of its stock.
  // "Not this week" is folded at first, so an order on one of its rows counts as not shown.
  const onRows = new Set(sections.flatMap(section => section.rows).flatMap(row => row.waiting && row.part !== 'later' ? [row.waiting.id] : []));
  const apart = s.broker?.account === s.shown.id ? s.broker.waiting.filter(order => !onRows.has(order.id)) : [];
  if (apart.length > 0) {
    const aside = apart.filter(order => order.side === 'buy').reduce((sum, order) => sum + Math.max(0, order.qty - order.filledQty) * order.limitPrice, 0);
    const after = sections.reduce((at, section, index) => section.part === 'held' ? index + 1 : at, 0);
    sections.splice(after, 0, {
      key: `ordered:${s.shown.id}`, part: 'ordered', account: s.shown.id, title: 'Waiting at Alpaca',
      // "for them": the orders of this part. One on a stock's own row is not here, and the strip's figure counts all.
      facts: `${apart.length} order${apart.length === 1 ? '' : 's'}` + (aside > 0 ? ` · ${money(aside)} set aside for ${apart.length === 1 ? 'it' : 'them'}` : ''),
      tip: 'Orders Alpaca has taken and not filled yet. Each fills at its price limit or better while the market is open, and lapses at the ' +
        'close of the trading day if it has not. The money of a buy that waits is set aside: it is not in the cash here, and it is cash ' +
        'again when the order is cancelled or lapses.',
      rows: apart.map(orderedRow), notes: [],
    });
  }

  const all = sections.flatMap(section => section.rows);
  const hasAi = all.some(row => !!row.ai);
  return {
    sections,
    // A chip counts stocks: one held that the buy leaves out has a row among the positions and one under "Not this
    // week", and was counted twice.
    filters: FILTERS.filter(f => !f.ai || hasAi).map(f => ({
      key: f.key, label: f.label, tip: f.tip, count: new Set(all.filter(row => row.is[f.key]).map(row => row.symbol)).size,
    })),
    hasAi,
    hasMarket: all.some(row => row.n.market !== undefined),
    hasGroups: all.some(row => !!row.group),
  };
}

function orderOf(order: readonly string[], word: string): number {
  const at = order.indexOf(word);
  return at < 0 ? order.length : at;
}

function shares(count: number): string {
  return new Intl.NumberFormat('en-US', {maximumFractionDigits: 5}).format(count);
}

/** "Nov 14, 2026" for a day of the calendar. */
function dayText(day: string): string {
  return new Date(`${day}T12:00:00`).toLocaleDateString('en-US', {month: 'short', day: 'numeric', year: 'numeric'});
}
