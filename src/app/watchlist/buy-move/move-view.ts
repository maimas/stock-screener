/**
 * What the box "This week's buy" prints, from the move: the answer first (how much, where, the cash kept), the bad case
 * against the loss budgets, then each portfolio's stocks with their dollars, shares, one short why and what speaks
 * against them. Every figure says what it rests on and why. No Angular.
 */
import type {Tag} from '../buy-plan/mix-model';
import {money, signedMoney} from '../buy-plan/buy-plan';
import {AlternativeRow, HeadLine, PickRow, viewOf} from '../buy-plan/buy-plan-view';
import type {StockCase} from '../case-against';
import {FIGURES} from '../evidence.generated';
import type {Move, MoveFlag} from './move';
import {againstOf} from './angles';

export const MOVE_TITLE = 'This week\'s buy';
export const NOTHING = 'Buy nothing this week';
/** Whose amounts the move shows while they are the AI's. */
export const AI_AMOUNTS = 'the AI\'s amounts';

export type LineRow = {
  symbol: string
  amount: number
  amountText: string
  sharesText: string
  sharesTip: string
  partShare: boolean
  bad: string
  good: string
  /** One short why, in the row. */
  brief: string
  /** The short why, then why this stock, this amount and this portfolio: what "more" opens. */
  more: string
  watch?: PickRow['watch']
  against: { text: string, tip: string, count: number }
  group?: string
  /** The other move's amount of this stock in this portfolio, beside this one's: the engine's, or the AI's. */
  beside?: { text: string, n: number }
  /** The figures of the row, for an order by a column. */
  n: Record<'amount' | 'shares' | 'bad' | 'good' | 'watch' | 'against', number>
};

export type AccountView = {
  id: string
  name: string
  cashText: string
  cashTip: string
  investedText: string
  keptText: string
  keptTip: string
  badText: string
  budgetText: string
  within: boolean
  riskTip: string
  budgetPercent: number
  /** "Bought this week: ...": what was recorded from the box this week, and what it took of the loss budget. */
  bought?: string
  /** The same as figures, for `boughtSentence`: where orders still wait at a broker, the table words it again. */
  boughtOf?: { list: { symbol: string, amount: number }[], bad: number }
  rows: LineRow[]
  none?: string
  notBought: string[]
  /** What the other move buys here and the one shown does not: "The engine also buys GOOGL $763 here." */
  otherBuys?: string
  /** The amounts under one share, said in one sentence, where parts of a share can be bought. */
  partShare?: string
};

export type MoveView = {
  answer: { text: string, tag: Tag, tip: string }
  /** Where the picks came from. */
  from?: HeadLine
  /**
   * The bad case of everything bought against the loss budgets, with all at their bad case beside it. `over` when a
   * portfolio's is over its budget: the line is then the flag for it (shown in red), not said again under it.
   */
  risk?: HeadLine & { over: boolean }
  nothing?: string
  accounts: AccountView[]
  leftOut: { symbol: string, why: string, putBack: boolean }[]
  alternatives: AlternativeRow[]
  /** What the amounts shown break, said in sight (the engine re-checks; it never fixes). */
  flags: string[]
  /** The heading of the column with the other move's amounts ("Engine", "AI"); none while there is no other move. */
  beside?: string
};

export type MoveViewOptions = {
  flags: MoveFlag[]
  /** Whose amounts these are, when not the engine's: "your amounts", "the AI's amounts". */
  whose?: string
  cases?: Record<string, StockCase>
  resultsIn?: Record<string, number | undefined>
  /**
   * What the tested plan of the portfolio shown says of a stock it holds: a step against buying more of it (SELL SOME,
   * YOUR CALL), or the "add" of its row.
   */
  plan?: Record<string, { against?: { tag: string, text: string }, add?: string }>
  /** The AI's reason for each of its amounts, by "id:SYMBOL": the row's why while the AI's move is shown. */
  whys?: Record<string, string>
  /**
   * The other move beside the one shown: its column's heading, who it is in a sentence ("The engine"), and its amounts
   * by "id:SYMBOL". What it buys that the shown move does not is said under that portfolio.
   */
  beside?: { label: string, whose: string, amounts: Record<string, number> }
  /** Why these amounts buy nothing, when the AI said to buy nothing this week. */
  nothingWhy?: string
};

