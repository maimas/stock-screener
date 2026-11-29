import {provideHttpClient} from "@angular/common/http";
import {provideHttpClientTesting} from "@angular/common/http/testing";
import {Component} from "@angular/core";
import {NgIf} from "@angular/common";
import {TestBed} from "@angular/core/testing";
import {SignalDetailComponent} from "./signal-detail.component";
import {DropNews} from "../drop-news";
import {ReadingService} from "../reading.service";
import {FakeReadings} from "../testing/fake-readings";
import {flatCloses, makeStock, reportedQuarters} from "../testing/fixtures";

/** A stock's details in a list of a given width, with "What you own of it" handed in only for a stock that is held, as the page does. */
@Component({
  standalone: true,
  imports: [SignalDetailComponent, NgIf],
  template: `
    <div class="list" style="container-type: inline-size" [style.width.px]="width">
      <app-signal-detail [stock]="stock" [news]="news" today="2026-11-21">
        <div class="panel" *ngIf="owned"><h4>What you own of it</h4></div>
      </app-signal-detail>
    </div>`,
})
class DetailsOfAWidth {
  width = 1000;
  owned = false;
  stock = makeStock({
    symbol: 'ABCD', price: 80, high52: 100, quarters: reportedQuarters(8, {baseRevenue: 100, latestRevenue: 120}),
    closes: flatCloses(250, 80), medianTarget: 120, recommendationRate: 1.5,
  });
  news: DropNews = {drop: {date: new Date('2026-11-03T00:00:00.000Z'), changePercent: -12.04}, headlines: []};
}

// The owner, 2026-11-27, with a picture of a held stock's details in a list about 2,000px wide (its stake stood over
// "Why it dropped", in one column): "move the what you own in its column".
describe('SignalDetailComponent: "What you own of it" in a column of its own where there is room', () => {
  afterEach(() => TestBed.resetTestingModule());

  function shownAt(width: number, owned: boolean) {
    TestBed.configureTestingModule({imports: [DetailsOfAWidth], providers: [provideHttpClient(), provideHttpClientTesting(), {provide: ReadingService, useValue: new FakeReadings()}]});
    const fixture = TestBed.createComponent(DetailsOfAWidth);
    Object.assign(fixture.componentInstance, {width, owned});
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    return (group: string) => el.querySelector<HTMLElement>(`.sections > .${group}`)!.getBoundingClientRect();
  }

  it('sets the stock, what you own of it, why it dropped and the AI view side by side, in that order, in a wide list', () => {
    const box = shownAt(1990, true);
    const groups = ['about-stock', 'your-stake', 'dropped', 'ai-view'];
    groups.slice(1).forEach((group, i) => {
      expect(box(group).left).withContext(`${group} to the right of ${groups[i]}`).toBeGreaterThan(box(groups[i]).right);
      expect(Math.abs(box(group).top - box('about-stock').top)).withContext(`${group} on the same line`).toBeLessThan(1);
    });
    expect(box('your-stake').width).withContext('room for its rows and its four buttons').toBeGreaterThan(380);
  });

  // A stock that is not held has no stake to show (the owner had the empty one removed): no empty column for it.
  it('keeps three columns for a stock that is not held, with nothing empty where the stake would stand', () => {
    const box = shownAt(1990, false);
    expect(box('dropped').left - box('about-stock').right).withContext('why it dropped next to the stock').toBeLessThan(60);
    expect(box('ai-view').left - box('dropped').right).withContext('the AI view next to why it dropped').toBeLessThan(60);
    expect(Math.abs(box('dropped').top - box('about-stock').top)).toBeLessThan(1);
    expect(box('ai-view').right).withContext('the width is used').toBeGreaterThan(1900);
  });

  // Four columns in a narrower list would be a few words a line, and the stake's buttons would wrap.
  it('keeps the stake over why it dropped where four columns would be too narrow', () => {
    const box = shownAt(1300, true);
    expect(Math.abs(box('dropped').left - box('your-stake').left)).withContext('in the same column').toBeLessThan(1);
    expect(box('dropped').top).withContext('under the stake').toBeGreaterThanOrEqual(box('your-stake').bottom - 1);
  });
});
