/**
 * The head of the Portfolio view: the portfolio shown as it is today and as it would be after the steps the page
 * proposes (what the plan says to sell down, what "This week's buy" buys), with the figures that say what acting
 * changes, and the risks as short chips. The owner, 2026-11-29: "a clear portfolio visualization, risk highlights,
 * buy and rebalance opportunities".
 *
 * Nothing here is a new reason to buy or to sell. The one sale is the plan's SELL SOME (`toSell`); the buys are the
 * move's own. The figures are facts about the two portfolios, each tagged with what it rests on. No Angular.
 */
import type {Tag} from '../buy-plan/mix-model';
import {money, signedMoney} from '../buy-plan/buy-plan';
import type {PlanStep} from '../plan';
import {Held, toSell, ToSell} from '../recommendations';
import {LIMIT_LABEL} from '../sizing';
import {groupBySymbol, TiedGroups} from '../tied-groups';

/** What "This week's buy" buys in the portfolio shown: the dollars, and the stock's tested bad case in % of them. */
export type HeadBuy = { symbol: string, amount: number, badPercent?: number };

export type Chip = {
  key: string
  text: string
  /** `hot`: it asks for something; `amber`: worth knowing before acting. */
  level: 'hot' | 'amber'
  tag: Tag
  tip: string
  /** The stocks it is about, for a jump to their rows. */
  symbols: string[]
};

export type HeadSources = {
  /** The stocks the portfolio holds that have a price, with their tested cases where they are marked DIP BUY. */
  holdings: Held[]
  /** The cash entered for the portfolio; 0 when none. */
  cash: number
  /** "Most I can lose on one stock", in % of the portfolio. */
  limitPercent: number
  buys: HeadBuy[]
  /** "Loss budget for this purchase", in dollars; none while not known. */
  budget?: number
  tied: TiedGroups
  /** Chips worked out elsewhere (`notesOf`): they follow this module's own. */
  notes?: Chip[]
};

export type Segment = { symbol: string, value: number, percent: number, group?: { letter: string, index: number }, cash?: true };
export type Side = { worth: number, cash: number, segments: Segment[] };

export type Figure = {
  key: 'group' | 'limit' | 'bad' | 'budget' | 'cash'
  label: string
  now: string
  after: string
  /** Whether the steps make it better or worse; `same` also for a figure that is neither (cash). */
  change: 'better' | 'worse' | 'same'
  /** 0 to 100, for a thin bar of the figure after the steps. */
  meter?: number
  /** The purchase is over its loss budget. */
  over?: boolean
  tag: Tag
  tip: string
};

export type HeadView = {
  now: Side
  after: Side
  figures: Figure[]
  chips: Chip[]
  /** The steps counted in "after". */
  steps: { sell: ToSell[], buys: HeadBuy[] }
  /** Whether any step changes the portfolio: without one, "after" is the same picture and is not drawn. */
  changes: boolean
};

export const CASH = 'Cash';
/** From this share of the portfolio in one group the head says so; from the second, in the warning's colour. */
export const GROUP_SAID = 40;
export const GROUP_HOT = 50;

const GROUP_TIP = 'Stocks under one letter moved closely together over the past year, so they are close to one bet. ' +
  'The share is of the whole portfolio, cash counted. A fact about the past year, not a tested reason to sell.';

type Part = { symbol: string, value: number, bad?: number };