export const SPLIT_WHY = 'The engine\'s split: the picks shared out by each portfolio\'s room, each sized so that it carries the same ' +
  'share of that portfolio\'s risk, within its cash, its "Most I can lose on one stock" and its loss budget for this purchase. ' +
  'The split itself was not tested: a record kept week by week shows how it does.';

export function moveViewOf(move: Move, o: MoveViewOptions): MoveView {
  const planView = viewOf(move.plan);
  const from = withTest(planView.lines.find(l => l.key === 'from'));
  const pickRows = new Map(planView.rows.map(r => [r.symbol, r]));
  const picks = new Map(move.plan.picks.map(p => [p.symbol, p]));
  const buying = move.accounts.filter(a => a.lines.length > 0);
  // A broken loss budget is said by the bad-case line (and the portfolio's own bad case), not again as a flag.
  const flags = o.flags.filter(f => f.rule !== 'budget').map(f => f.text);
  const leftOut = planView.leftOut;
  // The move shown first, with the headline's own figures; then the same money over the same stocks by other rules.
  const shownName = o.whose === AI_AMOUNTS ? 'The AI\'s split' : o.whose ? 'Your amounts' : 'The engine\'s split';
  const alternatives: AlternativeRow[] = move.alternatives.length ? [
    {name: shownName, rule: o.whose ? 'The amounts shown above, worked out by the same model.' : SPLIT_WHY,
      bad: signedMoney(move.mix.bad.value), good: signedMoney(move.mix.good.value), plainBad: signedMoney(move.mix.plainBad.value), plan: true},
    ...move.alternatives.map(a => ({
      name: a.name, rule: a.rule,
      bad: signedMoney(a.bad), good: signedMoney(a.good), plainBad: signedMoney(a.plainBad),
    })),
  ] : [];

  if (move.nothing || !buying.length) {
    const why = o.nothingWhy ?? move.nothing;
    return {
      answer: {text: NOTHING, tag: o.whose === AI_AMOUNTS ? 'AI' : from?.tag ?? 'Context', tip: why ?? ''},
      ...(from ? {from} : {}),
      // The AI's own "buy nothing" is said once, in its line above; any other says why here.
      ...(o.whose === AI_AMOUNTS ? {} : {nothing: why ?? 'Nothing to buy.'}),
      accounts: move.accounts.map(a => accountView(a, [], o)),
      leftOut, alternatives: [], flags,
      ...(o.beside ? {beside: o.beside.label} : {}),
    };
  }

  const names = buying.map(a => a.name);
  const whose = o.whose ? ` (${o.whose})` : '';
  // Why the cash kept stays cash, a portfolio at a time (a blind review, 2026-11-29: the headline never said).
  const keeping = buying.filter(a => a.kept >= 1 && a.keptWhy);
  const whyKept = keeping.length
    ? `Why ${money(move.kept)} stays as cash: ${keeping.map(a => `${a.name}: ${a.keptWhy}`).join(' ')}\n\n` : '';
  const answer = {
    text: `Buy ${money(move.invested)} in ${listed(names)}${whose} · keep ${money(move.kept)} as cash`,
    tag: (o.whose === AI_AMOUNTS ? 'AI' : o.whose ? 'Context' : 'Estimate') as Tag,
    tip: whyKept + (o.whose ? `The amounts ${o.whose === 'your amounts' ? 'you typed' : 'the AI gave'}, re-checked by the engine against every ` +
      'portfolio\'s cash, limit and loss budget; what breaks a rule is said under this line, never changed.' : SPLIT_WHY),
  };
  const over = move.accounts.filter(a => a.lines.length && -a.bad > a.budget + 1).map(a => a.name);
  const several = buying.length > 1;
  const badText = signedMoney(move.mix.bad.value);
  const riskText = several
    ? (over.length ? `Bad case ${badText} in all: over the loss budget in ${listed(over)}` : `Bad case ${badText} in all, each portfolio within its loss budget`)
    : `Bad case ${badText}, ${over.length ? 'over' : 'within'} your ${money(buying[0].budget)} loss budget`;
  // One bad case in sight (two blind reviews, 2026-11-29: "−$719 in all" beside "All at their bad case −$1,175", and
  // parts adding to a third figure, read as three answers). How the others relate to it is in its tooltip.
  const parts = buying.reduce((sum, a) => sum + a.bad, 0);
  const partsSay = several ? ` The portfolios' own bad cases add to ${signedMoney(parts)}: the buy as a whole is less, as ` +
    'its stocks do not all fall together.' : '';
  const risk = {
    key: 'risk' as const, text: riskText, tag: 'Estimate' as Tag, over: over.length > 0,
    tip: `${move.mix.bad.why}${partsSay} If every stock fell to its own tested bad case at once: ` +
      `${signedMoney(move.mix.plainBad.value)} (Tested). Each portfolio's own bad case and loss budget stand above its stocks.`,
  };

  const accounts = move.accounts.map(a => accountView(a, a.lines.map(l => {
    const pick = picks.get(l.symbol);
    const row = pickRows.get(l.symbol);
    const aiWhy = o.whys?.[`${a.id}:${l.symbol}`];
    const brief = aiWhy ? aiWhy.replace(/[.!?]+$/, '') : row?.brief ?? 'Your amount';
    const besideAmount = o.beside?.amounts[`${a.id}:${l.symbol}`] ?? 0;
    const said = againstOf({stockCase: o.cases?.[l.symbol], resultsInDays: o.resultsIn?.[l.symbol]});
    const planSays = o.plan?.[l.symbol];
    const against = planSays?.against
      ? {tags: [planSays.against.tag, ...said.tags], tip: [planSays.against.text, said.tip].filter(it => !!it).join('\n')}
      : said;
    const vsAdd = planSays?.add ? `"What you own" says "${planSays.add}": that is its size alone; here the picks share the cash.` : '';
    return {
      symbol: l.symbol,
      amount: l.amount,
      amountText: money(l.amount),
      sharesText: sharesText(l.shares, a.wholeShares),
      sharesTip: l.price ? `${sharesText(l.shares, a.wholeShares)} ${l.shares === 1 ? 'share' : 'shares'} at today's ` +
        `${priceOf(l.price)}.` + (l.partShare ? ' Less than one share: it takes a broker that sells parts of a share.' : '')
        : 'No price today.',
      partShare: !!l.partShare,
      // The bad and good case only: the owner found the typical one meaningless (2026-11-29, "worst and best case
      // should be sufficient"). The engine still counts it.
      bad: signedMoney(l.bad),
      good: signedMoney(l.good),
      brief,
      more: aiWhy
        ? [`${brief}.`, `${o.beside?.whose ?? 'The engine'}: ${besideAmount ? `${money(besideAmount)} here.` : 'none here.'}`, row?.brief ? `${row.brief}.` : '',
          pick?.why, vsAdd].filter(it => !!it).join(' ')
        : [`${brief}.`, pick?.why, l.amountWhy, l.placeWhy, vsAdd].filter(it => !!it).join(' '),
      ...(row?.watch ? {watch: row.watch} : {}),
      against: {text: againstText(against.tags), tip: against.tip, count: against.tags.length},
      ...(pick?.tied ? {group: pick.tied} : {}),
      ...(o.beside ? {beside: {text: besideAmount ? money(besideAmount) : '—', n: besideAmount}} : {}),
      n: {
        amount: l.amount, shares: l.shares, bad: l.bad, good: l.good,
        watch: row?.n.watch ?? 99, against: against.tags.length,
      },
    };
  }), o));

  return {answer, ...(from ? {from} : {}), risk, accounts, leftOut, alternatives, flags, ...(o.beside ? {beside: o.beside.label} : {})};
}

