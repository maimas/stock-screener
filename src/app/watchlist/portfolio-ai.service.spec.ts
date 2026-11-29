import {fakeAsync, TestBed, tick} from "@angular/core/testing";
import {provideHttpClient} from "@angular/common/http";
import {HttpTestingController, provideHttpClientTesting} from "@angular/common/http/testing";
import {of} from "rxjs";
import {MicrosoftMoneyService} from "../api/microsoft-money.service";
import {PortfolioAiService} from "./portfolio-ai.service";
import {ClaudeViewService} from "./claude-view.service";
import {StandsRequest} from "./portfolio-ai";
import {POLL_MS} from "./reading.service";

const ASKED: StandsRequest = {portfolio: 'p1', holdings: [], cashShare: 10, candidates: []};
const READING = {
  asked: '2026-11-21T10:00:00.000Z', holdings: [], candidates: ['CCC'],
  stands: {leans: 'Chips', lacks: 'Utilities', why: 'All chips.'}, rows: {CCC: {word: 'ADD', short: 'Fills a gap', why: 'Moves apart.'}}, sources: [],
};

describe('PortfolioAiService', () => {
  let service: PortfolioAiService;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), {provide: MicrosoftMoneyService, useValue: {getMarket: () => of({})}}],
    });
    service = TestBed.inject(PortfolioAiService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('loads what is kept once, from its own address, never the Watchlist AI\'s', () => {
    service.start();
    service.start();
    http.expectOne('/claude/portfolio').flush({store: 'watchlist', readings: {p1: {'2026-11-21': READING}}});
    expect(service.state$.value.readings['p1']['2026-11-21'].rows['CCC'].word).toBe('ADD');
    http.expectNone('/claude/views');
  });

  it('asks about a portfolio, then follows the run until it is through', fakeAsync(() => {
    const steps: string[] = [];
    service.askStands(ASKED).subscribe(step => steps.push(step));
    const sent = http.expectOne('/claude/portfolio/stands');
    expect(sent.request.method).toBe('POST');
    expect(sent.request.body).toEqual(ASKED);
    sent.flush({store: 'watchlist', state: 'asking', asking: {portfolio: 'p1', kind: 'stands', symbols: []}}, {status: 202, statusText: 'Accepted'});
    expect(steps).toEqual(['asking']);
    expect(service.state$.value.asking?.portfolio).toBe('p1');
    tick(POLL_MS);
    http.expectOne('/claude/portfolio').flush({store: 'watchlist', asking: {portfolio: 'p1', kind: 'stands', symbols: []}});
    tick(POLL_MS);
    http.expectOne('/claude/portfolio').flush({store: 'watchlist', readings: {p1: {'2026-11-21': READING}}});
    expect(service.state$.value.asking).toBeUndefined();
    expect(service.state$.value.readings['p1']).toBeDefined();
    tick(POLL_MS * 3);
    http.expectNone('/claude/portfolio');
  }));

  it('says "busy" and "not installed" as the server says them', () => {
    const steps: string[] = [];
    service.askMix({...ASKED, ticked: []}).subscribe(step => steps.push(step));
    http.expectOne('/claude/portfolio/mix').flush({store: 'watchlist', state: 'busy'}, {status: 429, statusText: 'Busy'});
    service.askStands(ASKED).subscribe(step => steps.push(step));
    http.expectOne('/claude/portfolio/stands').flush({store: 'watchlist', state: 'failed', reason: 'not-installed'}, {status: 503, statusText: 'No'});
    expect(steps).toEqual(['busy', 'not-installed']);
  });
});

describe('PortfolioAiService, the question "Could add" offers', () => {
  it('asks with the question offered for that portfolio, and with none when none was offered', () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), {provide: MicrosoftMoneyService, useValue: {getMarket: () => of({})}}],
    });
    const service = TestBed.inject(PortfolioAiService), http = TestBed.inject(HttpTestingController);
    const build = () => of(ASKED);
    const steps: string[] = [];
    expect(service.canAsk('p1')).toBeFalse();
    service.askAbout('p1').subscribe(step => steps.push(step));
    service.offer('p1', build);
    expect(service.canAsk('p1')).toBeTrue();
    service.askAbout('p1').subscribe(step => steps.push(step));
    http.expectOne('/claude/portfolio/stands').flush({store: 'watchlist', state: 'busy'}, {status: 429, statusText: 'Busy'});
    service.withdraw('p1', () => of(undefined));
    expect(service.canAsk('p1')).toBeTrue();
    service.withdraw('p1', build);
    expect(service.canAsk('p1')).toBeFalse();
    expect(steps).toEqual(['failed', 'busy']);
    http.match('/claude/portfolio').forEach(it => it.flush({store: 'watchlist'}));
  });
});

// The owner: "watchlist and portfolio are completely separate and should not be mixed". Each view's AI reads its own
// records only: the Watchlist's from /claude/views, the Portfolio view's from /claude/portfolio.
describe('The two AIs of the page, kept apart', () => {
  it('has the Watchlist AI read its own records only, never the Portfolio AI\'s, and the other way round', () => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting(), {provide: MicrosoftMoneyService, useValue: {getMarket: () => of({})}}],
    });
    const http = TestBed.inject(HttpTestingController);
    TestBed.inject(ClaudeViewService).start();
    http.expectOne('/claude/views').flush({store: 'watchlist', views: {}, failed: {}});
    http.expectNone('/claude/portfolio');
    TestBed.inject(PortfolioAiService).start();
    http.expectOne('/claude/portfolio').flush({store: 'watchlist'});
    http.expectNone('/claude/views');
    http.verify();
  });
});
