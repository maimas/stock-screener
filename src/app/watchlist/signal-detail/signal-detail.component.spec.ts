import {provideHttpClient} from "@angular/common/http";
import {provideHttpClientTesting} from "@angular/common/http/testing";
import {Component} from "@angular/core";
import {NgIf} from "@angular/common";
import {TestBed} from "@angular/core/testing";
import {By} from "@angular/platform-browser";
import {contextFigure, contextName, dropFact, dropFacts, FELL_BETWEEN_TIP, FELL_TIP, headlinesLine, NO_HISTORY, resultsSoonLine, SignalDetailComponent, swingFacts, SWINGS_TIP, verdictFacts, verdictInputs} from "./signal-detail.component";
import {computeSignal, OWNERS_CONTEXT, TARGET_CONTEXT} from "../signal";
import {DropNews} from "../drop-news";
import {Reading} from "../reading";
import {ReadingService} from "../reading.service";
import {FakeReadings} from "../testing/fake-readings";
import {flatCloses, makeStock, NOW, reportedQuarters, weeklyPattern} from "../testing/fixtures";
import {FakeClaudeViews, keptView} from "../testing/fake-claude-views";
import {ClaudeViewService} from "../claude-view.service";
import {Overlap} from "../overlap";
import {MORE_STORAGE_KEY, MoreService} from "../more/more.service";
import {MatTooltip} from "@angular/material/tooltip";
import {AFTER_BUYING_NOTES, DIP_BUY_TEST_NOTES} from "../evidence";
import {jumpNote, priceJumpFor} from "../price-jump";
import {emptyLog, record} from "../snapshot-log";

/** Sales +20% on a year ago, profit per share flat; `below` % under its highest price of the past year. */
function signalOf(below: number, high52: number | undefined = 100) {
  const stock = makeStock({
    price: 100 - below, high52,
    quarters: reportedQuarters(8, {baseRevenue: 100, latestRevenue: 120}), closes: flatCloses(250, 100 - below),
  });
  return computeSignal(stock, NOW)!;
}

describe('verdictFacts (the two facts a mark rests on, as rows)', () => {
  it('names each fact, gives its figure, and says whether it is enough for DIP', () => {
    expect(verdictFacts(signalOf(20))).toEqual([
      {label: 'Growing', value: signalOf(20).growthText, ok: true},
      {label: 'Dropped', value: '20.0% below its highest price of the past year', needs: 'needs 15%', ok: true},
    ]);
    expect(verdictFacts(signalOf(9))[1]).toEqual(
      {label: 'Dropped', value: '9.0% below its highest price of the past year', needs: 'needs 15%', ok: false});
  });
});

describe('verdictInputs (the two facts a mark rests on, in everyday words)', () => {
  it('says how the business is growing and how far the price has dropped, with what DIP needs', () => {
    expect(verdictInputs(signalOf(20))).toEqual([
      'Growing: expected profit per share 0.0%, sales +20.0% on a year ago.',
      '20.0% below its highest price of the past year (DIP needs 15% or more).',
    ]);
  });

  it('says so when the business is not growing enough', () => {
    const stock = makeStock({
      price: 80, high52: 100, quarters: reportedQuarters(8, {baseRevenue: 100, latestRevenue: 100}), closes: flatCloses(250, 80),
    });
    expect(verdictInputs(computeSignal(stock, NOW)!)[0]).toBe('Not growing: expected profit per share 0.0%, sales 0.0% on a year ago.');
  });
});

