import {ComponentFixture, fakeAsync, flush, TestBed, tick as tick$} from "@angular/core/testing";
import {By} from "@angular/platform-browser";
import {NoopAnimationsModule} from "@angular/platform-browser/animations";
import {MatTooltip} from "@angular/material/tooltip";
import {CouldAddComponent} from "./could-add.component";
import {
  Addition, COLUMN_HELP, couldAddHeadline, couldAddLead, FIT_NOTE, NO_SIZE_NOTE, nothingToAdd, ORDER_NOTE, readingOf, Recommendation, RowReading, sellNote, SIZE_RULES, SizingInput, tickHint
} from "../recommendations";
import {MORE_STORAGE_KEY} from "../more/more.service";
import {TestedCases} from "../sizing";
import {FACTS_NOTE, StockFacts} from "../stock-facts";
import {CASES_LIMIT, SEVERAL_FACTS} from "../evidence";
import {CASE_HELP, COMPARE_NOTE, StockCase} from "../case-against";
import {CompareTickedComponent} from "../compare-ticked/compare-ticked.component";
import {Trade} from "../position-panel/position-panel.component";
import {PurchaseFormComponent} from "../purchase-form/purchase-form.component";
import {PurchasesFormComponent} from "../purchases-form/purchases-form.component";
import {FIGURES_2026_11_21 as F} from "../testing/figures";
import {provideHttpClient} from "@angular/common/http";
import {HttpTestingController, provideHttpClientTesting} from "@angular/common/http/testing";
import {of} from "rxjs";
import {MicrosoftMoneyService, Stock} from "../../api/microsoft-money.service";
import {money} from "../format";
import {PortfolioAiService} from "../portfolio-ai.service";
import {AI_COLUMN, MixReading, NO_AI_STATE, Reading} from "../portfolio-ai";
import {makeStock} from "../testing/fixtures";

const VOLATILE: TestedCases = {group: 'volatile', lossPercent: 41, typicalPercent: 2.4, gainPercent: 85};
const MIDDLE: TestedCases = {group: 'middle', lossPercent: 31, typicalPercent: -0.1, gainPercent: 56};

/** Two made-up stocks sized for a made-up portfolio worth $10,000 that holds three stocks. */
const ACME: Recommendation = {
  symbol: 'ACME', cases: VOLATILE,
  size: {sharePercent: 20.13, dollars: 2012.99, loss: 825.32, gain: 1711.04, capped: false},
  fit: {holdings: 3, sector: 'Technology', sameSector: 2, tied: 0.61, recent: 0.7, with: [{symbol: 'AAA', correlation: 0.66}], close: true},
};
const ZED: Recommendation = {
  symbol: 'ZED', cases: MIDDLE,
  size: {sharePercent: 12.2, dollars: 1220, loss: 378.2, gain: 683.2, capped: true},
  fit: {holdings: 3, sector: 'Energy', sameSector: 0, tied: 0.31, recent: 0.2, with: [], close: false},
};

/** The made-up portfolio those sizes are for: three stocks in between, with a limit of 20%. */
const BROKERAGE: SizingInput = {
  portfolioValue: 10_000, limitPercent: 20,
  holdings: ['AAA', 'BBB', 'CCC'].map(symbol => ({symbol, value: 3000, cases: MIDDLE})),
};
/** The first row worked out in words, as the page hands it in. */
const READING: RowReading = readingOf(ACME, BROKERAGE, F)!;

/** CCC is one of the three held, marked DIP BUY and $400 under its share: what could be added to it. */
const MORE_CCC: Addition = {symbol: 'CCC', sharePercent: 4, dollars: 400, loss: 124, gain: 224, capped: false};

type Inputs = Partial<Pick<CouldAddComponent,
  'stocks' | 'recommendations' | 'portfolio' | 'marked' | 'fresh' | 'loading' | 'reading' | 'additions' | 'sizing' | 'cash' | 'names' | 'portfolioId'
  | 'unpriced' | 'unchecked' | 'facts' | 'prices' | 'positions' | 'today' | 'keep' | 'cases'>>;

/** The AI's service as the page has it, with no network: the test answers what it asks. */
const AI_PROVIDERS = [provideHttpClient(), provideHttpClientTesting(), {provide: MicrosoftMoneyService, useValue: {getMarket: () => of({})}}];

/** The box for Brokerage: worth $10,000, of which $9,000 is in its three stocks and $1,000 is cash. */
function create(inputs: Inputs = {}): ComponentFixture<CouldAddComponent> {
  const fixture = TestBed.createComponent(CouldAddComponent);
  Object.entries({recommendations: [ACME, ZED], portfolio: 'Brokerage', marked: 2, reading: READING, sizing: BROKERAGE, cash: 1000, ...inputs})
    .forEach(([name, value]) => fixture.componentRef.setInput(name, value));
  fixture.detectChanges();
  return fixture;
}

const say = (el: Element | null | undefined) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim();
const page = (fixture: ComponentFixture<CouldAddComponent>) => fixture.nativeElement as HTMLElement;
/** The table's headings and rows without the column of tick boxes, which holds no words. */
const headings = (fixture: ComponentFixture<CouldAddComponent>) => Array.from(page(fixture).querySelectorAll('.table-scroll thead th:not(.tick)')).map(say);
const rows = (fixture: ComponentFixture<CouldAddComponent>) =>
  Array.from(page(fixture).querySelectorAll('.table-scroll tbody tr:not(.group):not(.form-row)'))
    .map(row => Array.from(row.querySelectorAll('th, td:not(.tick):not(.act)')).map(say));
const boxes = (fixture: ComponentFixture<CouldAddComponent>) =>
  Array.from(page(fixture).querySelectorAll<HTMLInputElement>('tbody input[type="checkbox"]'));
/** Ticks, or unticks, the box of the row with that stock, the way a click does. */
function tick(fixture: ComponentFixture<CouldAddComponent>, symbol: string): void {
  boxes(fixture).find(box => box.getAttribute('aria-label')!.includes(` ${symbol} `))!.click();
  fixture.detectChanges();
}
/** The lines under the table that say what the ticked purchase would do. */
const splitSays = (fixture: ComponentFixture<CouldAddComponent>) => Array.from(page(fixture).querySelectorAll('.split p:not(.unsaved)')).map(say);
const notes = (fixture: ComponentFixture<CouldAddComponent>) => Array.from(page(fixture).querySelectorAll('p.note')).map(say);
/** The answer to a tick, beside the instruction: figures with their names, as [name, figure] pairs. */
const facts = (fixture: ComponentFixture<CouldAddComponent>) =>
  Array.from(page(fixture).querySelectorAll('.tick-answer dl.facts > div')).map(fact => [say(fact.querySelector('dt')), say(fact.querySelector('dd'))]);
/** The one control of the box's explanations, and what it opens. */
const about = (fixture: ComponentFixture<CouldAddComponent>) => ({
  button: page(fixture).querySelector<HTMLButtonElement>('.about button.about-toggle')!,
  body: page(fixture).querySelector<HTMLElement>('.about .about-body')!,
});
/** The example under the table, as [label, sentence] pairs. */
const example = (fixture: ComponentFixture<CouldAddComponent>) =>
  Array.from(page(fixture).querySelectorAll('.reading dl > div')).map(line => [say(line.querySelector('dt')), say(line.querySelector('dd'))]);

