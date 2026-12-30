import {waitingFor} from "./waiting-for";
import {computeSignal} from "./signal";
import {flatCloses, makeStock, NOW, reportedQuarters, StockSpec} from "./testing/fixtures";

/** A company growing by its sales, unless told otherwise, with a year of prices. */
const stockAt = (price: number, o: StockSpec = {}) => makeStock({
  price, high52: 100, quarters: reportedQuarters(8, {baseRevenue: 100, latestRevenue: 120}), closes: flatCloses(250, price), ...o,
});
const waits = (price: number, o: StockSpec = {}) => {
  const stock = stockAt(price, o);
  return waitingFor(stock, computeSignal(stock, NOW));
};

describe('waitingFor (what would make a WATCH stock a DIP)', () => {
  it('gives the price at which the drop is enough, and how far it is from today\'s', () => {
    const it = waits(92);
    expect(it?.kind === 'price' && it.price).toBe(85);
    expect(it?.kind === 'price' && it.fallPercent).toBeCloseTo(7.609, 2);
  });

  // The figure is the mark's own: at the price printed the rule must say DIP, and one step above it must not.
  it('is the highest price, to the cent, at which the rule itself says DIP', () => {
    for (const high of [100, 33.33, 7.77, 1234.56, 212.19, 19.99, 0.97, 0.4321]) {
      const step = high < 1 ? 0.0001 : 0.01;
      const it = waits(high * 0.97, {high52: high});
      expect(it?.kind).withContext(`${high}`).toBe('price');
      const price = it?.kind === 'price' ? it.price : 0;
      expect(computeSignal(stockAt(price, {high52: high}), NOW)?.verdict).withContext(`at ${price}, high ${high}`).toBe('DIP');
      expect(computeSignal(stockAt(price + step, {high52: high}), NOW)?.verdict).withContext(`a step above ${price}, high ${high}`).toBe('WATCH');
    }
  });

  it('says that the year\'s highest price is not known where there is none to measure from', () => {
    expect(waits(92, {high52: 0})).toEqual({kind: 'no-high'});
  });

  // The past year's highest is then at least today's price: a price worked out from the older one is too low.
  it('gives no price where today\'s price is above the highest the data source gives', () => {
    expect(waits(120)).toEqual({kind: 'old-high'});
    expect(waits(100)).withContext('at the high itself').toEqual(jasmine.objectContaining({kind: 'price', price: 85}));
  });

  it('comes to an end on a price no stock has', () => {
    expect(waits(1e18, {high52: 1e18})?.kind).toBe('price');
  });

  it('is for a WATCH only: a DIP waits for nothing, and no price alone makes a PASS a DIP', () => {
    expect(waits(80)).toBeUndefined();
    expect(waits(92, {quarters: reportedQuarters(8, {baseRevenue: 100, latestRevenue: 100})})).toBeUndefined();
    expect(waitingFor(stockAt(92), null)).toBeUndefined();
  });
});