describe('"Why it dropped" (the fall on the chart, the headlines of that week, and what Claude Code read)', () => {
  // Daily prices are stamped at midnight in New York, kept as UTC: the fall of Nov 3.
  const fall = {date: new Date('2026-11-03T00:00:00.000Z'), changePercent: -12.04};
  const headline = {title: 'Example Corp cuts its forecast', source: 'Example News', link: 'https://news.example.com/cut', date: new Date('2026-11-03T15:00:00.000Z')};
  const news: DropNews = {drop: fall, headlines: [headline]};

  describe('the sentences', () => {
    it('state the biggest one-day fall since the high', () => {
      expect(dropFacts(news)).toBe('Biggest one-day fall since the high: −12.0% on Nov 3.');
    });

    // A review (2026-11-27): a stock more than a third below its high showed a fall of eight months before, with
    // cheerful headlines from that week, under "Why it dropped". The day is told against the whole drop.
    it('say how much of the drop that day is, and that the rest came on other days where it is not most of it', () => {
      expect(dropFacts(news, 20)).toBe('Biggest one-day fall since the high: −12.0% on Nov 3, most of the 20% drop.');
      expect(dropFacts(news, 30)).toBe('Biggest one-day fall since the high: −12.0% on Nov 3, less than half of the 30% drop: the rest came on other days.');
      expect(dropFacts(news, 60.4)).toBe('Biggest one-day fall since the high: −12.0% on Nov 3, a small part of the 60% drop: most of it came on other days.');
    });

    it('say so when no single day stands out', () => {
      expect(dropFacts({headlines: []})).toBe('No single day fell 4%+ since the high: a gradual slide rather than one news event.');
    });

    // A review of the page's words (2026-11-28): a sentence of some 20 words around three figures stood in sight. The
    // figures stand with their name; the sentence opens with the details' other sentences.
    it('give the fall as a figure with its name', () => {
      expect(dropFact(news)).toEqual({label: 'Biggest one-day fall', value: '−12.0% on Nov 3'});
      expect(dropFact(news, 20)?.value).toBe('−12.0% on Nov 3 · most of the 20% drop');
      expect(dropFact(news, 30)?.value).toBe('−12.0% on Nov 3 · under half of the 30% drop');
      expect(dropFact(news, 60.4)?.value).toBe('−12.0% on Nov 3 · a small part of the 60% drop');
      expect(dropFact({headlines: []})).toEqual({label: 'Biggest one-day fall', value: 'under 4% · a gradual slide, not one news event'});
      expect(dropFact(undefined)).toBeUndefined();
    });

    it('say nothing while the news has not been looked up', () => {
      expect(dropFacts(undefined)).toBe('');
      expect(headlinesLine(undefined)).toBe('');
    });

    it('lead into the headlines, or say that none were found', () => {
      expect(headlinesLine(news)).toBe('Headlines from that week:');
      expect(headlinesLine({drop: fall, headlines: []})).toBe('No headlines about this company found for that week.');
      expect(headlinesLine({headlines: []})).toBe('');
    });
  });

  describe('on the page', () => {
    const reading: Reading = {
      day: '2026-11-03', what: 'The company lowered its sales forecast for next quarter.', about: 'company', readAt: '2026-11-22T12:00:00.000Z',
      sources: [{title: 'Example Corp lowers its sales forecast', url: 'https://news.example.com/forecast'}],
    };
    let readings: FakeReadings;

    beforeEach(() => {
      readings = new FakeReadings();
      TestBed.configureTestingModule({imports: [SignalDetailComponent], providers: [provideHttpClient(), provideHttpClientTesting(), {provide: ReadingService, useValue: readings}]});
    });

    /** The lines of the "Why it dropped" part of a stock's details, top to bottom. */
    function whyItDropped(shown: DropNews = news): { lines: string[], buttons: string[] } {
      const fixture = TestBed.createComponent(SignalDetailComponent);
      fixture.componentRef.setInput('stock', makeStock({
        symbol: 'ABCD', price: 80, high52: 100, quarters: reportedQuarters(8, {baseRevenue: 100, latestRevenue: 120}), closes: flatCloses(250, 80),
      }));
      fixture.componentRef.setInput('news', shown);
      fixture.componentRef.setInput('today', '2026-11-21');
      fixture.detectChanges();
      const section = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('section'))
        .find(it => it.querySelector('h4')?.textContent === 'Why it dropped')!;
      const clean = (it: Element) => it.textContent?.replace(/\s+/g, ' ').trim() ?? '';
      // The fall as a row (its name, then its figure), then the lines; the sentence of the fall is among them, hidden
      // until the details' sentences are opened.
      const row = (it: Element) => it.matches('div') ? `${clean(it.querySelector('dt')!)} ${clean(it.querySelector('dd')!)}` : clean(it);
      return {
        lines: Array.from(section.querySelectorAll('dl.fall-fact > div, p, li')).map(row),
        // What can be done here: not the "more" at the end of a line, which opens the rest of what is said.
        buttons: Array.from(section.querySelectorAll('button:not(.toggle)')).map(clean),
      };
    }

    it('lists the headlines of that week and offers to have the news read', () => {
      expect(whyItDropped()).toEqual({
        lines: [
          'Biggest one-day fall −12.0% on Nov 3 · most of the 20% drop',
          'Biggest one-day fall since the high: −12.0% on Nov 3, most of the 20% drop.',
          'Headlines from that week:',
          'Example Corp cuts its forecast Example News, Nov 3',
          'A one-off scare and a change in the business look the same on a chart. The headlines are there to tell them apart.',
        ],
        buttons: ['Read it for me'],
      });
      expect(readings.asked).toEqual([]);
    });

    it('asks about the stock by its name and symbol', () => {
      const fixture = TestBed.createComponent(SignalDetailComponent);
      fixture.componentRef.setInput('stock', makeStock({symbol: 'ABCD', price: 80, high52: 100}));
      fixture.componentRef.setInput('news', news);
      fixture.detectChanges();
      (Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('button')).find(it => it.textContent?.trim() === 'Read it for me') as HTMLButtonElement).click();
      expect(readings.asked).toEqual([{symbol: 'ABCD', name: 'ABCD Inc', day: '2026-11-03', percent: 12.04}]);
    });

    it('shows what Claude read in place of the headlines once the news was read', () => {
      readings.kept['ABCD'] = {state: 'done', reading};
      expect(whyItDropped()).toEqual({
        lines: [
          'Biggest one-day fall −12.0% on Nov 3 · most of the 20% drop',
          'Biggest one-day fall since the high: −12.0% on Nov 3, most of the 20% drop.',
          'The company lowered its sales forecast for next quarter. This is about the company itself, not the whole market.',
          'Example Corp lowers its sales forecast news.example.com',
          'Read by the AI on Nov 22 · not tested · 1 source Read again',
        ],
        buttons: ['Read again'],
      });
    });

    it('offers no reading for a gradual slide, which has no day to read about', () => {
      expect(whyItDropped({headlines: []})).toEqual({
        lines: ['Biggest one-day fall under 4% · a gradual slide, not one news event',
          'No single day fell 4%+ since the high: a gradual slide rather than one news event.'],
        buttons: [],
      });
    });

    it('is as it was on a computer without Claude Code', () => {
      readings.installed = false;
      expect(whyItDropped().buttons).toEqual([]);
      expect(whyItDropped().lines.length).toBe(5);
    });
  });
});

describe('SignalDetailComponent: more about the stock, outside the app', () => {
  it("links to the stock's page at the data source by name, in a new tab so that the app stays open", () => {
    TestBed.configureTestingModule({imports: [SignalDetailComponent], providers: [provideHttpClient(), provideHttpClientTesting(), {provide: ReadingService, useValue: new FakeReadings()}]});
    const fixture = TestBed.createComponent(SignalDetailComponent);
    fixture.componentRef.setInput('stock', makeStock({symbol: 'ABCD', price: 80, high52: 100}));
    fixture.detectChanges();
    const link = (fixture.nativeElement as HTMLElement).querySelector('a.more') as HTMLAnchorElement;
    expect(link.textContent?.replace(/\s+/g, ' ').trim()).toBe('More about ABCD on MSN Money (opens in a new tab)');
    expect(link.getAttribute('href')).toBe('https://www.msn.com/en-us/money/stockdetails/fi-id-ABCD');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toContain('noopener');
  });
});

