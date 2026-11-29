import {ComponentFixture, TestBed} from "@angular/core/testing";
import {NoopAnimationsModule} from "@angular/platform-browser/animations";
import {By} from "@angular/platform-browser";
import {MatTooltip} from "@angular/material/tooltip";
import {VolatilityCellComponent} from "./volatility-cell.component";
import {volatilityNote} from "../../evidence";
import {jumpNote, PriceJump} from "../../price-jump";

describe('VolatilityCellComponent (how much the price swings, in a row)', () => {
  let fixture: ComponentFixture<VolatilityCellComponent>;
  /** The figure and its word: two blocks side by side, read one after the other. */
  const say = () => Array.from<Element>(fixture.nativeElement.querySelectorAll('.value, .label')).map(it => it.textContent!.trim()).join(' ');
  const tip = () => fixture.debugElement.query(By.directive(MatTooltip)).injector.get(MatTooltip).message;
  const show = (inputs: { volatility?: number, tier?: 'high' | 'low', jump?: PriceJump }) => {
    Object.entries(inputs).forEach(([name, value]) => fixture.componentRef.setInput(name, value));
    fixture.detectChanges();
  };

  beforeEach(() => {
    TestBed.configureTestingModule({imports: [VolatilityCellComponent, NoopAnimationsModule]});
    fixture = TestBed.createComponent(VolatilityCellComponent);
  });

  it('gives the figure, the word of its group in the warning colour when volatile, and the tested finding at the pointer', () => {
    show({volatility: 62.4, tier: 'high'});
    expect(say()).toBe('62% volatile');
    expect(fixture.nativeElement.querySelector('.value.high')).not.toBeNull();
    expect(tip()).toBe(volatilityNote('high', 62.4));
  });

  // Pre-registered #12 (FLAG ONLY): a figure worked out from a year that holds a split-like day keeps its number, loses
  // its colour, and says what it includes.
  it('says "jump" in place of the word, without the colour, and what the jump is at the pointer', () => {
    const jump = {day: '2026-11-23', ratio: 8.855};
    show({volatility: 637, tier: 'high', jump});
    expect(say()).toBe('637% jump');
    expect(fixture.nativeElement.querySelector('.value.high')).toBeNull();
    expect(tip()).toBe(jumpNote(jump));
  });

  it('says so for a stock in neither group too', () => {
    const jump = {day: '2026-11-23', ratio: 0.5};
    show({volatility: 40, jump});
    expect(say()).toBe('40% jump');
    expect(tip()).toBe(jumpNote(jump));
  });
});
