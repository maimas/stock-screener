import {Component, Input} from "@angular/core";
import {NgForOf, NgIf} from "@angular/common";
import {MatTooltipModule} from "@angular/material/tooltip";
import {TestedChecks} from "../../tested-checks";

/**
 * The checks of a DIP that passed their tests (tested-checks.ts), in its details: a tag a line, the figures under the
 * pointer. Tested, so apart from the untested "Against" tags, and set in ink rather than in their quiet grey.
 */
@Component({
  selector: "app-tested-checks-cell",
  standalone: true,
  imports: [NgIf, NgForOf, MatTooltipModule],
  template: `
    <div class="tested-checks" *ngIf="checks" [matTooltip]="checks.tip" matTooltipClass="multiline-tooltip">
      <span class="tag" *ngFor="let check of checks.checks" [attr.data-check]="check.id">{{ check.tag }}</span>
    </div>`,
  styles: [`
    .tested-checks { display: flex; flex-direction: column; gap: 2px; min-width: 150px; }
    .tag { font-size: var(--text-meta); font-weight: 500; color: var(--ink); line-height: 1.3; }
  `],
})
export class TestedChecksCellComponent {
  @Input() checks?: TestedChecks;
}