describe('SignalDetailComponent: DIP, WATCH and PASS are called a mark, as in the legend', () => {
  /** The headings of a stock's details and the sentence they open with. */
  function shown(spec: Parameters<typeof makeStock>[0], noVerdict: 'fund' | 'too-new' | 'no-data' = 'no-data') {
    TestBed.configureTestingModule({imports: [SignalDetailComponent], providers: [provideHttpClient(), provideHttpClientTesting(), {provide: ReadingService, useValue: new FakeReadings()}]});
    const fixture = TestBed.createComponent(SignalDetailComponent);
    fixture.componentRef.setInput('stock', makeStock(spec));
    fixture.componentRef.setInput('noVerdict', noVerdict);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    // The headings of the details' own sections: the AI's view is a part of its own, with a heading of its own.
    const own = Array.from(el.querySelectorAll('h4')).filter(it => !it.closest('app-claude-view-detail'));
    return {headings: own.map(it => it.textContent?.trim()), lead: el.querySelector('.lead')?.textContent?.trim()};
  }

  afterEach(() => TestBed.resetTestingModule());

  // A stock without reported quarters has nothing to judge growth by, so the app gives it no mark.
  it('says "No mark", and why, for a fund, a company too young to judge and one without data', () => {
    expect(shown({symbol: 'ABCD'}, 'fund')).toEqual({
      headings: ['No mark'], lead: "A fund has no profit of its own, so the mark, which rests on a company's growth, does not apply.",
    });
    TestBed.resetTestingModule();
    expect(shown({symbol: 'ABCD'}, 'too-new').lead).toBe(
      'This company is too young for the tested rule, which needs 8 reported quarters and a year of prices. ' +
      'It gets no mark rather than an untested one; the growth figures in the table are context only.');
    TestBed.resetTestingModule();
    expect(shown({symbol: 'ABCD'}, 'no-data').lead).toBe(
      "The history of the company's results is missing or incomplete at the data source, so there is no mark.");
  });

  // The details open under a symbol. They say first which company that is, in words: not everyone knows a symbol.
  it('says first which company this is: its name, then its sector and its industry', () => {
    TestBed.configureTestingModule({imports: [SignalDetailComponent], providers: [provideHttpClient(), provideHttpClientTesting(), {provide: ReadingService, useValue: new FakeReadings()}]});
    const fixture = TestBed.createComponent(SignalDetailComponent);
    fixture.componentRef.setInput('stock', makeStock({symbol: 'ABCD'}));
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    const company = el.querySelector('.company')!;
    expect(company.textContent?.replace(/\s+/g, ' ').trim()).toBe('ABCD Inc · Technology · Software');
    expect(company.querySelector('.name')?.textContent?.trim()).withContext('the name is set stronger').toBe('ABCD Inc');
    expect(company.compareDocumentPosition(el.querySelector('h4')!) & Node.DOCUMENT_POSITION_FOLLOWING)
      .withContext('before the first section').toBeTruthy();
  });

  it('sets the untested figures apart from the mark, by that name', () => {
    const marked = shown({
      symbol: 'ABCD', price: 80, high52: 100, quarters: reportedQuarters(8, {baseRevenue: 100, latestRevenue: 120}),
      closes: flatCloses(250, 80), medianTarget: 120, recommendationRate: 1.5,
    });
    expect(marked.headings).toContain('Context, not part of the mark');
  });

  it('says in plain words that the company is about to report its results, and what that does to the mark', () => {
    const rest = ': the price may swing, and the report will change the growth numbers this mark rests on.';
    expect(resultsSoonLine(0)).toBe('Reports its results today' + rest);
    expect(resultsSoonLine(1)).toBe('Reports its results tomorrow' + rest);
    expect(resultsSoonLine(6)).toBe('Reports its results in 6 days' + rest);
  });
});

/** A stock's details as the page shows them: with the panels about the reader's own stake handed in. */
@Component({
  standalone: true,
  imports: [SignalDetailComponent],
  template: `
    <app-signal-detail [stock]="stock" [news]="news" today="2026-11-21">
      <div class="panel"><h4>Where it fits</h4></div>
      <div class="panel"><h4>What you own of it</h4></div>
    </app-signal-detail>`,
})
class DetailsWithTheStake {
  stock = makeStock({
    symbol: 'ABCD', price: 80, high52: 100, quarters: reportedQuarters(8, {baseRevenue: 100, latestRevenue: 120}),
    closes: flatCloses(250, 80), medianTarget: 120, recommendationRate: 1.5,
  });
  news: DropNews = {drop: {date: new Date('2026-11-03T00:00:00.000Z'), changePercent: -12.04}, headlines: []};
}

