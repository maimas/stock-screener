import {Component, Input} from "@angular/core";
import {NgForOf, NgIf} from "@angular/common";
import {MatTooltipModule} from "@angular/material/tooltip";
import {TestedChecks} from "../../tested-checks";

/**
 * The checks of a DIP BUY row that passed their tests (tested-checks.ts): a tag a line, the figures under the pointer.
 * A DIP BUY that passes neither shows a dash; a row with another mark shows nothing. Tested, so apart from the
 * untested "Against" tags, and set in ink rather than in their quiet grey.
 */
@Component({
  selector: "app-tested-checks-cell",
  standalone: true,
  imports: [NgIf, NgForOf, MatTooltipModule],
  template: `
    <div class="tested-checks" *ngIf="checks" [matTooltip]="checks.tip" matTooltipClass="multiline-tooltip">
      <span class="tag" *ngFor="let check of checks.checks" [attr.data-check]="check.id">{{ check.tag }}</span>
      <span class="none" *ngIf="checks.checks.length === 0">—</span>
    </div>`,
  styles: [`
    .tested-checks { display: flex; flex-direction: column; gap: 2px; min-width: 150px; }
    .tag { font-size: var(--text-meta); font-weight: 500; color: var(--ink); line-height: 1.3; }
    .none { color: var(--ink-2); }
  `],
})
export class TestedChecksCellComponent {
  @Input() checks?: TestedChecks;
}
