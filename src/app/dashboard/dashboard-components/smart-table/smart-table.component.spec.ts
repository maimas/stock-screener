import {Component, OnInit, TemplateRef, ViewChild} from "@angular/core";
import {fakeAsync, flush, TestBed, tick} from "@angular/core/testing";
import {NoopAnimationsModule} from "@angular/platform-browser/animations";
import {OverlayContainer} from "@angular/cdk/overlay";
import {By} from "@angular/platform-browser";
import {MatTooltip} from "@angular/material/tooltip";
import {MatTableDataSource} from "@angular/material/table";
import {SmartTableComponent, TableDef} from "./smart-table.component";
import {SymbolCellComponent} from "../../../watchlist/cells/symbol/symbol-cell.component";

type Row = { name: string, drop: number };

/** A page with one table of two columns; the second explains itself. */
@Component({
  standalone: true,
  imports: [SmartTableComponent],
  template: `
    <ng-template #cell let-templateData="templateData">{{ templateData }}</ng-template>
    <app-smart-table [tableDefinition]="columns" [dataSource]="data"></app-smart-table>`,
})
class PageWithATable implements OnInit {
  @ViewChild('cell', {static: true}) cell!: TemplateRef<unknown>;
  data = new MatTableDataSource<Row>([{name: 'AMD', drop: 37}]);
  columns: TableDef[] = [];

  ngOnInit(): void {
    this.columns = [
      {columnName: 'name', columnDisplayName: 'Symbol', template: this.cell, templateData: (row: Row) => row.name, sortValue: (row: Row) => row.name},
      {
        columnName: 'drop', columnDisplayName: 'Dropped', columnTooltip: 'How far the price is below its highest of the past year.',
        template: this.cell, templateData: (row: Row) => row.drop, sortValue: (row: Row) => row.drop,
      },
    ];
  }
}

describe('SmartTableComponent: what a column heading means', () => {
  // A review (2026-11-28): reached with the Tab key, each heading opened six to eight lines over the first rows.
  it('opens above the headings, not over the rows under them', () => {
    TestBed.configureTestingModule({imports: [PageWithATable, NoopAnimationsModule]});
    const fixture = TestBed.createComponent(PageWithATable);
    fixture.detectChanges();
    const heading = fixture.debugElement.queryAll(By.css('th')).find(th => (th.nativeElement as HTMLElement).textContent?.includes('Dropped'))!;
    expect(heading.injector.get(MatTooltip).position).toBe('above');
  });

  it('is shown when the heading is reached with the keyboard, not only under the mouse, and goes when the heading is left', fakeAsync(() => {
    TestBed.configureTestingModule({imports: [PageWithATable, NoopAnimationsModule]});
    const fixture = TestBed.createComponent(PageWithATable);
    fixture.detectChanges();
    const explained = () => TestBed.inject(OverlayContainer).getContainerElement().textContent ?? '';
    const heading = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('th')).find(th => th.textContent?.includes('Dropped'))!;
    // What the Tab key lands on in a sortable heading.
    const button = heading.querySelector('.mat-sort-header-container') as HTMLElement;
    expect(button.getAttribute('tabindex')).withContext('the heading can be reached with the keyboard').toBe('0');

    button.dispatchEvent(new FocusEvent('focusin', {bubbles: true}));
    fixture.detectChanges();
    tick(200);
    fixture.detectChanges();
    // A review (2026-11-28): Tab across the headings opened a long box at each one, over the figures above.
    const tip = fixture.debugElement.queryAll(By.css('th')).find(th => (th.nativeElement as HTMLElement).textContent?.includes('Dropped'))!.injector.get(MatTooltip);
    expect(tip._isTooltipVisible()).withContext('not while the key only passes').toBeFalse();
    tick(400);
    fixture.detectChanges();
    expect(tip._isTooltipVisible()).withContext('the key rests on it').toBeTrue();
    expect(explained()).toContain('How far the price is below its highest of the past year.');

    button.dispatchEvent(new FocusEvent('focusout', {bubbles: true}));
    fixture.detectChanges();
    tick(2000);
    fixture.detectChanges();
    expect(explained()).not.toContain('How far the price');
    flush();
  }));

  it('is not shown for a heading the key passes over', fakeAsync(() => {
    TestBed.configureTestingModule({imports: [PageWithATable, NoopAnimationsModule]});
    const fixture = TestBed.createComponent(PageWithATable);
    fixture.detectChanges();
    const explained = () => TestBed.inject(OverlayContainer).getContainerElement().textContent ?? '';
    const heading = Array.from((fixture.nativeElement as HTMLElement).querySelectorAll('th')).find(th => th.textContent?.includes('Dropped'))!;
    const button = heading.querySelector('.mat-sort-header-container') as HTMLElement;
    const tip = fixture.debugElement.queryAll(By.css('th')).find(th => th.nativeElement === heading)!.injector.get(MatTooltip);
    let seen = false;
    button.dispatchEvent(new FocusEvent('focusin', {bubbles: true}));
    for (let i = 0; i < 3; i++) {
      tick(50);
      fixture.detectChanges();
      seen = seen || tip._isTooltipVisible();
    }
    button.dispatchEvent(new FocusEvent('focusout', {bubbles: true}));
    for (let i = 0; i < 20; i++) {
      tick(100);
      fixture.detectChanges();
      seen = seen || tip._isTooltipVisible();
    }
    expect(seen).withContext('never shown, not even after the key left').toBeFalse();
    expect(explained()).not.toContain('How far the price');
    flush();
  }));
});

