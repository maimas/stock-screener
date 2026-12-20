import {Component, OnInit} from '@angular/core';
import {DecimalPipe, NgClass, NgForOf, NgIf} from '@angular/common';
import {FormsModule} from '@angular/forms';
import {MatAutocompleteModule} from '@angular/material/autocomplete';
import {catchError, concat, forkJoin, map, Observable, of, reduce, shareReplay, switchMap} from 'rxjs';
import {SymbolSuggestComponent} from '../shared/symbol-suggest/symbol-suggest.component';
import {ChartData, ChartSeries, MicrosoftMoneyService, Stock} from '../api/microsoft-money.service';
import {SPY_ID} from '../api/msn-requests';
import {FredKey, FredSeries, monthsBefore} from '../api/fred';
import {chunk, getStocksInBatches} from '../screener/batch-load';
import {STOCK_LISTS, StockList} from '../screener/stock-lists';
import {computeSignal, SignalVerdict} from '../watchlist/signal';
import {FredService} from './fred.service';
import {
  barsOf, Beta, buildRows, DISTRESS_SHARE, macroBetas, METRICS, MetricId, MIN_SECTOR_SIZE, readRegime, Regime,
  RegimeReading, SignalRow, SleeveId, SLEEVES, WEIGHTS,
} from './research-signals';

type State = 'idle' | 'loading' | 'done' | 'error';
type SortKey = 'score' | SleeveId | 'swing' | 'beta';
type Backdrop = { fred: Partial<Record<FredKey, FredSeries>>, marketReturn12m?: number, spyWeekly?: ChartSeries, reading: RegimeReading };

type Row = SignalRow & {
  symbol: string,
  mark?: SignalVerdict,
  /** The swing now against the year's: 1.3 = 30% bigger than usual. */
  swingRatio?: number,
  marketBeta?: Beta,
  labels: string[],
};

const REGIME_WORDS: Record<Regime, { title: string, line: string }> = {
  calm: {title: 'Calm', line: 'No warning sign is on: the score uses its normal weights.'},
  caution: {title: 'Caution', line: 'One warning sign is on: quality counts more and value less in the score.'},
  stress: {title: 'Stress', line: 'Warning signs are on: momentum counts half, quality most, and twice as many weak companies are left out.'},
};

/**
 * /signals: research signals for a list of stocks. A composite score (momentum, quality, value, capital), the market
 * backdrop that sets its weights, how much each stock swings now, and what moves it (rates, credit, oil, the dollar).
 * Untested in this app, and said so. The logic is in research-signals.ts; the design in docs/research-signals.md.
 */
@Component({
  selector: 'app-signals',
  standalone: true,
  imports: [NgIf, NgForOf, NgClass, DecimalPipe, FormsModule, MatAutocompleteModule, SymbolSuggestComponent],
  templateUrl: './signals.component.html',
  styleUrls: ['./signals.component.scss'],
})
export class SignalsComponent implements OnInit {
  readonly lists: StockList[] = STOCK_LISTS;
  readonly sleeves = SLEEVES;
  /** The sleeves with data from this source: Expectations has none and is shown as missing. */
  readonly shownSleeves = SLEEVES.filter(s => s.id !== 'expectations');
  readonly metrics = METRICS;
  readonly weights = WEIGHTS;
  readonly regimeWords = REGIME_WORDS;
  readonly minSectorSize = MIN_SECTOR_SIZE;
  readonly distressShare = DISTRESS_SHARE;

  selectedListLabel: string | null = this.lists[0].label;
  customSymbols = '';
  state: State = 'idle';
  errorMessage = '';
  rows: Row[] = [];
  sortKey: SortKey = 'score';
  open: string | null = null;
  showHow = false;

  backdrop?: Backdrop;
  backdropLoading = true;
  private backdrop$!: Observable<Backdrop>;

  constructor(private readonly money: MicrosoftMoneyService, private readonly fred: FredService) {}

