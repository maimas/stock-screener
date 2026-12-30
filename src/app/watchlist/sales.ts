/**
 * What was sold: one record a sale, kept in the portfolio it was sold from (positions.ts), so that saving, Undo and
 * the file of an export carry it with the holdings. The result is worked out from the two prices and never kept, so
 * the two cannot disagree. Nothing here judges a sale: it is what happened.
 */
import type {Portfolio, Position} from "./positions";

export type Sale = {
  symbol: string
  shares: number
  /** Price sold at, per share. */
  price: number
  /** Average price that had been paid per share. */
  paid: number
  /** Day sold, YYYY-MM-DD. */
  day: string
  /** Day bought, when the holding had one: the average day its money went in. */
  bought?: string
};

/** The record of a sale of some shares of a holding. */
export function saleOf(held: Position, shares: number, price: number, day: string): Sale {
  return {symbol: held.symbol, shares, price, paid: held.price, day, ...(held.day ? {bought: held.day} : {})};
}

/** What is wrong with the price or the day of a sale being entered, in words for the form; undefined for nothing. */
export function saleEntryProblem(price: number | undefined, day: string, today: string): string | undefined {
  if (!isPositive(price)) {
    return 'Enter the price you sold at.';
  }
  if (!isDay(day)) {
    return 'Enter the day you sold.';
  }
  return day > today ? 'The day you sold cannot be in the future.' : undefined;
}

export function withSale(portfolio: Portfolio, sale: Sale): Portfolio {
  return {...portfolio, sales: [...portfolio.sales ?? [], sale]};
}

/** Takes one record out, by its place in the list. The holding and the cash stay as they are. */
export function withoutSale(portfolio: Portfolio, index: number): Portfolio {
  const {sales, ...rest} = portfolio;
  const left = (sales ?? []).filter((_, i) => i !== index);
  return left.length ? {...rest, sales: left} : rest;
}

export type SaleRow = {
  sale: Sale
  /** Its place in the portfolio's list. */
  index: number
  result: number
  /** The result as % of what the shares sold had cost. */
  resultPercent: number
  daysHeld?: number
};

/** The sales as they are listed: the newest first; of one day, the last recorded first. */
export function saleRows(sales: readonly Sale[]): SaleRow[] {
  return sales.map((sale, index) => {
    const days = sale.bought ? Math.round((Date.parse(sale.day) - Date.parse(sale.bought)) / 86_400_000) : -1;
    return {
      sale, index, result: (sale.price - sale.paid) * sale.shares, resultPercent: (sale.price - sale.paid) / sale.paid * 100,
      // The day of a holding bought in parts is an average, which can fall after a sale of its first part.
      ...(days >= 0 ? {daysHeld: days} : {}),
    };
  }).sort((a, b) => b.sale.day.localeCompare(a.sale.day) || b.index - a.index);
}

/** All sales together; undefined without any. `up`: how many sold for more than was paid. */
export function salesTotal(sales: readonly Sale[]): { count: number, result: number, resultPercent: number, up: number } | undefined {
  if (!sales.length) {
    return undefined;
  }
  const result = sales.reduce((sum, it) => sum + (it.price - it.paid) * it.shares, 0);
  const cost = sales.reduce((sum, it) => sum + it.paid * it.shares, 0);
  return {count: sales.length, result, resultPercent: result / cost * 100, up: sales.filter(it => it.price > it.paid).length};
}

/**
 * The sales as a file holds them, or undefined when one cannot be read. They are records like the holdings: the file is
 * then refused, because reading it without that sale would lose it at the next save.
 */
export function parseSales(raw: unknown): Sale[] | undefined {
  if (!Array.isArray(raw)) {
    return undefined;
  }
  const sales: Sale[] = [];
  for (const it of raw) {
    if (!it || typeof it !== 'object' || typeof it.symbol !== 'string' || !it.symbol.trim() || !isPositive(it.shares) || !isPositive(it.price)
        || !isPositive(it.paid) || !isDay(it.day) || (it.bought !== undefined && !isDay(it.bought))) {
      return undefined;
    }
    sales.push({symbol: it.symbol, shares: it.shares, price: it.price, paid: it.paid, day: it.day, ...(it.bought ? {bought: it.bought} : {})});
  }
  return sales;
}

function isDay(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !isNaN(Date.parse(value));
}

function isPositive(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0;
}