function accountView(a: Move['accounts'][number], rows: LineRow[], o: MoveViewOptions): AccountView {
  const keep = a.keep ? ` Less the ${money(a.keep)} you keep outside stocks.` : '';
  const besides = onlyBeside(a, o);
  const within = -a.bad <= a.budget + 1;
  const small = a.lines.filter(l => l.partShare);
  return {
    id: a.id, name: a.name,
    cashText: money(a.cashToUse),
    cashTip: `Context: the cash ${a.name} can spend.${keep}`,
    investedText: money(a.invested),
    keptText: money(a.kept),
    keptTip: `Context: ${a.keptWhy}`,
    badText: signedMoney(a.bad),
    budgetText: money(a.budget),
    within,
    riskTip: `Estimate: 1 in 10 half-years would end below ${signedMoney(a.bad)} for what ${a.name} buys: each stock's tested ` +
      `bad case, combined by how they moved together over the past year. Its loss budget for this purchase is ` +
      `${a.budgetPercent}% of ${a.name}, ${money(a.budget)}` + (a.bought.length
        ? ': what it bought this week is counted in that bad case, with what it buys now.'
        : ': yours to change here.'),
    ...(a.bought.length ? {
      bought: boughtSentence(a.bought, a.boughtBad),
      boughtOf: {list: a.bought.map(b => ({symbol: b.symbol, amount: b.amount})), bad: a.boughtBad},
    } : {}),
    budgetPercent: a.budgetPercent,
    rows,
    ...(besides.none ?? a.none ? {none: besides.none ?? a.none} : {}),
    notBought: a.notBought.map(n => n.why),
    ...(besides.also ? {otherBuys: besides.also} : {}),
    ...(small.length ? {partShare: `Less than one share: ${small.map(l => `${l.symbol} ${money(l.amount)} (a share is ${priceOf(l.price ?? 0)})`).join(', ')}. ` +
        'It takes a broker that sells parts of a share.'} : {}),
  };
}