  ngOnInit(): void {
    const today = new Date().toISOString().slice(0, 10);
    this.backdrop$ = forkJoin({
      fred: this.fred.all(monthsBefore(today, 123)),
      spy: this.money.getIndexHistory(),
      spyWeekly: this.money.getWeeklyCharts([SPY_ID]).pipe(
        map(charts => charts.find(c => c?.instrumentId === SPY_ID)?.series),
        catchError(() => of(undefined)),
      ),
    }).pipe(
      map(({fred, spy, spyWeekly}) => {
        const bars = barsOf(spy);
        const marketReturn12m = bars.length > 200 ? bars[bars.length - 1].close / bars[0].close - 1 : undefined;
        return {fred, marketReturn12m, spyWeekly, reading: readRegime(fred, marketReturn12m)};
      }),
      shareReplay(1),
    );
    this.backdrop$.subscribe(b => {
      this.backdrop = b;
      this.backdropLoading = false;
    });
  }

  /** The backdrop whose weights the score uses: calm when no trigger could be read. */
  get regime(): Regime {
    return this.backdrop?.reading.regime ?? 'calm';
  }

  get symbols(): string[] {
    if (this.selectedListLabel) {
      return this.lists.find(l => l.label === this.selectedListLabel)?.symbols ?? [];
    }
    return [...new Set(this.customSymbols.split(/[\s,]+/).map(s => s.trim().toUpperCase()).filter(s => s.length > 0))];
  }

  get canAsk(): boolean {
    return this.state !== 'loading' && this.symbols.length > 0;
  }

  get scoredCount(): number {
    return this.rows.filter(r => r.scored?.score !== undefined).length;
  }

  get sorted(): Row[] {
    const value = (r: Row): number | undefined => {
      switch (this.sortKey) {
        case 'score': return r.scored?.score;
        case 'swing': return r.facts.ewma?.now;
        case 'beta': return r.marketBeta?.beta;
        default: return r.scored?.sleeves[this.sortKey];
      }
    };
    return [...this.rows].sort((a, b) => {
      if (!!a.leftOut !== !!b.leftOut) return a.leftOut ? 1 : -1;
      const va = value(a), vb = value(b);
      if (va === undefined || vb === undefined) return va === vb ? a.symbol.localeCompare(b.symbol) : va === undefined ? 1 : -1;
      return vb - va || a.symbol.localeCompare(b.symbol);
    });
  }

  ask(): void {
    const symbols = this.symbols;
    if (symbols.length === 0) return;
    this.state = 'loading';
    this.rows = [];
    this.open = null;
    this.errorMessage = '';
    getStocksInBatches(symbols, this.money).pipe(
      switchMap(stocks => forkJoin({stocks: of(stocks), weekly: this.weeklyOf(stocks), backdrop: this.backdrop$})),
    ).subscribe({
      next: ({stocks, weekly, backdrop}) => {
        this.rows = this.rowsOf(stocks, weekly, backdrop);
        this.state = 'done';
      },
      error: err => {
        console.error('Signals fetch error', err);
        this.errorMessage = 'Could not load the stocks. Check your connection and try again.';
        this.state = 'error';
      },
    });
  }

  private weeklyOf(stocks: Stock[]): Observable<Map<string, ChartSeries>> {
    const ids = stocks.map(s => s.instrumentId).filter(id => !!id);
    if (ids.length === 0) return of(new Map());
    return concat(...chunk(ids, 10).map(batch => this.money.getWeeklyCharts(batch).pipe(catchError(() => of([] as ChartData[]))))).pipe(
      reduce((acc, charts) => {
        charts.forEach(c => { if (c?.instrumentId && c.series) acc.set(c.instrumentId, c.series); });
        return acc;
      }, new Map<string, ChartSeries>()),
    );
  }