describe('SignalDetailComponent: what is about this stock, what is about you, and what holds for every such stock', () => {
  // What "more" opened is remembered in this browser, and another test that opened "Read these details in
  // sentences" left it open for these: one failed now and then, by the random order of the tests.
  beforeEach(() => localStorage.removeItem(MORE_STORAGE_KEY));
  afterEach(() => localStorage.removeItem(MORE_STORAGE_KEY));
  // It still failed now and then in a whole run (2026-11-28): a write of another test can land between the clearing
  // above and the moment the service reads the browser's store. Made from an empty store when the details are made.
  const nothingOpened = {provide: MoreService, useFactory: () => {
    localStorage.removeItem(MORE_STORAGE_KEY);
    return new MoreService();
  }};

  // About two thirds of the words under a DIP are the same for every DIP. They used to stand between the
  // few sentences that are about this company and the reader could not tell the two apart.
  it('groups the sections in that order', () => {
    TestBed.configureTestingModule({imports: [DetailsWithTheStake], providers: [provideHttpClient(), provideHttpClientTesting(), {provide: ReadingService, useValue: new FakeReadings()}]});
    const fixture = TestBed.createComponent(DetailsWithTheStake);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    const groups = Array.from(el.querySelectorAll('.sections > .group')).map(group =>
      [group.className.replace('group', '').trim(), Array.from(group.querySelectorAll('h4')).map(it => it.textContent?.trim())]);
    // What is risky about this one stock (how much its price swings, results due soon) stood among the sentences
    // that are the same under every stock, set quiet with them. It is about this stock, so it stands with it.
    // In the order they stand on the screen, so that the Tab key goes through them as they are read: the stake
    // stands above why it dropped in two and three columns and left of it in four (a review, 2026-11-28, found the
    // Tab key going to why it dropped first, then up to the stake).
    expect(groups).toEqual([
      ['about-stock', ['Why DIP', 'The case against', 'Risk of this stock', 'Context, not part of the mark']],
      ['your-stake', ['Where it fits', 'What you own of it']],
      // The investor checklists on one round chart, under why it dropped (check-wheel/), headed as untested.
      ['dropped', ['Why it dropped', jasmine.stringMatching(/^The investor checklists, by theme · \d+ of 50 pass(, \d+ could not be checked)? · not tested, not part of the mark$/) as unknown as string]],
      // The AI's own view (not tested, and headed so) in a column of its own: the owner, 2026-11-26, "AI view needs
      // to be in a new column so that it's cleaner UX".
      ['ai-view', ['AI view · not tested · on this stock alone']],
    ]);
    const risk = Array.from(el.querySelectorAll('.about-stock section')).find(it => it.querySelector('h4')?.textContent === 'Risk of this stock')!;
    expect(risk.querySelectorAll('li').length).withContext('its own lines only').toBe(fixture.debugElement.query(By.directive(SignalDetailComponent)).componentInstance.risks.length);
    // The owner, 2026-12-28: "The same test paragraphs repeat in every DIP BUY row. Show them once." They stand in
    // "Dip candidates", behind "How to read this".
    for (const line of [...DIP_BUY_TEST_NOTES, ...AFTER_BUYING_NOTES]) {
      expect(el.textContent).withContext(line).not.toContain(line);
    }
  });

  // The owner, of these details: "too much text and not much signal". They opened with a sentence and two bullets
  // that said the sentence again with its numbers.
  it('shows what the mark rests on as rows, a name and a figure each, and keeps the sentence behind "more"', () => {
    TestBed.configureTestingModule({imports: [DetailsWithTheStake], providers: [provideHttpClient(), provideHttpClientTesting(), {provide: ReadingService, useValue: new FakeReadings()}, nothingOpened]});
    const fixture = TestBed.createComponent(DetailsWithTheStake);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    const clean = (it: Element | null) => it?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    // The row's own class (met or unmet), not the one the pointer's box adds to every row that can have one.
    const own = (row: Element) => Array.from(row.classList).filter(it => it !== 'mat-mdc-tooltip-trigger').join(' ');
    const rows = Array.from(el.querySelectorAll('.about-stock section:first-child dl.mark-facts > div')).map(row => [own(row), clean(row.querySelector('dt')), clean(row.querySelector('dd'))]);
    expect(rows).toEqual([
      ['met', 'Growing (enough for the mark)', 'expected profit per share 0.0%, sales +20.0% on a year ago'],
      ['met', 'Dropped (enough for the mark)', '20.0% below its highest price of the past year · needs 15%'],
    ]);
    const lead = el.querySelector('.about-stock .lead') as HTMLElement;
    expect(lead.hidden).withContext('the sentence that says the same in words is one "more" away').toBeTrue();
    expect(clean(lead)).toMatch(/^A growing company, 20\.0% below its highest price of the past year/);
    // One control for all the sentences of the details, at their head (a review counted seven "more" in the panel).
    const words = el.querySelector('.head button.words') as HTMLButtonElement;
    expect(words.textContent?.trim()).toBe('Read these details in sentences');
    expect(words.getAttribute('aria-expanded')).toBe('false');
    expect(el.querySelectorAll('.about-stock h4 app-more').length).withContext('only the untested context keeps a "more" of its own').toBe(1);
    // Reviews (2026-11-28): that heading stood alone over its "more", and then over three bare counts that read like
    // a vote. Its lines are named in sight, by whether they speak for the stock, against it or neither.
    const details = fixture.debugElement.query(By.directive(SignalDetailComponent)).componentInstance as SignalDetailComponent;
    const named = Array.from(el.querySelectorAll('.about-stock dl.context-names > div')).map(row => [clean(row.querySelector('dt')), clean(row.querySelector('dd'))]);
    expect(named.length).toBeGreaterThan(0);
    expect(named.map(it => it[0])).toEqual(['For it', 'Against it', 'Neither'].filter(label => named.some(it => it[0] === label)));
    expect(named.some(it => /^\d+$/.test(it[1]))).withContext('names, not counts').toBeFalse();
    expect(named.map(it => it[1].split(', ').length).reduce((sum, it) => sum + it, 0)).withContext('every line named once').toBe(details.context.length);
    // With its figure beside the name where it has one (a review, 2026-11-28: a name alone asked to be trusted).
    const contextFigures = Array.from(el.querySelectorAll('.about-stock dl.context-names dd b')).map(clean);
    expect(contextFigures.length).toBe(details.context.map(it => contextFigure(it.text)).filter(it => !!it).length);
    expect(contextFigures.every(it => /\d/.test(it))).toBeTrue();
    // The lines themselves, each with its marker, are at the pointer.
    expect(details.contextTip.split('\n').length).toBe(details.context.length);
    expect(details.contextTip.split('\n').every(line => /^[+−·] \S/.test(line))).toBeTrue();
    words.click();
    fixture.detectChanges();
    expect([lead.hidden, words.textContent?.trim(), words.getAttribute('aria-expanded')]).toEqual([false, 'Hide the sentences', 'true']);
    words.click();
    fixture.detectChanges();
    expect(lead.hidden).toBeTrue();
    // Found by a review: the tested figure about this stock's risk was behind "more", and the line in sight
    // repeated the row above it. The two figures are rows now; the sentence that says them is behind "more".
    const risk = Array.from(el.querySelectorAll('.about-stock section')).find(it => it.querySelector('h4')?.textContent?.trim() === 'Risk of this stock')!;
    const figures = Array.from(risk.querySelectorAll('dl.mark-facts > div')).map(row => [clean(row.querySelector('dt')), clean(row.querySelector('dd'))]);
    expect(figures.map(it => it[0])).withContext('"Swings": the one name of this fact, in the lists and in "This week\'s buy" too').toEqual(['Swings', 'Fell a further 20%']);
    expect(figures[0][1]).toMatch(/^\d+% a year · (calm|volatile)$/);
    expect(figures[1][1]).toMatch(/^.+ such stocks, within 13 weeks of the mark · (calm|volatile) ones: .+$/);
    expect((risk.querySelector('ul') as HTMLElement).hidden).withContext('the sentence is one "more" away').toBeTrue();
  });
});

describe('SignalDetailComponent: the way back', () => {
  function details(back: string) {
    TestBed.configureTestingModule({imports: [SignalDetailComponent], providers: [provideHttpClient(), provideHttpClientTesting(), {provide: ReadingService, useValue: new FakeReadings()}]});
    const fixture = TestBed.createComponent(SignalDetailComponent);
    fixture.componentRef.setInput('stock', makeStock({symbol: 'ABCD'}));
    fixture.componentRef.setInput('back', back);
    fixture.detectChanges();
    return fixture;
  }

  afterEach(() => TestBed.resetTestingModule());

  // A stock looked up from "Could add" opens in the other view; without a way back each look costs the reader
  // their place.
  it('offers the way back it is given, beside the company\'s name, and says when it is taken', () => {
    const fixture = details('Back to your plan');
    let taken = 0;
    fixture.componentInstance.goBack.subscribe(() => taken++);
    const link = (fixture.nativeElement as HTMLElement).querySelector('.head button.back') as HTMLButtonElement;
    expect(link.textContent?.trim()).toBe('Back to your plan');
    link.click();
    expect(taken).toBe(1);
  });

  it('offers none where the details were opened in their own view', () => {
    expect((details('').nativeElement as HTMLElement).querySelector('button.back')).toBeNull();
  });
});

