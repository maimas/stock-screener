import {Component, EventEmitter, Input, Output} from "@angular/core";
import {NgForOf, NgIf} from "@angular/common";
import {MatTooltipModule} from "@angular/material/tooltip";
import {TAG_HELP} from "../buy-plan/buy-plan-view";
import {RECORD_TITLE, VIEW_HEADING} from "../claude-view";
import {AboutComponent} from "../more/about.component";
import {RecordBox, RecordRow} from "./record-box";

/**
 * "How the AI's views turned out": what became of the stocks in the four weeks after the AI said buy some, wait or
 * avoid, over "Your lists" on the Watchlist. Without a view there is nothing at all. The figures are worked out in
 * `claude-view-record.ts` and put into words in `record-box.ts`.
 */
@Component({
  selector: "app-ai-record",
  standalone: true,
  imports: [NgIf, NgForOf, MatTooltipModule, AboutComponent],
  templateUrl: "./ai-record.component.html",
  styleUrls: ["./ai-record.component.scss"]
})
export class AiRecordComponent {
  @Input() box?: RecordBox;
  /** "Try again", after the views or the daily log could not be read. */
  @Output() retry = new EventEmitter<void>();

  readonly title = RECORD_TITLE;
  readonly tag = VIEW_HEADING;
  readonly tagTip = TAG_HELP.AI;

  /** The button stays while they are read again, so that the keyboard is not lost; a press then does nothing. */
  tryAgain(): void {
    if (this.box?.unread && !this.box.unread.trying) {
      this.retry.emit();
    }
  }

  /** A row stays when the views arrive again, every two seconds while a list is asked about. */
  trackByWord(_: number, row: RecordRow): string {
    return row.word;
  }
}