/**
 * What the other move buys in this portfolio and the one shown does not, in one sentence a portfolio: "The engine also
 * buys GOOGL $763 and VRT $358 here." under its stocks, or, where the one shown buys nothing, in place of that line:
 * "The AI buys nothing here; the engine buys RIVN $244 and VST $245."
 */
function onlyBeside(a: Move['accounts'][number], o: MoveViewOptions): { also?: string, none?: string } {
  if (!o.beside) {
    return {};
  }
  const only = Object.entries(o.beside.amounts)
    .filter(([key, amount]) => key.startsWith(`${a.id}:`) && amount >= 1 && !a.lines.some(l => `${a.id}:${l.symbol}` === key))
    .map(([key, amount]) => `${key.slice(a.id.length + 1)} ${money(amount)}`);
  if (!only.length) {
    return {};
  }
  const other = o.beside.whose;
  if (a.lines.length) {
    return {also: `${other} also buys ${listed(only)} here.`};
  }
  const shown = o.whose === AI_AMOUNTS ? 'The AI buys' : o.whose === 'your amounts' ? 'Your amounts buy' : 'The engine buys';
  return {none: `${shown} nothing here; ${other.charAt(0).toLowerCase()}${other.slice(1)} buys ${listed(only)}.`};
}

/** "3", or "2.81": whole shares as a whole number, parts of a share to two decimals. */
function sharesText(shares: number, whole: boolean): string {
  return whole || Number.isInteger(shares) ? String(Math.floor(shares)) : shares.toFixed(2);
}