describe('SignalDetailComponent: closing the details from where the reading ends', () => {
  afterEach(() => TestBed.resetTestingModule());

  // The row's own button is at the top of a panel that can be a screen and a half tall.
  it('offers "Close these details" at the foot, also for a stock without a page at the data source', () => {
    TestBed.configureTestingModule({imports: [SignalDetailComponent], providers: [provideHttpClient(), provideHttpClientTesting(), {provide: ReadingService, useValue: new FakeReadings()}]});
    const fixture = TestBed.createComponent(SignalDetailComponent);
    const stock = makeStock({symbol: 'ABCD'});
    fixture.componentRef.setInput('stock', stock);
    fixture.detectChanges();
    let asked = 0;
    fixture.componentInstance.closeDetails.subscribe(() => asked++);
    const foot = (fixture.nativeElement as HTMLElement).querySelector('.outside')!;
    const close = foot.querySelector('button.close') as HTMLButtonElement;
    expect(close.textContent?.trim()).toBe('Close these details');
    expect(foot.querySelector('a.more')).withContext('beside the link out of the app').not.toBeNull();
    close.click();
    expect(asked).toBe(1);

    fixture.componentRef.setInput('stock', {...stock, instrumentId: ''});
    fixture.detectChanges();
    expect((fixture.nativeElement as HTMLElement).querySelector('.outside button.close')).not.toBeNull();
  });
});

describe('SignalDetailComponent: the Esc key', () => {
  afterEach(() => TestBed.resetTestingModule());

  it('closes the details while the keyboard is inside them, as "Close these details" does', () => {
    TestBed.configureTestingModule({imports: [SignalDetailComponent], providers: [provideHttpClient(), provideHttpClientTesting(), {provide: ReadingService, useValue: new FakeReadings()}]});
    const fixture = TestBed.createComponent(SignalDetailComponent);
    fixture.componentRef.setInput('stock', makeStock({symbol: 'ABCD'}));
    fixture.detectChanges();
    let asked = 0;
    fixture.componentInstance.closeDetails.subscribe(() => asked++);
    const close = (fixture.nativeElement as HTMLElement).querySelector('button.close') as HTMLButtonElement;
    close.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true}));
    expect(asked).toBe(1);
  });
});

/**
 * A stock's details in a list of a given width, with the parts about the reader's stake handed in only when they
 * have something to say, as the page hands them in.
 */
@Component({
  standalone: true,
  imports: [SignalDetailComponent, NgIf],
  template: `
    <div class="list" style="container-type: inline-size" [style.width.px]="width">
      <app-signal-detail [stock]="stock" [news]="news" today="2026-11-21">
        <div class="panel" *ngIf="fits"><h4>Where it fits</h4></div>
        <div class="panel" *ngIf="owned"><h4>What you own of it</h4></div>
      </app-signal-detail>
    </div>`,
})
class DetailsInAList {
  width = 1000;
  fits = false;
  owned = false;
  stock = makeStock({
    symbol: 'ABCD', price: 80, high52: 100, quarters: reportedQuarters(8, {baseRevenue: 100, latestRevenue: 120}),
    closes: flatCloses(250, 80), medianTarget: 120, recommendationRate: 1.5,
  });
  news: DropNews = {drop: {date: new Date('2026-11-03T00:00:00.000Z'), changePercent: -12.04}, headlines: []};
}

// The owner had the reader's stake taken out of the details where it had nothing to say (a stock without the mark
// that is not held). The column it stood in must not stay behind as a gap.
describe('SignalDetailComponent: details that say nothing about the reader\'s stake', () => {
  afterEach(() => TestBed.resetTestingModule());

  function shownAt(width: number, o: { fits?: boolean, owned?: boolean } = {}) {
    TestBed.configureTestingModule({imports: [DetailsInAList], providers: [provideHttpClient(), provideHttpClientTesting(), {provide: ReadingService, useValue: new FakeReadings()}]});
    const fixture = TestBed.createComponent(DetailsInAList);
    Object.assign(fixture.componentInstance, {width, ...o});
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    const box = (group: string) => el.querySelector<HTMLElement>(`.sections > .${group}`)!.getBoundingClientRect();
    return {el, box};
  }

  it('gives the stake no room when nothing is handed in, and its room when something is', () => {
    const none = shownAt(1000);
    expect(getComputedStyle(none.el.querySelector('.your-stake')!).display).toBe('none');
    TestBed.resetTestingModule();
    const some = shownAt(1000, {owned: true});
    expect(getComputedStyle(some.el.querySelector('.your-stake')!).display).not.toBe('none');
    expect(some.box('your-stake').width).toBeGreaterThan(300);
  });

  it('puts why it dropped beside the stock, in a list of middling width, where the stake would have stood', () => {
    const {box} = shownAt(1000);
    expect(box('dropped').left).withContext('to the right of what is about the stock').toBeGreaterThan(box('about-stock').right);
    expect(Math.abs(box('dropped').top - box('about-stock').top)).withContext('on the same line').toBeLessThan(1);
    expect(box('dropped').right).withContext('the right half is used').toBeGreaterThan(900);
  });

  // With a stake to show, the stake stands at the top of the right half and why it dropped under it, beside the
  // stock. Why it dropped used to stand under the stock on the left: since the AI's view and the business came into
  // the details that made the left column twice the right one (868px beside a line or two).
  it('puts why it dropped under the stake there, in the right half, when the stake has something to say', () => {
    const {box} = shownAt(1000, {fits: true});
    expect(box('your-stake').left).withContext('the stake to the right of what is about the stock').toBeGreaterThan(box('about-stock').right);
    expect(Math.abs(box('your-stake').top - box('about-stock').top)).withContext('on the same line as it').toBeLessThan(1);
    expect(Math.abs(box('dropped').left - box('your-stake').left)).withContext('why it dropped in the same half').toBeLessThan(1);
    expect(box('dropped').top).withContext('under the stake').toBeGreaterThanOrEqual(box('your-stake').bottom - 1);
  });

  // The same two columns under every stock of a wide list, whether or not it has a third: a column that moved or
  // changed its width from one stock to the next would have to be found anew each time.
  it('leaves the first two columns where they are in a wide list', () => {
    const without = shownAt(1300);
    const [stock, dropped] = [without.box('about-stock'), without.box('dropped')];
    TestBed.resetTestingModule();
    const withStake = shownAt(1300, {fits: true, owned: true});
    expect(Math.abs(withStake.box('about-stock').width - stock.width)).toBeLessThan(1);
    expect(Math.abs(withStake.box('dropped').left - dropped.left)).toBeLessThan(1);
    expect(Math.abs(withStake.box('dropped').width - dropped.width)).toBeLessThan(1);
    expect(dropped.left).toBeGreaterThan(stock.right);
  });
});