/** A page with a list of stocks as the screener shows them: the stock's name first, and details that open under a row. */
@Component({
  standalone: true,
  imports: [SmartTableComponent, SymbolCellComponent],
  template: `
    <ng-template #name let-templateData="templateData">
      <app-symbol-cell [symbol]="templateData" id="x1" sector="A company"></app-symbol-cell>
    </ng-template>
    <ng-template #details let-row="row"><p class="details-of">Details of {{ row.name }}</p></ng-template>
    <app-smart-table [tableDefinition]="columns" [dataSource]="data" [detailTemplate]="details" [rowKey]="nameOf"></app-smart-table>`,
})
class PageWithStocks implements OnInit {
  @ViewChild('name', {static: true}) name!: TemplateRef<unknown>;
  data = new MatTableDataSource<Row>([{name: 'AMD', drop: 37}]);
  columns: TableDef[] = [];
  readonly nameOf = (row: Row) => row.name;

  ngOnInit(): void {
    this.columns = [{columnName: 'name', columnDisplayName: 'Symbol', template: this.name, templateData: (row: Row) => row.name}];
  }
}

describe('SmartTableComponent: opening a stock', () => {
  it("opens the details when the stock's name is clicked: the name is part of its row, not a way out of the page", () => {
    TestBed.configureTestingModule({imports: [PageWithStocks, NoopAnimationsModule]});
    const fixture = TestBed.createComponent(PageWithStocks);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    const name = Array.from(el.querySelectorAll('app-symbol-cell *')).find(it => it.children.length === 0 && it.textContent?.trim() === 'AMD') as HTMLElement;
    // Whatever the name is made of, this test's own page stays where it is.
    name.addEventListener('click', event => event.preventDefault());
    expect(el.querySelector('.details-of')).toBeNull();
    name.click();
    fixture.detectChanges();
    expect(el.querySelector('.details-of')?.textContent).toBe('Details of AMD');
  });
});

/** A page with a table whose rows open, and which says what each row is. */
@Component({
  standalone: true,
  imports: [SmartTableComponent],
  template: `
    <ng-template #cell let-templateData="templateData">{{ templateData }}</ng-template>
    <ng-template #detail let-row="row">details of {{ row.name }}</ng-template>
    <app-smart-table [tableDefinition]="columns" [dataSource]="data" [detailTemplate]="detail"
                     [rowKey]="nameOf" [rowLabel]="nameOf" [rowTip]="companyOf"></app-smart-table>`,
})
class PageWithRowsThatOpen implements OnInit {
  @ViewChild('cell', {static: true}) cell!: TemplateRef<unknown>;
  data = new MatTableDataSource<Row>([{name: 'ACME', drop: 37}]);
  columns: TableDef[] = [];
  readonly nameOf = (row: Row) => row.name;
  readonly companyOf = (row: Row) => `${row.name} Tools Inc | Technology`;

