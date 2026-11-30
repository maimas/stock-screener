import {Injectable} from '@angular/core';
import {HttpClient} from '@angular/common/http';
import {catchError, from, map, mergeMap, Observable, of, shareReplay, toArray} from 'rxjs';
import {Payment, paymentsOf, yahooSymbol} from '../watchlist/dividends';

/** How many symbols are asked at once: Yahoo turns away a burst. */
const AT_ONCE = 4;

/** Yahoo's price history of the past year, with its dividends; a quarter a point keeps the answer small. */
export function dividendsPath(symbol: string): string {
  return `/yahoo/v8/finance/chart/${encodeURIComponent(yahooSymbol(symbol))}?range=1y&interval=3mo&events=div`;
}

/**
 * The dividends of the past year, per symbol, from Yahoo (through the `/yahoo` route of proxy.conf.json): MSN, where
 * the prices come from, has no record of them. Each symbol is asked once while the page is open (they change once a
 * quarter). A symbol whose answer did not come is left out, and is asked again next time: the page then estimates
 * its dividends from its yield (dividends.ts).
 */
@Injectable({providedIn: 'root'})
export class DividendsService {
  private asked = new Map<string, Observable<Payment[] | undefined>>();

  constructor(private http: HttpClient) {
  }

  /** The payments of each symbol that loaded, by symbol. Never fails: a symbol that did not load is just not in it. */
  payments(symbols: string[]): Observable<Map<string, Payment[]>> {
    return from([...new Set(symbols)]).pipe(
      mergeMap(symbol => this.one(symbol).pipe(map(payments => [symbol, payments] as const)), AT_ONCE),
      toArray(),
      map(all => new Map(all.flatMap(([symbol, payments]) => payments ? [[symbol, payments] as [string, Payment[]]] : []))),
    );
  }

  private one(symbol: string): Observable<Payment[] | undefined> {
    let answer = this.asked.get(symbol);
    if (!answer) {
      answer = this.http.get<unknown>(dividendsPath(symbol)).pipe(
        map(paymentsOf),
        catchError(error => {
          console.warn(`Dividends of ${symbol} unavailable`, error?.status ?? error);
          this.asked.delete(symbol);
          return of(undefined);
        }),
        shareReplay(1),
      );
      this.asked.set(symbol, answer);
    }
    return answer;
  }
}
