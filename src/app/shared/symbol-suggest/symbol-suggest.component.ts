import {Component, EventEmitter, Input, OnDestroy, OnInit, Output, ViewChild} from '@angular/core';
import {NgForOf, NgIf} from '@angular/common';
import {MatAutocomplete, MatAutocompleteModule, MatAutocompleteSelectedEvent} from '@angular/material/autocomplete';
import {debounceTime, of, Subject, Subscription, switchMap} from 'rxjs';
import {MicrosoftMoneyService} from '../../api/microsoft-money.service';
import {SymbolSuggestion} from '../../api/msn-requests';

/** A stock the page already knows, offered from that list instead of the market's search. */
export type KnownStock = { symbol: string, name: string };

/** What separates symbols in a field that takes several: commas, spaces or new lines. */
const SEPARATOR = /[\s,]+/;

/**
 * The suggestions under a field where a stock symbol is typed. As the reader types a symbol or a part of a
 * company's name, it offers the stocks that fit; picking one puts its symbol in the field.
 *
 *   <input #field [matAutocomplete]="suggest.panel" ...>
 *   <app-symbol-suggest #suggest [for]="field" [multi]="true"></app-symbol-suggest>
 *
 * With [multi], the field holds several symbols and only the one being typed (the last) is completed; the pick
 * is followed by ", " so the next can be typed straight away. With [known], it offers from those stocks only (the
 * ones in the lists, say); without it, it asks the market's symbol search.
 */
@Component({
  selector: 'app-symbol-suggest',
  standalone: true,
  imports: [NgIf, NgForOf, MatAutocompleteModule],
  template: `
    <mat-autocomplete #panel="matAutocomplete" class="symbol-suggest-panel" panelWidth="min(420px, 92vw)"
                      (optionSelected)="onPicked($event)" (optionActivated)="active = !!$event.option"
                      (closed)="active = false">
      <mat-option *ngFor="let it of options; trackBy: bySymbol" [value]="valueFor(it.symbol)">
        <span class="sym">{{ it.symbol }}</span>
        <span class="name">{{ it.name }}</span>
        <span class="exchange" *ngIf="it.exchange">{{ it.exchange }}</span>
      </mat-option>
    </mat-autocomplete>
  `,
  styles: [`
    :host { display: contents; }
    .sym { display: inline-block; min-width: 4.5em; font-weight: 600; font-variant-numeric: tabular-nums; }
    .name { opacity: .85; }
    .exchange { margin-left: .5em; font-size: .8em; opacity: .55; }
  `],
})
export class SymbolSuggestComponent implements OnInit, OnDestroy {
  /** The field the suggestions are for. */
  @Input({required: true}) for!: HTMLInputElement | HTMLTextAreaElement;
  /** The field holds several symbols; the last one is the one completed. */
  @Input() multi = false;
  /** Offer from these stocks only, instead of the market's search. */
  @Input() known?: readonly KnownStock[];
  /** Symbols not worth offering (already in the list, say). */
  @Input() exclude: readonly string[] = [];
  /** A stock was picked from the suggestions: its symbol. */
  @Output() picked = new EventEmitter<string>();

  @ViewChild('panel', {static: true}) panel!: MatAutocomplete;

  options: SymbolSuggestion[] = [];
  /** An option is highlighted, so Enter picks it rather than doing what Enter does in the field. */
  active = false;
  private pickedAt = 0;
  private readonly typed = new Subject<string>();
  private sub?: Subscription;
  private readonly onInput = () => this.typed.next(this.current());

  constructor(private readonly money: MicrosoftMoneyService) {
  }

  ngOnInit(): void {
    this.for.addEventListener('input', this.onInput);
    this.for.addEventListener('focus', this.onInput);
    this.sub = this.typed.pipe(
      debounceTime(this.known ? 0 : 200),
      switchMap(query => !query ? of([]) : this.known ? of(this.fromKnown(query)) : this.money.searchSymbols(query)),
    ).subscribe(found => {
      const skip = new Set([...this.exclude, ...this.others()].map(s => s.toUpperCase()));
      this.options = found.filter(it => !skip.has(it.symbol)).slice(0, 10);
    });
  }

  ngOnDestroy(): void {
    // Destroyed before its first check (a test that never runs one), it has no field yet.
    this.for?.removeEventListener('input', this.onInput);
    this.for?.removeEventListener('focus', this.onInput);
    this.sub?.unsubscribe();
  }

  /**
   * Enter was pressed in the field and the suggestions take it (an option was highlighted, or was just picked):
   * the field's own Enter (run, ask, add) should then wait for the next one.
   */
  takesEnter(): boolean {
    return this.active || Date.now() - this.pickedAt < 300;
  }

  /** What the field holds once this symbol is picked. */
  valueFor(symbol: string): string {
    if (!this.multi) {
      return symbol;
    }
    const text = this.for.value;
    const start = text.length - this.current().length;
    return `${text.slice(0, start)}${symbol}, `;
  }

  onPicked(event: MatAutocompleteSelectedEvent): void {
    this.pickedAt = Date.now();
    const value = String(event.option.value);
    const symbol = this.multi ? value.replace(/,\s*$/, '').split(SEPARATOR).pop() ?? '' : value;
    this.picked.emit(symbol);
  }

  bySymbol(_: number, it: SymbolSuggestion): string {
    return it.symbol;
  }

  /** The symbol being typed: the whole field, or in a field of several, what follows the last separator. */
  private current(): string {
    const text = this.for.value;
    return this.multi ? text.split(SEPARATOR).pop() ?? '' : text.trim();
  }

  /** In a field of several, the symbols already in it besides the one being typed. */
  private others(): string[] {
    return this.multi ? this.for.value.split(SEPARATOR).slice(0, -1).filter(s => !!s) : [];
  }

  /** The known stocks that fit: symbols that begin with what was typed, then names that begin with it, then hold it. */
  private fromKnown(query: string): SymbolSuggestion[] {
    const typed = query.toLowerCase();
    const sorted = [...(this.known ?? [])].sort((a, b) => a.symbol.localeCompare(b.symbol));
    const tiers = [
      (s: KnownStock) => s.symbol.toLowerCase().startsWith(typed),
      (s: KnownStock) => s.name.toLowerCase().startsWith(typed),
      (s: KnownStock) => s.name.toLowerCase().includes(typed),
    ];
    const seen = new Set<string>();
    const out: SymbolSuggestion[] = [];
    for (const fits of tiers) {
      for (const s of sorted) {
        if (fits(s) && !seen.has(s.symbol)) {
          seen.add(s.symbol);
          out.push({symbol: s.symbol, name: s.name, exchange: ''});
        }
      }
    }
    return out;
  }
}
