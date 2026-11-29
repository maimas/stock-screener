import {TestBed} from "@angular/core/testing";
import {NoopAnimationsModule} from "@angular/platform-browser/animations";
import {AnalystRecommendationCellComponent} from "./analyst-recommendation-cell.component";
import {Estimate} from "../../../api/microsoft-money.service";

// "Analyst rating" under "All columns": the word the analysts' ratings come to, and how many gave each rating.
describe('AnalystRecommendationCellComponent', () => {
  beforeEach(() => TestBed.configureTestingModule({imports: [AnalystRecommendationCellComponent, NoopAnimationsModule]}));

  function shown(recommendation: string) {
    const fixture = TestBed.createComponent(AnalystRecommendationCellComponent);
    fixture.componentInstance.estimate = {
      recommendation, analystRecommendation: {strongBuy: 6, buy: 3, hold: 2, underperform: 0, sell: 1},
    } as unknown as Estimate;
    fixture.detectChanges();
    return fixture.nativeElement.querySelector('.consensus') as HTMLElement;
  }

  // A review (2026-11-27): "STRONG BUY" in green capitals stood in the same row as the page's tested mark (DIP BUY)
  // and the AI's word, and read as the page's own. Its colour is the owner's choice; capitals are the marks' own.
  it('says the analysts\' word in sentence case, not in the capitals of the page\'s marks', () => {
    const word = shown('strongBuy');
    expect(word.textContent!.trim()).toBe('Strong buy');
    expect(getComputedStyle(word).textTransform).toBe('none');
    expect(shown('underperform').textContent!.trim()).toBe('Underperform');
  });
});