describe('CouldAddComponent ("Could add": the stocks marked DIP BUY, each sized for the portfolio being shown)', () => {
  beforeEach(() => {
    localStorage.removeItem(MORE_STORAGE_KEY);
    TestBed.configureTestingModule({imports: [CouldAddComponent, NoopAnimationsModule], providers: AI_PROVIDERS});
  });
  afterEach(() => localStorage.removeItem(MORE_STORAGE_KEY));

  it('has its title, and says beside it which stocks these are and that the page ranks none of them', () => {
    const fixture = create();
    expect(say(page(fixture).querySelector('h2'))).toBe('Could add');
    expect(say(page(fixture).querySelector('.head .headline'))).toBe(couldAddHeadline(2, 'Brokerage'));
    expect(say(page(fixture).querySelector('.head .headline'))).toBe('2 stocks marked DIP BUY, not in Brokerage yet · not ranked');
    expect(say(page(fixture).querySelector('p.lead'))).withContext('the paragraph itself is with the explanations').toBe(couldAddLead(2, 'Brokerage'));
  });

  // The owner, of this box when it began with a paragraph, had three lines about a tick and ten notes around the
  // table: "too much text and not much signal". Above the table one sentence is left, the instruction.
  it('keeps one sentence in sight above the table: what to do', () => {
    const fixture = create();
    const sentences = Array.from(page(fixture).querySelectorAll('.top p, .tick-answer p')).map(say);
    expect(sentences).toEqual([tickHint(1000)]);
    expect(sentences[0]).toBe('Tick stocks to split your cash ($1,000) between them.');
  });

  it('keeps every explanation of the box behind one control under the table, closed until it is asked for', () => {
    const fixture = create();
    const {button, body} = about(fixture);
    expect(say(button)).toBe('How to read this table');
    expect(button.getAttribute('aria-expanded')).toBe('false');
    expect(body.hidden).toBeTrue();
    expect(page(fixture).querySelectorAll('button.about-toggle').length).withContext('one control, not one a note').toBe(1);
    expect(page(fixture).querySelector('app-more')).withContext('no "more" inside it: opened, the notes are whole').toBeNull();
    // Nothing is taken away: the lead, the example, the notes and whose an order of the rows is are all behind it.
    expect(Array.from(body.children).map(part => part.className.split(' ')[0])).toEqual(['lead', 'sell', 'reading', 'note', 'note', 'order-note']);
    expect(say(body.querySelector('.order-note'))).toBe(ORDER_NOTE);
    button.click();
    fixture.detectChanges();
    expect([button.getAttribute('aria-expanded'), body.hidden]).toEqual(['true', false]);
  });

  it('shows no sentence outside that control but the instruction and one quiet line about the cases, with nothing ticked', () => {
    const fixture = create();
    const inSight = Array.from(page(fixture).querySelectorAll('p')).filter(p => !p.closest('[hidden]')).map(say);
    expect(inSight).toEqual([tickHint(1000), CASES_LIMIT]);
  });

  // The owner had it put back in sight: the three cases are from tests in a rising market. One quiet line under the
  // table whose columns it is about, and none while the table has no such columns.
  it('says under the table, in one quiet line, when the three cases were tested', () => {
    const fixture = create();
    const line = page(fixture).querySelector('.body p.caveat')!;
    expect(say(line)).toBe(CASES_LIMIT);
    expect(say(line)).toMatch(/^Bad, typical and good case: tested in \d{4}–\d{4}, when the market was rising\. In a falling market they can be worse\.$/);
    // Between the table and the line stands the block of the ticked stocks, which draws nothing while none is ticked.
    expect(line.previousElementSibling?.classList.contains('compare-block')).toBeTrue();
    expect(line.previousElementSibling?.previousElementSibling?.classList.contains('table-scroll')).withContext('under the table').toBeTrue();
    const noSizes = create({recommendations: [{symbol: 'ACME', cases: VOLATILE}], reading: undefined, sizing: undefined, cash: undefined});
    expect(page(noSizes).querySelector('p.caveat')).withContext('no cases in the table: nothing to say of them').toBeNull();
  });

  it('gives each stock a row: its size as a share first and dollars second, a bad and a good half-year at that size, and its fit', () => {
    const fixture = create();
    expect(headings(fixture)).toEqual(['Stock', 'Size', 'With your cash', 'Bad case', 'Typical', 'Good case', 'Sector (you own)', 'Moves with yours']);
    expect(rows(fixture)).toEqual([
      ['ACME', '20.1% $2,013', '', '−$825', '+$48', '+$1,711', 'Technology (2)', 'AAA'],
      ['ZED', '12.2% $1,220 at your limit', '', '−$378', '−$1', '+$683', 'Energy (none)', 'none'],
    ]);
  });

  // "at your limit" on most rows of a portfolio whose limit binds made the table wider than its box: 22px beside
  // the plan on a full-width window, 42px at 1280. There the tag reads "limit": the two words before it are not
  // drawn, are still read out, and the sentence is where the pointer rests.
  it('shortens "at your limit" to "limit" where the box has no room for the words', () => {
    const fixture = create();
    const tag = page(fixture).querySelector('tbody td.size .capped') as HTMLElement;
    expect(say(tag)).toBe('at your limit');
    const words = tag.querySelector('.at') as HTMLElement;
    expect(words).withContext('the two words that step back').not.toBeNull();
    const drawn = () => words.getBoundingClientRect().width > 1;
    (fixture.nativeElement as HTMLElement).style.width = '1500px';
    expect(drawn()).withContext('a box with room: the three words').toBeTrue();
    (fixture.nativeElement as HTMLElement).style.width = '1300px';
    expect(drawn()).withContext('the box beside the plan: "limit"').toBeFalse();
    expect(say(tag)).withContext('still read out in full').toBe('at your limit');
    expect(getComputedStyle(words).display).withContext('not taken from a screen reader').not.toBe('none');
  });

  // With seventeen columns, a table of longer figures (a bigger portfolio, more cash to split) can be wider than its
  // box whatever is trimmed. One column gives way then, so that "Add" is not cut off: a sector may take a second
  // line. Every figure stays on one line.
  it('lets the sector take a second line before the table is wider than its box, and no figure', () => {
    const fixture = create();
    // In a wide box too: the rule is for every width, and the browser uses it only when the table would not fit.
    (fixture.nativeElement as HTMLElement).style.width = '1500px';
    const wraps = (name: string) => getComputedStyle(page(fixture).querySelector(`.table-scroll tbody td${name}`)!).whiteSpace;
    expect(wraps('.fit.sector')).toBe('normal');
    expect([wraps('.fit.moves'), wraps('.size'), wraps('.num')]).toEqual(['nowrap', 'nowrap', 'nowrap']);
    // In a narrow box the column is as wide as its heading, which held it there: the heading may take two lines too.
    const heading = page(fixture).querySelector('.table-scroll thead th.sector-head .sort-head')!;
    expect(getComputedStyle(heading).whiteSpace).withContext('a box with room: one line').toBe('nowrap');
    (fixture.nativeElement as HTMLElement).style.width = '1040px';
    expect(getComputedStyle(heading).whiteSpace).withContext('a narrow box').toBe('normal');
    // There the size may take a second line as well ("add 24.4% $2,837" over "limit"), between its parts and never
    // inside one: a share, an amount and the tag each stay whole.
    expect(wraps('.size')).withContext('a narrow box: the size gives way too').toBe('normal');
    expect(['.share', '.sub', '.capped'].map(name => wraps(`.size ${name}`))).toEqual(['nowrap', 'nowrap', 'nowrap']);
    expect([wraps('.fit.moves'), wraps('.num:not(.size)')]).withContext('and still no other figure').toEqual(['nowrap', 'nowrap']);
  });

  // The space between a size's share and its amount stood inside the amount's part, which never breaks: the size kept
  // its one line in a narrow box whatever the rule allowed, and the table was 3px wider than its box at a 1,100px
  // window as opened, 18px with the window's scroll bar.
  it('can really break a size between its share and its amount in a narrow box, and reads as before', () => {
    const fixture = create();
    (fixture.nativeElement as HTMLElement).style.width = '1040px';
    const cell = page(fixture).querySelector<HTMLElement>('.table-scroll tbody td.size')!;
    cell.style.width = '1px';
    const top = (name: string) => cell.querySelector(name)!.getBoundingClientRect().top;
    expect(top('.sub')).withContext('the amount under the share').toBeGreaterThan(top('.share'));
    expect(say(cell)).toBe('20.1% $2,013');
  });

  // A stock that is owned has "held" beside its symbol; in a narrow box the tag stands under the symbol, as a mark
  // stands under its symbol in "What you own" there, so that the column is as wide as a symbol.
  it('sets "held" under the symbol in a narrow box', () => {
    const fixture = create({additions: [MORE_CCC]});
    const held = page(fixture).querySelector<HTMLElement>('tbody th .held');
    expect(held).withContext('an owned row').not.toBeNull();
    const symbol = held!.parentElement!.querySelector<HTMLElement>('button.symbol')!;
    (fixture.nativeElement as HTMLElement).style.width = '1500px';
    expect(held!.getBoundingClientRect().top).withContext('a box with room: beside it').toBeLessThan(symbol.getBoundingClientRect().bottom - 4);
    (fixture.nativeElement as HTMLElement).style.width = '1040px';
    expect(held!.getBoundingClientRect().top).withContext('a narrow box: under it').toBeGreaterThanOrEqual(symbol.getBoundingClientRect().bottom - 1);
  });

  // "Your mix" stands at the right of the table where the table keeps the room it needs beside it: from a box of
  // 1,700px (at a 1707 window the table was 122px wider than the 1,279px the panel left it). There it follows the
  // table's own end: the ticked stocks side by side, wider in one line than the table, set it 600px away at 2560.
  it('sets "Your mix" right after the table\'s end where the box is 1,700px or more, and above the table in a narrower one', () => {
    const fixture = create();
    tick(fixture, 'ACME');
    tick(fixture, 'ZED');
    const answer = page(fixture).querySelector<HTMLElement>('.tick-answer')!;
    const table = page(fixture).querySelector<HTMLElement>('.table-scroll table')!;
    const gap = (box: string) => {
      (fixture.nativeElement as HTMLElement).style.width = box;
      return Math.round(answer.getBoundingClientRect().left - table.getBoundingClientRect().right);
    };
    expect(gap('1600px')).withContext('a narrower box: the answer is above the table').toBeLessThan(0);
    expect(gap('1800px')).withContext('beside the table').toBeGreaterThan(0);
    expect(gap('2500px')).withContext('right after its end').toBeLessThanOrEqual(40);
  });

  // A review found the answer's tested figures and its facts about the mix run together in one list, against the
  // page's rule that the kinds of guidance stay apart, and "−$2,032 today, −$3,672 after" broken after its second
  // "−", which read as a gain. Each kind is under its name; a figure keeps its word and its sign.
  // With "AI: " in every row's word, three ticked and the AI's star, the table was 4px wider than its box at a 1,085
  // window and filled a 1,100 one to the pixel: its eighteen cells stand 5px apart there, 18px more room.
  it('sets the cells 5px apart in a narrow box', () => {
    const fixture = create();
    const gap = (width: string) => {
      (fixture.nativeElement as HTMLElement).style.width = width;
      return getComputedStyle(page(fixture).querySelector('tbody tr[data-row] td.size')!).paddingRight;
    };
    expect([gap('1500px'), gap('1040px')]).toEqual(['12px', '5px']);
  });

  // A review found the top of a heading's focus ring cut off: the table's scroll box clips what is above it, and the
  // ring stands 4px out (2px, 2px away). The box has that room inside it, and the table stands where it stood.
  it('keeps the focus ring of a heading inside the table\'s scroll box, the table where it stood', () => {
    const scroll = getComputedStyle(page(create()).querySelector('.table-scroll')!);
    expect(parseFloat(scroll.paddingTop)).toBeGreaterThanOrEqual(4);
    expect(parseFloat(scroll.paddingTop) + parseFloat(scroll.marginTop)).toBe(14);
  });

  // Two reviews found the panel open on what the ticked could take, the size of each bought together nowhere, and the
  // amount to buy only in the rows' column. Under "With your cash", each ticked stock with its amount and of what.
  it('names each ticked stock in the panel with what it gets of the cash and of what, under "With your cash"', () => {
    const fixture = create();
    (fixture.nativeElement as HTMLElement).style.width = '1800px';
    tick(fixture, 'ACME');
    tick(fixture, 'ZED');
    const line = page(fixture).querySelector<HTMLElement>('.tick-answer .ticked-names')!;
    expect(line.previousElementSibling!.classList).withContext('under "With your cash"').toContain('tick-head');
    const parts = fixture.componentInstance.split!.parts;
    const cash = (symbol: string) => say(page(fixture).querySelector(`tr[data-row="${symbol}"] td.cash .share`));
    const of = (symbol: string) => {
      const part = parts.find(it => it.symbol === symbol)!;
      return part.bound === 'cash' && money(part.gap) !== cash(symbol) ? ` of ${money(part.gap)}` : '';
    };
    expect(say(line)).toBe(`ACME ${cash('ACME')}${of('ACME')} · ZED ${cash('ZED')}${of('ZED')}`);
    expect(say(line)).withContext('a part of each: of what').toContain(' of $');
    expect(getComputedStyle(line).display).withContext('in the panel').not.toBe('none');
    expect(Array.from(line.querySelectorAll('.name')).every(name => getComputedStyle(name).whiteSpace === 'nowrap'))
      .withContext('each stock with its amount on one line').toBeTrue();
  });

  // Review O (and six before it): a ticked row kept its size alone ($3,514) in bold while the panel split the cash over
  // its size bought together ($2,632), shown nowhere in the table. With two or more ticked, the row shows that size.
  it('shows a ticked row\'s size bought together with the others, its size alone at the pointer, and adds up to the panel', () => {
    const fixture = create();
    const size = (symbol: string) => page(fixture).querySelector<HTMLElement>(`tr[data-row="${symbol}"] td.size`)!;
    const alone = say(size('ACME'));
    tick(fixture, 'ACME');
    expect(say(size('ACME'))).withContext('one ticked: its size alone').toBe(alone);
    tick(fixture, 'ZED');
    const parts = fixture.componentInstance.split!.parts;
    for (const part of parts) {
      expect(say(size(part.symbol)).startsWith(`${part.owned ? 'add ' : ''}${part.sharePercent!.toFixed(1)}% ${money(part.gap)}`))
        .withContext(part.symbol).toBeTrue();
      expect(size(part.symbol).classList).toContain('together');
      expect(say(size(part.symbol))).toContain('bought together with the others ticked');
    }
    const tip = fixture.debugElement.query(By.css('tr[data-row="ACME"] td.size')).injector.get(MatTooltip).message;
    expect(tip).toContain(`Alone: ${alone.split(' ').slice(0, 2).join(', ')}`);
    // The rows add up to what the panel says the ticked could take.
    const sum = parts.reduce((all, part) => all + part.gap, 0);
    expect(say(page(fixture).querySelector('.tick-answer .fact-group dd'))).toContain(`${money(sum)} together`);
    tick(fixture, 'ZED');
    expect(say(size('ACME'))).withContext('back to one: alone again').toBe(alone);
  });

  it('says the answer to a tick in two kinds, each under its name, and never breaks a figure from its word', () => {
    const fixture = create();
    tick(fixture, 'ACME');
    tick(fixture, 'ZED');
    const groups = Array.from(page(fixture).querySelectorAll('.tick-answer .fact-group'));
    expect(groups.map(group => say(group.querySelector('.facts-kind')))).toEqual(['Tested', 'Facts about the mix']);
    // Why the room is less than the rows' sizes added up: at the pointer on it.
    expect(fixture.debugElement.queryAll(By.css('.tick-answer dl.facts > div'))[0].injector.get(MatTooltip).message)
      .toContain('Bought together, each size can be larger than alone');
    const names = (group: Element) => Array.from(group.querySelectorAll('dt')).map(say);
    // The cash is the user's own figure, split by a rule no test compared with others: with the facts (a review found
    // it under "Tested" while the help says the split was not tested).
    expect(names(groups[0])).toEqual(['The 2 ticked could take', 'All at their bad case']);
    expect(names(groups[1])).toEqual(['Cash to split', 'Stocks you own']);
    const pairs = Array.from(page(fixture).querySelectorAll<HTMLElement>('.tick-answer dd .pair'));
    expect(pairs.length).toBeGreaterThan(0);
    const amounts = pairs.filter(pair => pair.textContent!.includes('$'));
    expect(amounts.length).toBeGreaterThan(0);
    expect(amounts.every(pair => getComputedStyle(pair).whiteSpace === 'nowrap')).withContext('an amount never breaks from its sign').toBeTrue();
    // Words without an amount may wrap ("the same 27% of what each could take" ran 39px past a phone's window).
    expect(pairs.filter(pair => !pair.textContent!.includes('$')).every(pair => getComputedStyle(pair).whiteSpace === 'normal')).toBeTrue();
    const owned = Array.from(groups[1].querySelectorAll('dd')).map(say);
    expect(owned).toEqual(['$1,000, 27% of the $3,692, the same part for each', '3 today, 5 after']);
    expect(Array.from(groups[1].querySelectorAll('dd .pair')).map(say)).withContext('in parts that do not break inside')
      .toEqual(['$1,000,', '27% of the $3,692,', 'the same part for each', '3 today,', '5 after']);
    // What the two could take, beside their rows' sizes added up, as a reader adds them (in this portfolio of three
    // stocks, more: the tip says why).
    expect(say(groups[0].querySelector('dd'))).toBe('$3,692 together, $3,233 alone');
  });

  // Over the table (a box under 1,700px) the answer stays under the page's bar while the table scrolls: each kind's
  // name stands at the start of its figures' line, not on a line of its own above them (seven lines covered rows at
  // 1707).
  it('sets each kind\'s name at the start of its figures\' line where the answer is over the table', () => {
    const fixture = create();
    (fixture.nativeElement as HTMLElement).style.width = '1300px';
    tick(fixture, 'ACME');
    tick(fixture, 'ZED');
    for (const group of Array.from(page(fixture).querySelectorAll('.tick-answer .fact-group'))) {
      const name = group.querySelector('.facts-kind')!.getBoundingClientRect();
      const first = group.querySelector('dl.facts > div')!.getBoundingClientRect();
      expect(Math.abs(first.top - name.top)).withContext(say(group.querySelector('.facts-kind'))).toBeLessThan(12);
      expect(first.left).toBeGreaterThan(name.right);
    }
  });

  // Five reviews lost the column names as the table was scrolled: they stick under the page's bar, and under the
  // answer to the ticks where that sticks over the table; only where the table fits its box (its box scrolls below).
  it('keeps the column names in sight under the page\'s bar and the answer to the ticks, where the table fits its box', () => {
    spyOnProperty(window, 'innerHeight').and.returnValue(1000);   // a window the answer takes a fifth of or less
    const fixture = create();
    const el = fixture.nativeElement as HTMLElement;
    const th = () => getComputedStyle(page(fixture).querySelector('thead th')!);
    const box = () => getComputedStyle(page(fixture).querySelector('.table-scroll')!);
    el.style.width = '1300px';
    fixture.detectChanges();
    expect(box().overflowX).toBe('visible');
    expect(th().position).toBe('sticky');
    expect(th().top).withContext('nothing ticked: under the bar').toBe('48px');
    tick(fixture, 'ZED');
    fixture.detectChanges();
    const answer = page(fixture).querySelector<HTMLElement>('.tick-answer')!;
    expect(getComputedStyle(answer).position).toBe('sticky');
    expect(th().top).withContext('under the answer').toBe(`${48 + answer.offsetHeight}px`);
    el.style.width = '1800px';
    fixture.componentInstance.ngAfterViewChecked();
    expect(th().top).withContext('the answer beside the table').toBe('48px');
    el.style.width = '900px';
    expect(box().overflowX).withContext('a box the table may not fit: it scrolls').toBe('auto');
    expect(th().position).toBe('static');
  });

  // Two reviews found the answer over the table covering a quarter to two fifths of a short window (1100 by 800,
  // 1280 by 800, 1707 by 860), the ticked rows under it, and over the side by side's stock names; the panel at the
  // right was 868px tall in a window of 860, its "Ask again" out of sight while the table scrolled.
  it('keeps the answer in sight only while it takes a fifth of the window or less, and never over the side by side', () => {
    const height = spyOnProperty(window, 'innerHeight').and.returnValue(1000);
    const fixture = create();
    const el = fixture.nativeElement as HTMLElement;
    el.style.width = '1300px';
    tick(fixture, 'ZED');
    fixture.detectChanges();
    const answer = page(fixture).querySelector<HTMLElement>('.tick-answer')!;
    const th = () => getComputedStyle(page(fixture).querySelector('thead th')!);
    expect(getComputedStyle(answer).position).toBe('sticky');
    height.and.returnValue(answer.offsetHeight * 5 - 10);
    fixture.componentInstance.onWindowResize();
    expect(getComputedStyle(answer).position).withContext('more than a fifth of the window: above the table').toBe('static');
    expect(th().top).withContext('the names under the bar alone').toBe('48px');
    height.and.returnValue(answer.offsetHeight * 5 + 10);
    fixture.componentInstance.onWindowResize();
    expect(getComputedStyle(answer).position).toBe('sticky');
    // What stands under the table passes over the answer, with the box's white.
    const under = page(fixture).querySelector<HTMLElement>('.body > app-compare-ticked, .body > .caveat')!;
    expect(Number(getComputedStyle(under).zIndex)).toBeGreaterThan(Number(getComputedStyle(answer).zIndex));
    expect(getComputedStyle(under).backgroundColor).not.toBe('rgba(0, 0, 0, 0)');
    // The panel at the right is held to the window under the bar, and scrolls inside itself.
    el.style.width = '1800px';
    fixture.componentInstance.ngAfterViewChecked();
    expect(getComputedStyle(answer).position).toBe('sticky');
    expect(getComputedStyle(answer).maxHeight).not.toBe('none');
    expect(getComputedStyle(answer).overflowY).toBe('auto');
  });

  // Two reviews saw the room kept for the answer before a tick (62 to 90px) as an empty band over the table. None is
  // kept: the window scrolls by what the answer adds, so a tick still leaves the row under the pointer.
  it('keeps no empty room over the table before anything is ticked', () => {
    const fixture = create();
    const answer = page(fixture).querySelector<HTMLElement>('.tick-answer')!;
    for (const width of ['1300px', '989px']) {
      (fixture.nativeElement as HTMLElement).style.width = width;
      expect(answer.getBoundingClientRect().height).withContext(width).toBeLessThan(40);
    }
  });

  // A review read "Group▾ Dropped" as Group's arrow: in a column of figures it stood before the words, in the room of
  // the column before. It follows the words in every column now, with room before the next column's words.
  it('sets the arrow of the column the rows follow after its words, nearer them than any other heading\'s', () => {
    const fixture = create();
    (fixture.nativeElement as HTMLElement).style.width = '1300px';
    for (const column of ['size', 'bad', 'symbol'] as const) {
      fixture.componentInstance.sortBy(column);
      fixture.detectChanges();
      const th = page(fixture).querySelector<HTMLElement>('thead th[aria-sort]')!;
      const button = th.querySelector<HTMLElement>('.sort-head')!;
      const arrow = getComputedStyle(button, '::after');
      expect(parseFloat(arrow.left)).withContext(`${column}: after the words`).toBeCloseTo(button.getBoundingClientRect().width + 4, 0);
      expect(parseFloat(getComputedStyle(th).paddingRight)).withContext(`${column}: room for it`).toBe(22);
    }
    // A heading of two lines: after its last word, in the line.
    fixture.componentInstance.sortBy('cash');
    fixture.detectChanges();
    const twoLines = page(fixture).querySelector<HTMLElement>('thead th.two-lines[aria-sort] .sort-head');
    if (twoLines) {
      expect(getComputedStyle(twoLines, '::after').position).toBe('static');
    }
  });

  // The owner of the page asked to see these four in the box. What the mark rests on stands beside the stock, as in
  // "Dip candidates"; the context no test could use comes after the plan's numbers, set quieter.
  describe('what the page knows of the stock itself', () => {
    const FACTS: Record<string, StockFacts> = {
      ACME: {
        dropped: '−42%', droppedTip: '41.6% below its highest price of the past year.',
        growing: 'profit +21%', growingTip: 'Expected profit per share +21.0%, sales +9.0% on a year ago.',
        target: '+56%', targetTip: "Analysts' middle price target is 156.00 (+56.0% from here; cannot be tested: no history of targets).",
        holders: '38%', holdersTip: '38.0% of its owners are in profit; the average owner paid 120.00 (+20.0% from here).',
      },
      // A stock with no price target on record and too little history for its owners' prices.
      ZED: {dropped: '−17%', droppedTip: '17.2% below its highest price of the past year.', growing: 'sales +27%', growingTip: '',
        target: '', targetTip: '', holders: '', holdersTip: ''},
    };

    it('adds four columns: how far it dropped and how it grows beside the stock, the two pieces of context after the numbers', () => {
      const fixture = create({facts: FACTS});
      expect(headings(fixture)).toEqual([
        'Stock', 'Dropped', 'Growing', 'Size', 'With your cash', 'Bad case', 'Typical', 'Good case', 'Analyst target', 'Holders in profit', 'Sector (you own)', 'Moves with yours',
      ]);
      expect(rows(fixture)).toEqual([
        ['ACME', '−42%', 'profit +21%', '20.1% $2,013', '', '−$825', '+$48', '+$1,711', '+56%', '38%', 'Technology (2)', 'AAA'],
        ['ZED', '−17%', 'sales +27%', '12.2% $1,220 at your limit', '', '−$378', '−$1', '+$683', '—', '—', 'Energy (none)', 'none'],
      ]);
    });

    it('keeps the amount of a ticked stock with the plan\'s numbers, before the context', () => {
      const fixture = create({facts: FACTS});
      tick(fixture, 'ACME');
      expect(headings(fixture).slice(3, 9)).toEqual(['Size', 'With your cash', 'Bad case', 'Typical', 'Good case', 'Analyst target']);
    });

    it('says them with the keyboard on the stock too, each under the name of its column, in the order of the columns', () => {
      const fixture = create({facts: FACTS, names: {ACME: 'Acme Tools Inc'}});
      fixture.componentInstance.onStockFocus('ACME', {target: {matches: () => true}} as unknown as FocusEvent);
      fixture.detectChanges();
      const lines = fixture.debugElement.query(By.css('tbody button.symbol')).injector.get(MatTooltip).message.split('\n');
      expect(lines.map(line => line.split(':')[0])).toEqual(
        ['Acme Tools Inc', 'Dropped', 'Growing', 'Analyst target', 'Holders in profit', 'Moves with yours']);
      expect(lines[1]).toBe('Dropped: 41.6% below its highest price of the past year.');
    });

    it('says the sentence behind each cell where the pointer rests', () => {
      const fixture = create({facts: FACTS});
      const first = fixture.debugElement.queryAll(By.css('tbody tr'))[0];
      const tips = first.queryAll(By.directive(MatTooltip)).map(it => it.injector.get(MatTooltip).message);
      expect(tips).toContain(FACTS['ACME'].droppedTip);
      expect(tips).toContain(FACTS['ACME'].growingTip);
      expect(tips).toContain(FACTS['ACME'].targetTip);
      expect(tips).toContain(FACTS['ACME'].holdersTip);
    });

    // Colour is for the mark and what it rests on. The two pieces of context keep their sign and get no green or red.
    it('marks the two pieces of context as context, in the heading and in every row', () => {
      const fixture = create({facts: FACTS});
      expect(Array.from(page(fixture).querySelectorAll('.table-scroll thead th.context')).map(say)).toEqual(['Analyst target', 'Holders in profit']);
      expect(page(fixture).querySelectorAll('tbody td.context').length).toBe(4);
    });

    // A row holds four kinds of fact: what the mark rests on, what the plan gives, context, and what you own that is
    // like the stock. Twelve evenly spaced columns drew no line between them, and "Analyst target" read as a
    // neighbour of "Good case". Each kind now starts at a hairline.
    it('sets the four kinds of fact in a row apart: the plan\'s numbers, the context and the fit each start at a line', () => {
      const fixture = create({facts: FACTS});
      expect(Array.from(page(fixture).querySelectorAll('.table-scroll thead th.starts')).map(say)).toEqual(['Size', 'Analyst target', 'Sector (you own)']);
      const first = page(fixture).querySelector('tbody tr')!;
      expect(Array.from(first.querySelectorAll('td.starts')).map(say)).toEqual(['20.1% $2,013', '+56%', 'Technology (2)']);
    });

    // Found by a review of the page: "Size", "Bad case" and "Good case" said nothing on their headings, where the
    // same columns of "What you own" do.
    it('says what each column is when its heading is pointed at or reached with the Tab key', () => {
      const fixture = create({facts: FACTS});
      const helped = fixture.debugElement.queryAll(By.css('.table-scroll thead th .has-help'));
      expect(helped.map(it => say(it.nativeElement))).toEqual(
        ['Dropped', 'Growing', 'Size', 'With your cash', 'Bad case', 'Typical', 'Good case', 'Analyst target', 'Holders in profit', 'Sector (you own)', 'Moves with yours']);
      expect(helped.slice(9).map(it => it.injector.get(MatTooltip).message)).withContext('what the two columns about fit are').toEqual(
        [COLUMN_HELP.sector, COLUMN_HELP.moves]);
      expect(helped.every(it => it.nativeElement.tagName === 'BUTTON')).withContext('each heading is a button that orders the rows').toBeTrue();
      expect(helped.slice(2, 7).map(it => it.injector.get(MatTooltip).message)).toEqual(
        [COLUMN_HELP.size, COLUMN_HELP.cash, COLUMN_HELP.bad, COLUMN_HELP.typical, COLUMN_HELP.good]);
      expect(helped.every(it => it.nativeElement.tabIndex === 0)).withContext('each can take the keyboard').toBeTrue();
      expect(helped.map(it => it.injector.get(MatTooltip).message).every(text => text.length > 40)).toBeTrue();
    });

    it('says under the table which two the mark rests on and that the other two are no reason to pick', () => {
      expect(notes(create({facts: FACTS}))).toEqual([SIZE_RULES, FACTS_NOTE, FIT_NOTE]);
    });

    it('shows them for a stock that is owned too, and lets the heading over those rows span every column', () => {
      const fixture = create({facts: {...FACTS, CCC: {...FACTS['ZED'], dropped: '−30%'}}, additions: [MORE_CCC]});
      expect(rows(fixture)[2]).toEqual(['CCC held', '−30%', 'sales +27%', 'add 4.0% $400', '', '−$124', '$0', '+$224', '—', '—', 'You own $3,000 of it today.']);
      expect(page(fixture).querySelector('tr.group th')!.getAttribute('colspan')).toBe('13');
    });

    it('has none of the four columns until the page knows the stocks', () => {
      expect(headings(create({facts: {}}))).toEqual(['Stock', 'Size', 'With your cash', 'Bad case', 'Typical', 'Good case', 'Sector (you own)', 'Moves with yours']);
    });
  });

  // A bad or a good case is worked out from tests, not counted: cents would claim a precision it does not have, and
  // "−$41.03" under "−$825" made one column of two kinds of number. The same holds in "What you own".
  // The owner of the page, of this box: "I need the risk analysis to be surfaced so that I can pick the risky one.
  // Also there should be some sort of way of comparing them against each other". What a stock's case is comes from
  // case-against.ts (its own tests); these are about where the box shows it. The page ranks nothing and names no
  // pick: an order by a column is the reader's own, and a tested fact never shares a column with an untested one.
  describe('the case against each stock', () => {
    const CASES: Record<string, StockCase> = {
      ACME: {
        swings: '85%', group: 'volatile', beyondTests: true, volatility: 85,
        swingsTip: 'Volatile: its price swings 85% a year.\nOnly 1 in 20 of the tested stocks swung this much.',
        against: [
          {tag: 'no profit', text: 'Not profitable over the past year.'}, {tag: 'high debt', text: 'High debt: 2.4 times what belongs to its owners.'},
          {tag: 'results in 5d', text: 'Its results are due in 5 days.'},
        ],
        againstTip: 'Not profitable over the past year.\nHigh debt: 2.4 times what belongs to its owners.\nIts results are due in 5 days.',
        facts: {dropped: {value: '−42%'}, swings: {value: '85%', tip: 'Volatile.'}, profit: {value: 'no'}},
      },
      ZED: {
        swings: '31%', group: 'middle', beyondTests: false, volatility: 31, swingsTip: 'In between: its price swings 31% a year.',
        against: [], againstTip: '', facts: {dropped: {value: '−17%'}, swings: {value: '31%'}, profit: {value: 'yes'}},
      },
    };
    const withCases = (inputs: Inputs = {}) => create({cases: CASES, ...inputs});

    // Review L: ARM, beyond the tests, showed the same bad case as GEV, the caveat only at its swing's pointer.
    it('marks the cases of a stock beyond what the tests saw, and says why first at their pointer', () => {
      const fixture = withCases();
      const cells = (symbol: string) => Array.from(page(fixture).querySelectorAll<HTMLElement>(`tr[data-row="${symbol}"] td.num`))
        .filter(cell => fixture.debugElement.query(By.css(`tr[data-row="${symbol}"]`)) && cell.classList.contains('beyond-tests'));
      expect(cells('ACME').length).withContext('its three cases').toBe(3);
      expect(cells('ZED').length).withContext('within the tests').toBe(0);
      // In the sign's amber on a wash of it, with no underline: review P found the dotted line close to invisible, and
      // the headings' sign for "help at the pointer". The key beside the title says what the amber means.
      for (const cell of cells('ACME')) {
        expect([getComputedStyle(cell).color, getComputedStyle(cell).backgroundColor, getComputedStyle(cell).textDecorationLine])
          .toEqual(['rgb(166, 91, 0)', 'rgb(254, 246, 236)', 'none']);
      }
      const zedCell = page(fixture).querySelector<HTMLElement>('tr[data-row="ZED"] td.num.typical')!;
      expect(getComputedStyle(zedCell).color).withContext('ZED in the ink').not.toBe('rgb(166, 91, 0)');
      expect(say(page(fixture).querySelector('.head .beyond-key'))).toBe('Cases in amber: beyond what the tests saw');
      expect(getComputedStyle(page(fixture).querySelector('.head .beyond-key .amber')!).color).toBe('rgb(166, 91, 0)');
      expect(say(cells('ACME')[0])).toContain('beyond what the tests saw');
      const tips = fixture.debugElement.queryAll(By.css('tr[data-row="ACME"] td.beyond-tests')).map(it => it.injector.get(MatTooltip).message);
      expect(tips.every(tip => tip.startsWith('Beyond what the tests saw: the averages say less about this stock.\n'))).toBeTrue();
      const zed = fixture.debugElement.queryAll(By.css('tr[data-row="ZED"] td.num')).map(it => it.injector.get(MatTooltip).message);
      expect(zed.some(tip => tip.startsWith('Beyond'))).withContext('ZED\'s tips as they were').toBeFalse();
      // Without such a row, no key.
      expect(page(create()).querySelector('.beyond-key')).withContext('no row beyond the tests').toBeNull();
    });
    const order = (fixture: ComponentFixture<CouldAddComponent>) =>
      Array.from(page(fixture).querySelectorAll('tbody tr[data-row]')).map(row => row.getAttribute('data-row'));
    const heading = (fixture: ComponentFixture<CouldAddComponent>, name: string) =>
      Array.from(page(fixture).querySelectorAll<HTMLButtonElement>('.table-scroll thead th button')).find(it => say(it) === name)!;
    const block = (fixture: ComponentFixture<CouldAddComponent>) =>
      fixture.debugElement.query(By.directive(CompareTickedComponent)).componentInstance as CompareTickedComponent;

    it('has no column about it until the page hands the cases in', () => {
      expect(headings(create())).not.toContain('Swings');
      expect(headings(create())).not.toContain('Against');
    });

    it('shows how much each stock swings beside what its mark rests on, and what speaks against it with the context', () => {
      expect(headings(withCases())).withContext('without the four columns about the stock')
        .toEqual(['Stock', 'Swings', 'Size', 'With your cash', 'Bad case', 'Typical', 'Good case', 'Against', 'Sector (you own)', 'Moves with yours']);
      const facts: Record<string, StockFacts> = {ACME: {dropped: '−42%', droppedTip: '', growing: 'profit +21%', growingTip: '', target: '+56%', targetTip: '', holders: '38%', holdersTip: ''}};
      expect(headings(withCases({facts}))).withContext('"Swings" after "Growing", "Against" after "Holders in profit"').toEqual([
        'Stock', 'Dropped', 'Growing', 'Swings', 'Size', 'With your cash', 'Bad case', 'Typical', 'Good case', 'Analyst target', 'Holders in profit', 'Against',
        'Sector (you own)', 'Moves with yours',
      ]);
    });

    it('says what the two columns are on their headings', () => {
      const fixture = withCases();
      const tip = (name: string) => fixture.debugElement.queryAll(By.css('.table-scroll thead th button')).find(it => say(it.nativeElement) === name)!.injector.get(MatTooltip).message;
      expect([tip('Swings'), tip('Against')]).toEqual([CASE_HELP.swings, CASE_HELP.against]);
    });

    it('prints the swing as a figure alone, marks one that is beyond what the tests saw, and says the sentences at the pointer', () => {
      const fixture = withCases();
      const cells = fixture.debugElement.queryAll(By.css('tbody td.swings'));
      expect(cells.map(cell => say(cell.nativeElement.querySelector('.figure')))).toEqual(['85%', '31%']);
      expect(cells.map(cell => !!cell.nativeElement.querySelector('.beyond'))).withContext('the warning sign').toEqual([true, false]);
      expect(say(cells[0].nativeElement.querySelector('.visually-hidden'))).withContext('said to a screen reader in words').toBe('beyond what the tests saw');
      expect(cells[0].nativeElement.querySelector('.beyond')!.getAttribute('aria-hidden')).toBe('true');
      expect(cells.map(cell => cell.injector.get(MatTooltip).message)).toEqual([CASES['ACME'].swingsTip, CASES['ZED'].swingsTip]);
      const unknown = withCases({cases: {...CASES, ZED: {...CASES['ZED'], swings: '', volatility: undefined}}});
      expect(say(page(unknown).querySelectorAll('tbody td.swings')[1])).withContext('no figure: a dash').toBe('—');
    });

    it('prints at most two tags of what speaks against a stock and how many more there are, and a dash for none', () => {
      const fixture = withCases();
      const cells = fixture.debugElement.queryAll(By.css('tbody td.against'));
      expect(cells.map(cell => say(cell.nativeElement.querySelector('.tags')))).toEqual(['no profit · high debt +1', '—']);
      // In a box too narrow for the tags (a window of about 1,100px) the cell shows the first and how many more
      // (a bare "3" said something was wrong but not what); the style sheet draws one of the two, and the tags stay
      // where the pointer rests.
      expect(cells.map(cell => say(cell.nativeElement.querySelector('.count')))).toEqual(['no profit +2', '—']);
      (fixture.nativeElement as HTMLElement).style.width = '1300px';
      const drawn = (name: string) => getComputedStyle(cells[0].nativeElement.querySelector(name)).display !== 'none';
      expect([drawn('.tags'), drawn('.count')]).withContext('a box with room: the tags').toEqual([true, false]);
      (fixture.nativeElement as HTMLElement).style.width = '1040px';
      expect([drawn('.tags'), drawn('.count')]).withContext('a narrow box: the first tag').toEqual([false, true]);
      expect(cells[0].injector.get(MatTooltip).message).withContext('every sentence, a line each, where the pointer rests').toBe(CASES['ACME'].againstTip);
      expect(cells[0].nativeElement.classList.contains('context')).withContext('among the context: none of it was tested').toBeTrue();
    });

    // The owner, 2026-11-26, of what stands in "Against": "I want that in red so that we know it's a "no no"". The
    // tags, and their number in a narrow box, are in the page's red. A dash, which says there is nothing, stays in
    // the grey of the context, and so do the two columns before it, which were not asked for.
    it('sets what speaks against a stock in red, and leaves a dash grey', () => {
      const fixture = withCases();
      const colour = (name: string) => fixture.debugElement.queryAll(By.css(`.table-scroll tbody ${name}`))
        .map(cell => getComputedStyle(cell.nativeElement).color);
      const [against, nothing] = colour('td.against');
      expect(against).withContext('the page\'s red').toBe('rgb(198, 40, 40)');
      expect(nothing).withContext('a dash').not.toBe('rgb(198, 40, 40)');
      expect(colour('td.against .count')[0]).withContext('the number, in a narrow box').toBe('rgb(198, 40, 40)');
      expect(colour('td.context:not(.against)')).withContext('the other context stays quiet').not.toContain('rgb(198, 40, 40)');
    });

    it('orders the rows by either column on a click: the most first, and the other way on the next', () => {
      const fixture = withCases({cases: {...CASES, ZED: {...CASES['ZED'], volatility: 96, swings: '96%'}}});
      heading(fixture, 'Swings').click();
      fixture.detectChanges();
      expect(order(fixture)).withContext('ZED swings 96%, ACME 85%').toEqual(['ZED', 'ACME']);
      expect(heading(fixture, 'Swings').closest('th')!.getAttribute('aria-sort')).toBe('descending');
      heading(fixture, 'Swings').click();
      fixture.detectChanges();
      expect(order(fixture)).toEqual(['ACME', 'ZED']);
      heading(fixture, 'Against').click();
      fixture.detectChanges();
      expect(order(fixture)).withContext('three things against ACME, none against ZED').toEqual(['ACME', 'ZED']);
      heading(fixture, 'Against').click();
      fixture.detectChanges();
      expect(order(fixture)).toEqual(['ZED', 'ACME']);
    });

    it('lets the heading over the owned stocks span the two columns too', () => {
      const fixture = withCases({additions: [MORE_CCC]});
      expect(page(fixture).querySelector('tr.group th')!.getAttribute('colspan')).toBe(String(headings(fixture).length + 1));
    });

    it('says with the keyboard on a stock what its two cells say to a pointer, under the names of their columns', () => {
      const fixture = withCases({names: {ACME: 'Acme Tools Inc'}});
      fixture.componentInstance.onStockFocus('ACME', {target: {matches: () => true}} as unknown as FocusEvent);
      fixture.detectChanges();
      const lines = fixture.debugElement.query(By.css('tbody button.symbol')).injector.get(MatTooltip).message.split('\n');
      expect(lines).toContain('Swings: Volatile: its price swings 85% a year. Only 1 in 20 of the tested stocks swung this much.');
      expect(lines).toContain('Against: Not profitable over the past year. High debt: 2.4 times what belongs to its owners. Its results are due in 5 days.');
    });

    // At a full-width window the side by side starts some 600px below the ticks, under the rest of the table: a
    // review found nothing pointing to it. The answer to the ticks names it, and the link takes the keyboard there.
    it('points from the answer to the ticks to the side by side under the table, and takes the keyboard there', () => {
      const fixture = withCases();
      expect(page(fixture).querySelector('.to-compare')).withContext('nothing ticked').toBeNull();
      tick(fixture, 'ACME');
      tick(fixture, 'ZED');
      const link = page(fixture).querySelector<HTMLButtonElement>('.tick-answer .to-compare')!;
      const heading = page(fixture).querySelector<HTMLElement>('.compare-block .compare-title')!;
      expect(say(link)).toBe('2 ticked stocks, side by side ↓');
      expect(say(heading)).toBe('2 ticked stocks, side by side');
      link.click();
      expect(document.activeElement).toBe(heading);
    });

    // The ticked stocks side by side: a block under the table, so that a tick never moves the table.
    it('sets the ticked stocks side by side under the table, in the order of the rows, and nothing while none is ticked', () => {
      const fixture = withCases();
      expect(block(fixture).comparison).toBeUndefined();
      expect(page(fixture).querySelector('.compare')).withContext('nothing drawn').toBeNull();
      tick(fixture, 'ZED');
      expect(block(fixture).comparison!.symbols).toEqual(['ZED']);
      tick(fixture, 'ACME');
      expect(block(fixture).comparison!.symbols).withContext('as the rows stand, not as they were ticked').toEqual(['ACME', 'ZED']);
      expect(block(fixture).comparison!.title).toBe('2 ticked stocks, side by side');
      const host = page(fixture).querySelector('app-compare-ticked')!;
      expect(host.previousElementSibling?.classList.contains('table-scroll')).withContext('right under the table').toBeTrue();
      expect(host.nextElementSibling?.classList.contains('caveat')).withContext('above the quiet line').toBeTrue();
      expect(page(fixture).querySelector('.tick-answer app-compare-ticked')).withContext('not in the answer above the table: a tick must not move the table').toBeNull();
      tick(fixture, 'ACME');
      tick(fixture, 'ZED');
      expect(block(fixture).comparison).withContext('unticked again').toBeUndefined();
    });

    it('follows the reader\'s order of the rows, and keeps the same comparison while nothing changes', () => {
      const fixture = withCases({cases: {...CASES, ZED: {...CASES['ZED'], volatility: 96, swings: '96%'}}});
      tick(fixture, 'ACME');
      tick(fixture, 'ZED');
      const before = block(fixture).comparison;
      fixture.detectChanges();
      expect(block(fixture).comparison).withContext('not worked out anew on every look').toBe(before);
      heading(fixture, 'Swings').click();
      fixture.detectChanges();
      expect(block(fixture).comparison!.symbols).toEqual(['ZED', 'ACME']);
    });

    it('opens a stock from the block, and hands it the names of the companies', () => {
      const fixture = withCases({names: {ACME: 'Acme Tools Inc'}});
      const opened: string[] = [];
      fixture.componentInstance.open.subscribe(symbol => opened.push(symbol));
      tick(fixture, 'ACME');
      expect(block(fixture).names).toEqual({ACME: 'Acme Tools Inc'});
      page(fixture).querySelector<HTMLButtonElement>('app-compare-ticked button.symbol')!.click();
      expect(opened).toEqual(['ACME']);
    });

    it('explains the two columns among the explanations of the box, behind its one control', () => {
      const body = about(withCases()).body;
      expect(Array.from(body.querySelectorAll('p.note')).map(say)).toContain(`"Swings" and "Against": ${CASE_HELP.swings} ${CASE_HELP.against}`);
    });

    // The block of ticked stocks sets a row's best figure in green and what speaks against a stock in red (the
    // owner's words, 2026-11-26). What the two colours are, and that the page counts neither, is said once: with
    // the explanations of the box, right after the note on the two columns. Nothing of it while the page hands
    // in no case: there is no block then.
    it('says what green and red are in the block of ticked stocks, among the explanations of the box', () => {
      const said = Array.from(about(withCases()).body.querySelectorAll('p.note')).map(say);
      expect(said).toContain(COMPARE_NOTE);
      expect(said.indexOf(COMPARE_NOTE)).toBe(said.indexOf(`"Swings" and "Against": ${CASE_HELP.swings} ${CASE_HELP.against}`) + 1);
      expect(COMPARE_NOTE).toMatch(/names no pick\.$/);
      expect(Array.from(about(create()).body.querySelectorAll('p.note')).map(say)).not.toContain(COMPARE_NOTE);
    });
  });

  it('says a bad, a typical and a good case in whole dollars, also under $100', () => {
    const small: Recommendation = {...ACME, size: {sharePercent: 1, dollars: 100.07, loss: 41.03, gain: 85.06, capped: false}};
    const fixture = create({recommendations: [small], additions: [{...MORE_CCC, dollars: 60, loss: 18.6, gain: 33.6}]});
    // The typical one of the volatile stocks ended at +2.4%, of the ones in between at −0.1%: $2 and nothing.
    expect(rows(fixture).map(row => row.slice(3, 6))).toEqual([['−$41', '+$2', '+$85'], ['−$19', '$0', '+$34']]);
  });

  // Found by a review of the page: "−$825 · +$1,711" read as an upside twice the downside, with the typical result
  // one click away. The owner had it put between the two.
  it('gives the typical result a column of its own between the two cases, with what it is at the pointer', () => {
    const fixture = create();
    expect(headings(fixture).slice(1, 6)).toEqual(['Size', 'With your cash', 'Bad case', 'Typical', 'Good case']);
    const cell = fixture.debugElement.query(By.css('tbody tr td.typical'));
    expect(say(cell.nativeElement)).toBe('+$48');
    expect(cell.injector.get(MatTooltip).message).toBe(
      'In tests, the typical stock like this ended at +2.4% after 6 months: half did better, half worse. At this size that would be the amount shown.');
  });

  // The page is to be compact: a row is one line. "Fit" was a sentence a row, and before that two. Now it is two
  // short cells, so that the sectors can be read down the table; the two figures behind "closely" show where the
  // pointer rests on that cell, also in a row that does not move closely.
  it('keeps a row one line tall: fit is two short cells, and its two figures show where the pointer rests', () => {
    const fixture = create();
    const all = fixture.debugElement.queryAll(By.css('tbody td.fit'));
    expect(all.map(cell => cell.nativeElement.children.length)).withContext('words only, nothing set under them').toEqual([0, 0, 0, 0]);
    const cells = fixture.debugElement.queryAll(By.css('tbody td.fit.moves'));
    expect(cells.map(cell => cell.injector.get(MatTooltip).message)).toEqual([
      'Its price moved closely with AAA (0.66) over the past year, as the stocks of one group do. With your stocks on average: ' +
      '0.61 over the past year, 0.70 over the last month (0 = not at all, 1 = exactly together; closely is 0.5 or more).',
      'Its price moved closely with none of your stocks over the past year. With your stocks on average: 0.31 over the past year, ' +
      '0.20 over the last month (0 = not at all, 1 = exactly together; closely is 0.5 or more).',
    ]);
  });

  // The owner of the page could not tell what "Size", "Bad case" and "Good case" were from one paragraph of
  // definitions, and the cases were explained only when the pointer rested on them. The first row is worked out in
  // words instead, each line under the name of the column it explains, readable without a pointer.
  it('works its first row out in words under the table: a line for each of the three numbers, named as its column is', () => {
    const fixture = create();
    expect(say(page(fixture).querySelector('.reading h3'))).toBe('For example, the first row: ACME');
    expect(example(fixture).map(line => line[0])).withContext('the labels are the column headings').toEqual(headings(fixture).filter(it => it !== 'With your cash').slice(1, 5));
    expect(example(fixture)).toEqual([
      ['Size', "$2,013 is 20.1% of what this portfolio is worth today ($10,000). With ACME it would hold 4 stocks; " +
        "this is ACME's share if a bad half-year were to cost the same on each of them."],
      ['Bad case', 'In tests, 1 in 10 stocks marked DIP BUY that swing as much as ACME lost 41% or more after 6 months. ' +
        'On $2,013 that is −$825, within the $2,000 you accept to lose on one stock.'],
      ['Typical', 'In the same tests the typical one ended at +2.4%: +$48. Half did better, half worse.'],
      ['Good case', 'In the same tests, 1 in 10 gained 85% or more: +$1,711.'],
    ]);
  });

  it('puts the example between the table and the sentences that hold for every row', () => {
    const fixture = create();
    const order = Array.from(page(fixture).querySelectorAll('.table-scroll, .reading, p.note')).map(el => el.className);
    expect(order).toEqual(['table-scroll', 'reading', 'note', 'note']);
  });

  // A box as wide as the window has room for both: the table, and beside it what is said about the table.
  it('keeps the table and what is said about it in one block, so that a wide box can set them side by side', () => {
    const body = page(create()).querySelector('.body')!;
    expect(Array.from(body.children).map(part => part.className)).toEqual(['table-scroll', 'compare-block', 'caveat', 'about']);
    expect(body.querySelector('.about .reading')).withContext('the example').not.toBeNull();
    expect(body.querySelectorAll('.about p.note').length).withContext('the sentences that hold for every row').toBe(2);
    expect(page(create()).querySelector('.about p.lead')).withContext('the lead is the first of the explanations').not.toBeNull();
  });

  it('shows no example when it is given none', () => {
    const fixture = create({reading: undefined});
    expect(page(fixture).querySelector('.reading')).toBeNull();
    expect(notes(fixture)).toEqual([SIZE_RULES, FIT_NOTE]);
  });

  it('keeps the order it is given: from A to Z, which is no order of merit', () => {
    expect(rows(create({recommendations: [ZED, ACME]})).map(row => row[0])).toEqual(['ZED', 'ACME']);
  });

  it('marks a stock that got its mark today', () => {
    const fixture = create({fresh: new Set(['ZED'])});
    const marks = Array.from(page(fixture).querySelectorAll('tbody tr')).map(row => say(row.querySelector('.new-mark')));
    expect(marks).toEqual(['', 'new']);
    expect(page(fixture).querySelector('.new-mark')!.getAttribute('aria-label')).toBe('Marked DIP BUY today');
  });

  // A click anywhere on a row used to open the stock, which leaves the Portfolio view: in a table whose rows have
  // a box to tick and a button, a click that missed one took the reader away. Only the name opens it now, as in
  // "What you own" on the same view.
  it('opens a stock when its name is clicked, and not from elsewhere on its row', () => {
    const fixture = create();
    const opened: string[] = [];
    fixture.componentInstance.open.subscribe(symbol => opened.push(symbol));
    (page(fixture).querySelectorAll('tbody tr')[1].querySelector('td.num') as HTMLElement).click();
    expect(opened).withContext('a click on a number').toEqual([]);
    (page(fixture).querySelector('tbody tr button') as HTMLButtonElement).click();
    expect(opened).toEqual(['ACME']);
    expect(page(fixture).querySelector('tbody tr button')!.getAttribute('aria-label')).toBe('Open details for ACME');
  });

  it('says under the example what holds for every row, and what fit is', () => {
    expect(notes(create())).toEqual([SIZE_RULES, FIT_NOTE]);
  });

  it('has no columns about fit for a portfolio that holds nothing: there is nothing to be like', () => {
    const fixture = create({recommendations: [{...ACME, fit: undefined}, {...ZED, fit: undefined}]});
    expect(headings(fixture)).toEqual(['Stock', 'Size', 'With your cash', 'Bad case', 'Typical', 'Good case']);
    expect(notes(fixture)).toEqual([SIZE_RULES]);
  });

  // The page's rule: a column that would be a dash in every row is left out. Three such columns stood here.
  it('lists only the stocks while the portfolio is worth nothing, and says how to get their sizes', () => {
    const fixture = create({
      recommendations: [{symbol: 'ACME', cases: VOLATILE}, {symbol: 'ZED', cases: MIDDLE}], reading: undefined, sizing: undefined, cash: undefined,
    });
    expect(headings(fixture)).toEqual(['Stock']);
    expect(rows(fixture)).toEqual([['ACME'], ['ZED']]);
    expect(boxes(fixture).length).withContext('nothing to split: no tick boxes').toBe(0);
    expect(page(fixture).querySelector('p.hint')).toBeNull();
    expect(page(fixture).querySelector('.reading')).toBeNull();
    expect(notes(fixture)).toEqual([NO_SIZE_NOTE]);
  });

  it('shows nothing but that it is working while prices are still arriving: half the prices give wrong sizes', () => {
    const fixture = create({loading: true});
    expect(page(fixture).querySelector('table')).toBeNull();
    expect(page(fixture).querySelector('p.lead')).toBeNull();
    expect(say(page(fixture).querySelector('p.empty'))).toBe('Working it out from today\'s prices.');
    expect(page(fixture).querySelector('p.empty')!.getAttribute('aria-busy')).toBe('true');
  });

  it('says why there is nothing to add: no stock is marked, or the portfolio holds every one that is', () => {
    expect(say(page(create({recommendations: [], marked: 0})).querySelector('p.empty'))).toBe(nothingToAdd(0));
    const holdsAll = create({recommendations: [], marked: 4});
    expect(say(page(holdsAll).querySelector('p.empty'))).toBe(nothingToAdd(4));
    expect(page(holdsAll).querySelector('table')).toBeNull();
  });

  it('takes a change of portfolio: other stocks, other sizes', () => {
    const fixture = create();
    fixture.componentRef.setInput('recommendations', [ZED]);
    fixture.componentRef.setInput('portfolio', 'Retirement');
    fixture.detectChanges();
    expect(rows(fixture).map(row => row[0])).toEqual(['ZED']);
    expect(say(page(fixture).querySelector('p.lead'))).toBe(couldAddLead(1, 'Retirement'));
  });

  // The cash split: the user ticks the stocks they are thinking of buying, and the box says what the portfolio's cash
  // would buy of each. The app ticks nothing itself and keeps the rows in their order: which stocks is the user's
  // choice. The amounts are worked out by cash-split.ts; these tests are about what the box shows of them.
  describe('the split of the cash between the stocks that are ticked', () => {
    const ONE_SHORT = 'The one you ticked is $2,013 short of its size. Your $1,000 covers a part of that.';
    const BAD_CASE = 'A bad half-year for every DIP BUY at once: −$2,790 today, −$3,200 after. ' +
      'More of your money would be in stocks, and cash cannot fall.';
    const CASH_SOURCE = 'The cash is what you entered under "Cash" in the "Your plan today" box.';

    // A review saw the table move 28 to 120px under the pointer at a tick: the answer above it grows. The window
    // scrolls by as much, so the row ticked stays where it was clicked, and so does the next box to tick.
    it('keeps the row ticked where it was clicked while the answer above the table grows or shrinks', () => {
      const fixture = create();
      const scrolled: jasmine.Spy = spyOn(window, 'scrollBy');
      const top = (symbol: string) => page(fixture).querySelector(`tr[data-row="${symbol}"]`)!.getBoundingClientRect().top;
      const before = top('ZED');
      tick(fixture, 'ZED');
      const moved = top('ZED') - before;
      expect(moved).withContext('the answer took room above the table').not.toBe(0);
      expect(scrolled).toHaveBeenCalledOnceWith({top: moved, left: 0, behavior: 'auto'});
      const again = top('ZED');
      tick(fixture, 'ZED');
      expect(scrolled.calls.mostRecent().args[0]).withContext('unticked: the answer gave the room back')
        .toEqual({top: top('ZED') - again, left: 0, behavior: 'auto'});
    });

    // Review 14 saw the rows wrap from 38 to 49px at a 1,100 window once ticks put amounts in "With your cash": the
    // rows below the one ticked moved, and the next click hit another stock.
    for (const width of [1000, 1300]) {
      it(`keeps every column as wide while rows are ticked, in a box of ${width}px`, () => {
        const fixture = create({additions: [MORE_CCC]});
        (fixture.nativeElement as HTMLElement).style.width = `${width}px`;
        fixture.detectChanges();
        const widths = () => Array.from(page(fixture).querySelectorAll<HTMLElement>('.table-scroll thead th')).map(th => Math.round(th.getBoundingClientRect().width));
        const unticked = () => page(fixture).querySelector<HTMLElement>('tbody tr[data-row="CCC"]')!.getBoundingClientRect().height;
        const before = {widths: widths(), row: unticked()};
        const room = page(fixture).querySelector<HTMLElement>('tbody td.cash')!.getBoundingClientRect().width;
        tick(fixture, 'ACME');
        tick(fixture, 'ZED');
        // Room for "$13,333" before any tick: wider than the amounts the ticks put in.
        const amounts = Array.from(page(fixture).querySelectorAll<HTMLElement>('tbody tr.ticked td.cash .share'));
        const widest = Math.max(...amounts.map(it => it.getBoundingClientRect().width));
        expect(room).withContext('room for an amount before any tick').toBeGreaterThan(widest * 7 / 6);
        expect(widths()).withContext('the columns').toEqual(before.widths);
        expect(unticked()).withContext('a row not ticked').toBe(before.row);
      });
    }

    it('lists a stock that is owned and can be added to after the new ones, as a row of the same table', () => {
      const fixture = create({additions: [MORE_CCC]});
      expect(say(page(fixture).querySelector('p.lead'))).toBe(couldAddLead(2, 'Brokerage', 1));
      expect(rows(fixture)[2]).toEqual(['CCC held', 'add 4.0% $400', '', '−$124', '$0', '+$224', 'You own $3,000 of it today.']);
      expect(rows(fixture).map(row => row[0])).toEqual(['ACME', 'ZED', 'CCC held']);
    });

    // The lead counts the new stocks ("2 stocks are marked ... and are not in Brokerage yet"), and the table has
    // a row more: without a word between them that reads as a miscount.
    it('sets the stocks that are owned apart under a heading of their own, across the whole table', () => {
      const fixture = create({additions: [MORE_CCC]});
      const groups = Array.from(page(fixture).querySelectorAll('tbody'));
      expect(groups.map(group => group.querySelectorAll('tr:not(.group)').length)).withContext('the new ones, then the owned').toEqual([2, 1]);
      const heading = groups[1].firstElementChild as HTMLTableRowElement;
      expect(heading.className).toBe('group');
      expect(say(heading)).toBe('Stocks you own that could be added to, marked DIP BUY');
      const cell = heading.querySelector('th')!;
      expect(cell.getAttribute('scope')).toBe('rowgroup');
      expect(cell.colSpan).withContext('as wide as the table').toBe(page(fixture).querySelectorAll('.table-scroll thead th').length);
      tick(fixture, 'ACME');
      expect(cell.colSpan).withContext('also with the second amount showing').toBe(page(fixture).querySelectorAll('.table-scroll thead th').length);
    });

    it('has no such heading when there is nothing owned to add to, and none when every row is such a stock', () => {
      expect(page(create()).querySelector('tr.group')).toBeNull();
      expect(page(create({recommendations: [], additions: [MORE_CCC], marked: 3, reading: undefined})).querySelector('tr.group'))
        .withContext('the lead says it then').toBeNull();
    });

    it('does not open a stock when that heading is clicked', () => {
      const fixture = create({additions: [MORE_CCC]});
      const opened: string[] = [];
      fixture.componentInstance.open.subscribe(symbol => opened.push(symbol));
      (page(fixture).querySelector('tr.group th') as HTMLElement).click();
      expect(opened).toEqual([]);
    });

    it('lists only the stocks that can be added to when every marked stock is owned', () => {
      const fixture = create({recommendations: [], additions: [MORE_CCC], marked: 3, reading: undefined});
      expect(say(page(fixture).querySelector('p.lead'))).toBe(couldAddLead(0, 'Brokerage', 1));
      expect(rows(fixture).map(row => row[0])).toEqual(['CCC held']);
      expect(page(fixture).querySelector('p.empty')).toBeNull();
      // Its last column says what is held of each. The note about sectors and how prices move together would
      // describe something this table does not show.
      expect(headings(fixture)).toEqual(['Stock', 'Size', 'With your cash', 'Bad case', 'Typical', 'Good case', 'Sector (you own)', 'Moves with yours']);
      expect(notes(fixture)).toEqual([SIZE_RULES]);
    });

    it('gives every row a tick box that says what it is for, with none ticked, and says above the table how it works', () => {
      const fixture = create({additions: [MORE_CCC]});
      expect(boxes(fixture).map(box => box.getAttribute('aria-label'))).toEqual([
        'Count ACME in the split', 'Count ZED in the split', 'Count CCC in the split',
      ]);
      expect(boxes(fixture).map(box => box.checked)).toEqual([false, false, false]);
      expect(say(page(fixture).querySelector('p.hint'))).toBe(tickHint(1000));
      expect(headings(fixture)).withContext('the column of the second amount is there from the start, empty: a column that arrives with the first tick moves the others').toEqual(['Stock', 'Size', 'With your cash', 'Bad case', 'Typical', 'Good case', 'Sector (you own)', 'Moves with yours']);
      expect(splitSays(fixture)).toEqual([]);
    });

    // "Several rather than one" (pre-registered #8), the strongest tested effect the page has, stood in sight nowhere
    // a stock is picked (a review of the page's words, 2026-11-28). Before anything is ticked, two figures with their
    // names under the instruction, the test at the pointer and the keyboard; the answer to a tick takes their place.
    it('shows the tested case for buying several under the instruction, until something is ticked', () => {
      const fixture = create();
      const block = () => page(fixture).querySelector('.tick-answer .several');
      expect(say(block()!.querySelector('h4'))).toBe('Tested');
      expect(Array.from(block()!.querySelectorAll('dl.facts > div')).map(row => [say(row.querySelector('dt')), say(row.querySelector('dd'))]))
        .toEqual(SEVERAL_FACTS.facts.map(fact => [fact.label, fact.value]));
      const facts = fixture.debugElement.query(By.css('.tick-answer .several dl'));
      expect(facts.injector.get(MatTooltip).message).toBe(SEVERAL_FACTS.tip);
      expect(facts.nativeElement.getAttribute('tabindex')).toBe('0');
      expect(say(page(fixture).querySelector('.tick-answer .answer'))).withContext('not part of the answer read out').toBe('');
      tick(fixture, 'ACME');
      expect(block()).withContext('the answer to the tick in its place').toBeNull();
    });

    it('says where to enter the cash when the portfolio has none', () => {
      expect(say(page(create({cash: undefined})).querySelector('p.hint'))).toBe(tickHint(undefined));
    });

    it('shows in the row of a ticked stock what the cash gives it, and under the table what the purchase would do', () => {
      const fixture = create();
      tick(fixture, 'ACME');
      expect(headings(fixture)).toEqual(['Stock', 'Size', 'With your cash', 'Bad case', 'Typical', 'Good case', 'Sector (you own)', 'Moves with yours']);
      expect(rows(fixture).map(row => row[2])).withContext('the ticked row, and the one that is not').toEqual(['$1,000', '']);
      expect(say(page(fixture).querySelector('.split h3'))).toBe('With your cash');
      expect(splitSays(fixture)).toEqual([ONE_SHORT, 'You would hold 4 stocks instead of 3.', BAD_CASE, CASH_SOURCE]);
    });

    // The ticks are for looking and are gone after a reload of the page: the owner's choice when they were designed.
    // The box says so while something is ticked.
    it('says while something is ticked that ticks are not saved, and not before', () => {
      const fixture = create();
      expect(page(fixture).querySelector('.split .unsaved')).toBeNull();
      tick(fixture, 'ACME');
      expect(say(page(fixture).querySelector('.split .unsaved'))).toBe('Ticks are not saved: a reload of the page clears them.');
    });

    it('keeps nothing of the ticks in the browser: a new page starts with none', () => {
      const before = JSON.stringify({...localStorage});
      const first = create({portfolioId: 'p1'});
      tick(first, 'ACME');
      first.destroy();
      expect(JSON.stringify({...localStorage})).withContext('nothing written').toBe(before);
      expect(Array.from(page(create({portfolioId: 'p1'})).querySelectorAll<HTMLInputElement>('tbody input[type="checkbox"]')).some(box => box.checked)).toBeFalse();
    });

    it('takes the second amount and the lines away again when the tick is taken off', () => {
      const fixture = create();
      tick(fixture, 'ACME');
      tick(fixture, 'ACME');
      expect(headings(fixture)).toEqual(['Stock', 'Size', 'With your cash', 'Bad case', 'Typical', 'Good case', 'Sector (you own)', 'Moves with yours']);
      expect(splitSays(fixture)).toEqual([]);
    });

    it('says why a ticked stock that is owned gets nothing once it is at its size with the others ticked', () => {
      // With ACME in the portfolio CCC's share is 26.6% of $10,000, and $3,000 of it is held already.
      const fixture = create({additions: [MORE_CCC]});
      tick(fixture, 'ACME');
      tick(fixture, 'CCC');
      expect(rows(fixture).map(row => row[2])).toEqual(['$1,000', '', '— at its size']);
      // The cash covers a part of what ACME is short of: that is why its amount is less than its "Size", the first
      // line says so, and the line about a share that is smaller with others in the portfolio is not there.
      expect(splitSays(fixture).slice(0, 2)).toEqual([
        '1 of the 2 you ticked is $2,013 short of its size; the other is at its size already. Your $1,000 covers a part of that.',
        'You would hold 4 stocks instead of 3.',
      ]);
    });

    it('says why an amount is less than "Size" when two new stocks are ticked together and the cash covers both', () => {
      // BETA, in between like the three held: alone it would take a quarter, $2,500. With ACME and BETA both in, the
      // portfolio holds five: ACME's share is 15.9% ($1,590) and BETA's 21.0% ($2,103).
      const BETA: Recommendation = {symbol: 'BETA', cases: MIDDLE, size: {sharePercent: 25, dollars: 2500, loss: 775, gain: 1400, capped: false}};
      const fixture = create({recommendations: [ACME, BETA]});
      tick(fixture, 'ACME');
      tick(fixture, 'BETA');
      expect(rows(fixture).map(row => row[2])).withContext('$1,000 of cash: the same part of what each is short of').toEqual(['$431', '$569']);
      expect(splitSays(fixture)[1]).withContext('the cash covers a part: the first line says why the amounts are less')
        .toBe('You would hold 5 stocks instead of 3.');
      // With the three held at $2,000 each there is $4,000 of cash, which covers both: each gets its whole share,
      // which is less than its size alone, and the line under the first says why.
      fixture.componentRef.setInput('sizing', {...BROKERAGE, holdings: BROKERAGE.holdings.map(it => ({...it, value: 2000}))});
      fixture.componentRef.setInput('cash', 4000);
      fixture.detectChanges();
      expect(rows(fixture).map(row => row[2])).toEqual(['$1,590', '$2,103']);
      expect(splitSays(fixture)[0]).toContain('covers all of it');
      expect(splitSays(fixture)[1]).toBe(
        `With the others you ticked in the portfolio a stock's share is smaller than alone: that is why an amount can be less ` +
        `than the stock's "Size".`);
    });

    // Found by a review of the page: a ticked row carried three dollar amounts ("9.0% $3,000" under Size, then
    // "$1,400 of $2,600"). The amount the money would buy is now the row's one strong figure: the row is marked as
    // ticked, so that the style sheet can let its size step back, and the cell holds that amount alone. What it is
    // measured against is said where the pointer rests, and to the keyboard on the stock's name.
    it('marks a ticked row and shows in it one amount, with what it is measured against where the pointer rests', () => {
      const fixture = create({names: {ACME: 'Acme Tools Inc'}});
      tick(fixture, 'ACME');
      const [acme, zed] = Array.from(page(fixture).querySelectorAll<HTMLElement>('tbody tr[data-row]'));
      expect([acme.classList.contains('ticked'), zed.classList.contains('ticked')]).toEqual([true, false]);
      expect(Array.from(acme.querySelectorAll('td.cash span')).map(say)).withContext('one figure, nothing beside it').toEqual(['$1,000']);
      const tip = 'It is $2,013 short of its size with the stocks you ticked in the portfolio. This covers a part of that, ' +
        'the same part for every stock you ticked.';
      expect(fixture.debugElement.query(By.css('tbody tr[data-row="ACME"] td.cash')).injector.get(MatTooltip).message).toBe(tip);
      fixture.componentInstance.onStockFocus('ACME', {target: {matches: () => true}} as unknown as FocusEvent);
      fixture.detectChanges();
      expect(fixture.debugElement.query(By.css('tbody button.symbol')).injector.get(MatTooltip).message.split('\n'))
        .withContext('with the keyboard on the stock').toContain(`With your cash: ${tip}`);
      tick(fixture, 'ACME');
      expect(acme.classList.contains('ticked')).withContext('unticked again').toBeFalse();
    });

    // The answer to a tick stands beside the lead, the other lines under the table. The line about a bad
    // half-year is handed out by itself, so that it can stand with that answer.
    it('hands out the line about a bad half-year by itself once something is ticked, and nothing before', () => {
      const fixture = create();
      expect(fixture.componentInstance.badCaseSays).toBe('');
      tick(fixture, 'ACME');
      expect(fixture.componentInstance.badCaseSays).toBe(BAD_CASE);
      expect(splitSays(fixture)).toContain(fixture.componentInstance.badCaseSays);
      tick(fixture, 'ACME');
      expect(fixture.componentInstance.badCaseSays).withContext('unticked again').toBe('');
    });

    // The amount the money would buy is the one strong figure of a ticked row, and its size, which is for the
    // stock added alone, steps back to the weight of the row's other numbers.
    it('sets the amount of a ticked row stronger than its size, and leaves the size of the other rows as it was', () => {
      const fixture = create();
      tick(fixture, 'ACME');
      const [acme, zed] = Array.from(page(fixture).querySelectorAll<HTMLElement>('tbody tr[data-row]'));
      const weight = (row: HTMLElement, cell: string) => Number(getComputedStyle(row.querySelector(`td.${cell} .share`)!).fontWeight);
      expect(weight(acme, 'cash')).toBeGreaterThan(weight(acme, 'size'));
      expect(weight(acme, 'cash')).toBeGreaterThanOrEqual(600);
      // By its colour: a lighter weight made the column 1px narrower at a tick (review 14 saw rows wrap anew).
      const colour = (row: HTMLElement) => getComputedStyle(row.querySelector('td.size .share')!).color;
      expect(colour(acme)).withContext('the ticked row\'s size steps back').not.toBe(colour(zed));
      expect(weight(zed, 'size')).withContext('as heavy, so as wide').toBe(weight(acme, 'size'));
    });

    it('keeps the two words of a ticked stock that gets nothing beside its dash', () => {
      const fixture = create({additions: [MORE_CCC]});
      tick(fixture, 'ACME');
      tick(fixture, 'CCC');
      const ccc = page(fixture).querySelector('tbody tr[data-row="CCC"] td.cash')!;
      expect(Array.from(ccc.querySelectorAll('span')).map(say)).toEqual(['—', 'at its size']);
    });

    it('keeps a ticked row one line tall: the dash of a stock that gets nothing and its two words stand side by side', () => {
      const fixture = create({additions: [MORE_CCC]});
      tick(fixture, 'ACME');
      tick(fixture, 'CCC');
      const cells = Array.from(page(fixture).querySelectorAll('tbody tr.ticked td.cash'));
      expect(cells.map(cell => Array.from(cell.children).map(part => getComputedStyle(part).display)))
        .withContext('the amount alone, then the dash with its words').toEqual([['inline'], ['inline', 'inline']]);
    });

    // A symbol alone says nothing to who does not know it. The name is not a second line (the rows are to stay one
    // line tall): it shows when the pointer rests on the symbol or the keyboard reaches it, as in the other tables.
    it("says the company's name where the pointer rests on its symbol", () => {
      const fixture = create({names: {ACME: 'Acme Tools Inc'}});
      const tips = fixture.debugElement.queryAll(By.css('tbody button.symbol')).map(button => button.injector.get(MatTooltip).message);
      expect(tips).toEqual(['Acme Tools Inc', '']);
    });

    // Where a row's numbers come from was said only where the pointer rests on a cell, and a cell cannot take the
    // keyboard. The stock is the row's tab stop: with the keyboard on it, it says what every cell of its row says.
    it('says what each cell of the row says to a pointer when the keyboard is on the stock, under the name of its column', () => {
      const fixture = create({names: {ACME: 'Acme Tools Inc'}});
      const box = fixture.componentInstance;
      const first = fixture.debugElement.query(By.css('tbody button.symbol'));
      box.onStockFocus('ACME', {target: {matches: () => true}} as unknown as FocusEvent);
      fixture.detectChanges();
      const tip = first.injector.get(MatTooltip);
      // Only what differs from row to row: how a size and the two cases are worked out reads the same in every row
      // and stands in words under the table. With those three lines the box covered the next eight rows.
      expect(tip.message).toBe(
        'Acme Tools Inc\nMoves with yours: Its price moved closely with AAA (0.66) over the past year, as the stocks of one group do. ' +
        'With your stocks on average: 0.61 over the past year, 0.70 over the last month (0 = not at all, 1 = exactly together; closely is 0.5 or more).');
      expect(tip.position).withContext('over what was read already, not over the rows to come').toBe('above');
      box.onStockBlur();
      fixture.detectChanges();
      expect(first.injector.get(MatTooltip).message).withContext('the name alone again').toBe('Acme Tools Inc');
    });

    it('keeps to the name when the stock is clicked with the pointer', () => {
      const fixture = create({names: {ACME: 'Acme Tools Inc'}});
      fixture.componentInstance.onStockFocus('ACME', {target: {matches: () => false}} as unknown as FocusEvent);
      fixture.detectChanges();
      expect(fixture.debugElement.query(By.css('tbody button.symbol')).injector.get(MatTooltip).message).toBe('Acme Tools Inc');
    });

    it('does not open the stock when its tick box is clicked', () => {
      const fixture = create();
      const opened: string[] = [];
      fixture.componentInstance.open.subscribe(symbol => opened.push(symbol));
      tick(fixture, 'ACME');
      (page(fixture).querySelector('tbody td.tick') as HTMLElement).click();
      expect(opened).toEqual([]);
    });

    it('announces the answer to a tick to a screen reader', () => {
      const fixture = create();
      const status = page(fixture).querySelector('.tick-answer .answer')!;
      expect(status.getAttribute('role')).withContext('there before anything is ticked, so that what appears in it is read out').toBe('status');
      // Hidden while empty, it would be out of a screen reader's sight until it is already filled, and the first
      // tick's figures might then not be read out at all.
      expect(getComputedStyle(status).display).withContext('in the page while it is empty').not.toBe('none');
      expect(say(status)).toBe('');
      tick(fixture, 'ACME');
      expect(status.querySelectorAll('dl.facts > div').length).toBe(4);
      expect(page(fixture).querySelector('.tick-answer [aria-hidden="true"]')).withContext('nothing of the answer is kept from a screen reader').toBeNull();
    });

    // Found by three reviews of the page: the answer to a tick stood under the table only, out of sight in a
    // laptop window while rows were being ticked. And the owner, of the sentences it then got beside the lead:
    // "too much text and not much signal". It is figures with their names now, each with its sentence at the pointer.
    it('answers a tick beside the instruction with figures, each named, and no sentence', () => {
      const fixture = create();
      const beside = () => page(fixture).querySelector('.tick-answer')!;
      // (Its title, "Your mix", shows only where the answer is a panel beside the table.)
      expect(say(beside().querySelector('.hint'))).withContext('nothing ticked: the instruction, and nothing of an answer').toBe(tickHint(1000));
      expect(say(beside().querySelector('.answer'))).toBe('');
      tick(fixture, 'ACME');
      expect(say(beside().querySelector('.tick-head h3'))).toBe('With your cash');
      expect(facts(fixture)).toEqual([
        ['The one ticked could take', '$2,013'],
        ['All at their bad case', '−$2,790 today, −$3,200 after'],
        // (The facts about the mix after the tested figures, under a name of their own: the cash, and how it is shared.)
        ['Cash to split', '$1,000, 50% of the $2,013'], ['Stocks you own', '3 today, 4 after'],
      ]);
      expect(beside().querySelectorAll('p').length).withContext('no sentence').toBe(0);
      // The sentence a figure comes from is where the pointer rests on it.
      const tips = fixture.debugElement.queryAll(By.css('.tick-answer dl.facts > div')).map(it => it.injector.get(MatTooltip).message);
      expect(tips).toEqual([ONE_SHORT, BAD_CASE, CASH_SOURCE, 'You would hold 4 stocks instead of 3.']);
      // And all of them, whole, are with the explanations of the box.
      expect(splitSays(fixture)).toEqual([ONE_SHORT, 'You would hold 4 stocks instead of 3.', BAD_CASE, CASH_SOURCE]);
      expect(page(fixture).querySelector('.about .about-body .split')).not.toBeNull();
    });

    // Two reviews called the room kept for the answer to a tick "the empty band above the table" (80 to 110px with
    // nothing ticked). The instruction stands in that room while nothing is ticked, and the answer takes its place:
    // the band is never empty, the box is a line shorter, and the table still does not move.
    it('puts the instruction in the room kept for the answer to a tick, and the answer in its place once a row is ticked', () => {
      const fixture = create();
      const band = page(fixture).querySelector('.tick-answer')!;
      expect(say(band.querySelector('p.hint'))).toBe(tickHint(1000));
      expect(page(fixture).querySelector('.top p.hint')).withContext('not above the room as well').toBeNull();
      tick(fixture, 'ACME');
      expect(band.querySelector('p.hint')).withContext('the answer says what the instruction said').toBeNull();
      expect(band.querySelector('.answer dl.facts')).not.toBeNull();
      tick(fixture, 'ACME');
      expect(say(band.querySelector('p.hint'))).withContext('unticked again').toBe(tickHint(1000));
    });

    // Found by a review, and the owner's word: ticking a row far down a long table left the answer above the window.
    // While something is ticked it stays under the page's bar as the table is scrolled. For that it is a child of
    // the box itself, not of the short block above the table, which would take it away with it.
    it('keeps the answer to a tick in sight while the table is scrolled, and lets it go when nothing is ticked', () => {
      spyOnProperty(window, 'innerHeight').and.returnValue(1000);   // a window the answer takes a fifth of or less
      const fixture = create();
      (fixture.nativeElement as HTMLElement).style.width = '1300px';
      const answer = page(fixture).querySelector<HTMLElement>('.tick-answer')!;
      expect(answer.parentElement!.querySelector(':scope > .body table')).withContext('beside the block of the table, in the box itself').not.toBeNull();
      expect(answer.closest('.top')).toBeNull();
      expect(getComputedStyle(answer).position).withContext('nothing ticked').not.toBe('sticky');
      tick(fixture, 'ACME');
      expect(getComputedStyle(answer).position).toBe('sticky');
      expect(getComputedStyle(answer).top).withContext('under the bar across the top of the page').not.toBe('auto');
      expect(getComputedStyle(answer).backgroundColor).withContext('the rows pass under it: it is not see-through').not.toBe('rgba(0, 0, 0, 0)');
      tick(fixture, 'ACME');
      expect(getComputedStyle(answer).position).withContext('unticked again').not.toBe('sticky');
    });

    // The owner's word, after a review: a ticked row said "With your cash $1,000" beside a bad and a good case still
    // worked out for its whole size of $2,013. In a ticked row that gets an amount, the three cases are for that amount.
    it('works the three cases of a ticked row out for the amount the cash would buy, and says so at the pointer', () => {
      const fixture = create();
      const cases = () => rows(fixture).map(row => row.slice(3, 6));
      expect(cases()).toEqual([['−$825', '+$48', '+$1,711'], ['−$378', '−$1', '+$683']]);
      tick(fixture, 'ACME');
      // $1,000 of a volatile stock: 41% lost, +2.4% typical, 85% gained.
      expect(cases()).withContext('the ticked row, and the one that is not').toEqual([['−$410', '+$24', '+$850'], ['−$378', '−$1', '+$683']]);
      const ticked = fixture.debugElement.query(By.css('tbody tr[data-row="ACME"]'));
      expect(ticked.queryAll(By.css('td.for-cash')).length).withContext('the three cells are marked as being for the cash').toBe(3);
      expect(ticked.query(By.css('td.typical')).injector.get(MatTooltip).message).toBe(
        'In tests, the typical stock like this ended at +2.4% after 6 months: half did better, half worse. ' +
        'On the $1,000 the money would buy, that would be the amount shown.');
      expect(fixture.debugElement.queryAll(By.css('tbody tr[data-row="ZED"] td.for-cash')).length).toBe(0);
      tick(fixture, 'ACME');
      expect(cases()).withContext('unticked again: for its size').toEqual([['−$825', '+$48', '+$1,711'], ['−$378', '−$1', '+$683']]);
    });

    it('leaves the cases of a ticked row that gets nothing as they are: for its size', () => {
      const fixture = create({cash: undefined});
      tick(fixture, 'ACME');
      expect(rows(fixture)[0].slice(3, 6)).toEqual(['−$825', '+$48', '+$1,711']);
      expect(page(fixture).querySelectorAll('td.for-cash').length).toBe(0);
    });

    it('answers with the one sentence that says why, where nothing is split', () => {
      const fixture = create({cash: undefined});
      tick(fixture, 'ACME');
      expect(facts(fixture)).toEqual([]);
      expect(Array.from(page(fixture).querySelectorAll('.tick-answer .answer p')).map(say)).toEqual([
        'You ticked 1, but this portfolio has no cash to split. Enter it in the "Your plan today" box, under "Cash".',
      ]);
    });

    it('follows the cash: more of it, and the ticked stock gets all it is short of', () => {
      const fixture = create();
      tick(fixture, 'ACME');
      // $3,000 of cash in a portfolio worth $12,000: ACME's share is 20.13% of that, $2,416.
      fixture.componentRef.setInput('sizing', {...BROKERAGE, portfolioValue: 12_000});
      fixture.componentRef.setInput('cash', 3000);
      fixture.detectChanges();
      expect(boxes(fixture)[0].checked).withContext('still ticked').toBeTrue();
      expect(rows(fixture)[0][2]).toBe('$2,416');
      expect(splitSays(fixture)[0]).toBe('The one you ticked is $2,416 short of its size. Your $3,000 covers all of it, and $584 stays cash.');
    });

    it('forgets the ticks when another portfolio is shown: they were for the other one', () => {
      const fixture = create({portfolioId: 'p1'});
      tick(fixture, 'ACME');
      fixture.componentRef.setInput('portfolioId', 'p2');
      fixture.detectChanges();
      expect(boxes(fixture).map(box => box.checked)).toEqual([false, false]);
      expect(splitSays(fixture)).toEqual([]);
    });

    // Two portfolios may have one name, and a portfolio may get a new one: the ticks go by which portfolio it is.
    it('keeps the ticks when the portfolio is only given another name, and forgets them for another portfolio of the same name', () => {
      const fixture = create({portfolioId: 'p1'});
      tick(fixture, 'ACME');
      fixture.componentRef.setInput('portfolio', 'Savings');
      fixture.detectChanges();
      expect(boxes(fixture).map(box => box.checked)).withContext('renamed').toEqual([true, false]);
      fixture.componentRef.setInput('portfolioId', 'p2');
      fixture.detectChanges();
      expect(boxes(fixture).map(box => box.checked)).withContext('another portfolio, also called Savings').toEqual([false, false]);
    });

    // Two reviews saw stocks marked DIP BUY leave the table without a word when their figures did not load.
    it('names above the table the stocks marked DIP BUY that could not be checked today', () => {
      const says = (unchecked: string[]) => say(page(create({unchecked})).querySelector('.intro p.unchecked'));
      expect(says(['BE', 'CEG', 'VST'])).toBe('Not in this table: BE, CEG and VST, marked DIP BUY when last checked. ' +
        'Their figures did not load today, so they cannot be sized. Reload them with the button at the top of the page.');
      expect(says(['BE'])).toBe('Not in this table: BE, marked DIP BUY when last checked. ' +
        'Its figures did not load today, so it cannot be sized. Reload it with the button at the top of the page.');
      expect(page(create()).querySelector('.intro p.unchecked')).toBeNull();
    });

    // A check on 4201 with every price history blocked: no row could be sized, and the box said "This portfolio
    // already holds every stock that is marked DIP BUY right now", which was not so.
    it('says which stocks could not be checked in place of "already holds every stock" when none can be shown', () => {
      const sixteen = ['AMD', 'ARM', 'AVGO', 'BE', 'CEG', 'CRWD', 'CSCO', 'GEV', 'GOOGL', 'META', 'MRVL', 'MU', 'NBIS', 'ORCL', 'RIVN', 'VST'];
      const box = page(create({recommendations: [], additions: [], marked: 16, unchecked: sixteen}));
      expect(Array.from(box.querySelectorAll('p.empty')).map(say)).withContext('no claim that every stock is held').toEqual([]);
      expect(say(box.querySelector('p.unchecked'))).toBe('Nothing can be shown here: AMD, ARM, AVGO, BE, CEG and 11 more were marked ' +
        'DIP BUY when last checked. Their figures did not load today, so they cannot be sized. Reload them with the button at the top of the page.');
      expect(say(page(create({recommendations: [], additions: [], marked: 4})).querySelector('p.empty'))).toBe(nothingToAdd(4));
    });

    // A review saw a failed quote shrink every size and give "Most money in Industrials 100% today", with nothing in
    // the box to say why: the holding without a price adds nothing to the worth. The box says it above the table.
    it('says above the table that the sizes wait while a holding has no price, and how to reload', () => {
      const unpriced = (n: number) => say(page(create({unpriced: n})).querySelector('.intro p.unpriced'));
      expect(unpriced(3)).toBe('3 of your stocks have no price, so the sizes wait: each is a share of what the portfolio is worth. ' +
        'Reload them with the button at the top of the page.');
      expect(unpriced(1)).toBe('One of your stocks has no price, so the sizes wait: each is a share of what the portfolio is worth. ' +
        'Reload it with the button at the top of the page.');
      expect(page(create()).querySelector('.intro p.unpriced')).toBeNull();
    });

    describe('with what the plan says to sell', () => {
      // Worth $10,000, $6,000 of it in three stocks and $4,000 in cash, with a limit of 5% ($500 on one stock):
      // $3,000 of a volatile stock could lose $1,230.
      const TOO_BIG: SizingInput = {
        portfolioValue: 10_000, limitPercent: 5,
        holdings: [
          {symbol: 'AAA', value: 3000, cases: VOLATILE}, {symbol: 'BBB', value: 1500, cases: MIDDLE}, {symbol: 'CCC', value: 1500, cases: MIDDLE},
        ],
      };
      const sellSays = (fixture: ComponentFixture<CouldAddComponent>) => say(page(fixture).querySelector('p.sell'));
      const countSold = (fixture: ComponentFixture<CouldAddComponent>) => page(fixture).querySelector<HTMLInputElement>('label.count-sold input');

      // Nothing to do about it, so it is said quietly, with the other sentences beside the table: the page is to
      // stay compact, and above the table it would cost a line on every visit.
      it('says among the sentences about the table that the plan asks to sell nothing, when it does', () => {
        const fixture = create();
        expect(say(page(fixture).querySelector('.about p.sell'))).toBe(sellNote([]));
        expect(page(fixture).querySelectorAll('p.sell').length).withContext('said once, and not above the table').toBe(1);
        expect(countSold(fixture)).withContext('nothing to count').toBeNull();
      });

      // A later review saw a failed quote grow every size and offer "SELL SOME would free $317" while the plan,
      // which asks to sell none until the prices load, showed no such step.
      it('shows no size, tick, sale or stock you own to add to while a holding has no price', () => {
        const fixture = create({sizing: TOO_BIG, cash: 4000, unpriced: 1, additions: [{symbol: 'CCC', sharePercent: 4, dollars: 400, loss: 124, gain: 224, capped: false}] as never});
        expect(page(fixture).querySelector('.top .sale')).withContext('no sale').toBeNull();
        expect(countSold(fixture)).toBeNull();
        expect(boxes(fixture)).withContext('no tick').toEqual([]);
        expect(page(fixture).querySelector('.tick-answer')).withContext('no "Your mix": nothing to tick').toBeNull();
        expect(headings(fixture)).not.toContain('Size');
        expect(rows(fixture).map(it => it[0].split(' ')[0])).withContext('the stocks are named; no owned stock to add to').toEqual(['ACME', 'ZED']);
        expect(Array.from(page(fixture).querySelectorAll('p.note')).map(say)).withContext('not "worth nothing yet"')
          .not.toContain(NO_SIZE_NOTE);
        const loaded = create({sizing: TOO_BIG, cash: 4000});
        expect(loaded.nativeElement.querySelector('.top .sale')).withContext('once the prices load').not.toBeNull();
      });

      it('says above the table what the sale would free, as a figure, and offers to count that money, unticked', () => {
        const fixture = create({sizing: TOO_BIG, cash: 4000});
        const sale = page(fixture).querySelector('.top .sale')!;
        expect(say(sale.querySelector('.fact'))).toBe('SELL SOME would free $1,780');
        expect(say(sale.querySelector('.fact strong'))).withContext('the figure is what stands out').toBe('$1,780');
        expect(fixture.debugElement.query(By.css('.top .sale .fact')).injector.get(MatTooltip).message)
          .withContext('which stocks, where the pointer rests').toBe('The plan says SELL SOME: selling AAA down to $1,220 would free $1,780.');
        const above = Array.from(page(fixture).querySelectorAll('p.hint, .sale, label.count-sold, .body')).map(el => el.className);
        expect(above).withContext('it asks for something: it stands with the hint, before the table').toEqual(['sale', 'count-sold', 'hint', 'body']);
        expect(say(page(fixture).querySelector('label.count-sold'))).toBe('Count that money in the split');
        expect(countSold(fixture)!.checked).toBeFalse();
        expect(sellSays(fixture)).withContext('the sentence is with the explanations').toBe('The plan says SELL SOME: selling AAA down to $1,220 would free $1,780.');
        expect(page(fixture).querySelector('.about .about-body p.sell')).not.toBeNull();
      });

      it('splits the cash and the freed money together once that is ticked, and says what a bad half-year would then cost', () => {
        const fixture = create({sizing: TOO_BIG, cash: 4000});
        tick(fixture, 'ACME');
        expect(splitSays(fixture)[0]).withContext('the cash alone').toBe(
          'The one you ticked is $1,220 short of its size. Your $4,000 covers all of it, and $2,780 stays cash.');
        countSold(fixture)!.click();
        fixture.detectChanges();
        // (While a row is ticked the answer stands where the hint stood; the hint is kept for when none is.)
        expect(page(fixture).querySelector('p.hint')).toBeNull();
        expect(fixture.componentInstance.hint).withContext('the hint says what is split').toBe(tickHint(4000, 1780.49));
        // The money is no longer the cash alone: the column and the heading over the lines say "the money".
        expect(headings(fixture)).toEqual(['Stock', 'Size', 'With the money', 'Bad case', 'Typical', 'Good case', 'Sector (you own)', 'Moves with yours']);
        expect(say(page(fixture).querySelector('.split h3'))).toBe('With the money');
        expect(splitSays(fixture)).toEqual([
          'The one you ticked is $1,220 short of its size. Your $5,780 (your cash and what selling would free) covers all of it, ' +
          'and $4,561 would be left as cash.',
          'You would hold 4 stocks instead of 3.',
          // Today: $1,230 + $465 + $465. After: the stock sold down could lose $500, and so could the new one.
          'A bad half-year for every DIP BUY at once: −$2,160 today, −$1,930 after selling and buying. ' +
          'Selling takes more off it than what you would buy adds.',
          'The cash is what you entered under "Cash" in the "Your plan today" box; $1,780 of the $5,780 is what SELL SOME would free.',
        ]);
      });

      // The box is the user's "yes, count it" for the portfolio and the sale it was ticked for, like the ticks.
      it('stops counting the freed money when another portfolio is shown, and when the plan no longer asks to sell', () => {
        const fixture = create({sizing: TOO_BIG, cash: 4000, portfolioId: 'p1'});
        countSold(fixture)!.click();
        fixture.detectChanges();
        expect(countSold(fixture)!.checked).toBeTrue();
        fixture.componentRef.setInput('portfolioId', 'p2');
        fixture.detectChanges();
        expect(countSold(fixture)!.checked).withContext('another portfolio').toBeFalse();

        countSold(fixture)!.click();
        fixture.detectChanges();
        // The limit is raised to 20%: $2,000 may be lost on one stock, and none of the three could lose that.
        fixture.componentRef.setInput('sizing', {...TOO_BIG, limitPercent: 20});
        fixture.detectChanges();
        expect(countSold(fixture)).withContext('nothing to sell any more').toBeNull();
        tick(fixture, 'ACME');
        expect(splitSays(fixture)[0]).toBe('The one you ticked is $2,153 short of its size. Your $4,000 covers all of it, and $1,847 stays cash.');
        // The limit goes back: the plan names the sale again, and the box must not come back ticked by itself.
        fixture.componentRef.setInput('sizing', TOO_BIG);
        fixture.detectChanges();
        expect(countSold(fixture)!.checked).withContext('named again: not ticked by itself').toBeFalse();
      });

      it('stops counting when the plan names another sale than the one the box was ticked for', () => {
        const fixture = create({sizing: TOO_BIG, cash: 4000});
        countSold(fixture)!.click();
        fixture.detectChanges();
        // Prices move: AAA is within the limit again, and BBB is the stock that could lose more than it.
        const other: SizingInput = {...TOO_BIG, holdings: [
          {symbol: 'AAA', value: 1200, cases: VOLATILE}, {symbol: 'BBB', value: 3300, cases: MIDDLE}, {symbol: 'CCC', value: 1500, cases: MIDDLE},
        ]};
        fixture.componentRef.setInput('sizing', other);
        fixture.detectChanges();
        expect(sellSays(fixture)).toBe('The plan says SELL SOME: selling BBB down to $1,613 would free $1,687.');
        expect(countSold(fixture)!.checked).withContext('ticked for another sale').toBeFalse();
      });

      // Worth $5,300, $300 of it cash, with a limit of 6% ($318): AAA could lose $1,230, and $776 of it fits.
      const LITTLE_CASH: SizingInput = {
        portfolioValue: 5300, limitPercent: 6,
        holdings: [
          {symbol: 'AAA', value: 3000, cases: VOLATILE}, {symbol: 'BBB', value: 1000, cases: MIDDLE}, {symbol: 'CCC', value: 1000, cases: MIDDLE},
        ],
      };

      it('gives a ticked row more once the freed money is counted, when the cash alone was short', () => {
        const fixture = create({sizing: LITTLE_CASH, cash: 300});
        tick(fixture, 'ACME');
        expect(rows(fixture)[0][2]).withContext('the cash alone').toBe('$300');
        countSold(fixture)!.click();
        fixture.detectChanges();
        expect(rows(fixture)[0][2]).withContext('with what selling AAA down would free, $2,224').toBe('$776');
      });

      it('splits what selling would free alone in a portfolio without cash, and says so from the hint to the last line', () => {
        // The same three stocks and no cash: worth $5,000, the limit $300, $732 of AAA fits and $2,268 would be freed.
        const fixture = create({sizing: {...LITTLE_CASH, portfolioValue: 5000}, cash: 0});
        expect(say(page(fixture).querySelector('p.hint'))).withContext('nothing to split yet, and how to change that')
          .toBe(tickHint(0, 0, true));
        tick(fixture, 'ACME');
        expect(splitSays(fixture)).toEqual([
          'You ticked 1, but this portfolio has no cash to split. Enter it in the "Your plan today" box, under "Cash", ' +
          'or tick "Count that money in the split".',
        ]);
        countSold(fixture)!.click();
        fixture.detectChanges();
        expect(fixture.componentInstance.hint).toBe(tickHint(0, 2268.29));
        expect(headings(fixture)[2]).toBe('With the money');
        const said = splitSays(fixture);
        expect(said[0]).toBe(
          'The one you ticked is $732 short of its size. The $2,268 that selling would free covers all of it, and $1,537 would be left as cash.');
        expect(said[said.length - 1]).toBe('This portfolio has no cash entered: the $2,268 is what SELL SOME would free.');
      });

      // "That money" is the money of the sentence above the box: a screen reader that goes from control to control
      // reads the sentence with the box. And the hint, which changes when the box is ticked, is read out when it does.
      it('ties the box to the sentence it is about, and has the hint read out when it changes', () => {
        const fixture = create({sizing: TOO_BIG, cash: 4000});
        const sentence = page(fixture).querySelector('p.sell')!;
        expect(sentence.id).not.toBe('');
        expect(countSold(fixture)!.getAttribute('aria-describedby')).toBe(sentence.id);
        expect(page(fixture).querySelector('p.hint')!.getAttribute('aria-live')).toBe('polite');
      });

      it('says nothing about selling while the portfolio is worth nothing', () => {
        const fixture = create({recommendations: [{symbol: 'ACME', cases: VOLATILE}], reading: undefined, sizing: undefined, cash: undefined});
        expect(page(fixture).querySelector('p.sell')).toBeNull();
      });
    });

    // A second limit of the user's own: a share of the portfolio stays outside stocks, so the box splits only the
    // cash above it. Brokerage has $1,000 in cash.
    describe('with a share kept outside stocks', () => {
      it('splits only the cash above what is kept, and says so in the hint, the row and the lines', () => {
        const fixture = create({keep: 600});
        expect(say(page(fixture).querySelector('p.hint'))).toBe(tickHint(1000, 0, false, 600));
        tick(fixture, 'ACME');
        expect(rows(fixture)[0]).withContext('the ticked row').toContain('$400');
        expect(splitSays(fixture)[0]).toBe(
          'The one you ticked is $2,013 short of its size. Your $400 (your cash above the $600 you keep outside stocks) covers a part of that.');
      });

      it('splits nothing while all the cash lies within what is kept', () => {
        const fixture = create({keep: 1500});
        expect(say(page(fixture).querySelector('p.hint'))).toBe(tickHint(1000, 0, false, 1500));
        tick(fixture, 'ACME');
        expect(rows(fixture)[0]).toContain('— nothing to split');
        expect(splitSays(fixture)).toEqual([
          'You ticked 1, but your cash ($1,000) is within the $1,500 you keep outside stocks: nothing is left to split.',
        ]);
      });

      it('is as before while no share is kept', () => {
        const fixture = create({keep: undefined});
        expect(say(page(fixture).querySelector('p.hint'))).toBe(tickHint(1000));
      });

      // A holding whose quote did not load: the portfolio is worth more than could be counted, so the amount to
      // keep is the least it can be, and what lies above it may be money the user set aside.
      // While a stock of the portfolio has no price the sizes wait (no tick, so nothing to split): the note above the
      // table says why, and the hint has nothing to say.
      it('offers nothing to split while a stock of the portfolio has no price', () => {
        const fixture = create({keep: 600, unpriced: 1});
        expect(page(fixture).querySelector('p.hint')).toBeNull();
        expect(boxes(fixture)).toEqual([]);
        expect(page(fixture).querySelector('.intro p.unpriced')).not.toBeNull();
      });

      it('treats money above what is kept of under a cent as none, in the hint and in the lines alike', () => {
        const fixture = create({keep: 999.999});
        expect(say(page(fixture).querySelector('p.hint'))).toBe(tickHint(1000, 0, false, 999.999));
        tick(fixture, 'ACME');
        expect(splitSays(fixture)).toEqual([
          'You ticked 1, but your cash ($1,000) is within the $1,000 you keep outside stocks: nothing is left to split.',
        ]);
      });

      // What is kept comes off the cash and the money of a counted sale taken together, not off the cash alone.
      it('takes what is kept from the cash and what a counted sale would free together', () => {
        const TOO_BIG: SizingInput = {
          portfolioValue: 10_000, limitPercent: 5,
          holdings: [
            {symbol: 'AAA', value: 3000, cases: VOLATILE}, {symbol: 'BBB', value: 1500, cases: MIDDLE}, {symbol: 'CCC', value: 1500, cases: MIDDLE},
          ],
        };
        // $4,000 of cash and $1,780 from the sale; $5,000 is kept: $780 is split. (Off the cash alone it would be
        // nothing, and with the freed money added on top $1,780.)
        const fixture = create({sizing: TOO_BIG, cash: 4000, keep: 5000});
        tick(fixture, 'ACME');
        expect(splitSays(fixture)).withContext('the cash alone is within what is kept').toEqual([
          'You ticked 1, but your cash ($4,000) is within the $5,000 you keep outside stocks: nothing is left to split. ' +
          'Or tick "Count that money in the split".',
        ]);
        page(fixture).querySelector<HTMLInputElement>('label.count-sold input')!.click();
        fixture.detectChanges();
        expect(rows(fixture)[0]).toContain('$780');
        expect(splitSays(fixture)[0]).toBe(
          'The one you ticked is $1,220 short of its size. Your $780 (your cash and what selling would free, above the $5,000 you keep ' +
          'outside stocks) covers a part of that.');
      });
    });

    it('drops the tick of a stock that is no longer in the table, and keeps the others', () => {
      const fixture = create();
      tick(fixture, 'ACME');
      tick(fixture, 'ZED');
      fixture.componentRef.setInput('recommendations', [ZED]);
      fixture.detectChanges();
      expect(boxes(fixture).map(box => box.checked)).toEqual([true]);
      expect(splitSays(fixture)[0]).toMatch(/^The one you ticked is /);
    });
  });

  // The owner of the page: "add the ability to add directly from the could add - default position values are the
  // recommended ones". Before, a purchase was recorded in the stock's details on the Watchlist, two clicks and a
  // change of view away from the row that gave its size.
  describe('a purchase recorded in a row ("Add")', () => {
    const PRICES = {ACME: 50, ZED: 20, CCC: 100};
    const withPrices = (inputs: Inputs = {}) => create({prices: PRICES, today: '2026-11-21', ...inputs});
    const addButtons = (fixture: ComponentFixture<CouldAddComponent>) => Array.from(page(fixture).querySelectorAll<HTMLButtonElement>('td.act button.add'));
    const forms = (fixture: ComponentFixture<CouldAddComponent>) =>
      fixture.debugElement.queryAll(By.directive(PurchaseFormComponent)).map(it => it.componentInstance as PurchaseFormComponent);
    function add(fixture: ComponentFixture<CouldAddComponent>, index: number): void {
      addButtons(fixture)[index].click();
      fixture.detectChanges();
    }

    it('ends every row in "Add", named for a screen reader by what it records, and says above the table what it does', () => {
      const fixture = withPrices({additions: [MORE_CCC]});
      expect(addButtons(fixture).map(say)).toEqual(['Add', 'Add', 'Add']);
      // The name read out begins with the word that is seen (who speaks to the page says what they see), and says
      // that a purchase is recorded: in this box "add" is otherwise the word for buying.
      expect(addButtons(fixture).map(button => button.getAttribute('aria-label'))).toEqual([
        'Add ACME: record a purchase you made', 'Add ZED: record a purchase you made', 'Add CCC: record a purchase you made',
      ]);
      const tips = fixture.debugElement.queryAll(By.css('td.act button.add')).map(it => it.injector.get(MatTooltip).message);
      expect(tips).withContext('the same under the pointer').toEqual(Array(3).fill('Record a purchase you made. Nothing is bought here.'));
      expect(say(page(fixture).querySelector('thead th.act'))).toBe('Record a purchase');
      // What "Add" does is said on the button (to the pointer and to a screen reader) and as the form's first line.
      // A paragraph above the table said it a third time and pushed the table three lines down.
      expect(page(fixture).querySelector('p.hint.record')).toBeNull();
      expect(rows(fixture)[0]).withContext('the cells of a row are as they were').toEqual(
        ['ACME', '20.1% $2,013', '', '−$825', '+$48', '+$1,711', 'Technology (2)', 'AAA']);
    });

    it('has no "Add" until the page knows today\'s prices, and none for a stock without one', () => {
      expect(page(create()).querySelector('.act')).toBeNull();
      expect(page(create()).querySelector('p.hint.record')).toBeNull();
      expect(addButtons(withPrices({prices: {ACME: 50}})).map(button => button.getAttribute('aria-label'))).toEqual(['Add ACME: record a purchase you made']);
    });

    it('opens the purchase under its row, filled in with the size of that row at today\'s price, and does not open the stock', () => {
      const fixture = withPrices();
      const opened: string[] = [];
      fixture.componentInstance.open.subscribe(symbol => opened.push(symbol));
      add(fixture, 0);
      expect(opened).toEqual([]);
      const order = Array.from(page(fixture).querySelectorAll('tbody tr')).map(row => row.className.includes('form-row') ? 'form' : say(row.querySelector('th')));
      expect(order).toEqual(['ACME', 'form', 'ZED']);
      const [form] = forms(fixture);
      expect([form.symbol, form.price, form.today, form.cash]).toEqual(['ACME', 50, '2026-11-21', 1000]);
      expect(form.dollars).toBe(2012.99);
      expect(form.shares).toBe(40.2598);
      expect(addButtons(fixture)[0].getAttribute('aria-expanded')).toBe('true');
      expect(page(fixture).querySelector('tr.form-row td')!.getAttribute('colspan')).withContext('across the whole table').toBe('10');
    });

    // Found by a review of the page: "Add" on a second row closed the first row's form and dropped what was typed
    // in it, without a word.
    it('gives a row its form back as it was left when another row\'s was opened in between, and forgets it on Cancel', fakeAsync(() => {
      const fixture = withPrices();
      add(fixture, 0);
      const first = forms(fixture)[0];
      first.shares = 7;
      first.changed();
      add(fixture, 1);
      expect(forms(fixture).map(form => form.symbol)).toEqual(['ZED']);
      add(fixture, 0);
      const back = forms(fixture)[0];
      expect([back.symbol, back.shares]).withContext('as it was left').toEqual(['ACME', 7]);
      fixture.detectChanges();
      expect(say(page(fixture).querySelector('app-purchase-form .intro'))).toBe('This is what you typed before. Cancel starts again from the row.');
      back.cancel.emit();
      fixture.detectChanges();
      flush();
      add(fixture, 0);
      expect(forms(fixture)[0].shares).withContext('after Cancel: from the row again').toBe(40.2598);
    }));

    // The owner asked which stocks move together, and then for the same letters here, where the stocks to buy
    // are ticked.
    describe('which of the stocks move together', () => {
      const TIED = {groups: [{letter: 'A', index: 0, symbols: ['ACME', 'ZED'], level: 0.7, sector: ''}], alone: [], unknown: []};

      it('gives each row the letter of its group, in a column of its own after the stock', () => {
        const fixture = withPrices();
        fixture.componentRef.setInput('tied', TIED);
        fixture.detectChanges();
        expect(headings(fixture).slice(0, 2)).toEqual(['Stock', 'Group']);
        expect(Array.from(page(fixture).querySelectorAll('tbody td.group-cell')).map(say)).toEqual(['A', 'A']);
        expect(page(fixture).querySelector('td.group-cell .tied-tag')!.getAttribute('aria-label')).toBe('Group A');
      });

      // The tag's class once was "group", the class of the row that heads the owned stocks: that row lost its layout.
      it('leaves the row that heads the owned stocks a row of the table, across all of it', () => {
        const fixture = withPrices({additions: [{symbol: 'CCC', sharePercent: 4, dollars: 400, loss: 124, gain: 224, capped: false}] as never});
        fixture.componentRef.setInput('tied', TIED);
        fixture.detectChanges();
        const head = page(fixture).querySelector<HTMLElement>('tbody tr.group');
        if (head) {
          expect(getComputedStyle(head).display).toBe('table-row');
        }
        expect(page(fixture).querySelectorAll('.tied-tag').length).toBeGreaterThan(0);
      });

      // The owner: "group should be sortable column everywhere" and "all tables must have sortable columns".
      it('orders the rows by "Group" on a click on it, turns them round on the next, and gives A to Z back on "Stock"', () => {
        const fixture = withPrices({recommendations: [ACME, {...ACME, symbol: 'MID'}, ZED]});
        fixture.componentRef.setInput('tied', TIED);
        fixture.detectChanges();
        const order = () => Array.from(page(fixture).querySelectorAll('tbody tr[data-row]')).map(row => row.getAttribute('data-row'));
        const heading = (name: string) => Array.from(page(fixture).querySelectorAll<HTMLButtonElement>('.table-scroll thead th button')).find(it => say(it) === name)!;
        expect(order()).withContext('as given, A to Z, until a heading is clicked').toEqual(['ACME', 'MID', 'ZED']);
        heading('Group').click();
        fixture.detectChanges();
        expect(order()).withContext('ACME and ZED are group A; MID is in none').toEqual(['ACME', 'ZED', 'MID']);
        expect(heading('Group').closest('th')!.getAttribute('aria-sort')).toBe('ascending');
        heading('Group').click();
        fixture.detectChanges();
        expect(order()).toEqual(['MID', 'ACME', 'ZED']);
        heading('Stock').click();
        fixture.detectChanges();
        expect(order()).toEqual(['ACME', 'MID', 'ZED']);
      });

      // The owner: "I need tables to support sorting by multiple coluns".
      it('adds a column to the order on a click with the Shift key held, numbers the two headings, and goes back to one column on a plain click', () => {
        const fixture = withPrices({recommendations: [ACME, {...ACME, symbol: 'MID'}, ZED]});
        fixture.componentRef.setInput('tied', TIED);
        fixture.detectChanges();
        const order = () => Array.from(page(fixture).querySelectorAll('tbody tr[data-row]')).map(row => row.getAttribute('data-row'));
        const heading = (name: string) => Array.from(page(fixture).querySelectorAll<HTMLButtonElement>('.table-scroll thead th button')).find(it => say(it).startsWith(name))!;
        const withShift = (name: string) => {
          heading(name).dispatchEvent(new MouseEvent('click', {bubbles: true, shiftKey: true}));
          fixture.detectChanges();
        };
        const place = (name: string) => say(heading(name).querySelector('.order-place'));
        heading('Group').click();
        fixture.detectChanges();
        expect(place('Group')).withContext('one column: no number').toBe('');
        withShift('Stock');
        expect(order()).withContext('group A first, A to Z inside it; MID, in no group, last').toEqual(['ACME', 'ZED', 'MID']);
        expect([place('Group'), place('Stock')]).toEqual(['1', '2']);
        withShift('Stock');
        expect(order()).withContext('the second key turned round: inside group A, Z first').toEqual(['ZED', 'ACME', 'MID']);
        expect(heading('Stock').closest('th')!.getAttribute('data-order')).toBe('desc');
        expect(heading('Stock').closest('th')!.hasAttribute('aria-sort')).withContext('one heading of a table says "sorted"').toBeFalse();
        expect(heading('Group').closest('th')!.getAttribute('aria-sort')).toBe('ascending');
        expect(say(heading('Stock'))).withContext('said in words for a screen reader').toContain('order key 2, descending');
        heading('Stock').click();
        fixture.detectChanges();
        expect(order()).toEqual(['ACME', 'MID', 'ZED']);
        expect([place('Group'), place('Stock')]).toEqual(['', '']);
        expect(heading('Group').closest('th')!.hasAttribute('data-order')).toBeFalse();
      });

      it('orders the rows by a column of figures: the biggest first, and the other way on the next click', () => {
        const fixture = withPrices();
        const order = () => Array.from(page(fixture).querySelectorAll('tbody tr[data-row]')).map(row => row.getAttribute('data-row'));
        const heading = (name: string) => Array.from(page(fixture).querySelectorAll<HTMLButtonElement>('.table-scroll thead th button')).find(it => say(it) === name)!;
        expect(Array.from(page(fixture).querySelectorAll('.table-scroll thead th button')).map(say).slice(0, 6)).toEqual(['Stock', 'Size', 'With your cash', 'Bad case', 'Typical', 'Good case']);
        heading('Size').click();
        fixture.detectChanges();
        expect(order()).withContext('ACME is sized 20.1%, ZED 12.2%').toEqual(['ACME', 'ZED']);
        expect(heading('Size').closest('th')!.getAttribute('aria-sort')).toBe('descending');
        heading('Size').click();
        fixture.detectChanges();
        expect(order()).toEqual(['ZED', 'ACME']);
        heading('Bad case').click();
        fixture.detectChanges();
        expect(order()).withContext('the biggest loss first: ACME could lose $825, ZED $378').toEqual(['ACME', 'ZED']);
      });

      // "The first row" is true of the example only while its stock stands first.
      it('names the example\'s row and no place once an order has put another stock first', () => {
        const fixture = withPrices();
        const title = () => say(page(fixture).querySelector('.reading-title')).replace(/\s*more.*$/, '');
        const heading = (name: string) => Array.from(page(fixture).querySelectorAll<HTMLButtonElement>('.table-scroll thead th button')).find(it => say(it) === name)!;
        expect(title()).toBe('For example, the first row: ACME');
        heading('Size').click();
        fixture.detectChanges();
        expect(title()).withContext('ACME is still first by size').toBe('For example, the first row: ACME');
        heading('Size').click();
        fixture.detectChanges();
        expect(title()).withContext('ZED is first now').toBe('For example, the row of ACME');
      });

      it('says under the table that an order is the reader\'s own view, and what the letters of "Group" are', () => {
        const fixture = withPrices();
        fixture.componentRef.setInput('tied', TIED);
        fixture.detectChanges();
        expect(say(page(fixture).querySelector('.about .about-body .order-note'))).withContext('with the explanations of the table').toBe(
          'A click on a heading orders the rows by its column, and a second click turns the order round. With the Shift key held, a click adds the column to the order. That is your own view of them: the page ranks nothing.');
        expect(page(fixture).querySelector('.table-scroll .order-note')).withContext('not a sentence in sight').toBeNull();
        expect(Array.from(page(fixture).querySelectorAll('.about .note')).map(say).some(text => text.startsWith('Stocks with the same letter moved closely together'))).toBeTrue();
      });

      it('gives the bad half-year of the split beside the instruction, with the rest of the answer to a tick', () => {
        const fixture = withPrices();
        tick(fixture, 'ACME');
        expect(facts(fixture).find(fact => fact[0].startsWith('All at their bad case'))).toEqual(['All at their bad case', '−$2,790 today, −$3,200 after']);
        expect(fixture.componentInstance.badCaseSays).not.toBe('');
      });

      it('has no such column while no stock of the table is in a group', () => {
        expect(page(withPrices()).querySelector('th.group-head')).toBeNull();
      });

      it('takes every tick off at once on "Untick all"', () => {
        const fixture = withPrices();
        tick(fixture, 'ACME');
        tick(fixture, 'ZED');
        page(fixture).querySelector<HTMLButtonElement>('.tick-answer .untick')!.click();
        fixture.detectChanges();
        expect(Array.from(page(fixture).querySelectorAll<HTMLInputElement>('tbody input[type="checkbox"]')).some(box => box.checked)).toBeFalse();
        expect(page(fixture).querySelector('.tick-answer .untick')).toBeNull();
      });

      it('keeps the lead whole among the explanations: it is not cut after its first sentence', () => {
        const fixture = withPrices();
        expect(page(fixture).querySelector('p.lead app-more')).toBeNull();
        expect(say(page(fixture).querySelector('p.lead'))).toContain('The page ranks none of them');
      });

      it('keeps each note whole behind the one control: no "more" of its own', () => {
        const fixture = withPrices();
        expect(page(fixture).querySelectorAll('.about .about-body p.note').length).toBeGreaterThan(1);
        expect(page(fixture).querySelector('.about app-more')).toBeNull();
      });

      it('still has no column of groups when none is given', () => {
        expect(page(withPrices()).querySelector('td.group-cell')).toBeNull();
      });

      it('says of two ticked stocks of one group that they moved together, with the lines about what they would change', () => {
        const fixture = withPrices();
        fixture.componentRef.setInput('tied', TIED);
        tick(fixture, 'ACME');
        expect(page(fixture).querySelector('.split .tied-says')).withContext('one stock has no other to move with').toBeNull();
        tick(fixture, 'ZED');
        expect(say(page(fixture).querySelector('.split .tied-says'))).toBe(
          'ACME and ZED are both in group A: over the past year they moved closely together.');
        expect(facts(fixture)[facts(fixture).length - 1]).withContext('beside the instruction, as a figure').toEqual(['Moved together', 'ACME and ZED (group A)']);
      });
    });

    // Found by a review of the page: unticking a row while the form for the ticked stocks was open (two becoming
    // one) closed the form and dropped what was typed in it.
    it('keeps the form for the ticked stocks open, with what was typed, when a row is unticked down to one', () => {
      const fixture = withPrices();
      tick(fixture, 'ACME');
      tick(fixture, 'ZED');
      page(fixture).querySelector<HTMLButtonElement>('.tick-answer button.batch')!.click();
      fixture.detectChanges();
      const form = fixture.debugElement.query(By.directive(PurchasesFormComponent)).componentInstance as PurchasesFormComponent;
      form.rows[0].shares = 7;
      form.changed();
      tick(fixture, 'ZED');
      const still = fixture.debugElement.query(By.directive(PurchasesFormComponent));
      expect(still).withContext('the form is still there').not.toBeNull();
      expect((still.componentInstance as PurchasesFormComponent).rows.map(row => [row.symbol, row.shares])).toEqual([['ACME', 7]]);
    });

    it('hands the forms the name of the portfolio they record into', () => {
      const fixture = withPrices();
      add(fixture, 0);
      expect(forms(fixture)[0].portfolio).toBe('Brokerage');
    });

    it('starts from what the cash gives the stock once the row is ticked: the amount the reader sees beside it', () => {
      const fixture = withPrices();
      tick(fixture, 'ACME');
      add(fixture, 0);
      expect(forms(fixture)[0].dollars).toBeCloseTo(1000, 6);
      expect(forms(fixture)[0].shares).toBe(20);
    });

    // After Esc or Cancel the keyboard was on nothing. It goes back to the button the form was opened with.
    it('puts the keyboard back on "Add" when a row\'s form is cancelled, and on the button for several when theirs is', fakeAsync(() => {
      const fixture = withPrices();
      add(fixture, 1);
      forms(fixture)[0].cancel.emit();
      fixture.detectChanges();
      tick$();
      expect(document.activeElement).toBe(addButtons(fixture)[1]);

      tick(fixture, 'ACME');
      tick(fixture, 'ZED');
      const several = () => page(fixture).querySelector<HTMLButtonElement>('.tick-answer button.batch')!;
      several().click();
      fixture.detectChanges();
      fixture.debugElement.query(By.directive(PurchasesFormComponent)).componentInstance.cancel.emit();
      fixture.detectChanges();
      tick$();
      expect(document.activeElement).toBe(several());
      flush();
    }));

    it('shows one form at a time, and closes it on a second click or on Cancel', () => {
      const fixture = withPrices();
      add(fixture, 0);
      add(fixture, 1);
      expect(forms(fixture).map(form => form.symbol)).toEqual(['ZED']);
      add(fixture, 1);
      expect(forms(fixture)).toEqual([]);
      add(fixture, 0);
      forms(fixture)[0].cancel.emit();
      fixture.detectChanges();
      expect(forms(fixture)).toEqual([]);
    });

    it('adds the purchase to what is held of a stock that is owned', () => {
      const held = {symbol: 'CCC', shares: 30, price: 90};
      const fixture = withPrices({additions: [MORE_CCC], positions: {CCC: held}});
      add(fixture, 2);
      expect(forms(fixture)[0].held).toEqual(held);
      expect(forms(fixture)[0].dollars).toBe(400);
    });

    it('hands the saved purchase to the page and closes the form', () => {
      const fixture = withPrices();
      const trades: Trade[] = [];
      fixture.componentInstance.trade.subscribe(trade => trades.push(trade));
      add(fixture, 1);
      forms(fixture)[0].viaCash = false;   // $1,220 is more than the $1,000 of cash: paid with other money
      forms(fixture)[0].submit();
      fixture.detectChanges();
      expect(trades.map(trade => trade.text)).toEqual(['Added 61 shares of ZED at 20.00.']);
      expect(forms(fixture)).toEqual([]);
    });

    // The stocks ticked are the ones the reader said they were thinking of buying: after buying them, each had to
    // be recorded in a form of its own. With two or more ticked one form for all is offered, by a button that
    // stands with the answer to a tick (one button, not a second at the foot of the table); the form itself opens
    // at the foot of the table.
    describe('the ticked stocks, recorded together', () => {
      const batchButton = (fixture: ComponentFixture<CouldAddComponent>) => page(fixture).querySelector<HTMLButtonElement>('.tick-answer button.batch');
      const batch = (fixture: ComponentFixture<CouldAddComponent>) =>
        fixture.debugElement.query(By.directive(PurchasesFormComponent))?.componentInstance as PurchasesFormComponent | undefined;

      it('is offered with the answer to a tick once two rows are ticked, and not for one', () => {
        const fixture = withPrices();
        expect(batchButton(fixture)).toBeNull();
        tick(fixture, 'ACME');
        expect(batchButton(fixture)).withContext('one ticked: its own "Add" does it').toBeNull();
        tick(fixture, 'ZED');
        expect(say(batchButton(fixture))).toBe('Add the 2 ticked');
        expect(batchButton(fixture)!.getAttribute('aria-label')).toBe('Add the 2 ticked: record purchases you made');
        expect(page(fixture).querySelectorAll('button.batch').length).withContext('one button, not a second at the foot of the table').toBe(1);
        expect(page(fixture).querySelector('tfoot')).withContext('the foot of the table is there for the form only').toBeNull();
        batchButton(fixture)!.click();
        fixture.detectChanges();
        expect(page(fixture).querySelector('tfoot td')!.getAttribute('colspan')).withContext('the form: across the whole table').toBe('10');
        expect(page(fixture).querySelectorAll('button.batch').length).toBe(1);
      });

      it('opens one form with a line for each ticked stock, starting from what the cash gives each', () => {
        const fixture = withPrices({additions: [MORE_CCC], positions: {CCC: {symbol: 'CCC', shares: 30, price: 90}}});
        tick(fixture, 'ACME');
        tick(fixture, 'CCC');
        batchButton(fixture)!.click();
        fixture.detectChanges();
        const form = batch(fixture)!;
        expect(form.lines.map(line => line.symbol)).toEqual(['ACME', 'CCC']);
        expect(form.lines.map(line => line.price)).toEqual([50, 100]);
        expect(form.lines[1].held).withContext('what is held of the stock that is owned').toEqual({symbol: 'CCC', shares: 30, price: 90});
        expect(form.lines.every(line => (line.dollars ?? 0) > 0)).withContext('each starts from an amount').toBeTrue();
        expect(form.lines[0].dollars).withContext('ACME: what the cash gives it, not its whole size').toBeLessThan(2012.99);
        expect([form.today, form.cash]).toEqual(['2026-11-21', 1000]);
        expect(batchButton(fixture)!.getAttribute('aria-expanded')).toBe('true');
      });

      it('hands both forms what the user keeps outside stocks, so that each can say when a purchase goes under it', () => {
        const fixture = withPrices({keep: 300});
        tick(fixture, 'ACME');
        tick(fixture, 'ZED');
        add(fixture, 0);
        expect(forms(fixture)[0].keep).toBe(300);
        batchButton(fixture)!.click();
        fixture.detectChanges();
        expect(batch(fixture)!.keep).toBe(300);
      });

      it('closes a row\'s own form when it opens, and the other way round', () => {
        const fixture = withPrices();
        tick(fixture, 'ACME');
        tick(fixture, 'ZED');
        add(fixture, 0);
        batchButton(fixture)!.click();
        fixture.detectChanges();
        expect(forms(fixture)).toEqual([]);
        expect(batch(fixture)).toBeDefined();
        add(fixture, 1);
        expect(batch(fixture)).toBeUndefined();
        expect(forms(fixture).map(form => form.symbol)).toEqual(['ZED']);
      });

      it('hands the saved purchases to the page together and closes', () => {
        const fixture = withPrices();
        const sent: Trade[][] = [];
        fixture.componentInstance.trades.subscribe(trades => sent.push(trades));
        tick(fixture, 'ACME');
        tick(fixture, 'ZED');
        batchButton(fixture)!.click();
        fixture.detectChanges();
        batch(fixture)!.submit();
        fixture.detectChanges();
        expect(sent.length).toBe(1);
        expect(sent[0].map(trade => trade.symbol)).toEqual(['ACME', 'ZED']);
        expect(batch(fixture)).toBeUndefined();
      });

      it('goes away when a tick is taken off and fewer than two are left', () => {
        const fixture = withPrices();
        tick(fixture, 'ACME');
        tick(fixture, 'ZED');
        batchButton(fixture)!.click();
        fixture.detectChanges();
        tick(fixture, 'ZED');
        expect(batch(fixture)).toBeUndefined();
        expect(batchButton(fixture)).toBeNull();
      });
    });

    it('forgets a purchase being entered when another portfolio is shown', () => {
      const fixture = withPrices({portfolioId: 'p1'});
      add(fixture, 0);
      fixture.componentRef.setInput('portfolioId', 'p2');
      fixture.detectChanges();
      expect(forms(fixture)).toEqual([]);
    });
  });
});

