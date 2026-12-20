/**
 * How the app asks FRED (the St. Louis Fed's public data) for an economic series, and how its answer is read. No
 * Angular here, so the reading can be tested on its own. The path goes through the proxy table (proxy.conf.json,
 * "/fred"); FRED's chart download needs no key.
 */

/** One FRED series: days (YYYY-MM-DD) and values, oldest first, with FRED's empty days left out. */
export type FredSeries = { id: string, dates: string[], values: number[] };

/** The series the Signals page reads. */
export const FRED_IDS = {
  /** Moody's Baa corporate bond yield minus the 10-year Treasury yield, in percentage points: credit stress. */
  credit: 'BAA10Y',
  /** 10-year minus 3-month Treasury yield, in percentage points: below 0 the yield curve is inverted. */
  curve: 'T10Y3M',
  /** The Sahm rule recession indicator (real-time), monthly. */
  sahm: 'SAHMREALTIME',
  /** The VIX, CBOE's index of expected market swings. */
  vix: 'VIXCLS',
  /** 10-year Treasury yield, in %. */
  y10: 'DGS10',
  /** WTI crude oil, dollars a barrel. */
  oil: 'DCOILWTICO',
  /** The broad trade-weighted dollar index. */
  usd: 'DTWEXBGS',
  /** 3-month Treasury bill rate, in %: the return of cash. */
  bill: 'DTB3',
} as const;

export type FredKey = keyof typeof FRED_IDS;

/** The CSV download of one series from a day on (YYYY-MM-DD). */
export function fredPath(id: string, from: string): string {
  return `/fred/graph/fredgraph.csv?id=${encodeURIComponent(id)}&cosd=${from}`;
}

/**
 * The CSV FRED sends: a header line ("observation_date,BAA10Y"), then one "day,value" line a day. A holiday has an
 * empty value (older files wrote "."): such days are left out. Anything that is not such a file reads as no data.
 */
export function parseFredCsv(id: string, text: string): FredSeries {
  const dates: string[] = [];
  const values: number[] = [];
  const lines = String(text ?? '').split(/\r?\n/);
  for (let i = 1; i < lines.length; i++) {
    const [day, raw] = lines[i].split(',');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day ?? '') || raw === undefined || raw.trim() === '' || raw.trim() === '.') {
      continue;
    }
    const value = Number(raw);
    if (Number.isFinite(value)) {
      dates.push(day);
      values.push(value);
    }
  }
  return {id, dates, values};
}

/** The value on a day, or on the last day before it that has one. Undefined before the series starts. */
export function fredOnOrBefore(series: FredSeries | undefined, day: string): number | undefined {
  if (!series || series.dates.length === 0 || series.dates[0] > day) {
    return undefined;
  }
  let lo = 0, hi = series.dates.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (series.dates[mid] <= day) lo = mid; else hi = mid - 1;
  }
  return series.values[lo];
}

/** A day (YYYY-MM-DD) `months` months before another, for "3 months ago" and "10 years ago". */
export function monthsBefore(day: string, months: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  const target = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d.getUTCDate(), lastDay));
  return target.toISOString().slice(0, 10);
}