export function headOf(s: HeadSources): HeadView | undefined {
  const held: Part[] = s.holdings.filter(h => h.value > 0).map(h => ({symbol: h.symbol, value: h.value, ...(h.cases ? {bad: h.cases.lossPercent} : {})}));
  const cash = Math.max(0, s.cash);
  const worth = held.reduce((sum, p) => sum + p.value, 0) + cash;
  if (!(worth > 0)) {
    return undefined;
  }
  const limit = worth * s.limitPercent / 100;
  const sell = toSell({portfolioValue: worth, limitPercent: s.limitPercent, holdings: s.holdings});
  const buys = s.buys.filter(b => b.amount > 0);

  const kept = new Map(sell.map(it => [it.symbol, it.keep] as const));
  const then = new Map<string, Part>(held.map(p => [p.symbol, {...p, value: kept.get(p.symbol) ?? p.value}]));
  buys.forEach(b => {
    const was = then.get(b.symbol);
    const bad = was?.bad ?? b.badPercent;
    then.set(b.symbol, {symbol: b.symbol, value: (was?.value ?? 0) + b.amount, ...(bad !== undefined ? {bad} : {})});
  });
  const after = [...then.values()];
  const cashAfter = cash + sell.reduce((sum, it) => sum + it.free, 0) - buys.reduce((sum, b) => sum + b.amount, 0);

  const groups = groupBySymbol(s.tied);
  const side = (parts: Part[], cashThere: number): Side => ({worth, cash: cashThere, segments: segmentsOf(parts, cashThere, worth, groups)});
  const topNow = topGroup(held, worth, groups), topAfter = topGroup(after, worth, groups);
  const badNow = badOf(held), badAfter = badOf(after);
  const bought = buys.reduce((sum, b) => sum + b.amount * (b.badPercent ?? 0) / 100, 0);
  const changes = sell.length > 0 || buys.length > 0;

  const figures: Figure[] = [];
  if (topNow || topAfter) {
    figures.push({
      key: 'group', label: 'Biggest group', now: groupSaid(topNow), after: groupSaid(topAfter),
      change: better((topAfter?.percent ?? 0) - (topNow?.percent ?? 0)), meter: topAfter?.percent ?? 0, tag: 'Estimate', tip: GROUP_TIP,
    });
  }
  figures.push({
    key: 'limit', label: 'Over your limit', now: sell.length ? sell.map(it => it.symbol).join(', ') : 'none', after: 'none',
    change: sell.length ? 'better' : 'same', tag: 'Tested',
    tip: `A stock whose tested bad half-year would cost more than "${LIMIT_LABEL}" (${money(limit)}). ` +
      'The plan says to sell such a stock down to the limit: SELL SOME in its row.',
  });
  if (badNow > 0 || badAfter > 0) {
    figures.push({
      key: 'bad', label: 'All at their bad case', now: signedMoney(-badNow), after: signedMoney(-badAfter),
      change: better(badAfter - badNow), tag: 'Tested',
      tip: 'What it would cost if every stock with a tested bad case had its bad half-year at once. Only a stock marked DIP BUY ' +
        'has one. Buying with cash makes this larger: cash cannot fall.',
    });
  }
  if (buys.length > 0 && s.budget !== undefined && s.budget > 0) {
    figures.push({
      key: 'budget', label: 'Loss budget', now: '', after: `${signedMoney(-bought)} of ${money(s.budget)}`,
      change: 'same', meter: Math.min(100, bought / s.budget * 100), over: bought > s.budget + 1, tag: 'Tested',
      tip: 'The tested bad cases of what "This week\'s buy" buys here, against the loss budget for this purchase.',
    });
  }
  figures.push({
    key: 'cash', label: CASH, now: money(cash), after: money(cashAfter), change: 'same', tag: 'Context',
    tip: 'The cash today, and after the steps: what selling down frees, less what the buys cost.',
  });

  const chips: Chip[] = sell.map(it => {
    const part = held.find(p => p.symbol === it.symbol)!;
    return {
      key: `limit-${it.symbol}`, text: `${it.symbol} over your limit`, level: 'hot' as const, tag: 'Tested' as const, symbols: [it.symbol],
      tip: `Its tested bad half-year would cost ${money(part.value * (part.bad ?? 0) / 100)}; "${LIMIT_LABEL}" is ${money(limit)}. ` +
        `Selling ${money(it.free)} of it brings it to the limit.`,
    };
  });
  if (topNow && topNow.percent >= GROUP_SAID) {
    chips.push({
      key: 'group', text: `Group ${topNow.letter} is ${Math.round(topNow.percent)}% of the portfolio`,
      level: topNow.percent >= GROUP_HOT ? 'hot' : 'amber', tag: 'Estimate', symbols: topNow.symbols,
      tip: `${topNow.symbols.join(', ')}. ${GROUP_TIP}`,
    });
  }
  chips.push(...(s.notes ?? []));

  return {now: side(held, cash), after: side(after, cashAfter), figures, chips, steps: {sell, buys}, changes};
}

/** The parts of a bar: the groups first, the largest first, each group's stocks by size; then the others; cash last. */
function segmentsOf(parts: Part[], cash: number, worth: number, groups: ReturnType<typeof groupBySymbol>): Segment[] {
  const total = new Map<string, number>();
  parts.forEach(p => {
    const g = groups.get(p.symbol);
    if (g) {
      total.set(g.letter, (total.get(g.letter) ?? 0) + p.value);
    }
  });
  const rank = (p: Part): number => {
    const g = groups.get(p.symbol);
    return g ? total.get(g.letter)! : -1;
  };
  const ordered = parts.filter(p => p.value > 0).sort((a, b) => rank(b) - rank(a) || b.value - a.value || a.symbol.localeCompare(b.symbol));
  const segments: Segment[] = ordered.map(p => {
    const g = groups.get(p.symbol);
    return {symbol: p.symbol, value: p.value, percent: p.value / worth * 100, ...(g ? {group: {letter: g.letter, index: g.index}} : {})};
  });
  if (cash > 0) {
    segments.push({symbol: CASH, value: cash, percent: cash / worth * 100, cash: true});
  }
  return segments;
}