describe('contextName: the short name of a line of the untested context', () => {
  it('names each kind of line as the page names the same fact elsewhere, and an unknown one by its first words', () => {
    expect(contextName(`${TARGET_CONTEXT}295.00 (+81.0% from here; cannot be tested: no history of targets)`)).toBe('Analyst target');
    expect(contextName('Analysts rate it 2.10 on average, where 1 is the strongest "buy" (24 analysts; cannot be tested)')).toBe('Analyst rating');
    expect(contextName('The price is 21.3 times the yearly profit per share (P/E): within its range of the past 5 years, 15.0–30.0 (made no difference in tests)')).toBe('P/E');
    expect(contextName('Not profitable: profit per share over the past year -1.20 (made no difference in tests)')).toBe('Losing money');
    expect(contextName('High debt: it owes 2.50 times what belongs to its owners (debt/equity; made no difference in tests)')).toBe('Debt');
    expect(contextName('The price is +5.2% from its average of the past 200 days (100.00), and that average is rising; context only')).toBe('vs 200D');
    expect(contextName(`11.0${OWNERS_CONTEXT}; the average owner paid 120.00 (+9.1% from here)`)).toBe('Holders in profit');
    expect(contextName('Reported 3 days ago (beat by 4.0%)')).toBe('Last results');
    expect(contextName('Median analyst target raised to 120.00 from 110.00 on Nov 7 (+9.1%)')).toBe('Analyst target raised');
    expect(contextName("Analysts' EPS estimate cut to 1.10 from 1.20 on Nov 7 (−8.3%)")).toBe('Profit estimate cut');
    expect(contextName("Analysts' revenue estimate for the next fiscal year raised to 1,200 from 1,100 on Nov 7 (+9.1%)")).toBe('Sales estimate raised');
    expect(contextName('Something new happened: a line of a kind not known here')).toBe('Something new happened');
  });

  it('gives the figure of each kind of line to stand beside its name, with the true minus, and none where there is none', () => {
    expect(contextFigure(`${TARGET_CONTEXT}295.00 (+81.0% from here; cannot be tested: no history of targets)`)).toBe('+81.0%');
    expect(contextFigure(`${TARGET_CONTEXT}95.00 (-5.0% from here; cannot be tested: no history of targets)`)).toBe('−5.0%');
    // Review 24: "Analyst rating 1.33" gave no scale; the figure says its two ends, without a comma (the names of the lines are a list with commas).
    expect(contextFigure('Analysts rate it 2.10 on average, where 1 is the strongest "buy" (24 analysts; cannot be tested)')).toBe('2.10 (1 buy to 5 sell)');
    expect(contextFigure('The price is 21.3 times the yearly profit per share (P/E): within its range of the past 5 years, 15.0–30.0 (made no difference in tests)')).toBe('21.3');
    expect(contextFigure('Not profitable: profit per share over the past year -1.20 (made no difference in tests)')).toBe('');
    expect(contextFigure('High debt: it owes 2.50 times what belongs to its owners (debt/equity; made no difference in tests)')).toBe('2.50×');
    expect(contextFigure('The price is −5.2% from its average of the past 200 days (100.00), and that average is rising; context only')).toBe('−5.2%');
    expect(contextFigure(`Most owners paid more than today's price: only 11.0${OWNERS_CONTEXT}; the average owner paid 120.00 (+9.1% from here)`)).toBe('11.0%');
    expect(contextFigure('Reported 3 days ago (beat by 4.0%)')).toBe('3 days ago');
    expect(contextFigure('Median analyst target raised to 120.00 from 110.00 on Nov 7 (+9.1%)')).toBe('+9.1%');
    expect(contextFigure("Analysts' EPS estimate cut to 1.10 from 1.20 on Nov 7 (−8.3%)")).toBe('−8.3%');
    expect(contextFigure('Something new happened: a line of a kind not known here')).toBe('');
  });
});

describe('swingFacts: a stock between calm and volatile', () => {
  // A review (2026-11-28): the row led with the calm stocks' figure for a stock that is neither.
  it('gives the range of the two tested groups, then each of them', () => {
    const [swings, fell] = swingFacts(undefined, 38);
    expect(swings).toEqual({label: 'Swings', value: '38% a year', needs: 'between calm and volatile', tip: SWINGS_TIP});
    expect(fell.tip).toBe(FELL_BETWEEN_TIP);
    expect(swingFacts('high', 60)[1].tip).withContext('a stock of a tested group: its own figure').toBe(FELL_TIP);
    expect(fell.label).toBe('Fell a further 20%');
    expect(fell.value).toMatch(/^(\d to \d in 10|\d in 10|.+ to .+) stocks like it, within 13 weeks of the mark$/);
    expect(fell.value).not.toMatch(/^.+ calm stocks/);
    expect(fell.needs).toMatch(/^calm ones .+, volatile ones .+$/);
  });
});

