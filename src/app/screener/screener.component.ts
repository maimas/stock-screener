import {Component} from '@angular/core';
import {DecimalPipe, NgForOf, NgIf} from '@angular/common';
import {FormsModule} from '@angular/forms';
import {MatAutocompleteModule} from '@angular/material/autocomplete';
import {SymbolSuggestComponent} from '../shared/symbol-suggest/symbol-suggest.component';
import {concat, Observable, reduce} from 'rxjs';
import {MicrosoftMoneyService, Stock} from '../api/microsoft-money.service';
import {DipCandidatesComponent, MarkCounts} from '../watchlist/dip-candidates/dip-candidates.component';
import {applyScreenCriteria, DEFAULT_CRITERIA, ScreenCriteria, ScreenResult, VolatilityFilter} from './screen-criteria';
import {STOCK_LISTS, StockList} from './stock-lists';

const BATCH_SIZE = 10;

function chunk<T>(items: T[], size: number): T[][] {
  const batches: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    batches.push(items.slice(i, i + size));
  }
  return batches;
}

function getStocksInBatches(symbols: string[], service: MicrosoftMoneyService): Observable<Stock[]> {
  const batches = chunk(symbols, BATCH_SIZE);
  return concat(...batches.map(b => service.getStocks(b))).pipe(
    reduce((acc: Stock[], batch: Stock[]) => [...acc, ...batch], [])
  );
}

type ScreenState = 'idle' | 'loading' | 'done' | 'error';

@Component({
  selector: 'app-screener',
  standalone: true,
  imports: [NgIf, NgForOf, DecimalPipe, FormsModule, MatAutocompleteModule, DipCandidatesComponent, SymbolSuggestComponent],
  templateUrl: './screener.component.html',
  styleUrls: ['./screener.component.scss'],
})
export class ScreenerComponent {
  readonly lists: StockList[] = STOCK_LISTS;

  /** The preset list the user chose, or null when using custom symbols. */
  selectedListLabel: string | null = this.lists[0].label;

  /** Raw textarea input for custom symbols (comma or newline separated). */
  customSymbols = '';

  criteria: ScreenCriteria = {...DEFAULT_CRITERIA};

  state: ScreenState = 'idle';
  errorMessage = '';

  result: ScreenResult | null = null;

  get marks(): MarkCounts {
    if (!this.result) return {dipBuy: 0, watch: 0, pass: 0, none: 0};
    return this.result.counts;
  }

  get matchCount(): number {
    return this.result?.candidates.length ?? 0;
  }

  get totalCount(): number {
    return this.result?.total ?? 0;
  }

  get loading(): boolean {
    return this.state === 'loading';
  }

  constructor(private readonly money: MicrosoftMoneyService) {}

  get symbolsToScreen(): string[] {
    if (this.selectedListLabel) {
      return this.lists.find(l => l.label === this.selectedListLabel)?.symbols ?? [];
    }
    return this.customSymbols
      .split(/[\s,]+/)
      .map(s => s.trim().toUpperCase())
      .filter(s => s.length > 0);
  }

  get canScreen(): boolean {
    return !this.loading && this.symbolsToScreen.length > 0;
  }

  screen(): void {
    const symbols = this.symbolsToScreen;
    if (symbols.length === 0) return;

    this.state = 'loading';
    this.result = null;
    this.errorMessage = '';

    getStocksInBatches(symbols, this.money).subscribe({
      next: stocks => {
        this.result = applyScreenCriteria(stocks, this.criteria);
        this.state = 'done';
      },
      error: err => {
        console.error('Screener fetch error', err);
        this.errorMessage = 'Could not load prices. Check your connection and try again.';
        this.state = 'error';
      },
    });
  }

  retry(): void {
    this.screen();
  }

  onPresetChange(label: string): void {
    this.selectedListLabel = label || null;
    if (label) this.customSymbols = '';
  }

  onCustomChange(): void {
    if (this.customSymbols.trim()) {
      this.selectedListLabel = null;
    }
  }

  volatilityOptions: Array<{ value: VolatilityFilter; label: string }> = [
    {value: 'all', label: 'All'},
    {value: 'low', label: 'Calm only'},
    {value: 'high', label: 'Volatile only'},
  ];
}