/** The first two tags and how many more, as the "Against" column of "Could add" prints them; a dash for none. */
function againstText(tags: string[]): string {
  if (!tags.length) {
    return '—';
  }
  return tags.slice(0, 2).join(', ') + (tags.length > 2 ? ` +${tags.length - 2}` : '');
}

/**
 * Where the picks came from, with the newest test beside it: how DIP BUYs did against the market, and what this buy
 * adds. A blind review (2026-11-29) found the plan's strip saying DIP BUYs trailed the market right under "Buy" them,
 * with nothing in this box to square the two. The same names as the strip ("DIP BUY, on average", "the market").
 */
function withTest(from: HeadLine | undefined): HeadLine | undefined {
  const t = FIGURES.seventh;
  if (!from || !t) {
    return from;
  }
  const pct = (x: number) => `${x >= 0 ? '+' : '\u2212'}${Math.abs(x).toFixed(1)}%`;
  const verdict = t.market.beats
    ? 'In this test the mark did better than the market.'
    : 'So the mark is not a way to beat the market: a fund of the whole market is the plain alternative.';
  return {...from, also: {
    text: `DIP BUY, on average ${pct(t.profit.mean)} in 6 months · the market ${pct(t.market.sp500)}`, tag: 'Tested',
    tip: `The newest test list (${t.stocks} stocks never used to build the rule): DIP BUYs returned ${pct(t.profit.mean)} on ` +
      `average over 6 months, the S&P 500 ${pct(t.market.sp500)} over the same weeks; ${t.market.beatPercent}% of them beat it. ` +
      `${verdict} What this buy adds is the size: each pick held so that a bad half-year stays within your loss budget, ` +
      'and stocks that move together not bought as if they were apart.',
  }};
}

/** A signed amount inside a sentence: a word joiner keeps the minus with its dollars where the line wraps. */
function joined(amount: string): string {
  return amount.replace('\u2212', '\u2212\u2060');
}

/**
 * "Bought this week: EEE $250 and FFF $262. At their tested bad case −$163: counted against the week's loss budget
 * with what is bought now." On the portfolio a broker keeps, a buy that still waits there is not bought yet: the
 * stocks in `waiting` are said as ordered. They count against the budget all the same: an order that fills is that
 * purchase.
 */
export function boughtSentence(bought: readonly { symbol: string, amount: number }[], bad: number,
                               waiting: ReadonlySet<string> | ReadonlyMap<string, number> = new Set()): string {
  const said = (list: readonly { symbol: string, amount: number }[]) => listed(list.map(b => `${b.symbol} ${money(b.amount)}`));
  // With the dollars that still wait by stock, an order partly filled is split: what filled is bought, the rest ordered.
  const waits = (b: { symbol: string, amount: number }): number =>
    waiting instanceof Map ? Math.min(b.amount, waiting.get(b.symbol) ?? 0) : waiting.has(b.symbol) ? b.amount : 0;
  const done = bought.map(b => ({symbol: b.symbol, amount: b.amount - waits(b)})).filter(b => b.amount >= 0.5);
  const ordered = bought.map(b => ({symbol: b.symbol, amount: waits(b)})).filter(b => b.amount >= 0.5);
  const lead = [
    done.length ? `Bought this week: ${said(done)}.` : '',
    ordered.length ? `${done.length ? 'Ordered' : 'Ordered this week'}, waiting at Alpaca: ${said(ordered)}.` : '',
  ].filter(Boolean).join(' ');
  return `${lead} At their tested bad case ${joined(signedMoney(bad))}: counted against the week's loss budget with what is bought now.`;
}

/** A share's price to the cent: in whole dollars a $4.37 share read "$4", and 114.41 shares of it $458 for $500. */
function priceOf(price: number): string {
  return '$' + price.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2});
}

function listed(names: string[]): string {
  return names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}