  ngOnInit(): void {
    this.columns = [{columnName: 'name', columnDisplayName: 'Symbol', template: this.cell, templateData: (row: Row) => row.name}];
  }
}

// A row's one tab stop is the button that opens it. What the first cell says to a pointer (the company behind the
// symbol) could not be reached with the keyboard at all.
describe('SmartTableComponent: what a row is, for the keyboard', () => {
  // A review (2026-11-28): at the far end of the row the button's ring stood up to 2,500px from the symbol.
  it('has its button first, just before the symbol, in the row and in the headings', () => {
    TestBed.configureTestingModule({imports: [PageWithRowsThatOpen, NoopAnimationsModule]});
    const fixture = TestBed.createComponent(PageWithRowsThatOpen);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    const row = el.querySelector('tr.main-row')!;
    expect(row.children[0].querySelector('button.toggle')).withContext('the first cell holds the button').not.toBeNull();
    expect(row.children[1].classList).toContain('mat-column-name');
    expect(el.querySelector('thead tr')!.children[0].classList).toContain('toggle-cell');
    expect(row.children[0].getBoundingClientRect().right).toBeLessThanOrEqual(row.children[1].getBoundingClientRect().left + 0.5);
  });

  it('says it on the row\'s button, where the pointer rests or the Tab key lands', () => {
    TestBed.configureTestingModule({imports: [PageWithRowsThatOpen, NoopAnimationsModule]});
    const fixture = TestBed.createComponent(PageWithRowsThatOpen);
    fixture.detectChanges();
    const button = fixture.debugElement.query(By.css('button.toggle'));
    expect(button.injector.get(MatTooltip).message).toBe('ACME Tools Inc | Technology');
    expect(button.nativeElement.getAttribute('aria-label')).toBe('Show details for ACME');
  });

  // Seen on the page (2026-11-27): after a click on a row's button, the company's name stayed over the top of the
  // details that had just opened ("Read these details in sentences" under it) until the pointer moved away.
  it('takes the name away once the button is pressed: the details open under it', () => {
    TestBed.configureTestingModule({imports: [PageWithRowsThatOpen, NoopAnimationsModule]});
    const fixture = TestBed.createComponent(PageWithRowsThatOpen);
    fixture.detectChanges();
    const button = fixture.debugElement.query(By.css('button.toggle'));
    const tip = button.injector.get(MatTooltip);
    spyOn(tip, 'hide').and.callThrough();
    button.nativeElement.click();
    fixture.detectChanges();
    expect(tip.hide).toHaveBeenCalledWith(0);
    expect(fixture.nativeElement.querySelector('.detail')?.textContent).toContain('details of ACME');
  });
});

// A review (2026-11-27): a row's one Tab stop is its button at the far end of the row, and only the button had a ring,
// up to 1,800px from the symbol on a wide window, with nothing tying it to the row it belongs to.
describe('SmartTableComponent: the row the keyboard is on', () => {
  it('stands out across its whole width while its button has the keyboard, as under the pointer', () => {
    TestBed.configureTestingModule({imports: [PageWithRowsThatOpen, NoopAnimationsModule]});
    const fixture = TestBed.createComponent(PageWithRowsThatOpen);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    const cell = el.querySelector<HTMLElement>('tr.main-row td.mat-column-name')!;
    const plain = getComputedStyle(cell).backgroundColor;
    const button = el.querySelector<HTMLButtonElement>('button.toggle')!;
    button.focus();
    expect(document.activeElement).toBe(button);
    expect(getComputedStyle(cell).backgroundColor).withContext('the first cell, far from the button').not.toBe(plain);
    button.blur();
    expect(getComputedStyle(cell).backgroundColor).toBe(plain);
  });
});

