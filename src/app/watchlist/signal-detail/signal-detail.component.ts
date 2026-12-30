import {MoreComponent} from "../more/more.component";
import {MoreService} from "../more/more.service";
import {BusinessFactsComponent} from "../business-facts/business-facts.component";
import {ClaudeViewDetailComponent} from "../claude-view-detail/claude-view-detail.component";
import {resultsSoonLine} from "../results-soon";

// The sentence lives in a file without a component (results-soon.ts), so that code which is not part of the page
// can say it too; it is still found here by what imported it from this file before.
export {resultsSoonLine} from "../results-soon";
import {MoreRestDirective} from "../more/more-rest.directive";
import {Component, EventEmitter, HostListener, Input, OnChanges, Output} from "@angular/core";
import {NgForOf, NgIf} from "@angular/common";
import {Stock} from "../../api/microsoft-money.service";
import {DIP_PERCENT, OWNERS_CONTEXT, revenueConsensusMillions, SALES_ONLY, signalFor, SignalResult, swingTier, TARGET_CONTEXT} from "../signal";
import {EVIDENCE, inTen, VOLATILITY_GROUPS_NOTE, volatilityNote} from "../evidence";
import {BIG_DROP_PERCENT, DropNews, Headline} from "../drop-news";
import {dipBuySince, SnapshotLog, valueBefore} from "../snapshot-log";
import {NoVerdict} from "../cells/signal/signal-cell.component";
import {DropReadingComponent} from "../drop-reading/drop-reading.component";
import {FigTextComponent} from "../fig-text/fig-text.component";
import {MatTooltipModule} from "@angular/material/tooltip";
import {losingMoneyFact} from "../loss-risk";
import {casesFor} from "../sizing";
import {priceText} from "../format";
import {waitingFor} from "../waiting-for";
import {JUMP_NOTE, jumpNote, jumpWithin} from "../price-jump";
import {CHECK_AFTER_DAYS, dayAfter} from "../claude-view-record";
import {shortDay} from "../claude-view";
import {CheckWheelComponent} from "../check-wheel/check-wheel.component";
import {WHEEL_HOW_TO_READ, WHEEL_NOTE, WHEEL_TITLE, wheelOf, wheelTotal, wheelTotalText} from "../check-wheel/wheel";
import {TestedChecksCellComponent} from "../cells/tested-checks/tested-checks-cell.component";
import {caseLine} from "../case-against";
import {ClaudeViewService} from "../claude-view.service";
import {BAD_QUARTER_COLUMN, BAD_QUARTER_HELP, badQuarterOf} from "../bad-quarter";
import {Overlap, OVERLAP_COLUMN, overlapText} from "../overlap";
import {TestedChecks, testedChecksOf} from "../tested-checks";

type ContextLine = { mark: 'plus' | 'minus' | 'neutral', text: string };

/**
 * The short name of a line of the untested context, as the page names the same fact elsewhere ("Analyst target",
 * "vs 200D", "Holders in profit"): the names stand in sight under the heading, by whether the line speaks for the
 * stock, against it or neither. Three bare counts stood there ("For it 2 · Against it 0 · Neither 3"), which read like
 * a vote on the stock and named nothing (a review, 2026-11-28). A line of a kind not known here is named by its first
 * words.
 */
