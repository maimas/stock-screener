import {Injectable} from '@angular/core';
import {HttpClient} from '@angular/common/http';
import {catchError, forkJoin, map, Observable, of} from 'rxjs';
import {FRED_IDS, FredKey, fredPath, FredSeries, parseFredCsv} from '../api/fred';

/** Economic series from FRED (St. Louis Fed), through the app's proxy (proxy.conf.json, "/fred"). */
@Injectable({providedIn: 'root'})
export class FredService {
  constructor(private readonly http: HttpClient) {}

  /** One series from a day on (YYYY-MM-DD); undefined when FRED does not answer. */
  series(id: string, from: string): Observable<FredSeries | undefined> {
    return this.http.get(fredPath(id, from), {responseType: 'text'}).pipe(
      map(text => parseFredCsv(id, text)),
      map(series => series.values.length ? series : undefined),
      catchError(error => {
        console.warn(`FRED series ${id} unavailable`, error);
        return of(undefined);
      }),
    );
  }

  /** All the series the Signals page reads, from a day on; the ones that did not come are left out. */
  all(from: string): Observable<Partial<Record<FredKey, FredSeries>>> {
    const keys = Object.keys(FRED_IDS) as FredKey[];
    return forkJoin(keys.map(key => this.series(FRED_IDS[key], from))).pipe(
      map(list => {
        const out: Partial<Record<FredKey, FredSeries>> = {};
        list.forEach((series, i) => { if (series) out[keys[i]] = series; });
        return out;
      }),
    );
  }
}
