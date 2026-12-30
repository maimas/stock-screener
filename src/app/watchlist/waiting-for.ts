import type {Stock} from "../api/microsoft-money.service";
import {DIP_PERCENT, percentBelow52wHigh, Signal} from "./signal";

/**
 * What a WATCH stock is waiting for. The mark has two conditions (signal.ts): growing, which a WATCH meets, and a drop
 * of 15% or more from the highest price of the past year, which it misses. So price alone decides, and there is one
 * price at which the rule says DIP. A PASS misses the growth, which no price changes: nothing is said of it here.
 */
export type Waiting =
  /** `price`: the highest price at which the drop is enough; `fallPercent`: how far under today's price that is. */
  | { kind: 'price', price: number, fallPercent: number }
  /** The highest price of the past year is not known: no drop can be measured, at any price. */
  | { kind: 'no-high' }
  /** Today's price is above the highest the data source gives, so that one is out of date and no price can rest on it. */
  | { kind: 'old-high' };

export function waitingFor(stock: Stock, signal: Signal): Waiting | undefined {
  if (signal?.verdict !== 'WATCH') {
    return undefined;
  }
  const today = stock.quote?.price, high = stock.quote?.price52wHigh;
  if (signal.belowHigh === undefined || typeof today !== 'number' || typeof high !== 'number') {
    return {kind: 'no-high'};
  }
  if (today > high) {
    return {kind: 'old-high'};
  }
  // To the cent as prices are quoted (under a dollar, four decimals), and asked of the rule itself, so that the price
  // printed is one at which the mark changes: rounding may land a step to either side.
  const steps = high * (1 - DIP_PERCENT / 100) < 1 ? 10_000 : 100;
  const enough = (step: number) => (percentBelow52wHigh({...stock, quote: {...stock.quote!, price: step / steps}}) ?? 0) >= DIP_PERCENT;
  let step = Math.round(high * (1 - DIP_PERCENT / 100) * steps) + 1;
  for (let tries = 0; tries < 3 && !enough(step); tries++) {
    step--;
  }
  const price = step / steps;
  return {kind: 'price', price, fallPercent: (1 - price / today) * 100};
}