export function contextName(text: string): string {
  const moved = /^(Median analyst target|Analysts' EPS estimate|Analysts' revenue estimate)\b.*? (raised|cut) to /.exec(text);
  if (moved) {
    const what = moved[1] === 'Median analyst target' ? 'Analyst target' : moved[1] === "Analysts' EPS estimate" ? 'Profit estimate' : 'Sales estimate';
    return `${what} ${moved[2]}`;
  }
  const kinds: [boolean, string][] = [
    [text.startsWith(TARGET_CONTEXT), 'Analyst target'],
    [text.startsWith('Analysts rate it'), 'Analyst rating'],
    [text.includes('(P/E)'), 'P/E'],
    [text.startsWith('Not profitable'), 'Losing money'],
    [text.startsWith('Profit falling'), 'Profit falling'],
    [text.startsWith('High debt'), 'Debt'],
    [text.includes('from its average of the past 200 days'), 'vs 200D'],
    [text.includes(OWNERS_CONTEXT), 'Holders in profit'],
    [/^Reported \d+ days? ago/.test(text), 'Last results'],
  ];
  return kinds.find(([is]) => is)?.[1] ?? text.split(/[:;(,]/)[0].trim().split(/\s+/).slice(0, 3).join(' ');
}

/**
 * The figure of a line of the untested context, to stand beside its name ("Analyst target +81.0%"): a name alone
 * asked to be trusted where the page's rule is figures with names (a review, 2026-11-28). Nothing for a line whose
 * name says it all ("Losing money") or of a kind not known here.
 */
export function contextFigure(text: string): string {
  const first = (pattern: RegExp, after = '') => {
    const found = pattern.exec(text);
    return found ? `${found[1].replace('-', '−')}${after}` : undefined;
  };
  const owners = text.indexOf(OWNERS_CONTEXT);
  const figure =
    first(/^(?:Median analyst target|Analysts' EPS estimate|Analysts' revenue estimate)\b.*\(([+−-]?[\d.]+%)\)$/) ??
    (text.startsWith(TARGET_CONTEXT) ? first(/\(([+−-]?[\d.]+%) from here/) : undefined) ??
    // With its scale: "Analyst rating 1.33" gave none (review 24, 2026-11-28).
    first(/^Analysts rate it ([\d.]+)/, ' (1 buy to 5 sell)') ??
    first(/^The price is ([\d.]+) times the yearly profit/) ??
    first(/owes ([\d.]+) times/, '×') ??
    first(/^The price is ([+−-]?[\d.]+%) from its average of the past 200 days/) ??
    (owners > 0 ? /([\d.]+)$/.exec(text.slice(0, owners))?.[1]?.concat('%') : undefined) ??
    first(/^Reported (\d+ days? ago)/);
  return figure ?? '';
}

/**
 * One thing a mark rests on, as a row of the details: its name, its figure, what the mark needs of it (where that
 * is a number), and whether it is enough. `ok` is left out where there is nothing to judge.
 */
export type MarkFact = { label: string, value: string, needs?: string, ok?: boolean, tip?: string, quiet?: boolean };

/** What the two rows of a stock's swings are, at the pointer: a figure with nothing to say what it is read as a forecast. */
export const SWINGS_TIP = 'How much the price moves up and down in a year (its volatility). The tests put the stocks ' +
  'they marked into calm, in between and volatile by it: the more a stock swings, the deeper its bad case was.';
export const FELL_TIP = 'In the tests: of the stocks marked DIP that swing as this one does, how many fell a further ' +
  '20% or more within 13 weeks of the mark.';
export const FELL_BETWEEN_TIP = 'In the tests: of the stocks marked DIP, how many fell a further 20% or more within ' +
  '13 weeks of the mark, the calm ones and the volatile ones apart. There is no figure for the stocks between the two, ' +
  'so the range of the two is given.';

/**
 * Under "Risk of this stock" when the year of daily prices did not load (today's quote did): the part went missing
 * without a word, and the fall read as "a gradual slide" (blind review 61, 2026-11-28).
 */
export const NO_HISTORY = 'The year of prices did not load today, so its swings and its biggest one-day fall are not known. ' +
  'Reload prices to see them.';
/** What the fall says without that year of prices: nothing worked out from it. */
const NO_HISTORY_FALL = 'not known: the year of prices did not load';

const NO_VERDICT_TEXT: Record<NoVerdict, string> = {
  'fund': "A fund has no profit of its own, so the mark, which rests on a company's growth, does not apply.",
  'too-new': 'This company is too young for the tested rule, which needs 8 reported quarters and a year of prices. ' +
    'It gets no mark rather than an untested one; the growth figures in the table are context only.',
  'no-data': "The history of the company's results is missing or incomplete at the data source, so there is no mark.",
};

/** An analyst figure is compared with its reading from at least this many days ago. */
const REVISION_DAYS = 20;

/**
 * Everything behind one row's verdict, in plain text: the inputs, what the tests found (limits included),
 * the validated risk notes, the untested context, and the headlines from the week of the biggest fall
 * (or, once it was asked to read them, what the Claude Code on this computer found in the news).
 * Opens under the row, so it can be read, copied and followed up, which a hover tooltip could not offer.
 */
@Component({
  selector: "app-signal-detail",
  // A click on the text of the details leaves the keyboard on them, not on the page: Esc then closes them, as it
  // does for a reader who came by the keyboard. Not a stop for the Tab key.
  host: {tabindex: '-1'},
  standalone: true,
  imports: [NgIf, NgForOf, DropReadingComponent, MoreComponent, MoreRestDirective, BusinessFactsComponent, ClaudeViewDetailComponent, FigTextComponent, MatTooltipModule, CheckWheelComponent, TestedChecksCellComponent],
  templateUrl: "./signal-detail.component.html",
  styleUrls: ["./signal-detail.component.scss"]
})
export class SignalDetailComponent implements OnChanges {
  @Input() stock!: Stock;
  @Input() noVerdict: NoVerdict = 'no-data';
  @Input() news?: DropNews;
  @Input() log?: SnapshotLog;
  /** How many of the stocks held it moved with (overlap.ts); unset while nothing else is held. */
  @Input() overlap?: Overlap;
  /** Today's key in the log (YYYY-MM-DD). */
  @Input() today = '';
  /**
   * The words of a way back ("Back to your plan"), when these details were opened from another view of the page;
   * empty when they were opened where they stand. The details show it first, as a link.
   */
  @Input() back = '';
  @Output() goBack = new EventEmitter<void>();
  /**
   * Asked for at the foot of the details: close them. The row's own button is at the top, which can be a screen
   * and a half above where the reading ends.
   */
  @Output() closeDetails = new EventEmitter<void>();

  /**
   * The Esc key while the keyboard is inside the details: the same as "Close these details" at their foot. A form
   * inside them that is open takes the key for itself first (its Cancel), so this is the second press then.
   */
  @HostListener("keydown.escape")
  onEscape(): void {
    this.closeDetails.emit();
  }

  /** What the one control at the head of the details opens, here and in the panels handed in: the sentences. */
  static readonly WORDS = 'details.words';

  constructor(private readonly more: MoreService, private readonly views: ClaudeViewService) {
  }

  /** The case against it in one line, from the page's figures; empty for a stock without a mark. */
  against = '';

  /** The main risk as the AI's view of it says, for the line after that one; its panel does not say it again. */
  get aiRisk(): string {
    return this.views.state$.value.views[this.symbol]?.risk ?? '';
  }

  /** The sentences that say the figures in words are shown (asked for once, they stay open under every stock). */
  get wordsOpen(): boolean {
    return this.more.isOpen(SignalDetailComponent.WORDS);
  }

  toggleWords(): void {
    this.more.toggle(SignalDetailComponent.WORDS);
  }

  title = '';
  lead = '';
  /** What the mark rests on, a row a fact; then, for a DIP, since when it has the mark. */
  facts: MarkFact[] = [];
  risks: string[] = [];
  /** The risk of this one stock as figures: how much its price swings, and how often such stocks fell further in the tests. */
  riskFacts: MarkFact[] = [];
  /** There is something to say under "Risk of this stock": a figure or a line. */
  hasRisk = false;
  /** The sentence that says those two figures in words: behind "more" while the figures are shown. */
  swings = '';
  /** The other lines about its risk (unlike most tested stocks; results due): each shows its first sentence. */
  otherRisks: string[] = [];
  context: ContextLine[] = [];
  /** The context's lines by name and figure, by whether they speak for the stock, against it, or neither: in sight while folded. */
  contextNames: { label: string, items: { name: string, figure: string }[] }[] = [];
  /** The context's lines, each with its marker, at the pointer on their names. */
  contextTip = '';
  symbol = '';
  /** The company's name, for a search of the news about it. */
  name = '';
  /**
   * Which company this is, as the first line of its details: its name, its sector and its industry, as far as each
   * is known. Until now the name was only in the tooltip of the symbol.
   */
  company: string[] = [];
  /** Whether that line starts with the name (set stronger), or the name is not known and it starts with the sector. */
  named = false;
  /** What the chart shows: the biggest one-day fall since the high, or that there was none. */
  fall = '';
  /** The fall as a figure with its name, in sight; `fall` says it in a sentence, with the details' other sentences. */
  fallFact?: MarkFact;
  /**
   * The stock's page at the data source (its chart, the company's figures). A stock's name on the page opens these
   * details; this is the one way out of the app, and it says so.
   */
  moreUrl = '';
  /** Leads into the headlines of that week; they are shown until the news was read. */
  headlinesIntro = '';
  headlines: Headline[] = [];
  /** The investor checklists on one round chart (check-wheel/): set when at least one check could be made. */
  hasWheel = false;
  readonly wheelTitle = WHEEL_TITLE;
  readonly wheelNote = WHEEL_NOTE;
  /** "34 of 50 pass": one total for the checks, a count beside the heading. */
  wheelCount = '';
  readonly wheelHowToRead = WHEEL_HOW_TO_READ;
  /** For a DIP, the two checklist results that passed their tests: shown apart from the wheel, as tested. */
  testedChecks?: TestedChecks;

  ngOnChanges(): void {
    const stock = this.stock;
    const signal = signalFor(stock);
    const symbol = stock.quote?.symbol ?? '';
    this.symbol = symbol;
    this.name = stock.quote?.displayName || stock.quote?.shortName || symbol;
    this.named = !!this.name && this.name !== symbol;
    this.company = [this.named ? this.name : '', stock.equity?.company?.sector, stock.equity?.company?.industry]
      .filter((part): part is string => !!part);
    this.moreUrl = stock.instrumentId ? `https://www.msn.com/en-us/money/stockdetails/fi-${stock.instrumentId}` : '';
    this.title = signal ? `Why ${signal.verdict}` : 'No mark';
    this.lead = signal ? signal.headline : NO_VERDICT_TEXT[this.noVerdict];

    const isDipBuy = signal?.verdict === 'DIP';
    this.against = caseLine(stock, signal);
    const wheel = signal ? wheelOf(stock) : undefined;
    this.hasWheel = !!wheel;
    this.wheelCount = wheel ? wheelTotalText(wheelTotal(wheel)) : '';
    this.testedChecks = this.hasWheel ? testedChecksOf(stock, signal) : undefined;
    const since = isDipBuy ? this.sinceFact(symbol, stock.quote?.price) : undefined;
    const waits = waitFact(stock, signal);
    this.facts = signal ? [...verdictFacts(signal), ...(waits ? [waits] : []), ...(since ? [since] : [])] : [];
    // Every stock marked DIP gets the two figures, also one that is neither calm nor volatile: a review found
    // "Risk of this stock" under one DIP and not under the next.
    const swings = isDipBuy && signal?.volatility !== undefined;
    this.swings = !swings ? '' : signal!.volatilityTier ? volatilityNote(signal!.volatilityTier, signal!.volatility!) : VOLATILITY_GROUPS_NOTE;
    this.riskFacts = swings ? swingFacts(signal!.volatilityTier, signal!.volatility!)
      // Not marked DIP: how much its price swings is a fact about it all the same (the list shows it in its row,
      // and a review found the details silent on it). How often such stocks fell further was tested for marked
      // stocks only, so that figure is left out here.
      : signal?.volatility !== undefined ? [{label: 'Swings', value: `${signal.volatility.toFixed(0)}% a year`,
        needs: `${swingWord(signal.volatility)}tested for stocks marked DIP only`}] : [];
    // A year of prices with a day that moved by a share split's ratio, or beyond any real day (pre-registered #12,
    // FLAG ONLY): the swings row says "jump" in place of its group's word, and what the jump is stands among the risks.
    const jump = jumpWithin(stock);
    if (jump) {
      this.riskFacts = this.riskFacts.map(fact => fact.label === 'Swings' ? {...fact, needs: JUMP_NOTE, tip: jumpNote(jump)} : fact);
    }
    // A DIP that is losing money has its bad case counted worse, and so a smaller size (pre-registered #10).
    const losing = losingMoneyFact(casesFor(signal));
    if (losing) {
      this.riskFacts = [...this.riskFacts, losing];
    }
    // In dollars, from its swings: not where a jump in its prices makes those swings untrue.
    const quarter = jump ? undefined : badQuarterOf(signal?.volatility);
    if (quarter !== undefined) {
      this.riskFacts = [...this.riskFacts, {label: BAD_QUARTER_COLUMN, value: `about $${quarter}`, needs: 'estimate: 1 quarter in 10 ends lower', tip: BAD_QUARTER_HELP}];
    }
    if (this.overlap) {
      const it = this.overlap;
      this.riskFacts = [...this.riskFacts, {label: OVERLAP_COLUMN, value: `${it.count} of the ${it.of} others you hold`,
        ...(it.names.length ? {needs: it.names.length > 6 ? `${it.names.slice(0, 6).join(', ')} and ${it.names.length - 6} more` : it.names.join(', ')} : {}),
        tip: overlapText(it)}];
    }
    // Said where a mark's risk would stand: a stock with no mark (a fund, too young, no data) has no such part to miss.
    const history = hasHistory(stock);
    this.otherRisks = [
      history || !signal ? '' : NO_HISTORY,
      jump ? jumpNote(jump) : '',
      signal?.rareInTests ?? '',
      signal?.earningsInDays !== undefined ? resultsSoonLine(signal.earningsInDays) : '',
    ].filter(it => !!it);
    this.risks = [this.swings, ...this.otherRisks].filter(it => !!it);
    this.hasRisk = this.risks.length > 0 || this.riskFacts.length > 0;

    this.context = [
      ...(signal?.factors ?? []).map(it => ({mark: it.points > 0 ? 'plus' : it.points < 0 ? 'minus' : 'neutral', text: it.reason} as ContextLine)),
      ...this.revisions(symbol),
      ...(signal?.notes ?? []).map(text => ({mark: 'neutral', text} as ContextLine)),
    ];
    const named = (mark: ContextLine['mark'], label: string) =>
      ({label, items: this.context.filter(it => it.mark === mark).map(it => ({name: contextName(it.text), figure: contextFigure(it.text)}))});
    this.contextNames = [named('plus', 'For it'), named('minus', 'Against it'), named('neutral', 'Neither')].filter(it => it.items.length > 0);
    this.contextTip = this.context.map(it => `${it.mark === 'plus' ? '+' : it.mark === 'minus' ? '−' : '·'} ${it.text}`).join('\n');

    this.headlines = this.news?.headlines ?? [];
    this.fall = dropFacts(this.news, signal?.belowHigh, history);
    this.fallFact = dropFact(this.news, signal?.belowHigh, history);
    this.headlinesIntro = headlinesLine(this.news);
  }

  day(date?: Date): string {
    return date ? date.toLocaleDateString(undefined, {month: 'short', day: 'numeric'}) : '';
  }

  trackByText(_: number, text: string): string {
    return text;
  }

  trackByLabel(_: number, fact: MarkFact): string {
    return fact.label;
  }

  /**
   * Since when the daily log has this stock as a DIP, and what its price and the market did since: one row
   * with the mark's two facts. It was two sentences ("First recorded as a DIP today. From tomorrow this line
   * shows what has happened since.").
   */
  private sinceFact(symbol: string, price?: number): MarkFact | undefined {
    const since = this.log && dipBuySince(this.log, symbol, this.today);
    if (!since || !price) {
      return undefined;
    }
    if (since.day === this.today) {
      return {label: 'Marked', value: 'today, for the first time'};
    }
    const days = Math.round((Date.parse(this.today) - Date.parse(since.day)) / 86_400_000);
    const spyNow = this.log!.days[this.today]?.spy;
    const index = since.spy && spyNow ? `, the market ${signed((spyNow / since.spy - 1) * 100)}%` : '';
    // Until the first check, in the quiet ink and with why at the pointer: two days in, these figures stood in the
    // bold of the tested ones while "Dip candidates" says it is too early to tell (a review of the page's words,
    // 2026-11-28). The same four weeks as the page's record and the AI's.
    const firstCheck = dayAfter(since.day, CHECK_AFTER_DAYS);
    const early = this.today < firstCheck;
    return {
      label: 'Marked',
      value: `${logDay(since.day)}, ${days} day${days === 1 ? '' : 's'} ago at ${since.price.toFixed(2)}: ` +
        `${signed((price / since.price - 1) * 100)}% since${index}`,
      ...(early ? {quiet: true, tip: `Too early to tell: a few days of prices say little beside tests of 6 months. The first check is on ${shortDay(firstCheck)}.`} : {}),
    };
  }

  /** How the analysts' target and EPS estimate have moved since the log's reading from three weeks ago or more. */
  private revisions(symbol: string): ContextLine[] {
    const estimate = this.stock.equity?.analysis?.estimate;
    if (!this.log || !estimate) {
      return [];
    }
    const lines: ContextLine[] = [];
    const plain = (value: number) => value.toFixed(2);
    const compare = (field: 't' | 'f' | 'y', label: string, now: number | undefined, format = plain) => {
      const before = valueBefore(this.log!, symbol, field, this.today, REVISION_DAYS);
      if (!before || typeof now !== 'number' || !Number.isFinite(now) || before.value <= 0 || Math.abs(now / before.value - 1) < 0.005) {
        return;
      }
      const change = (now / before.value - 1) * 100;
      lines.push({
        // A target counts neither way: it cannot be tested (the owner, 2026-12-28).
        mark: field === 't' ? 'neutral' : change > 0 ? 'plus' : 'minus',
        text: `${label} ${change > 0 ? 'raised' : 'cut'} to ${format(now)} from ${format(before.value)} on ${logDay(before.day)} (${signed(change)}%)`,
      });
    };
    compare('t', 'Median analyst target', estimate.medianPriceTarget);
    compare('f', "Analysts' EPS estimate", estimate.meanEpsTarget);
    compare('y', "Analysts' revenue estimate for the next fiscal year", revenueConsensusMillions(this.stock), millions);
    return lines;
  }

}

/**
 * What the chart shows about the fall: its biggest single day since the high, or that there was none. Empty until
 * the news was looked up. With how far the price is below its high, it says how much of that drop the day is: a
 * stock more than a third below its high showed a fall of 9% eight months before, with the cheerful headlines of
 * that week, under "Why it dropped" (a review, 2026-11-27), and read as the cause.
 */
export function dropFacts(news: DropNews | undefined, belowHigh?: number, history = true): string {
  if (!news) {
    return '';
  }
  if (!history) {
    return `The biggest one-day fall is ${NO_HISTORY_FALL}.`;
  }
  if (!news.drop) {
    return `No single day fell ${BIG_DROP_PERCENT}%+ since the high: a gradual slide rather than one news event.`;
  }
  // Daily bars are stamped at midnight US Eastern (as UTC), so show the drop's calendar day in UTC.
  const when = news.drop.date.toLocaleDateString(undefined, {month: 'short', day: 'numeric', timeZone: 'UTC'});
  // The true minus, as everywhere else on the page: a hyphen stood here (a review, 2026-11-28).
  const day = `Biggest one-day fall since the high: ${news.drop.changePercent.toFixed(1).replace('-', '−')}% on ${when}`;
  if (belowHigh === undefined || !(belowHigh > 0)) {
    return `${day}.`;
  }
  const share = -news.drop.changePercent / belowHigh, drop = `${belowHigh.toFixed(0)}% drop`;
  return share >= 0.5 ? `${day}, most of the ${drop}.`
    : share >= 0.3 ? `${day}, less than half of the ${drop}: the rest came on other days.`
      : `${day}, a small part of the ${drop}: most of it came on other days.`;
}

/**
 * The fall as a figure with its name, a row of the details: "Biggest one-day fall · −17.3% on Nov 5 · under half of the
 * 36% drop". The sentence that says it (`dropFacts`) stood in sight, some 20 words around three figures (a review of the
 * page's words, 2026-11-28); it opens with the details' other sentences. Nothing until the news was looked up.
 */
export function dropFact(news: DropNews | undefined, belowHigh?: number, history = true): MarkFact | undefined {
  if (!news) {
    return undefined;
  }
  const label = 'Biggest one-day fall';
  // Without the year of prices there is no fall to measure: "under 4%, a gradual slide" stood here (blind review 61).
  if (!history) {
    return {label, value: NO_HISTORY_FALL, quiet: true};
  }
  if (!news.drop) {
    return {label, value: `under ${BIG_DROP_PERCENT}% · a gradual slide, not one news event`};
  }
  const when = news.drop.date.toLocaleDateString(undefined, {month: 'short', day: 'numeric', timeZone: 'UTC'});
  const day = `${news.drop.changePercent.toFixed(1).replace('-', '−')}% on ${when}`;
  if (belowHigh === undefined || !(belowHigh > 0)) {
    return {label, value: day};
  }
  const share = -news.drop.changePercent / belowHigh, drop = `${belowHigh.toFixed(0)}% drop`;
  return {label, value: `${day} · ${share >= 0.5 ? 'most' : share >= 0.3 ? 'under half' : 'a small part'} of the ${drop}`};
}

/** What leads into the headlines from the week of that fall, or says that there are none. A slide has no such week. */
export function headlinesLine(news: DropNews | undefined): string {
  if (!news?.drop) {
    return '';
  }
  return news.headlines.length ? 'Headlines from that week:' : 'No headlines about this company found for that week.';
}

/** The two facts a mark rests on: how the business is growing, and how far the price is below its highest of the past year. */
export function verdictInputs(signal: SignalResult): string[] {
  return [
    `${signal.growing ? 'Growing' : 'Not growing'}: ${signal.growthText}.`,
    signal.belowHigh === undefined ? 'Its highest price of the past year is not known.'
      : `${signal.belowHigh.toFixed(1)}% below its highest price of the past year (DIP needs ${DIP_PERCENT}% or more).`,
  ];
}

/**
 * The same two facts as rows: the name of each, its figure, what DIP needs of it, and whether it is enough.
 * A reader sees at a glance which of the two a WATCH or a PASS is short of.
 */
export function verdictFacts(signal: SignalResult): MarkFact[] {
  return [
    {label: signal.salesOnly ? SALES_ONLY : signal.growing ? 'Growing' : 'Not growing', value: signal.growthText, ok: signal.growing},
    signal.belowHigh === undefined
      ? {label: 'Dropped', value: 'its highest price of the past year is not known'}
      : {
        label: 'Dropped', value: `${signal.belowHigh.toFixed(1)}% below its highest price of the past year`,
        needs: `needs ${DIP_PERCENT}%`, ok: signal.belowHigh >= DIP_PERCENT,
      },
  ];
}

/** What a WATCH waits for, as a row under the two facts: the price that would make it a DIP. Nothing for another mark. */
export function waitFact(stock: Stock, signal: SignalResult | null): MarkFact | undefined {
  const waits = waitingFor(stock, signal);
  if (!waits) {
    return undefined;
  }
  const label = 'Waiting for';
  if (waits.kind === 'no-high') {
    return {label, value: 'its highest price of the past year, to measure a drop from'};
  }
  if (waits.kind === 'old-high') {
    return {label, value: `a drop of ${DIP_PERCENT}%`, needs: "no price given: today's is above the year's highest known here"};
  }
  const under = waits.fallPercent < 0.05 ? 'less than 0.1' : waits.fallPercent.toFixed(1);
  // A day that looks like a share split can leave the year's highest price wrong, and the price here with it.
  return jumpWithin(stock) ? {label, value: `a drop of ${DIP_PERCENT}%`, needs: 'no price given: its prices jumped in a day'}
    : {label, value: `a price of ${priceBelow(waits.price)} or less`, needs: `${under}% under today's, if it keeps growing`, tip: WAITING_TIP};
}

/** "$85.00"; under a dollar with the four decimals such prices are quoted in. */
function priceBelow(price: number): string {
  return price < 1 ? `$${price.toFixed(4)}` : priceText(price);
}

const WAITING_TIP = `The price at which it is ${DIP_PERCENT}% below its highest of the past year and the mark becomes DIP. ` +
  'It moves up with a new high, down when an old high is more than a year ago, and new results can end the growth. ' +
  'It says when the mark changes, not that the price will fall, nor what to pay.';

/**
 * How much the price swings and what that meant in the tests, as two rows: the stock's own figure with the group
 * it puts the stock in, then how many stocks of that group fell a further 20% within 13 weeks of the mark, with
 * the other group's figure beside it. The same figures as `volatilityNote`, which says them in a sentence.
 */
/** "volatile · " or "calm · " by the figure alone, for a stock not marked DIP, as its row says it. */
function swingWord(volatility: number): string {
  const tier = swingTier(volatility);
  return tier === 'high' ? 'volatile · ' : tier === 'low' ? 'calm · ' : '';
}

export function swingFacts(tier: 'high' | 'low' | undefined, volatility: number): MarkFact[] {
  const fell = EVIDENCE.fresh.fellPercent;
  if (!tier) {
    // Neither calm nor volatile: the tests have a figure for each of those groups and none for the stocks between, so
    // the row gives the range of the two. It led with the calm stocks' figure for a stock that is not calm (a review,
    // 2026-11-28).
    const low = Math.round(Math.min(fell.calm, fell.volatile) / 10), high = Math.round(Math.max(fell.calm, fell.volatile) / 10);
    const range = low === high ? inTen(fell.calm) : low >= 1 && high <= 9 ? `${low} to ${high} in 10` : `${inTen(fell.calm)} to ${inTen(fell.volatile)}`;
    return [
      {label: 'Swings', value: `${volatility.toFixed(0)}% a year`, needs: 'between calm and volatile', tip: SWINGS_TIP},
      {
        label: 'Fell a further 20%', value: `${range} stocks like it, within 13 weeks of the mark`,
        needs: `calm ones ${inTen(fell.calm)}, volatile ones ${inTen(fell.volatile)}`, tip: FELL_BETWEEN_TIP,
      },
    ];
  }
  const own = tier === 'high' ? fell.volatile : fell.calm, other = tier === 'high' ? fell.calm : fell.volatile;
  return [
    {label: 'Swings', value: `${volatility.toFixed(0)}% a year`, needs: tier === 'high' ? 'volatile' : 'calm', tip: SWINGS_TIP},
    {
      label: 'Fell a further 20%', value: `${inTen(own)} such stocks, within 13 weeks of the mark`,
      needs: `${tier === 'high' ? 'calm' : 'volatile'} ones: ${inTen(other)}`, tip: FELL_TIP,
    },
  ];
}

/** $ millions as "$5.00B" or "$640M". */
function millions(value: number): string {
  return value >= 1000 ? `$${(value / 1000).toFixed(2)}B` : `$${value.toFixed(0)}M`;
}

function logDay(day: string): string {
  return new Date(`${day}T12:00:00`).toLocaleDateString(undefined, {month: 'short', day: 'numeric'});
}

function signed(value: number): string {
  const fixed = value.toFixed(1);
  // A change that rounds to nothing is "0.0", never "-0.0"; the true minus, as everywhere else on the page.
  return Number(fixed) === 0 ? '0.0' : `${Number(fixed) > 0 ? '+' : ''}${fixed.replace('-', '−')}`;
}

/** The year of daily prices loaded for the stock: the fall, the swings and the jump are worked out from it. */
function hasHistory(stock: Stock): boolean {
  return !!stock.chart?.prices?.length && !!stock.chart.timeStamps?.length;
}
