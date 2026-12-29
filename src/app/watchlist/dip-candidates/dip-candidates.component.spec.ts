import {AFTER_BUYING_NOTES, DIP_BUY_TEST_NOTES} from "../evidence";
import {Component, CUSTOM_ELEMENTS_SCHEMA} from "@angular/core";
import {TestBed} from "@angular/core/testing";
import {NoopAnimationsModule} from "@angular/platform-browser/animations";
import {By} from "@angular/platform-browser";
import {MatTooltip} from "@angular/material/tooltip";
import {aiTallyOf, DipCandidatesComponent} from "./dip-candidates.component";
import {MORE_STORAGE_KEY} from "../more/more.service";

// The owner, with a picture of the Watchlist (the box "Dip candidates" as a pane beside the lists, with a small table
// of its own and paragraphs about it): "do you think we should remove the Dip candidates view in favor of the list
// tables and maybe move the market summary on the top of the table?", then "maybe that can be a table on the top
// where it becomes a table like the other ones but more polished in terms of prose", and "go" to a sketch of it.
// The box is the frame of that table now: the title with the marks' counts, the market in a line, the tested figures
// in a line, and under them the table the page hands in (the lists' own table, with their columns and details).
// What the box said in sentences is behind "How to read this"; which stocks move together is behind "Groups".

const text = (el?: Element | null) => el?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
/** A figure with its name ("S&P 500 8.1% below its high"): the page leaves no space between the two. */
const namedFigure = (it: Element) => `${text(it.querySelector('dt'))} ${text(it.querySelector('dd'))}`;
const SOME = {dipBuy: 18, watch: 2, pass: 4, none: 6};

function shown(inputs: object = {}) {
  TestBed.configureTestingModule({imports: [DipCandidatesComponent, NoopAnimationsModule]});
  const fixture = TestBed.createComponent(DipCandidatesComponent);
  Object.assign(fixture.componentInstance, {loaded: true, marks: SOME, ...inputs});
  fixture.detectChanges();
  return {fixture, card: fixture.componentInstance, el: fixture.nativeElement as HTMLElement};
}

/** The box as the page uses it: with the table of the stocks, and the button that asks the AI, handed in. */
@Component({
  standalone: true,
  imports: [DipCandidatesComponent],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  template: `
    <app-dip-candidates [marks]="marks" [loaded]="true" [folded]="folded" (foldedChange)="folded = $event">
      <app-claude-ask>Ask AI about these 2</app-claude-ask>
      <table class="handed-in"><tbody><tr><td>AMD</td></tr><tr><td>ARM</td></tr></tbody></table>
    </app-dip-candidates>`,
})
class PageLikeComponent {
  marks = {dipBuy: 2, watch: 0, pass: 0, none: 0};
  folded = false;
}

function onThePage(change: Partial<PageLikeComponent> = {}) {
  TestBed.configureTestingModule({imports: [PageLikeComponent, NoopAnimationsModule]});
  const fixture = TestBed.createComponent(PageLikeComponent);
  Object.assign(fixture.componentInstance, change);
  fixture.detectChanges();
  return {fixture, host: fixture.componentInstance, el: fixture.nativeElement as HTMLElement};
}

