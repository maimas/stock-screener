import {Component, Input} from "@angular/core";
import {MatTooltipModule} from "@angular/material/tooltip";

/** A cell of one short fact with what it is at the pointer: a dash where there is nothing to say. Context: in quiet ink. */
export type FactCell = { text: string, tip: string };

@Component({
  selector: "app-fact-cell",
  standalone: true,
  imports: [MatTooltipModule],
  template: `<span class="fact" [class.none]="!fact?.text" [matTooltip]="fact?.tip ?? ''" matTooltipClass="multiline-tooltip">{{ fact?.text || '—' }}</span>`,
  styles: [`
    .fact { white-space: nowrap; font-size: var(--text-data); color: var(--ink-2); }
    .none { color: var(--ink-3); }
  `],
})
export class FactCellComponent {
  @Input() fact?: FactCell;
}
