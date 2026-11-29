import {ChartSeries} from "../api/microsoft-money.service";
import {oneBetOf, OneBet, Weighted} from "./concentration";
import {Fact} from "./recommendations";

/**
 * Two figures of "Your mix", the answer to the ticks in "Could add": how many separate bets the stocks moved like
 * over the past year, and the sector most of the money is in, for the portfolio today and after the ticked stocks
 * are bought with what the cash gives them. Facts about the past year, the same measure as "Moved like" and "Most
 * money in" beside "What you own" (concentration.ts); not a tested signal. Nothing while nothing would be bought.
 *
 * @param held  the stocks held, each with what it is worth today
 * @param added the ticked stocks, each with the money it would get; one that is held gets it on top of its value
 */
export function mixFacts(held: Weighted[], added: Weighted[], market?: ChartSeries): Fact[] {
  const buying = added.filter(it => it.value > 0);
  if (!buying.length) {
    return [];
  }
  const after = new Map<string, Weighted>();
  [...held, ...buying].forEach(it => {
    const symbol = it.stock.quote?.symbol ?? '';
    const there = after.get(symbol);
    after.set(symbol, there ? {stock: there.stock, value: there.value + it.value} : it);
  });
  const today = oneBetOf(held, market), then = oneBetOf([...after.values()], market);
  const facts: Fact[] = [];
  const bets = beside(betsSaid(today, true), betsSaid(then, !betsSaid(today)), ', ');
  if (bets) {
    facts.push({label: 'Moved like', value: bets, tip: BETS_TIP});
  }
  const sector = sectorsSaid(today, then);
  if (sector) {
    facts.push({label: 'Most money in', value: sector, tip: SECTOR_TIP});
  }
  return facts;
}

const BETS_TIP = 'How many separate bets the stocks moved like over the past year, today and after the ticked stocks are ' +
  'bought with what your cash gives them: 1 when they move as one. A fact about the past year, not a tested signal.';
const SECTOR_TIP = 'The sector that holds most of the money, and its share, today and after the ticked stocks are bought ' +
  'with what your cash gives them. The share is of what your stocks are worth, cash not counted: "% of total" counts it.';

// The first figure says what it counts ("about 2 bets today, about 3 after"): a review read "Moved like about 2"
// without its noun.
function betsSaid(bet: OneBet, noun = false): string {
  if (bet.bets === undefined) {
    return '';
  }
  const count = Math.round(bet.bets);
  return count <= 1 ? '1 bet' : `about ${count}${noun ? ' bets' : ''}`;
}

const percent = (share: number): string => `${Math.round(share * 100)}%`;

function sectorsSaid(today: OneBet, then: OneBet): string {
  const before = today.topSector, after = then.topSector;
  if (!after) {
    return before ? `${before.name} ${percent(before.share)} today` : '';
  }
  if (!before) {
    return `${after.name} ${percent(after.share)} after`;
  }
  return before.name === after.name
    ? `${before.name} ${percent(before.share)} today, ${percent(after.share)} after`
    : `${before.name} ${percent(before.share)} today; ${after.name} ${percent(after.share)} after`;
}

function beside(today: string, after: string, between: string): string {
  if (!after) {
    return today ? `${today} today` : '';
  }
  return today ? `${today} today${between}${after} after` : `${after} after`;
}