// Pre-registered #12 (tools/signal-backtest/quality_rules.py, FLAG ONLY): a stock whose year of prices holds a day
// that moved by a share split's ratio keeps its mark; its details say what the jump is and what to check, in sight,
// and the swings row says "jump" in place of its group's word.
// Blind review 61 (2026-11-28): with the year of prices not loaded, the details said the fall was "under 4%, a gradual
// slide, not one news event" (the same stock's biggest fall was several times larger), and "Risk of this stock" was
// gone without a word. Nothing about the fall is worked out without the prices, and the risk part says why it is empty.
describe('SignalDetailComponent: a stock whose year of prices did not load', () => {
  beforeEach(() => localStorage.removeItem(MORE_STORAGE_KEY));
  afterEach(() => localStorage.removeItem(MORE_STORAGE_KEY));

  it('says the fall is not known, in the row and in the sentence, rather than a gradual slide', () => {
    const none: DropNews = {headlines: []};
    expect(dropFact(none, 36, false)).toEqual({label: 'Biggest one-day fall', value: 'not known: the year of prices did not load', quiet: true});
    expect(dropFacts(none, 36, false)).toBe('The biggest one-day fall is not known: the year of prices did not load.');
    expect(dropFact(none, 36)?.value).withContext('with the prices, a slide is a slide').toBe('under 4% · a gradual slide, not one news event');
  });

  it('keeps "Risk of this stock", with one line on what is missing and how to get it', () => {
    TestBed.configureTestingModule({imports: [SignalDetailComponent], providers: [provideHttpClient(), provideHttpClientTesting(), {provide: ReadingService, useValue: new FakeReadings()}]});
    const stock = makeStock({symbol: 'ABCD', price: 64, high52: 100, quarters: reportedQuarters(8, {baseRevenue: 100, latestRevenue: 120})});
    const fixture = TestBed.createComponent(SignalDetailComponent);
    fixture.componentRef.setInput('stock', stock);
    fixture.componentRef.setInput('news', {headlines: []});
    fixture.componentRef.setInput('today', '2026-11-21');
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const clean = (it: Element | null) => it?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    expect(clean(el.querySelector('.about-stock h4'))).toBe('Why DIP');
    expect(NO_HISTORY).toBe('The year of prices did not load today, so its swings and its biggest one-day fall are not known. Reload prices to see them.');
    const risk = Array.from(el.querySelectorAll('.about-stock section')).find(it => it.querySelector('h4')?.textContent?.trim() === 'Risk of this stock');
    expect(risk).withContext('the part stays').toBeTruthy();
    expect(Array.from(risk!.querySelectorAll('li')).filter(it => !it.closest('[hidden]')).map(clean)).toContain(NO_HISTORY);
    const fall = Array.from(el.querySelectorAll('dl.fall-fact > div')).map(row => [clean(row.querySelector('dt')), clean(row.querySelector('dd'))]);
    expect(fall).toEqual([['Biggest one-day fall', 'not known: the year of prices did not load']]);
    expect(el.querySelector('dl.fall-fact > div')!.classList).withContext('in the quiet ink').toContain('quiet');
    expect(el.textContent).not.toContain('gradual slide');
  });
});

// Blind review 61 (2026-11-28): "For it" and "Neither" broke across lines, one as "Neith" / "er", where the figures
// beside them were long. The names stay whole on their line; the figures wrap.
describe('SignalDetailComponent: the names of the context line', () => {
  it('never shrink or wrap', () => {
    TestBed.configureTestingModule({imports: [SignalDetailComponent], providers: [provideHttpClient(), provideHttpClientTesting(), {provide: ReadingService, useValue: new FakeReadings()}]});
    const fixture = TestBed.createComponent(SignalDetailComponent);
    fixture.componentRef.setInput('stock', makeStock({
      symbol: 'ABCD', price: 64, high52: 100, quarters: reportedQuarters(8, {baseRevenue: 100, latestRevenue: 120}),
      closes: flatCloses(250, 64),
    }));
    fixture.componentRef.setInput('today', '2026-11-21');
    fixture.detectChanges();
    const names = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('dl.context-names dt'));
    expect(names.length).toBeGreaterThan(0);
    for (const name of names) {
      const style = getComputedStyle(name);
      expect(style.whiteSpace).withContext(name.textContent!).toBe('nowrap');
      expect(style.flexShrink).withContext(name.textContent!).toBe('0');
    }
  });
});

// Roadmap 4: a mark said "not yet"; the reader wants to know what would change it.
describe('SignalDetailComponent: what a WATCH stock is waiting for', () => {
  const rowsOf = (price: number, o: Parameters<typeof makeStock>[0] = {}) => {
    TestBed.configureTestingModule({imports: [SignalDetailComponent], providers: [provideHttpClient(), provideHttpClientTesting(), {provide: ReadingService, useValue: new FakeReadings()}]});
    const fixture = TestBed.createComponent(SignalDetailComponent);
    fixture.componentRef.setInput('stock', makeStock({
      symbol: 'ABCD', price, high52: 100, quarters: reportedQuarters(8, {baseRevenue: 100, latestRevenue: 120}), closes: flatCloses(250, price), ...o,
    }));
    fixture.componentRef.setInput('today', '2026-11-21');
    fixture.detectChanges();
    const clean = (it: Element | null) => it?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    return Array.from((fixture.nativeElement as HTMLElement).querySelector('dl.mark-facts')!.children)
      .map(row => [clean(row.querySelector('dt')), clean(row.querySelector('dd'))]);
  };

  it('names the price that would make it a DIP, after the two facts', () => {
    const rows = rowsOf(92);
    expect(rows.map(row => row[0])).toEqual(['Growing (enough for the mark)', 'Dropped (not enough for the mark)', 'Waiting for']);
    expect(rows[2][1]).toBe('a price of $85.00 or less · 7.6% under today\'s, if it keeps growing');
  });

  it('says why there is no such price where the year\'s highest is not known', () => {
    expect(rowsOf(92, {high52: 0})[2]).toEqual(['Waiting for', 'its highest price of the past year, to measure a drop from']);
  });

  it('gives no price where a jump in the prices may make the year\'s highest wrong', () => {
    const rows = rowsOf(92, {closes: [...flatCloses(200, 184), ...flatCloses(50, 92)]});
    expect(rows[2]).toEqual(['Waiting for', `a drop of 15% · no price given: its prices jumped in a day`]);
  });

  it('gives no price where today\'s is above the year\'s highest that is known', () => {
    expect(rowsOf(120)[2]).toEqual(['Waiting for', 'a drop of 15% · no price given: today\'s is above the year\'s highest known here']);
  });

  it('never says 0.0% under today\'s, which reads as met', () => {
    expect(rowsOf(85.04)[2][1]).toBe('a price of $85.00 or less · less than 0.1% under today\'s, if it keeps growing');
  });

  it('prints a price under a dollar with the decimals the rule needs', () => {
    expect(rowsOf(0.42, {high52: 0.4321})[2][1]).toContain('a price of $0.3672 or less');
  });

  it('has no such row for a DIP', () => {
    expect(rowsOf(80).map(row => row[0])).not.toContain('Waiting for');
  });
});