describe('DipCandidatesComponent: the frame of the table of stocks marked DIP', () => {
  beforeEach(() => localStorage.clear());

  it('holds the table the page hands in, under its title, and has no table of its own', () => {
    const {el} = onThePage();
    expect(text(el.querySelector('h2.title'))).toBe('Dip candidates');
    expect(el.querySelectorAll('table').length).withContext('the handed-in one only').toBe(1);
    expect(el.querySelector('mat-card .stocks table.handed-in')).withContext('inside the box').not.toBeNull();
    expect(el.querySelector<HTMLElement>('.stocks')!.hidden).toBeFalse();
  });

  it('puts the button that asks the AI about these stocks on the line of the title, as a list has it', () => {
    const {el} = onThePage();
    expect(text(el.querySelector('.head app-claude-ask'))).toBe('Ask AI about these 2');
  });

  // Each as it looks in the lists, with how many stocks on the page carry it: one line of marks and counts.
  it('shows the three marks with their counts on the line of the title, each as it looks in the lists', () => {
    const {el} = shown();
    const legend = Array.from(el.querySelectorAll('.head .legend .mark')).map(mark =>
      [text(mark.querySelector('.mark-name')), text(mark.querySelector('.mark-count')), text(mark.querySelector('dd'))]);
    expect(legend).toEqual([
      ['DIP', '18', 'The price dropped 15% or more from its highest of the past year while its sales or profit keep growing.'],
      ['WATCH', '2', 'Growing, but no such drop yet.'],
      ['PASS', '4', 'Not growing enough.'],
    ]);
    expect(text(el.querySelector('.legend .no-mark dt'))).withContext('the stocks without a mark are a count in the same line').toBe('NO MARK6');
    // Names in the marks' colours, not the rows' tags: drawn as tags they read as filters that did nothing (a review,
    // 2026-11-28).
    expect(el.querySelector('.legend .verdict-pill')).toBeNull();
    expect(getComputedStyle(el.querySelector('.legend .mark-name.dip')!).borderStyle).toBe('none');
    expect(text(el.querySelector('.unmarked'))).toBe('6 more have no mark: funds, and companies with too little history to judge.');
  });

  // A review (2026-11-27): the counts read as the table's, and the marks beside them as filters; the table holds the
  // DIPs alone, and WATCH, PASS and NO MARK count stocks of the lists. "no mark" here was "NO MARK" in the rows.
  it('says that it counts the stocks of the lists, before the marks', () => {
    const {el} = shown();
    const head = el.querySelector('.head')!;
    const scope = head.querySelector('.legend-scope');
    expect(text(scope)).toBe('In your lists');
    expect(scope!.compareDocumentPosition(head.querySelector('.legend')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('says what a mark means on the mark itself, where the pointer rests, and not beside it', () => {
    const {fixture, el} = shown();
    const marks = fixture.debugElement.queryAll(By.css('.legend dt'));
    expect(marks.map(it => it.injector.get(MatTooltip).message)).toEqual([
      'The price dropped 15% or more from its highest of the past year while its sales or profit keep growing.',
      'Growing, but no such drop yet.',
      'Not growing enough.',
      '6 more have no mark: funds, and companies with too little history to judge.',
    ]);
    // No Tab stops: they looked like filter chips and lengthened the way to the table (a review, 2026-11-28). The
    // keyboard reader has the four meanings in "How to read this", a screen reader beside each mark.
    expect(marks.every(it => !it.nativeElement.hasAttribute('tabindex'))).withContext('no Tab stop').toBeTrue();
    const beside = Array.from(el.querySelectorAll('.legend dd'));
    expect(beside.length).toBe(4);
    expect(beside.every(it => it.classList.contains('visually-hidden'))).withContext('for a screen reader, not for the eye').toBeTrue();
  });

  it('counts one stock without a mark as one, and says nothing when every stock has a mark', () => {
    expect(text(shown({marks: {dipBuy: 1, watch: 0, pass: 0, none: 1}}).el.querySelector('.unmarked')))
      .toBe('1 more has no mark: funds, and companies with too little history to judge.');
    TestBed.resetTestingModule();
    expect(shown({marks: {dipBuy: 1, watch: 0, pass: 0, none: 0}}).el.querySelector('.unmarked')).toBeNull();
  });

  // Figures with names under a name of their own, as the tested figures above (a review, 2026-11-28: the market's
  // sentence was the largest text in the box's head).
  it('says where the market stands, and what a fearful market has meant for stocks that dropped, in one line', () => {
    const {el} = shown({
      indexLine: '8.1% below its high',
      fear: {vix: 26.4, high: true, label: 'Market fear high (VIX 26.4)', text: 'What the VIX is.'},
    });
    expect(text(el.querySelector('.market-line .tested-title'))).toBe('The market now');
    const facts = Array.from(el.querySelectorAll('.market-line dl.market-facts > div')).map(namedFigure);
    expect(facts[0]).toBe('S&P 500 8.1% below its high');
    expect(facts[1]).toMatch(/^Market fear high \(VIX 26\.4\): in the past a better time to buy stocks that dropped .+, but fear can get worse first\.$/);
    // One sign for a figure that explains itself at the pointer, on its name (a review, 2026-11-28: the tested figures
    // and "S&P 500" had a box and no sign, "Market fear" a dotted line under its value).
    const rows = Array.from(el.querySelectorAll<HTMLElement>('.market-line dl.market-facts > div'));
    expect(rows.every(row => row.classList.contains('has-tip'))).toBeTrue();
    expect(rows.every(row => getComputedStyle(row.querySelector('dt')!).textDecorationStyle === 'dotted')).toBeTrue();
    expect(getComputedStyle(rows[1].querySelector('dd')!).borderBottomStyle).withContext('not under the value').toBe('none');
    const tested = Array.from(el.querySelectorAll<HTMLElement>('.tested-figures dl.facts > div'));
    expect(tested.length).toBeGreaterThan(0);
    expect(tested.every(row => row.classList.contains('has-tip') && getComputedStyle(row.querySelector('dt')!).textDecorationStyle === 'dotted')).toBeTrue();
    // And a stop for the Tab key each, where the box shows as it does at the pointer (a review, 2026-11-28: the keyboard
    // reached "Market fear" alone).
    expect([...rows, ...tested].every(row => row.getAttribute('tabindex') === '0')).toBeTrue();
  });

  it('only names the level of fear while the market is calm: there is nothing to act on', () => {
    const {el} = shown({fear: {vix: 14.2, high: false, label: 'Market calm (VIX 14.2)', text: 'What the VIX is.'}});
    expect(Array.from(el.querySelectorAll('.market-line dl.market-facts > div')).map(namedFigure)).toEqual(['Market fear calm (VIX 14.2)']);
  });

  describe('what the mark was worth in the tests', () => {
    // The owner chose the newest test for the strip (one strip on both views); all the lists together are behind
    // "How to read this", after a line that says which is which.
    // Five since the owner had "the typical one" taken out (2026-11-29: "worst and best case should be sufficient").
    it('is a line of five figures, the average beside the market, drawn as the page draws figures', () => {
      const {el} = shown();
      const strip = el.querySelector('.tested-figures')!;
      expect(text(strip.querySelector('h3'))).toMatch(/^In tests on \d+ new stocks, over 6 months$/);
      expect(strip.querySelector('dl')!.className).withContext('the look of the strip in the plan\'s box').toBe('facts');
      const figures = Array.from(strip.querySelectorAll('dl > div')).map(it => [text(it.querySelector('dt')), text(it.querySelector('dd'))]);
      expect(figures.map(it => it[0])).toEqual(['DIP, on average', 'The market', 'Against the market', 'Beat the market',
        '1 in 10 DIPs lost']);
      expect(figures[2][1]).toMatch(/^[+−]?\d+\.\d points$/);
      expect(figures[3][1]).toMatch(/^\d+ in 10 DIPs$/);
      expect(figures.slice(0, 2).every(it => /^[+−]\d+\.\d%$/.test(it[1]))).withContext(JSON.stringify(figures)).toBeTrue();
    });

    // Found by a review: the gains stood in sight and what limits them was a click away.
    it('keeps the risk and the reach of the tests in sight with the gains, not behind the control', () => {
      const {el} = shown();
      const strip = el.querySelector('.tested-figures')!;
      expect(text(strip.querySelector('dl .risk dt'))).toBe('1 in 10 DIPs lost');
      expect(text(strip.querySelector('dl .risk dd'))).toMatch(/^\d+% or more$/);
      expect(text(strip.querySelector('.tested-limits'))).toMatch(/^Tests cover \d{4}–\d{4} only and leave out companies that failed\.$/);
      expect(strip.closest('app-about')).toBeNull();
    });

    it('is left out, with how to read it, on a day nothing is marked', () => {
      const {el} = shown({marks: {dipBuy: 0, watch: 3, pass: 4, none: 0}});
      expect(el.querySelector('.tested-figures')).toBeNull();
      expect(el.querySelector('app-about')).toBeNull();
    });
  });

  describe('"How to read this"', () => {
    it('is the one place of the box\'s sentences: closed until asked for, whole, with no second "more" inside', () => {
      const {el} = shown();
      const abouts = el.querySelectorAll('app-about');
      expect(abouts.length).toBe(1);
      expect(text(abouts[0].querySelector('button'))).toBe('How to read this');
      expect((abouts[0].querySelector('.about-body') as HTMLElement).hidden).withContext('closed until it is asked for').toBeTrue();
      expect(abouts[0].querySelector('app-more')).toBeNull();
    });

    it('says what the marks mean first, NO MARK too, for a reader without a pointer', () => {
      const {el} = shown();
      const meanings = Array.from(el.querySelectorAll('app-about .about-body > dl.meanings > div')).map(it => [text(it.querySelector('dt')), text(it.querySelector('dd'))]);
      expect(meanings).toEqual([
        ['DIP', 'The price dropped 15% or more from its highest of the past year while its sales or profit keep growing.'],
        ['WATCH', 'Growing, but no such drop yet.'],
        ['PASS', 'Not growing enough.'],
        ['NO MARK', 'A fund, or too little history to judge.'],
      ]);
      expect(el.querySelector('app-about .about-body')!.firstElementChild!.className).withContext('before the other notes').toBe('meanings');
    });

    // Review 24 (2026-11-28): the pooled figures led their paragraph beside the strip's newest test. They come under a
    // label that says they are the other tests and what differs.
    it('then gives the account of all the tested lists under a label that says they are the other tests', () => {
      const {el} = shown();
      const behind = Array.from(el.querySelectorAll('app-about .about-body > p')).map(text);
      const lead = behind.findIndex(it => it.startsWith('Other tests: all the lists together'));
      expect(lead).toBeGreaterThanOrEqual(0);
      expect(behind[lead + 1]).withContext('right after its label').toMatch(/^On \d+ stocks bought from /);
    });

    // The owner, 2026-12-28: "The same test paragraphs repeat in every DIP BUY row. Show them once." This is the once.
    it('says what else the tests found and what they say about after you buy, each under its heading', () => {
      const {el} = shown();
      const parts = Array.from(el.querySelectorAll('app-about .about-body .rule-part')).map(it =>
        [text(it.querySelector('h3')), Array.from(it.querySelectorAll('li')).map(text)]);
      expect(parts).toEqual([
        ['What else the tests say', [...DIP_BUY_TEST_NOTES]],
        ['After you buy', [...AFTER_BUYING_NOTES]],
      ]);
    });

    // Found by a review: the sentence was behind "Groups" and a second "more", and gone on a day the stocks fell
    // into no group or the table was put away.
    describe('how far the marked stocks are one bet', () => {
      const ONE_BET = '11 of these 18 stocks are in Technology. Their prices move closely together: owning all 18 is nearer to one big bet than to 18 separate ones.';
      const behind = (el: HTMLElement) => el.querySelector<HTMLElement>('app-about .about-body')!;

      it('is said whole, right after the account of the tests', () => {
        const {el} = shown({oneBet: ONE_BET});
        expect(text(behind(el).querySelector('.one-bet'))).toBe(ONE_BET);
        expect(behind(el).querySelector('app-more')).withContext('no second "more" inside').toBeNull();
        const notes = Array.from(behind(el).querySelectorAll(':scope > p'));
        expect(notes.findIndex(p => p.classList.contains('one-bet')))
          .toBe(notes.findIndex(p => p.classList.contains('tested')) + 1);
      });

      it('is said on a day the stocks fall into no group, and with the table put away', () => {
        const {el} = shown({oneBet: 'All 3 of these stocks are in Technology.', tied: {groups: [], alone: ['ACME', 'BOLT', 'CHIP'], unknown: []}, folded: true});
        expect(text(behind(el).querySelector('.one-bet'))).toBe('All 3 of these stocks are in Technology.');
      });

      it('is left out when there is nothing to say', () => {
        expect(shown({oneBet: ''}).el.querySelector('.one-bet')).toBeNull();
      });
    });

    it('says that an order of the rows is the reader\'s own, once there are two stocks to order', () => {
      expect(text(shown().el.querySelector('app-about .order-note'))).toContain('the page ranks nothing');
      TestBed.resetTestingModule();
      expect(shown({marks: {dipBuy: 1, watch: 0, pass: 0, none: 0}}).el.querySelector('.order-note')).toBeNull();
    });
  });

  // The table is long on a day with twenty marks; the lists begin under it. The reader can put it away and keep
  // the three lines.
  describe('"Hide the table"', () => {
    it('says which way the button goes, and asks the page, which keeps the choice', () => {
      const {fixture, host, el} = onThePage();
      const button = () => el.querySelector<HTMLButtonElement>('.head button.fold')!;
      expect(text(button())).toBe('Hide the table');
      expect(button().getAttribute('aria-expanded')).toBe('true');
      button().click();
      fixture.detectChanges();
      expect(host.folded).toBeTrue();
      expect(text(button())).toBe('Show the table');
      expect(button().getAttribute('aria-expanded')).toBe('false');
    });

    it('puts the table out of sight and keeps it in the page, so that nothing is built again on "Show the table"', () => {
      const {el} = onThePage({folded: true});
      expect(el.querySelector<HTMLElement>('.stocks')!.hidden).toBeTrue();
      expect(el.querySelector('.stocks table.handed-in')).not.toBeNull();
      expect(el.querySelector('mat-card')!.classList.contains('folded')).toBeTrue();
    });

    it('keeps the marks\' counts, the market and the tested figures with their risk: the strip that is left', () => {
      const {el} = shown({folded: true, indexLine: 'at its high'});
      expect(el.querySelector('.head .legend')).not.toBeNull();
      expect(namedFigure(el.querySelector('.market-line dl.market-facts > div')!)).toBe('S&P 500 at its high');
      expect(text(el.querySelector('.tested-figures dl .risk dt'))).toBe('1 in 10 DIPs lost');
      expect(el.querySelector('app-about')).withContext('and how to read them').not.toBeNull();
    });

    it('puts away what is about the table with it: the button that asks the AI and the groups', () => {
      const {el} = onThePage({folded: true});
      expect(el.querySelector<HTMLElement>('.head .ask')!.hidden).toBeTrue();
      expect(el.querySelector('.groups-toggle')).toBeNull();
    });

    it('is not offered on a day nothing is marked: there is no table to hide', () => {
      expect(shown({marks: {dipBuy: 0, watch: 3, pass: 4, none: 0}}).el.querySelector('button.fold')).toBeNull();
    });
  });

  it('says in a sentence that nothing is marked, in place of the table', () => {
    const {el} = onThePage({marks: {dipBuy: 0, watch: 3, pass: 4, none: 0}});
    expect(text(el.querySelector('.empty'))).toBe(
      'Nothing is marked DIP right now: no growing company in your lists has dropped 15% or more from its highest price of the past year.');
    expect(el.querySelector<HTMLElement>('.stocks')!.hidden).toBeTrue();
  });

  it('shows that prices are still arriving until the first are in: no counts and no sentence yet', () => {
    const {el} = shown({loaded: false});
    expect(el.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(el.querySelector('.legend')).toBeNull();
    expect(el.querySelector('.tested-figures')).toBeNull();
    expect(el.querySelector('.empty')).withContext('not known yet').toBeNull();
    expect(el.querySelector<HTMLElement>('.stocks')!.hidden).toBeTrue();
  });

  it('offers the keyboard a way past the box, to the lists, before the table', () => {
    const {fixture, card, el} = shown();
    const asked = jasmine.createSpy('skipToLists');
    card.skipToLists.subscribe(asked);
    const link = el.querySelector('a.skip-over') as HTMLAnchorElement;
    expect(text(link)).toBe('Skip to your lists');
    expect(link.compareDocumentPosition(el.querySelector('.stocks')!) & Node.DOCUMENT_POSITION_FOLLOWING).withContext('before the table').toBeTruthy();
    link.click();
    fixture.detectChanges();
    expect(asked).toHaveBeenCalledTimes(1);
  });

  // The record was a sentence of 22 words around two figures (a review of the page's words, 2026-11-28): the figures
  // stand with their name, and the sentence is at the pointer and the keyboard.
  it('gives the live record under the table as a figure with its name, with a way to save the daily log as a file', () => {
    const sentence = 'Since Nov 21, 2026 this page has flagged 19 DIPs. Too early to tell how they did: the first can be checked from Dec 19.';
    const {fixture, card, el} = shown({track: {label: 'Flagged since Nov 21, 2026', value: '19 DIPs · first check Dec 19', tip: sentence},
      recorderText: 'Also recorded automatically.'});
    let saved = 0;
    card.exportLog.subscribe(() => saved++);
    expect(text(el.querySelector('.log dt'))).toBe('Flagged since Nov 21, 2026');
    expect(text(el.querySelector('.log dd'))).toBe('19 DIPs · first check Dec 19');
    expect(text(el.querySelector('.log'))).toContain('Also recorded automatically.');
    expect(text(el.querySelector('.log'))).withContext('the sentence is at the pointer').not.toContain('Too early');
    const figure = fixture.debugElement.query(By.css('.log dl.facts > div'));
    expect(figure.injector.get(MatTooltip).message).toBe(sentence);
    expect(figure.nativeElement.getAttribute('tabindex')).withContext('reached by the keyboard').toBe('0');
    expect(el.querySelector('.stocks')!.compareDocumentPosition(el.querySelector('.log')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    (el.querySelector('.log button') as HTMLButtonElement).click();
    expect(saved).toBe(1);
  });

  it('points out, as a status, a background job that needs a look', () => {
    const {el} = shown({evidenceText: 'The tested numbers were not updated on Nov 22.'});
    expect(text(el.querySelector('.attention[role="status"]'))).toBe('The tested numbers were not updated on Nov 22.');
  });

  // The words the box shows outside its table and its controls: a title, counts, figures with their names and at
  // most two sentences (the market's). The owner: "too much text and not much signal", and of this box: "more
  // polished in terms of prose".
  it('shows no paragraph about the stocks: what it says in sentences is behind its controls', () => {
    const {el} = shown({
      oneBet: '11 of these 18 stocks are in Technology. Over the past year their prices moved closely together.',
      tied: {groups: [{letter: 'A', index: 0, symbols: ['ACME', 'BOLT'], level: 0.71, sector: 'all Technology'}], alone: [], unknown: []},
    });
    const inSight = Array.from(el.querySelectorAll('p')).filter(p => !p.closest('.about-body') && !p.closest('[hidden]')).map(p => p.className);
    expect(inSight).toEqual(['tested-limits']);
  });
});

// Found by a review of the page: on a day no price arrived the bar, the plan and every list said so, and this box
// kept its grey loading bars for good.
describe('DipCandidatesComponent: a day no price arrives', () => {
  it('says so in place of the loading bars, and offers to try again', () => {
    const {fixture, el} = shown({loaded: false, instead: 'Today\'s prices could not be loaded: the data source did not answer.'});
    expect(el.querySelector('.loading')).toBeNull();
    expect(el.querySelector('.failed p')!.textContent).toBe('Today\'s prices could not be loaded: the data source did not answer.');
    let asked = 0;
    fixture.componentInstance.retry.subscribe(() => asked++);
    el.querySelector<HTMLButtonElement>('.failed button')!.click();
    expect(asked).toBe(1);
  });

  it('shows the loading bars while the prices are still on their way', () => {
    const {el} = shown({loaded: false, instead: ''});
    expect(el.querySelector('.failed')).toBeNull();
    expect(el.querySelector('.loading')!.getAttribute('aria-busy')).toBe('true');
  });
});

// The owner, of the sentence that the candidates are nearer to one big bet: "I can't leverage it since I don't know
// what stocks move together - maybe we can add something to show the tied group". The letters are a column of the
// table now, as in every list; who is in which group is behind "Groups", and the sentence about one bet behind
// "How to read this".
describe('DipCandidatesComponent: which of the candidates move together', () => {
  const TIED = {
    groups: [
      {letter: 'A', index: 0, symbols: ['ACME', 'BOLT'], level: 0.71, sector: 'all Technology'},
      {letter: 'B', index: 1, symbols: ['YARN', 'ZED'], level: 0.6, sector: ''},
    ],
    alone: ['SOLO'], unknown: [],
  };
  const withGroups = (inputs: object = {}) =>
    shown({marks: {dipBuy: 5, watch: 0, pass: 0, none: 0}, oneBet: 'Their prices move closely together.', tied: TIED, ...inputs});
  const control = (el: HTMLElement) => el.querySelector<HTMLButtonElement>('button.groups-toggle')!;
  const legend = (el: HTMLElement) => el.querySelector<HTMLElement>('.tied')!;

  beforeEach(() => localStorage.clear());

  it('keeps the groups behind a control of their own, closed until it is asked for', () => {
    const {el} = withGroups();
    expect(text(control(el))).toBe('Groups');
    expect(control(el).getAttribute('aria-expanded')).toBe('false');
    expect(control(el).getAttribute('aria-controls')).toBe(legend(el).id);
    expect(legend(el).hidden).toBeTrue();
  });

  it('lists the groups on a click: the letter, its stocks, how many and their sector', () => {
    const {fixture, el} = withGroups();
    control(el).click();
    fixture.detectChanges();
    expect(control(el).getAttribute('aria-expanded')).toBe('true');
    expect(legend(el).hidden).toBeFalse();
    expect(legend(el).querySelector('.one-bet')).withContext('said once, behind "How to read this"').toBeNull();
    expect(text(legend(el).querySelector('h3'))).toBe('Which of them move together');
    const lines = Array.from(legend(el).querySelectorAll('li')).map(li =>
      [text(li.querySelector('.tied-tag')), text(li.querySelector('.members')), text(li.querySelector('.brief'))]);
    expect(lines).toEqual([
      ['A', 'ACME, BOLT', '2 stocks, all Technology'],
      ['B', 'YARN, ZED', '2 stocks'],
      ['—', 'SOLO', 'moved with none of the others'],
    ]);
    expect(legend(el).querySelector('li .tied-tag i')!.className).withContext('the same colour for the same letter').toBe('g0');
  });

  it('remembers in this browser that the groups were opened, like every explanation of the page', () => {
    const {fixture, el} = withGroups();
    control(el).click();
    fixture.detectChanges();
    expect(JSON.parse(localStorage.getItem(MORE_STORAGE_KEY) ?? '[]')).toContain('dip.groups');
    control(el).click();
    fixture.detectChanges();
    expect(legend(el).hidden).toBeTrue();
    expect(JSON.parse(localStorage.getItem(MORE_STORAGE_KEY) ?? '[]')).not.toContain('dip.groups');
  });

  it('says what the letters are and are not behind "How to read this"', () => {
    expect(text(withGroups().el.querySelector('app-about .tied-note'))).toContain('not tested');
  });

  it('says nothing of groups when there are none', () => {
    const {el} = withGroups({tied: {groups: [], alone: [], unknown: []}});
    expect(control(el)).toBeNull();
    expect(legend(el)).toBeNull();
    expect(el.querySelector('.tied-note')).toBeNull();
  });
});

// A review (2026-11-28): when one list's prices failed, its DIPs left the table without a word.
describe('DipCandidatesComponent: a list whose prices did not load', () => {
  it('names it under the title, says its stocks are not in the table, and offers to try again', () => {
    const {fixture, card, el} = shown({missing: ['ACME LIST']});
    const line = el.querySelector('.missing')!;
    expect(line.textContent!.replace(/\s+/g, ' ').trim())
      .toBe('The prices of the list “ACME LIST” did not load, so its stocks are not in this table. Try again');
    expect(line.getAttribute('role')).toBe('status');
    spyOn(card.retry, 'emit');
    line.querySelector('button')!.click();
    expect(card.retry.emit).toHaveBeenCalled();
    card.missing = ['ONE', 'TWO', 'THREE'];
    fixture.detectChanges();
    expect(el.querySelector('.missing')!.textContent).toContain('The prices of the lists “ONE”, “TWO” and “THREE” did not load, so their stocks');
  });

  it('says nothing when every list has its prices', () => {
    expect(shown().el.querySelector('.missing')).toBeNull();
  });

  // A review (2026-11-28): the lists said what they were ordered by, the table at the top only showed numbers on its headings.
  it('says what the table is ordered by once the reader ordered it, with the way back to A to Z', () => {
    const {fixture, card, el} = shown();
    expect(el.querySelector('.order-says')).toBeNull();
    let back = 0;
    card.orderBack.subscribe(() => back++);
    card.orderSays = 'Ordered by "Swings"';
    fixture.detectChanges();
    expect(text(el.querySelector('.head .order-says'))).toBe('Ordered by "Swings" · back to A to Z');
    el.querySelector<HTMLButtonElement>('.order-says button')!.click();
    expect(back).toBe(1);
  });
});

// A review (2026-11-28): how far the marked stocks are one bet was said behind "How to read this" only.
describe('DipCandidatesComponent: how far the marked stocks are one bet, in the market line', () => {
  it('shows the figures with their names, the sentence on hover', () => {
    const {fixture, el} = shown({oneBet: 'All 3 of these stocks are in Technology.',
      together: [{label: 'Moved together', value: 'closely'}, {label: 'In Technology', value: '3 of 3'}]});
    const facts = el.querySelector('.market-line dl.together')!;
    expect(Array.from(facts.querySelectorAll(':scope > div')).map(it => [it.querySelector('dt')!.textContent!.trim(), it.querySelector('dd')!.textContent!.trim()]))
      .toEqual([['Moved together', 'closely'], ['In Technology', '3 of 3']]);
    expect(fixture.debugElement.query(By.css('.market-line dl.together')).injector.get(MatTooltip).message).toBe('All 3 of these stocks are in Technology.');
    // Under a name of its own, not under "The market now" (a review, 2026-11-28).
    expect(text(el.querySelector('.market-line .alike h3'))).toBe('How alike the 18 are');
    expect(el.querySelector('.market-line .alike dl.together')).toBe(facts);
  });

  it('gives the largest group of three or more with the figures', () => {
    const tied = {groups: [{letter: 'A', index: 0, symbols: ['ACME', 'BOLT', 'CORE'], level: 0.7, sector: ''},
      {letter: 'B', index: 1, symbols: ['YARN', 'ZED'], level: 0.6, sector: ''}], alone: ['SOLO'], unknown: []};
    const {el} = shown({oneBet: 'Their prices move closely together.', tied,
      together: [{label: 'Moved together', value: 'closely'}]});
    expect(text(el.querySelector('.market-line .alike h3'))).toBe('How alike the 6 are');
    expect(Array.from(el.querySelectorAll('.market-line dl.together > div')).map(namedFigure)).toEqual(['Moved together closely', 'Largest group A, 3 of 6']);
  });

  it('shows nothing there when it is no risk', () => {
    expect(shown().el.querySelector('dl.together')).toBeNull();
  });
});

// A review (2026-11-28): while the lists came in, the counts grew with nothing to say so.
describe('DipCandidatesComponent: while the first prices come in', () => {
  it('says how many lists have answered, as a status', () => {
    const line = shown({stillLoading: 'Still loading: 2 of 6 lists so far.'}).el.querySelector('.still-loading')!;
    expect(line.textContent!.trim()).toBe('Still loading: 2 of 6 lists so far.');
    expect(line.getAttribute('role')).toBe('status');
  });

  it('says nothing once every list has answered', () => {
    expect(shown().el.querySelector('.still-loading')).toBeNull();
  });
});

// A review (2026-11-28): the figures that say "no better than the market" were black beside green marks.
describe('DipCandidatesComponent: the comparisons with the market in the colour of their sign', () => {
  it('marks them, and leaves the gains without a colour', () => {
    const {el} = shown();
    const figures = Array.from(el.querySelectorAll('.tested-figures dl.facts > div'));
    const at = (label: string) => figures.find(it => it.querySelector('dt')!.textContent!.trim() === label)!;
    expect(at('Against the market').classList).toContain('loss');
    expect(at('Beat the market').classList).toContain('loss');
    expect(at('DIP, on average').classList.contains('gain') || at('DIP, on average').classList.contains('loss')).toBeFalse();
  });
});

// A review (2026-11-28): the strip's figures explained themselves only to a mouse, and the AI's "Wait" on most rows
// marked DIP was said nowhere as a figure.
describe('DipCandidatesComponent: the figures and the AI in words', () => {
  it('says what each figure of the strip is in "How to read this", after the marks', () => {
    const {el} = shown();
    const rows = Array.from(el.querySelectorAll('app-about .about-body > dl.figure-meanings > div'));
    expect(rows.map(it => text(it.querySelector('dt')))).toEqual(
      ['DIP, on average', 'The market', 'Against the market', 'Beat the market', '1 in 10 DIPs lost']);
    expect(text(rows[2].querySelector('dd'))).toContain('percentage points');
    expect(el.querySelector('app-about .about-body')!.firstElementChild!.className).withContext('the marks still first').toBe('meanings');
  });

  it('counts what the AI said beside its button, in plain words and with no Tab stop', () => {
    const {el} = shown({aiTally: [{word: 'Buy some', count: 6}, {word: 'Wait', count: 12}]});
    const tally = el.querySelector<HTMLElement>('.controls .ai-tally')!;
    expect(text(tally)).toBe('AI · not tested: Buy some 6 Wait 12');
    expect(tally.querySelector('[tabindex], button, .verdict-pill')).toBeNull();
  });

  it('says nothing of the AI when it said nothing', () => {
    const {el} = shown();
    expect(el.querySelector('.ai-tally')).toBeNull();
  });
});

describe('aiTallyOf', () => {
  it('counts the three words in their order, then the stocks without a view', () => {
    expect(aiTallyOf(['WAIT', 'BUY SOME', 'WAIT', undefined]))
      .toEqual([{word: 'Buy some', count: 1}, {word: 'Wait', count: 2}, {word: 'No view', count: 1}]);
    expect(aiTallyOf(['AVOID'])).toEqual([{word: 'Avoid', count: 1}]);
    expect(aiTallyOf([undefined, undefined])).withContext('nothing said').toEqual([]);
  });
});

describe('DipCandidatesComponent: the order of its lines', () => {
  // A review (2026-11-28): with the market's line first, the strip that says how far to trust the mark had no place
  // of its own among some twenty items above the table.
  it('says what the tests found right under the counts, and the market after it, as context', () => {
    const {el} = shown({indexLine: '3.0% below its high'});
    const tested = el.querySelector('.tested-line')!, market = el.querySelector('.market-line')!;
    expect(tested.compareDocumentPosition(market) & Node.DOCUMENT_POSITION_FOLLOWING).withContext('the market after the tests').toBeTruthy();
  });
});