// Found by a review of the page: "Reload prices" on the Watchlist closed a purchase that was being typed in a
// stock's details. Every reload hands the table new objects, and each row was taken away and built again.
describe('SmartTableComponent: a reload of its rows', () => {
  it('keeps a row, and the details open under it, when the same stock arrives as a new object', () => {
    TestBed.configureTestingModule({imports: [PageWithRowsThatOpen, NoopAnimationsModule]});
    const fixture = TestBed.createComponent(PageWithRowsThatOpen);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    (el.querySelector('button.toggle') as HTMLButtonElement).click();
    fixture.detectChanges();
    const row = el.querySelector('tr.main-row'), detail = el.querySelector('.detail');
    expect(detail?.textContent).toContain('details of ACME');
    fixture.componentInstance.data = new MatTableDataSource<Row>([{name: 'ACME', drop: 41}]);
    fixture.detectChanges();
    expect(el.querySelector('tr.main-row')).withContext('the same row').toBe(row);
    expect(el.querySelector('.detail')).withContext('the same details, still open').toBe(detail);
  });
});

/** A table of twelve wide columns in a box of 600px, the first pinned, with rows that open. */
@Component({
  standalone: true,
  imports: [SmartTableComponent],
  template: `
    <ng-template #cell let-templateData="templateData"><span style="display: inline-block; width: 160px">{{ templateData }}</span></ng-template>
    <ng-template #detail let-row="row">details of {{ row.name }}</ng-template>
    <div style="width: 600px"><app-smart-table [tableDefinition]="columns" [dataSource]="data" [detailTemplate]="detail" [rowKey]="nameOf"></app-smart-table></div>`,
})
class PageWithAWideTable implements OnInit {
  @ViewChild('cell', {static: true}) cell!: TemplateRef<unknown>;
  data = new MatTableDataSource<Row>([{name: 'ACME', drop: 37}]);
  columns: TableDef[] = [];
  readonly nameOf = (row: Row) => row.name;

  ngOnInit(): void {
    this.columns = Array.from({length: 12}, (_, i) => ({
      columnName: `c${i}`, columnDisplayName: `Column ${i}`, template: this.cell, templateData: (row: Row) => `${row.name} ${i}`, sticky: i === 0,
    }));
  }
}