  private rowsOf(stocks: Stock[], weekly: Map<string, ChartSeries>, backdrop: Backdrop): Row[] {
    const regime = backdrop.reading.regime ?? 'calm';
    return buildRows(stocks, regime, backdrop.marketReturn12m).map(row => {
      const betas = macroBetas(weekly.get(row.stock.instrumentId), backdrop.spyWeekly, backdrop.fred);
      const ewma = row.facts.ewma;
      let mark: SignalVerdict | undefined;
      try {
        mark = computeSignal(row.stock)?.verdict;
      } catch {
        mark = undefined;
      }
      return {
        ...row,
        betas,
        symbol: row.facts.symbol,
        mark,
        swingRatio: ewma && ewma.year > 0 ? ewma.now / ewma.year : undefined,
        marketBeta: betas?.factors.find(f => f.factor === 'market'),
        labels: (betas?.factors ?? []).filter(f => f.factor !== 'market' && f.label).map(f => f.label!),
      };
    });
  }

  onPresetChange(label: string): void {
    this.selectedListLabel = label || null;
    if (label) this.customSymbols = '';
  }

  onCustomChange(): void {
    if (this.customSymbols.trim()) this.selectedListLabel = null;
  }

  sortBy(key: SortKey): void {
    this.sortKey = key;
  }

  toggle(symbol: string): void {
    this.open = this.open === symbol ? null : symbol;
  }

  trackRow(_: number, row: Row): string {
    return row.symbol;
  }

  /** good / mid / weak, for a 0-100 rank. */
  band(value: number | undefined): string {
    return value === undefined ? 'none' : value >= 67 ? 'good' : value <= 33 ? 'weak' : 'mid';
  }

  markClass(mark?: SignalVerdict): string {
    return mark === 'DIP BUY' ? 'mark-dip' : mark === 'WATCH' ? 'mark-watch' : mark === 'PASS' ? 'mark-pass' : '';
  }

  /** The weight each sleeve has now, rescaled over the sleeves that have data. */
  weightNow(sleeve: SleeveId): number | undefined {
    if (sleeve === 'expectations') return undefined;
    const w = WEIGHTS[this.regime];
    const total = this.shownSleeves.reduce((a, s) => a + w[s.id], 0);
    return Math.round(w[sleeve] / total * 100);
  }

  /** The figure behind a metric, as the reader would say it (lower-is-better figures shown as they are). */
  rawOf(row: Row, metric: MetricId): string | undefined {
    const i = row.facts.inputs;
    const pct = (v: number | undefined, sign = false) => v === undefined ? undefined : `${sign && v > 0 ? '+' : ''}${(v * 100).toFixed(1)}%`;
    switch (metric) {
      case 'mom': return pct(i.mom, true);
      case 'high52': return pct(i.high52);
      case 'gpa': return pct(i.gpa);
      case 'cfoa': return pct(i.cfoa);
      case 'safety': {
        const parts: string[] = [];
        if (i.lowLeverage !== undefined) parts.push(`debts ${(-i.lowLeverage * 100).toFixed(0)}% of assets`);
        if (i.steadyEarnings !== undefined) parts.push(`profit swings ±${(-i.steadyEarnings * 100).toFixed(1)} pts a year`);
        return parts.length ? parts.join(', ') : undefined;
      }
      case 'ebitdaEv': return pct(i.ebitdaEv);
      case 'ep': return pct(i.ep);
      case 'bm': return pct(i.bm);
      case 'negNsi': return i.negNsi === undefined ? undefined : pct(Math.exp(-i.negNsi) - 1, true);
      case 'negAssetGrowth': return i.negAssetGrowth === undefined ? undefined : pct(Math.exp(-i.negAssetGrowth) - 1, true);
      default: return undefined;
    }
  }

  factorName(beta: Beta): string {
    return {market: 'The market', y10: '10-year yield', credit: 'Credit stress', oil: 'Oil', usd: 'The dollar'}[beta.factor];
  }

  money$(v: number | undefined): string {
    if (v === undefined) return '–';
    if (v >= 1e12) return `$${(v / 1e12).toFixed(1)}T`;
    if (v >= 1e9) return `$${(v / 1e9).toFixed(1)}B`;
    return `$${(v / 1e6).toFixed(0)}M`;
  }
}
