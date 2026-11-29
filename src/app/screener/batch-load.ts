import {concat, Observable, reduce} from 'rxjs';
import {MicrosoftMoneyService, Stock} from '../api/microsoft-money.service';

/** The data source refuses very long id lists, so a long list of symbols is asked for 10 at a time, one after another. */
const BATCH_SIZE = 10;

export function chunk<T>(items: T[], size: number): T[][] {
  const batches: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    batches.push(items.slice(i, i + size));
  }
  return batches;
}

export function getStocksInBatches(symbols: string[], service: MicrosoftMoneyService): Observable<Stock[]> {
  const batches = chunk(symbols, BATCH_SIZE);
  return concat(...batches.map(b => service.getStocks(b))).pipe(
    reduce((acc: Stock[], batch: Stock[]) => [...acc, ...batch], [])
  );
}