// A review (2026-11-28) found that with "All columns" 14 of 28 columns were out of sight and the only sign of them
// was a heading cut at the edge. A line over the table's right corner says how many there are, and shows them.
describe('SmartTableComponent: columns out of sight on the right', () => {
  const settle = async (fixture: {detectChanges(): void}, ok: () => boolean) => {
    for (let i = 0; i < 60 && !ok(); i++) {
      await new Promise(done => setTimeout(done, 25));
      fixture.detectChanges();
    }
    fixture.detectChanges();
  };

  it('says how many, shows the next ones on a click, and at the far end goes back to the first', async () => {
    TestBed.configureTestingModule({imports: [PageWithAWideTable, NoopAnimationsModule]});
    const fixture = TestBed.createComponent(PageWithAWideTable);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    const box = el.querySelector<HTMLElement>('.table-scroll')!;
    const button = () => el.querySelector<HTMLButtonElement>('.sideways-bar .sideways');
    const said = () => (button()?.textContent ?? '').replace(/\s+/g, ' ').trim();
    await settle(fixture, () => !!button());

    // Of twelve columns of 160px and more in 600px, the first pinned, at most three can be seen: nine or more are not.
    const hidden = Number(/^(\d+) more columns →$/.exec(said())?.[1]);
    expect(hidden).withContext(said()).toBeGreaterThanOrEqual(9);
    expect(hidden).toBeLessThan(12);

    button()!.click();
    // The table glides there (unless the reader asked for less motion): wait until it has stopped.
    let last = -1, still = 0;
    await settle(fixture, () => {
      const now = box.scrollLeft;
      still = now > 0 && now === last ? still + 1 : 0;
      last = now;
      return still >= 3;
    });
    expect(box.scrollLeft).withContext('scrolled on').toBeGreaterThan(200);
    expect(Number(/^(\d+) more/.exec(said())?.[1])).withContext(said()).toBeLessThan(hidden);
    // A review (2026-11-28): the step stopped mid-column at some widths, and the pinned column hid a figure's first
    // digits. The first column right of the pinned one now starts where the pinned one ends.
    const cells = Array.from(box.querySelectorAll<HTMLElement>(':scope > table > thead > tr > th'));
    const pinnedRight = Math.max(...cells.filter(it => it.classList.contains('mat-mdc-table-sticky') && !it.classList.contains('toggle-cell'))
      .map(it => it.getBoundingClientRect().right));
    const first = cells.find(it => !it.classList.contains('mat-mdc-table-sticky') && it.getBoundingClientRect().right > pinnedRight + 1)!;
    expect(Math.abs(first.getBoundingClientRect().left - pinnedRight)).withContext('no column half under the pinned one').toBeLessThanOrEqual(1);

    box.scrollLeft = box.scrollWidth;
    await settle(fixture, () => said().startsWith('←'));
    expect(said()).toBe('← First columns');
    const same = button();
    same!.focus();
    same!.click();
    await settle(fixture, () => box.scrollLeft === 0 && /more columns/.test(said()));
    expect(box.scrollLeft).toBe(0);
    expect(button()).withContext('one button whose words change: the keyboard stays on it').toBe(same);
    expect(document.activeElement).toBe(same);
    fixture.nativeElement.remove();
  });

  // A review (2026-11-28): with "All columns", one sideways scroll took a stock's open details 748px out of the
  // window, cut mid-word.
  it('keeps open details in the box while the table scrolls sideways', () => {
    TestBed.configureTestingModule({imports: [PageWithAWideTable, NoopAnimationsModule]});
    const fixture = TestBed.createComponent(PageWithAWideTable);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    el.querySelector<HTMLButtonElement>('button.toggle')!.click();
    fixture.detectChanges();
    const box = el.querySelector<HTMLElement>('.table-scroll')!, detail = el.querySelector<HTMLElement>('.detail')!;
    const before = Math.round(detail.getBoundingClientRect().left);
    box.scrollLeft = 500;
    expect(box.scrollLeft).withContext('the table did scroll').toBeGreaterThan(0);
    expect(Math.round(detail.getBoundingClientRect().left)).withContext('the details stayed where they were').toBe(before);
    fixture.nativeElement.remove();
  });

  it('is not there while every column is in sight', async () => {
    TestBed.configureTestingModule({imports: [PageWithRowsThatOpen, NoopAnimationsModule]});
    const fixture = TestBed.createComponent(PageWithRowsThatOpen);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    await new Promise(done => setTimeout(done, 100));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.sideways-bar')).toBeNull();
    fixture.nativeElement.remove();
  });
});

/** A table of sixty rows that fits its box, longer than the window, with room to scroll past it. */
@Component({
  standalone: true,
  imports: [SmartTableComponent],
  template: `
    <ng-template #cell let-templateData="templateData"><span style="display: inline-block; width: 160px">{{ templateData }}</span></ng-template>
    <ng-template #detail let-row="row">details of {{ row.name }}</ng-template>
    <div [style.width.px]="width"><app-smart-table [tableDefinition]="columns" [dataSource]="data" [detailTemplate]="detail" [rowKey]="nameOf"></app-smart-table></div>
    <div style="height: 1500px"></div>`,
})
class PageWithALongTable implements OnInit {
  @ViewChild('cell', {static: true}) cell!: TemplateRef<unknown>;
  data = new MatTableDataSource<Row>(Array.from({length: 60}, (_, i) => ({name: `S${i}`, drop: i})));
  columns: TableDef[] = [];
  /** The width of the table's box: 700px holds both columns, 300px does not. */
  width = 700;
  readonly nameOf = (row: Row) => row.name;

  ngOnInit(): void {
    this.columns = [
      {columnName: 'name', columnDisplayName: 'Symbol', template: this.cell, templateData: (row: Row) => row.name, sticky: true},
      {columnName: 'drop', columnDisplayName: 'Dropped', template: this.cell, templateData: (row: Row) => row.drop},
    ];
  }
}