describe('CouldAddComponent, with the Portfolio view\'s own AI (told what this portfolio holds; not tested)', () => {
  beforeEach(() => {
    localStorage.removeItem(MORE_STORAGE_KEY);
    TestBed.configureTestingModule({imports: [CouldAddComponent, NoopAnimationsModule], providers: AI_PROVIDERS});
  });
  afterEach(() => localStorage.removeItem(MORE_STORAGE_KEY));

  /** Daily closes on a repeating cycle of returns: the three held and ACME move as one, ZED on its own. */
  const path = (cycle: number[]) => Array.from({length: 252}).reduce<number[]>((closes, _, i) =>
    [...closes, closes[closes.length - 1] * (1 + cycle[i % cycle.length])], [100]);
  const STOCKS = new Map<string, Stock>(['ACME', 'ZED', 'AAA', 'BBB', 'CCC'].map(symbol =>
    [symbol, makeStock({symbol, sector: symbol === 'ZED' ? 'Energy' : 'Technology',
      closes: path(symbol === 'ZED' ? [0.02, -0.02, 0.02, -0.02] : [0.02, 0.02, -0.02, -0.02])})] as const));
  const READ: Reading = {
    asked: '2026-11-21T10:00:00.000Z', holdings: ['AAA', 'BBB', 'CCC'], candidates: ['ACME', 'ZED'],
    stands: {leans: 'Chips', lacks: 'Energy', why: 'All three are chip makers.'},
    rows: {ZED: {word: 'ADD', short: 'Adds energy', why: 'The portfolio holds no energy company.'},
      ACME: {word: 'SKIP', short: 'Same bet again', why: 'It moves with AAA.'}},
    sources: [],
  };
  const MIX: MixReading = {
    asked: '2026-11-21T11:00:00.000Z', symbols: ['ZED', 'ACME'], holdings: ['AAA', 'BBB', 'CCC'], first: 'ZED',
    short: 'Energy first', why: 'ZED adds the sector the portfolio lacks; ACME repeats what it holds.', sources: [],
  };
  const aiSays = (state: Partial<typeof NO_AI_STATE>) =>
    TestBed.inject(PortfolioAiService).state$.next({...NO_AI_STATE, ...state});
  const kept = () => TestBed.inject(HttpTestingController).match('/claude/portfolio').forEach(it => it.flush({store: 'watchlist'}));
  // What the portfolio holds, as the page hands it in: the stocks the reading was asked of.
  const HELD = {AAA: {symbol: 'AAA', shares: 10, price: 80}, BBB: {symbol: 'BBB', shares: 10, price: 80}, CCC: {symbol: 'CCC', shares: 10, price: 80}};

  // At the end of the row since review K: beside the stock, its word was the first judgement a reader met in a row.
  it('has no AI column until the AI has said something of this portfolio, then its word after the tested figures and the facts', () => {
    const fixture = create({stocks: STOCKS, portfolioId: 'p1', positions: HELD});
    kept();
    expect(headings(fixture)).not.toContain(AI_COLUMN);
    aiSays({readings: {p2: {'2026-11-21': READ}}});
    fixture.detectChanges();
    expect(headings(fixture)).withContext('another portfolio\'s reading').not.toContain(AI_COLUMN);
    aiSays({readings: {p1: {'2026-11-21': READ}}});
    fixture.detectChanges();
    const said = headings(fixture);
    expect(said.indexOf(AI_COLUMN)).withContext('after the tested figures').toBeGreaterThan(said.indexOf('Good case'));
    expect(said.slice(said.indexOf(AI_COLUMN) + 1).filter(it => it !== '' && it !== 'Record a purchase')).withContext('the last column with a name').toEqual([]);
    const cells = Array.from(page(fixture).querySelectorAll('td.ai-cell')).map(say);
    expect(cells[0]).toContain('AI: skip Same bet again');
    expect(cells[1]).toContain('AI: fits Adds energy');
    expect(fixture.componentInstance.columnCount).toBe(headings(fixture).length + 1);
  });

  it('orders by the AI\'s word, Add first, and says in "Your mix" which ticked stock it would add first', () => {
    const fixture = create({stocks: STOCKS, portfolioId: 'p1', positions: HELD});
    kept();
    aiSays({readings: {p1: {'2026-11-21': READ}}, mixes: {p1: {'2026-11-21': [MIX]}}});
    fixture.detectChanges();
    fixture.componentInstance.sortBy('ai');
    fixture.detectChanges();
    expect(rows(fixture).map(it => it[0].split(' ')[0])).toEqual(['ZED', 'ACME']);
    expect(page(fixture).querySelector('td.ai-cell .ai-star')).toBeNull();
    tick(fixture, 'ACME');
    tick(fixture, 'ZED');
    // Three reviews read "★ AI: skip" as one answer saying two things, and the Watchlist's AI stars the first of a
    // group: no row carries a star; "Your mix" says of what its pick is the first.
    expect(page(fixture).querySelector('.ai-star')).toBeNull();
    expect(say(page(fixture).querySelector('tbody')).includes('★')).toBeFalse();
    expect(fixture.componentInstance.aiTip('ZED')).not.toContain('★');
    const said = Array.from(page(fixture).querySelectorAll('.ai-mix dl > div')).map(it => [say(it.querySelector('dt')), say(it.querySelector('dd'))]);
    expect(said).toEqual([['Together', 'Energy first'], ['First of the 2 ticked', 'ZED']]);
    // Named as the plan box names it, so that it is not read as the Watchlist's AI ("AI · not tested").
    expect(say(page(fixture).querySelector('.ai-mix .ai-mix-title'))).toBe('AI on this portfolio · not tested');
    expect(headings(fixture)).toContain('AI on this portfolio · not tested');
    expect(say(page(fixture).querySelector('.ai-mix .ai-why'))).toBe(MIX.why);
    // Two reviews found the strip (a box under 1,700px) without its name and the AI's sentence at the pointer only,
    // where its box covered the table's headings.
    (fixture.nativeElement as HTMLElement).style.width = '1300px';
    fixture.detectChanges();
    expect(getComputedStyle(page(fixture).querySelector('.ai-mix .ai-why')!).display).withContext('the sentence in sight').not.toBe('none');
    expect(getComputedStyle(page(fixture).querySelector('.tick-answer .mix-title')!).display).withContext('"Your mix" named').not.toBe('none');
    expect(page(fixture).querySelector('.ai-first')!.classList).withContext('no box over the table').not.toContain('mat-mdc-tooltip-trigger');
  });

  // The AI's few words run to six (a live run: "Same bet as Constellation, more debt"). Shown where the table had
  // room, they were cut mid-word at a 1707 window ("Different group, strong recent resu…") and were the loudest text
  // of each row at 2560, before every tested figure (two reviews). The word stands alone under a box of 2,300px; the
  // few words are read out with it, and the pointer has them whole with the sentence. From 2,300px, at the end of the
  // row, they stand after the word: a review found the reason nowhere on screen beside 700px left empty.
  it('shows the AI\'s word alone under a box of 2,300px, its few words beside it from there, read out and whole at the pointer', () => {
    const long = 'Same bet as two of your holdings, and more debt than either of them';
    const fixture = create({stocks: STOCKS, portfolioId: 'p1', positions: HELD});
    kept();
    aiSays({readings: {p1: {'2026-11-21': {...READ, rows: {...READ.rows, ACME: {...READ.rows['ACME'], short: long}}}}}});
    fixture.detectChanges();
    const cell = page(fixture).querySelector<HTMLElement>('td.ai-cell')!;
    const short = cell.querySelector<HTMLElement>('.ai-short')!;
    const shown = (box: string) => {
      (fixture.nativeElement as HTMLElement).style.width = box;
      return short.getBoundingClientRect().width > 1;
    };
    expect(['1100px', '1300px', '1500px', '1800px', '2250px'].map(shown)).toEqual([false, false, false, false, false]);
    expect(['2400px', '2460px'].map(shown)).withContext('from a box of 2,300px (the card has its padding)').toEqual([true, true]);
    expect(getComputedStyle(short).display).withContext('still read out').not.toBe('none');
    expect(say(cell)).toContain(`AI: skip ${long}`);
    const tip = fixture.debugElement.query(By.css('td.ai-cell')).injector.get(MatTooltip).message;
    expect(tip).toBe(`AI · not tested. ${long}. It moves with AAA.`);
  });

  // A review sorted by the AI's column and read "not ranked" beside the title over rows in the AI's order.
  it('says beside the title while the rows are in the AI\'s order', () => {
    const fixture = create({stocks: STOCKS, portfolioId: 'p1', positions: HELD});
    kept();
    aiSays({readings: {p1: {'2026-11-21': READ}}});
    fixture.detectChanges();
    const headline = () => fixture.componentInstance.headlineShown;
    fixture.componentInstance.headline = '2 stocks marked DIP BUY, not in Brokerage yet · not ranked';
    expect(headline()).toBe('2 stocks marked DIP BUY, not in Brokerage yet · not ranked');
    fixture.componentInstance.sortBy('ai');
    fixture.detectChanges();
    expect(headline()).toBe('2 stocks marked DIP BUY, not in Brokerage yet · in the AI\'s order, not tested');
    expect(say(page(fixture).querySelector('.head .headline'))).toBe(headline());
    fixture.componentInstance.sortBy('symbol');
    expect(headline()).withContext('another order').toBe('2 stocks marked DIP BUY, not in Brokerage yet · not ranked');
    fixture.componentInstance.sortBy('ai', {shiftKey: true});
    expect(headline()).withContext('the AI\'s word as a second key').toBe('2 stocks marked DIP BUY, not in Brokerage yet · in the AI\'s order, not tested');
  });

  // A review read the column's word as the page's advice: "AI · this portfolio" said "not tested" only at the
  // pointer, its words were set like the tested figures around them, and its "Add" was the word of the row's button.
  // The heading says "not tested" at every width (on two lines where the box is narrow), and what the AI says has a
  // colour of its own, the dark gold of its star, the same in the plan box and in "Your mix".
  it('says "not tested" on the AI\'s column at every width, and sets what the AI says apart in a colour of its own', () => {
    const fixture = create({stocks: STOCKS, portfolioId: 'p1', positions: HELD});
    kept();
    aiSays({readings: {p1: {'2026-11-21': READ}, }, mixes: {p1: {'2026-11-21': [MIX]}}});
    fixture.detectChanges();
    const heading = page(fixture).querySelector<HTMLElement>('th.ai-head')!;
    expect(AI_COLUMN).toBe('AI on this portfolio · not tested');
    expect(say(heading)).toBe(AI_COLUMN);
    (fixture.nativeElement as HTMLElement).style.width = '1300px';
    expect(say(heading)).withContext('a narrow box: all of it').toBe(AI_COLUMN);
    const gold = 'rgb(107, 79, 160)';
    const colour = (el: Element | null) => getComputedStyle(el!).color;
    expect(colour(page(fixture).querySelector('td.ai-cell .ai-word'))).toBe(gold);
    expect(colour(heading.querySelector('.sort-head'))).toBe(gold);
    tick(fixture, 'ACME');
    tick(fixture, 'ZED');
    expect(colour(page(fixture).querySelector('.ai-mix .ai-mix-title'))).withContext('the heading of the AI in "Your mix"').toBe(gold);
  });

  // A review asked the AI, removed a holding, and every row still said "AI: fits" with no mark: the plan box had the
  // note, in grey, under the answer.
  it('marks the rows\' words when the reading was asked of other holdings, and says why at the pointer', () => {
    const fixture = create({stocks: STOCKS, portfolioId: 'p1', positions: HELD});
    kept();
    aiSays({readings: {p1: {'2026-11-21': READ}}});
    fixture.detectChanges();
    const cell = () => page(fixture).querySelector<HTMLElement>('td.ai-cell')!;
    const tip = () => fixture.debugElement.query(By.css('td.ai-cell')).injector.get(MatTooltip).message;
    expect(cell().classList).not.toContain('old');
    expect(tip()).not.toContain('ask again');
    aiSays({readings: {p1: {'2026-11-21': {...READ, holdings: ['ZZZ']}}}});
    fixture.detectChanges();
    expect(cell().classList).toContain('old');
    expect(getComputedStyle(cell().querySelector('.ai-word')!).textDecorationLine).toBe('line-through');
    expect(tip()).toMatch(/^AI · not tested\. Asked (when it held other stocks|without [A-Z, ]+): ask again in the plan box\. /);
    expect(say(cell())).withContext('read out first').toMatch(/^Asked .*: ask again in the plan box\. AI: /);
  });

  // Over the table (a box under 1,700px) the AI's part kept its whole width beside the answer, on one line, and the
  // tested figures and the facts about the mix were left a third of the strip: one figure a line, six lines at 1707.
  // It stands on a line of its own under them, which also keeps the AI apart from the two other kinds.
  it('sets the AI\'s part on a line of its own under the answer where the answer is over the table', () => {
    const fixture = create({stocks: STOCKS, portfolioId: 'p1', positions: HELD});
    kept();
    (fixture.nativeElement as HTMLElement).style.width = '1500px';
    tick(fixture, 'ACME');
    tick(fixture, 'ZED');
    const strip = page(fixture).querySelector<HTMLElement>('.tick-answer')!.getBoundingClientRect();
    const answer = page(fixture).querySelector<HTMLElement>('.tick-answer > .answer')!.getBoundingClientRect();
    const ai = page(fixture).querySelector<HTMLElement>('.tick-answer > .ai-mix')!.getBoundingClientRect();
    expect(ai.top).withContext('under the answer').toBeGreaterThanOrEqual(answer.bottom - 1);
    expect(answer.right).withContext('the answer as wide as the strip lets it be').toBeGreaterThan(strip.right - 30);
  });

  // Asking took the button away (it says "asking" while the AI reads), and the keyboard's place went with it, to the
  // top of the page. It stays in the part that answers: on its heading.
  it('keeps the keyboard on the AI\'s part of "Your mix" when its button is pressed', () => {
    const fixture = create({stocks: STOCKS, portfolioId: 'p1', positions: HELD});
    kept();
    tick(fixture, 'ACME');
    tick(fixture, 'ZED');
    const ask = page(fixture).querySelector<HTMLButtonElement>('.ai-mix button.ai-ask')!;
    // A quiet link, as the plan box's: a review found the browser's grey button here.
    expect([getComputedStyle(ask).borderTopStyle, getComputedStyle(ask).backgroundColor]).toEqual(['none', 'rgba(0, 0, 0, 0)']);
    ask.focus();
    ask.click();
    TestBed.inject(HttpTestingController).expectOne('/claude/portfolio/mix').flush({store: 'watchlist', state: 'asking'}, {status: 202, statusText: 'Accepted'});
    fixture.detectChanges();
    expect(document.activeElement).toBe(page(fixture).querySelector('.ai-mix .ai-mix-title'));
  });

  // Review N: while the AI read this portfolio for the plan box, "Ask AI about these 2" stayed in the link's blue and
  // did nothing for minutes. It is grey then, and a line says what it waits for.
  it('greys the button of "Your mix" while the AI answers another question, and says what it waits for', () => {
    const fixture = create({stocks: STOCKS, portfolioId: 'p1', positions: HELD});
    kept();
    tick(fixture, 'ACME');
    tick(fixture, 'ZED');
    const ask = () => page(fixture).querySelector<HTMLButtonElement>('.ai-mix button.ai-ask')!;
    const live = getComputedStyle(ask()).color;
    expect(page(fixture).querySelector('.ai-mix .ai-waiting')).toBeNull();
    aiSays({asking: {portfolio: 'p1', kind: 'stands', symbols: []}});
    fixture.detectChanges();
    expect(ask().disabled).toBeTrue();
    expect(getComputedStyle(ask()).color).withContext('grey, not the link\'s blue').not.toBe(live);
    expect(getComputedStyle(ask()).cursor).toBe('default');
    expect(say(page(fixture).querySelector('.ai-mix .ai-waiting'))).toBe('The AI is reading this portfolio now. You can ask this when it is done.');
    aiSays({asking: {portfolio: 'p9', kind: 'mix', symbols: []}});
    fixture.detectChanges();
    expect(say(page(fixture).querySelector('.ai-mix .ai-waiting'))).toBe('The AI is answering about another portfolio now. You can ask this when it is done.');
    aiSays({});
    fixture.detectChanges();
    expect(ask().disabled).toBeFalse();
    expect(getComputedStyle(ask()).color).toBe(live);
    expect(page(fixture).querySelector('.ai-mix .ai-waiting')).toBeNull();
  });

  it('asks about two or more ticked stocks with the portfolio in shares and gains, never its name or dollars', () => {
    const fixture = create({stocks: STOCKS, portfolioId: 'p1', positions: {AAA: {symbol: 'AAA', shares: 30, price: 80}}});
    kept();
    tick(fixture, 'ACME');
    expect(page(fixture).querySelector('.ai-mix')).withContext('one stock alone is the column\'s reading').toBeNull();
    tick(fixture, 'ZED');
    const ask = page(fixture).querySelector<HTMLButtonElement>('.ai-mix button.ai-ask')!;
    expect(say(ask)).toBe('Ask AI about these 2');
    ask.click();
    const sent = TestBed.inject(HttpTestingController).expectOne('/claude/portfolio/mix');
    const body = sent.request.body;
    expect(body.portfolio).toBe('p1');
    expect(body.ticked.map((it: { symbol: string }) => it.symbol)).toEqual(['ACME', 'ZED']);
    expect(body.holdings.map((it: { symbol: string, share: number }) => [it.symbol, it.share])).toEqual([['AAA', 30], ['BBB', 30], ['CCC', 30]]);
    expect(body.holdings[0].gain).toBe(25);
    expect(body.cashShare).toBe(10);
    const said = JSON.stringify(body);
    expect(said).not.toContain('Brokerage');
    expect(said).not.toMatch(/\b(3000|10000|9000|1000)\b/);
    sent.flush({store: 'watchlist', state: 'busy'}, {status: 429, statusText: 'Busy'});
    fixture.detectChanges();
    expect(say(page(fixture).querySelector('.ai-mix .ai-note'))).toContain('busy');
  });

  it('offers the plan\'s box the question about the portfolio: every row, against what it holds', (done) => {
    const fixture = create({stocks: STOCKS, portfolioId: 'p1', positions: HELD});
    kept();
    const ai = TestBed.inject(PortfolioAiService);
    expect(ai.canAsk('p1')).toBeTrue();
    ai.askAbout('p1').subscribe(() => done());
    const sent = TestBed.inject(HttpTestingController).expectOne('/claude/portfolio/stands');
    expect(sent.request.body.candidates.map((it: { symbol: string }) => it.symbol)).toEqual(['ACME', 'ZED']);
    expect(sent.request.body.holdings.length).toBe(3);
    sent.flush({store: 'watchlist', state: 'busy'}, {status: 429, statusText: 'Busy'});
    fixture.componentRef.setInput('portfolioId', 'p2');
    fixture.detectChanges();
    expect(ai.canAsk('p1')).withContext('the box shows another portfolio').toBeFalse();
    expect(ai.canAsk('p2')).toBeTrue();
  });

  // The owner, 2026-11-29: the portfolio section "needs to be AI native". A portfolio whose stocks all stand where
  // nothing is to be added can still be read: what it leans on, and a word on each stock it holds.
  it('offers the question about a portfolio that holds stocks even with nothing to add', (done) => {
    create({stocks: STOCKS, portfolioId: 'p1', positions: HELD, recommendations: [], marked: 0});
    kept();
    const ai = TestBed.inject(PortfolioAiService);
    expect(ai.canAsk('p1')).toBeTrue();
    ai.askAbout('p1').subscribe(() => done());
    const sent = TestBed.inject(HttpTestingController).expectOne('/claude/portfolio/stands');
    expect(sent.request.body.candidates).toEqual([]);
    expect(sent.request.body.holdings.map((it: { symbol: string }) => it.symbol)).toEqual(['AAA', 'BBB', 'CCC']);
    sent.flush({store: 'watchlist', state: 'busy'}, {status: 429, statusText: 'Busy'});
  });

  it('offers no question about an empty portfolio with nothing to add', () => {
    create({stocks: STOCKS, portfolioId: 'p1', positions: {}, recommendations: [], marked: 0, sizing: {...BROKERAGE, holdings: []}});
    kept();
    expect(TestBed.inject(PortfolioAiService).canAsk('p1')).toBeFalse();
  });

  it('offers no question before the page has handed in what it knows of the stocks: it would be empty', () => {
    create({portfolioId: 'p1'});
    kept();
    expect(TestBed.inject(PortfolioAiService).canAsk('p1')).toBeFalse();
  });

  it('adds the separate bets and the biggest sector, today and after, to the answer to a tick', () => {
    const fixture = create({stocks: STOCKS, portfolioId: 'p1', positions: HELD});
    kept();
    tick(fixture, 'ZED');
    const names = facts(fixture).map(it => it[0]);
    expect(names).toContain('Moved like');
    expect(names).toContain('Biggest sector');
    expect(facts(fixture).find(it => it[0] === 'Biggest sector')![1]).toContain('Technology 100% today');
  });
});
