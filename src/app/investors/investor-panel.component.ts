import {Component} from '@angular/core';
import {NgClass, NgForOf, NgIf} from '@angular/common';
import {FormsModule} from '@angular/forms';
import {MatAutocompleteModule} from '@angular/material/autocomplete';
import {SymbolSuggestComponent} from '../shared/symbol-suggest/symbol-suggest.component';
import {MicrosoftMoneyService, Stock} from '../api/microsoft-money.service';
import {getStocksInBatches} from '../screener/batch-load';
import {STOCK_LISTS, StockList} from '../screener/stock-lists';
import {
  Agreement, AGREEMENT_WORDS, byAgreement, CheckResult, Evaluation, EVALUATORS, Evaluator,
  Verdict, VERDICT_WORDS,
} from './evaluators';
import {Finding, findings} from './investor-evidence';
import {BET_KINDS, BetKind, betKindsOf} from './bet-kind';
import {Voice, VoiceDef, VoicePanel, voicePanelOf, VOICES} from './voices';
import {MORE_EVALUATORS, overlapAll} from './evaluators-more';

type Row = { stock: Stock, symbol: string, name: string, price?: number, belowHigh?: number, panel: VoicePanel, bets: BetKind[] };
type State = 'idle' | 'loading' | 'done' | 'error';
type Filter = 'all' | Agreement;

/**
 * /investors: five investors' checklists applied to a list of stocks, and where they agree.
 * What the pre-registered tests found is said at the top (investor-evidence.ts). The rules are in evaluators.ts,
 * their reasons in docs/investor-evaluators.md and docs/investor-research.md.
 */
@Component({
  selector: 'app-investor-panel',
  standalone: true,
  imports: [NgIf, NgForOf, NgClass, FormsModule, MatAutocompleteModule, SymbolSuggestComponent],
  templateUrl: './investor-panel.component.html',
  styleUrls: ['./investor-panel.component.scss'],
})
export class InvestorPanelComponent {
  readonly lists: StockList[] = STOCK_LISTS;
  /** All seven checklists: the five tested ones, then O'Neil and Piotroski (untested). */
  readonly investors: Evaluator[] = [...EVALUATORS, ...(MORE_EVALUATORS as unknown as Evaluator[])];
  readonly voices: VoiceDef[] = VOICES;
  readonly overlap = overlapAll(this.investors);
  readonly verdictWords = VERDICT_WORDS;
  readonly agreementWords = AGREEMENT_WORDS;
  readonly findings: Finding[] = findings();
  readonly betKinds: BetKind[] = BET_KINDS;
  readonly filters: { value: Filter, label: string }[] = [
    {value: 'all', label: 'All'},
    {value: 'agree-buy', label: AGREEMENT_WORDS['agree-buy']},
    {value: 'lean-buy', label: AGREEMENT_WORDS['lean-buy']},
    {value: 'split', label: AGREEMENT_WORDS['split']},
    {value: 'lean-avoid', label: AGREEMENT_WORDS['lean-avoid']},
    {value: 'agree-avoid', label: AGREEMENT_WORDS['agree-avoid']},
  ];

  selectedListLabel: string | null = this.lists[0].label;
  customSymbols = '';
  state: State = 'idle';
  errorMessage = '';
  rows: Row[] = [];
  filter: Filter = 'all';
  /** The symbol whose checks are open, if any. */
  open: string | null = null;
  showLooksFor = false;

  constructor(private readonly money: MicrosoftMoneyService) {}

  get symbols(): string[] {
    if (this.selectedListLabel) {
      return this.lists.find(l => l.label === this.selectedListLabel)?.symbols ?? [];
    }
    return [...new Set(this.customSymbols.split(/[\s,]+/).map(s => s.trim().toUpperCase()).filter(s => s.length > 0))];
  }

  get canAsk(): boolean {
    return this.state !== 'loading' && this.symbols.length > 0;
  }

  get shown(): Row[] {
    return this.filter === 'all' ? this.rows : this.rows.filter(r => r.panel.agreement === this.filter);
  }

  count(filter: Filter): number {
    return filter === 'all' ? this.rows.length : this.rows.filter(r => r.panel.agreement === filter).length;
  }

  ask(): void {
    const symbols = this.symbols;
    if (symbols.length === 0) return;
    this.state = 'loading';
    this.rows = [];
    this.open = null;
    this.errorMessage = '';
    getStocksInBatches(symbols, this.money).subscribe({
      next: stocks => {
        this.rows = stocks
          .filter(stock => !!stock?.quote)
          .map(stock => ({
            stock,
            symbol: stock.quote.symbol,
            name: stock.quote.shortName || stock.quote.displayName,
            price: stock.quote.price,
            belowHigh: stock.quote.price52wHigh > 0
              ? Math.max(0, (stock.quote.price52wHigh - stock.quote.price) / stock.quote.price52wHigh * 100) : undefined,
            panel: voicePanelOf(stock),
          }))
          .map(row => ({...row, bets: betKindsOf(row.panel)}))
          .sort((a, b) => byAgreement(a.panel, b.panel) || a.symbol.localeCompare(b.symbol));
        this.state = 'done';
      },
      error: err => {
        console.error('Investor panel fetch error', err);
        this.errorMessage = 'Could not load the stocks. Check your connection and try again.';
        this.state = 'error';
      },
    });
  }

  onPresetChange(label: string): void {
    this.selectedListLabel = label || null;
    if (label) this.customSymbols = '';
  }

  onCustomChange(): void {
    if (this.customSymbols.trim()) this.selectedListLabel = null;
  }

  toggle(symbol: string): void {
    this.open = this.open === symbol ? null : symbol;
  }

  verdictClass(verdict: Verdict): string {
    return `verdict-${verdict}`;
  }

  agreementClass(agreement: Agreement): string {
    return `agreement-${agreement}`;
  }

  mark(result: CheckResult): string {
    return result === 'pass' ? '✓' : result === 'fail' ? '✗' : '?';
  }

  markWord(result: CheckResult): string {
    return result === 'pass' ? 'passes' : result === 'fail' ? 'fails' : 'can\'t check';
  }

  voiceOf(row: Row, voice: VoiceDef): Voice {
    return row.panel.voices.find(v => v.def.id === voice.id)!;
  }

  /** "5/7" for one checklist; "Buffett 5/6 · Munger 6/7" for the two together. */
  scoreOf(voice: Voice): string {
    const known = voice.parts.filter(p => p.known > 0);
    if (voice.parts.length === 1) return known.length ? `${known[0].passed}/${known[0].known}` : '';
    return known.map(p => `${p.investor === 'buffett' ? 'B' : 'M'} ${p.passed}/${p.known}`).join(' · ');
  }

  evaluationOf(row: Row, investor: Evaluator): Evaluation {
    return row.panel.evaluations.find(e => e.investor === investor.id)!;
  }

  dots(n: number): string {
    return '●'.repeat(n);
  }

  trackRow(_: number, row: Row): string {
    return row.symbol;
  }
}