describe('SmartTableComponent: the headings and rows of a long table', () => {
  const settle = async (fixture: {detectChanges(): void}) => {
    await new Promise(done => setTimeout(done, 100));
    fixture.detectChanges();
  };

  // A review (2026-11-28): with a stock's details open the headings scrolled out of the window, and the rows below
  // them had no column names in sight.
  it('keeps the headings in sight under the bar across the top while the rows scroll up under them', async () => {
    TestBed.configureTestingModule({imports: [PageWithALongTable, NoopAnimationsModule]});
    const fixture = TestBed.createComponent(PageWithALongTable);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    await settle(fixture);
    const el: HTMLElement = fixture.nativeElement;
    const box = el.querySelector<HTMLElement>('.table-scroll')!;
    expect(getComputedStyle(box).overflowX).withContext('a box that scrolls would hold the headings').toBe('clip');
    const headings = Array.from(el.querySelectorAll<HTMLTableCellElement>('th'));
    const top = headings[0].getBoundingClientRect().top + window.scrollY;
    window.scrollTo(0, top + 600);
    try {
      expect(window.scrollY).withContext('the page did scroll').toBeGreaterThan(top + 500);
      expect(headings.map(it => Math.round(it.getBoundingClientRect().top))).withContext('the pinned heading too').toEqual(headings.map(() => 48));
      const under = document.elementFromPoint(headings[1].getBoundingClientRect().left + 5, 60);
      expect(under?.closest('th')).withContext('the heading is above the rows under it').toBe(headings[1]);
    } finally {
      window.scrollTo(0, 0);
      fixture.nativeElement.remove();
    }
  });

  it('scrolls sideways as before once a column is out of sight, the headings then with the table, and clips again once all fit', async () => {
    TestBed.configureTestingModule({imports: [PageWithALongTable, NoopAnimationsModule]});
    const fixture = TestBed.createComponent(PageWithALongTable);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    await settle(fixture);
    const el: HTMLElement = fixture.nativeElement;
    const box = el.querySelector<HTMLElement>('.table-scroll')!;
    expect(getComputedStyle(box).overflowX).toBe('clip');
    // The box gets narrower than its columns (a narrower window, or "All columns" chosen): measured on a clipped box.
    fixture.componentInstance.width = 300;
    fixture.detectChanges();
    for (let i = 0; i < 20 && !el.querySelector('.sideways-bar'); i++) {
      await settle(fixture);
    }
    expect(el.querySelector('.sideways-bar')).withContext('the columns out of sight are said').not.toBeNull();
    expect(getComputedStyle(box).overflowX).toBe('auto');
    expect(getComputedStyle(el.querySelector('th')!).top).toBe('auto');
    box.scrollLeft = 100;
    expect(box.scrollLeft).withContext('it scrolls').toBeGreaterThan(0);
    box.scrollLeft = 0;
    fixture.componentInstance.width = 700;
    fixture.detectChanges();
    for (let i = 0; i < 20 && el.querySelector('.sideways-bar'); i++) {
      await settle(fixture);
    }
    expect(getComputedStyle(box).overflowX).toBe('clip');
    fixture.nativeElement.remove();
  });

  // A review (2026-11-28) could not see the first stripes (1.03:1 on white) at 2560px.
  it('shades every other stock, and an open row more deeply than the stripes', async () => {
    TestBed.configureTestingModule({imports: [PageWithALongTable, NoopAnimationsModule]});
    const fixture = TestBed.createComponent(PageWithALongTable);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    const shade = (row: number) => getComputedStyle(el.querySelectorAll<HTMLElement>('tr.main-row td.mat-column-drop')[row]).backgroundColor;
    const luminance = (colour: string) => {
      const [r, g, b] = (colour.match(/\d+/g) ?? []).map(Number).map(v => v / 255).map(v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    expect([shade(0), shade(2)]).toEqual([shade(4), shade(4)]);
    expect(shade(1)).toBe(shade(3));
    expect(shade(1)).not.toBe(shade(0));
    // Against the white of the table under the rows without a shade of their own.
    expect(1.05 / (luminance(shade(1)) + 0.05)).withContext('a stripe that can be seen on white').toBeGreaterThanOrEqual(1.07);
    const opener = el.querySelectorAll<HTMLButtonElement>('button.toggle')[1];
    opener.click();
    opener.blur();
    fixture.detectChanges();
    expect(el.querySelectorAll('tr.main-row')[1].classList).withContext('open, and not the row the keyboard is on').toContain('expanded');
    expect(luminance(shade(1))).withContext('the open row').toBeLessThan(luminance(getComputedStyle(el.querySelectorAll<HTMLElement>('tr.main-row td.mat-column-drop')[3]).backgroundColor));
    fixture.nativeElement.remove();
  });
});

/** Two tables of one group, each in a box of 600px, whose columns are not of one width (140px and 190px). */
@Component({
  standalone: true,
  imports: [SmartTableComponent],
  template: `
    <ng-template #narrow let-templateData="templateData"><span style="display: inline-block; width: 140px">{{ templateData }}</span></ng-template>
    <ng-template #wide let-templateData="templateData"><span style="display: inline-block; width: 190px">{{ templateData }}</span></ng-template>
    <div style="width: 600px"><app-smart-table [tableDefinition]="one" [dataSource]="first" [sidewaysGroup]="group"></app-smart-table></div>
    <div style="width: 600px"><app-smart-table [tableDefinition]="two" [dataSource]="second" [sidewaysGroup]="group"></app-smart-table></div>`,
})
class PageWithTwoLists implements OnInit {
  @ViewChild('narrow', {static: true}) narrow!: TemplateRef<unknown>;
  @ViewChild('wide', {static: true}) wide!: TemplateRef<unknown>;
  first = new MatTableDataSource<Row>([{name: 'ACME', drop: 37}]);
  second = new MatTableDataSource<Row>([{name: 'BOLT', drop: 12}]);
  one: TableDef[] = [];
  two: TableDef[] = [];
  readonly group = 'lists';

  ngOnInit(): void {
    const columns = (template: TemplateRef<unknown>) => Array.from({length: 12}, (_, i) => ({
      columnName: `c${i}`, columnDisplayName: `Column ${i}`, template, templateData: (row: Row) => `${row.name} ${i}`, sticky: i === 0,
    }));
    this.one = columns(this.narrow);
    this.two = columns(this.wide);
  }
}

// A review (2026-11-28): with "All columns" each list stepped sideways on its own, so a column was compared across
// six lists with six clicks, while their order is one for all.
describe('SmartTableComponent: tables that step sideways together', () => {
  const settle = async (fixture: {detectChanges(): void}, ok: () => boolean) => {
    for (let i = 0; i < 60 && !ok(); i++) {
      await new Promise(done => setTimeout(done, 25));
      fixture.detectChanges();
    }
    fixture.detectChanges();
  };

  it('brings the same column into sight in each, though their columns are not of one width, and goes back in each', async () => {
    TestBed.configureTestingModule({imports: [PageWithTwoLists, NoopAnimationsModule]});
    const fixture = TestBed.createComponent(PageWithTwoLists);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    const boxes = Array.from(el.querySelectorAll<HTMLElement>('.table-scroll'));
    const button = (i: number) => el.querySelectorAll<HTMLButtonElement>('.sideways-bar .sideways')[i];
    await settle(fixture, () => !!button(0) && !!button(1));
    const firstInSight = (box: HTMLElement) => {
      const cells = Array.from(box.querySelectorAll<HTMLElement>(':scope > table > thead > tr > th'));
      const edge = Math.max(...cells.filter(it => it.classList.contains('mat-mdc-table-sticky')).map(it => it.getBoundingClientRect().right));
      const first = cells.find(it => !it.classList.contains('mat-mdc-table-sticky') && it.getBoundingClientRect().right > edge + 1)!;
      return {column: first.getAttribute('data-column'), gap: Math.abs(first.getBoundingClientRect().left - edge)};
    };
    let last = '', still = 0;
    const stopped = () => {
      const now = boxes.map(box => box.scrollLeft).join();
      still = now === last && boxes.every(box => box.scrollLeft > 0) ? still + 1 : 0;
      last = now;
      return still >= 3;
    };

    button(0).click();
    await settle(fixture, stopped);
    const [one, two] = boxes.map(firstInSight);
    expect(one.column).withContext('stepped on').not.toBe('c1');
    expect(two.column).withContext('the same column in the other table').toBe(one.column);
    expect(two.gap).withContext('whole, beside the pinned column').toBeLessThanOrEqual(1);
    expect(boxes[0].scrollLeft).withContext('not the same distance: the columns differ').not.toBe(boxes[1].scrollLeft);

    boxes[0].scrollLeft = boxes[0].scrollWidth;
    await settle(fixture, () => /First columns/.test(button(0).textContent ?? ''));
    button(0).click();
    await settle(fixture, () => boxes.every(box => box.scrollLeft === 0));
    expect(boxes.map(box => box.scrollLeft)).withContext('back to the first columns in each').toEqual([0, 0]);
    fixture.nativeElement.remove();
  });
});

/**
 * Twelve columns of 140px in a box of 700px: the first and the third pinned, the second between them not, and
 * narrower (60px), as "Group" is: of one width with the rest, a step that fell short by it would still end on an edge.
 */
@Component({
  standalone: true,
  imports: [SmartTableComponent],
  template: `
    <ng-template #cell let-templateData="templateData"><span style="display: inline-block; width: 140px">{{ templateData }}</span></ng-template>
    <ng-template #narrow let-templateData="templateData"><span style="display: inline-block; width: 60px">{{ templateData }}</span></ng-template>
    <div style="width: 700px"><app-smart-table [tableDefinition]="columns" [dataSource]="data"></app-smart-table></div>`,
})
class PageWithAColumnBetweenPinnedOnes implements OnInit {
  @ViewChild('cell', {static: true}) cell!: TemplateRef<unknown>;
  @ViewChild('narrow', {static: true}) narrow!: TemplateRef<unknown>;
  data = new MatTableDataSource<Row>([{name: 'ACME', drop: 37}]);
  columns: TableDef[] = [];

  ngOnInit(): void {
    this.columns = Array.from({length: 12}, (_, i) => ({
      columnName: `c${i}`, columnDisplayName: `C${i}`, template: i === 1 ? this.narrow : this.cell,
      templateData: (row: Row) => `${row.name} ${i}`, sticky: i === 0 || i === 2,
    }));
  }
}

// Found on the page (2026-11-28): "Group" stands between "Stock" and the mark, both pinned, and slides under the mark
// once the table scrolls, so the mark then ends 97px further left than before. The step was worked out from where
// the mark stood before, fell short, and the column before the one it aimed at stood half under the mark.
describe('SmartTableComponent: a column between two pinned ones', () => {
  it('steps to where the pinned columns end once the one between has slid under them', async () => {
    TestBed.configureTestingModule({imports: [PageWithAColumnBetweenPinnedOnes, NoopAnimationsModule]});
    const fixture = TestBed.createComponent(PageWithAColumnBetweenPinnedOnes);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    const el: HTMLElement = fixture.nativeElement;
    const box = el.querySelector<HTMLElement>('.table-scroll')!;
    const button = () => el.querySelector<HTMLButtonElement>('.sideways-bar .sideways');
    const wait = async (ok: () => boolean) => {
      for (let i = 0; i < 60 && !ok(); i++) {
        await new Promise(done => setTimeout(done, 25));
        fixture.detectChanges();
      }
    };
    await wait(() => !!button());
    button()!.click();
    let last = -1, still = 0;
    await wait(() => {
      still = box.scrollLeft > 0 && box.scrollLeft === last ? still + 1 : 0;
      last = box.scrollLeft;
      return still >= 3;
    });
    const cells = Array.from(box.querySelectorAll<HTMLElement>(':scope > table > thead > tr > th'));
    const edge = Math.max(...cells.filter(it => it.classList.contains('mat-mdc-table-sticky')).map(it => it.getBoundingClientRect().right));
    const first = cells.find(it => !it.classList.contains('mat-mdc-table-sticky') && it.getBoundingClientRect().right > edge + 1)!;
    expect(first.getAttribute('data-column')).withContext('stepped past the first columns').not.toMatch(/^c[0-3]$/);
    expect(Math.abs(first.getBoundingClientRect().left - edge)).withContext('no column half under the pinned ones').toBeLessThanOrEqual(1);
    fixture.nativeElement.remove();
  });
});