type Top = { letter: string, percent: number, symbols: string[] };

/** The group with most of the portfolio's money in it: its letter, its share of everything, its stocks held. */
function topGroup(parts: Part[], worth: number, groups: ReturnType<typeof groupBySymbol>): Top | undefined {
  const sums = new Map<string, { value: number, symbols: string[] }>();
  parts.filter(p => p.value > 0).forEach(p => {
    const g = groups.get(p.symbol);
    if (g) {
      const sum = sums.get(g.letter) ?? {value: 0, symbols: []};
      sums.set(g.letter, {value: sum.value + p.value, symbols: [...sum.symbols, p.symbol]});
    }
  });
  let top: Top | undefined;
  sums.forEach((sum, letter) => {
    const percent = sum.value / worth * 100;
    if (!top || percent > top.percent) {
      top = {letter, percent, symbols: sum.symbols.sort()};
    }
  });
  return top;
}

const groupSaid = (top: Top | undefined): string => top ? `${top.letter} ${Math.round(top.percent)}%` : 'none';
const badOf = (parts: Part[]): number => parts.reduce((sum, p) => sum + p.value * (p.bad ?? 0) / 100, 0);
/** A figure that is better when it is smaller: by more than a rounding. */
const better = (change: number): Figure['change'] => change < -0.5 ? 'better' : change > 0.5 ? 'worse' : 'same';

/** Results this close are an event risk: the same three weeks "This week's buy" uses (angles.ts). */
export const RESULTS_DAYS = 21;

export type NoteSources = {
  /** The plan of the portfolio shown. */
  steps: PlanStep[]
  /** The symbols it holds: a note is only ever about one of them. */
  held: string[]
  /** Days until each stock's next results. */
  resultsIn?: Record<string, number | undefined>
  /** The stocks that swing or dropped beyond what the tests saw. */
  beyondTests?: string[]
};

/**
 * What the plan and the calendar say of the stocks held, as chips: a holding without a price, one at the level set
 * for taking a profit, results within three weeks, swings beyond the tests. Reports, in the plan's own words where
 * it has them; none asks for a sale.
 */
export function notesOf(s: NoteSources): Chip[] {
  const held = new Set(s.held);
  const notes: Chip[] = [];
  const itemsOf = (kind: PlanStep['kind']) => s.steps.filter(step => step.kind === kind)
    .flatMap(step => step.items.filter(item => held.has(item.symbol)).map(item => ({step, item})));
  itemsOf('missing').forEach(({step, item}) => notes.push({
    key: `price-${item.symbol}`, text: `${item.symbol}: no price today`, level: 'amber', tag: 'Context', tip: step.text, symbols: [item.symbol],
  }));
  itemsOf('level').forEach(({step, item}) => notes.push({
    key: `level-${item.symbol}`, text: `${item.symbol} ${item.label ?? 'up'}: at your level`, level: 'amber', tag: 'Tested', tip: step.text, symbols: [item.symbol],
  }));
  // One chip a kind, its stocks named in it: a chip a stock was seven chips for one portfolio (a look, 2026-11-29).
  const soon = s.held.flatMap(symbol => {
    const days = s.resultsIn?.[symbol];
    return days !== undefined && days >= 0 && days <= RESULTS_DAYS ? [{symbol, days}] : [];
  }).sort((a, b) => a.days - b.days || a.symbol.localeCompare(b.symbol));
  if (soon.length) {
    notes.push({
      key: 'results', text: `Results soon: ${soon.map(it => `${it.symbol} ${it.days}d`).join(', ')}`, level: 'amber', tag: 'Context',
      symbols: soon.map(it => it.symbol),
      tip: 'Results within 3 weeks: the price often jumps on the day, either way. An event risk, not a tested signal.',
    });
  }
  const beyond = (s.beyondTests ?? []).filter(symbol => held.has(symbol)).sort();
  if (beyond.length) {
    notes.push({
      key: 'beyond', text: `Beyond the tests: ${beyond.join(', ')}`, level: 'amber', tag: 'Tested', symbols: beyond,
      tip: `${beyond.length === 1 ? 'It' : 'Each'} dropped further or swings more than 19 in 20 of the tested stocks: the tested cases fit ` +
        `${beyond.length === 1 ? 'it' : 'them'} less well.`,
    });
  }
  return notes;
}