describe('SignalDetailComponent: a stock whose price jumped by a share split\'s ratio in a day', () => {
  beforeEach(() => localStorage.removeItem(MORE_STORAGE_KEY));
  afterEach(() => localStorage.removeItem(MORE_STORAGE_KEY));

  it('says under "Risk of this stock" what the jump is and that a share split should be checked, and keeps the mark', () => {
    TestBed.configureTestingModule({imports: [SignalDetailComponent], providers: [provideHttpClient(), provideHttpClientTesting(), {provide: ReadingService, useValue: new FakeReadings()}]});
    const stock = makeStock({
      symbol: 'ABCD', price: 40, high52: 100, quarters: reportedQuarters(8, {baseRevenue: 100, latestRevenue: 120}),
      closes: [...flatCloses(200, 80), ...flatCloses(50, 40)],
    });
    const fixture = TestBed.createComponent(SignalDetailComponent);
    fixture.componentRef.setInput('stock', stock);
    fixture.componentRef.setInput('today', '2026-11-21');
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    const clean = (it: Element | null) => it?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
    expect(clean(el.querySelector('.about-stock h4'))).toBe('Why DIP');
    const risk = Array.from(el.querySelectorAll('.about-stock section')).find(it => it.querySelector('h4')?.textContent?.trim() === 'Risk of this stock')!;
    const inSight = Array.from(risk.querySelectorAll('li')).filter(it => !it.closest('[hidden]')).map(clean);
    expect(inSight).toContain(jumpNote(priceJumpFor(stock)!));
    const swings = Array.from(risk.querySelectorAll('dl.mark-facts > div')).find(row => clean(row.querySelector('dt')) === 'Swings')!;
    expect(clean(swings.querySelector('dd'))).toMatch(/^\d+% a year · jump$/);
  });
});

// A review of the page's words (2026-11-28): "Marked: Nov 26, 2 days ago at 406.03: +4.6% since, the market +1.6%"
// stood in the bold of the tested figures two days in, while "Dip candidates" says it is too early to tell for four
// weeks. The figures stay, in the quiet ink, with why at the pointer, until the first check.
describe('SignalDetailComponent: how a DIP did since the page first marked it', () => {
  beforeEach(() => localStorage.removeItem(MORE_STORAGE_KEY));
  afterEach(() => localStorage.removeItem(MORE_STORAGE_KEY));

  function markedRow(today: string): { row: HTMLElement, tip: string } {
    TestBed.configureTestingModule({imports: [SignalDetailComponent], providers: [provideHttpClient(), provideHttpClientTesting(), {provide: ReadingService, useValue: new FakeReadings()}]});
    let log = record(emptyLog(), '2026-11-19', {spy: 600, s: {ABCD: {p: 80, v: 'D'}}});
    log = record(log, today, {spy: 606, s: {ABCD: {p: 82, v: 'D'}}});
    const fixture = TestBed.createComponent(SignalDetailComponent);
    fixture.componentRef.setInput('stock', makeStock({
      symbol: 'ABCD', price: 82, high52: 100, quarters: reportedQuarters(8, {baseRevenue: 100, latestRevenue: 120}), closes: flatCloses(250, 82),
    }));
    fixture.componentRef.setInput('log', log);
    fixture.componentRef.setInput('today', today);
    fixture.detectChanges();
    const row = fixture.debugElement.queryAll(By.css('dl.mark-facts > div')).find(it => it.query(By.css('dt'))?.nativeElement.textContent.trim() === 'Marked')!;
    return {row: row.nativeElement, tip: row.injector.get(MatTooltip).message};
  }

  it('gives the figures in the quiet ink, not bold, and says at the pointer from when they can be read', () => {
    const {row, tip} = markedRow('2026-11-21');
    expect(row.querySelector('dd')!.textContent).toContain('+2.5% since, the market +1.0%');
    expect(row.classList).toContain('quiet');
    expect(row.querySelectorAll('b.fig').length).withContext('no figure in bold').toBe(0);
    expect(tip).toBe('Too early to tell: a few days of prices say little beside tests of 6 months. The first check is on Dec 17.');
  });

  it('gives them as the other figures from the first check on', () => {
    const {row, tip} = markedRow('2026-12-17');
    expect(row.classList).not.toContain('quiet');
    expect(row.querySelectorAll('b.fig').length).toBeGreaterThan(0);
    expect(tip).toBe('');
  });
});

// The owner, 2026-12-28, of what the details lacked: the case against, the overlap with what is held, dollars at risk.
describe('SignalDetailComponent: the case against, the overlap and the dollars at risk', () => {
  const stock = makeStock({symbol: 'ACME', price: 80, high52: 100, nextEps: -3, closes: weeklyPattern(250, [0.05, -0.04]),
    quarters: reportedQuarters(8, {baseRevenue: 100, latestRevenue: 144})});
  let views: FakeClaudeViews;

  function details(o: { overlap?: Overlap, known?: object } = {}) {
    views = new FakeClaudeViews();
    if (o.known) {
      views.knows({views: {ACME: {'2026-11-20': {...keptView('WAIT') as object, ...o.known}}}});
    }
    TestBed.configureTestingModule({imports: [SignalDetailComponent], providers: [
      {provide: ClaudeViewService, useValue: views}, {provide: ReadingService, useValue: new FakeReadings()}]});
    const fixture = TestBed.createComponent(SignalDetailComponent);
    fixture.componentRef.setInput('stock', stock);
    fixture.componentRef.setInput('overlap', o.overlap);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  const clean = (it: Element | null) => it?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const rowsOf = (el: HTMLElement) => Array.from(el.querySelectorAll('.about-stock dl.mark-facts > div')).map(it => [clean(it.querySelector('dt')), clean(it.querySelector('dd'))]);

  it('gives the case against in one line, and the AI\'s main risk after it, marked as the AI\'s and not tested', () => {
    const lines = Array.from(details({known: {risk: 'A new law could end its sales to China.'}}).querySelectorAll('.case-against p')).map(clean);
    expect(lines).toEqual([
      jasmine.stringMatching(/^Its profit is falling while its sales grow/) as unknown as string,
      'AI · not tested: A new law could end its sales to China.',
    ]);
  });

  it('leaves the AI\'s line out where it said none', () => {
    expect(details({known: {}}).querySelectorAll('.case-against p').length).toBe(1);
  });

  it('says how many of the stocks held it moved with, with their names', () => {
    const el = details({overlap: {count: 2, of: 5, names: ['ABCD', 'EFGH'], unknown: 0}});
    expect(rowsOf(el)).toContain(['Moves with yours', '2 of the 5 others you hold · ABCD, EFGH']);
    TestBed.resetTestingModule();
    expect(rowsOf(details()).map(it => it[0])).withContext('nothing held').not.toContain('Moves with yours');
  });

  it('says what $1,000 could become in a bad quarter, as an estimate', () => {
    expect(rowsOf(details()).find(it => it[0] === '$1,000 in a bad quarter')![1]).toMatch(/^about \$\d{3} · estimate: 1 quarter in 10 ends lower$/);
  });

  it('names a company that passes on its sales alone for what it is', () => {
    expect(rowsOf(details())[0][0]).toBe('Sales growing, profit falling (enough for the mark)');
  });
});
