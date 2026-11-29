# Investor evaluators: a proposal

Status: built as the page /investors (`src/app/investors/evaluators.ts` holds the exact rules, which win where this
document differs). Checked against live data on 2026-11-28, which changed a few points from the first proposal:
the yearly figures go back 30–40 years (so Graham's and Buffett's 10-year tests are possible), interest coverage is
empty for every stock (debt is measured in years of profit instead), insider stakes of 5% are rare in big companies
(Lynch's line is 1%), and Buffett's price test compares the P/E with the stock's own 10-year average. Nothing here is
tested yet. Under the product rule "tested, or said to be untested",
every evaluator below goes on the page as **context only** (like valuation and analyst targets are today). It moves
into the plan only if it passes a pre-registered out-of-sample test in `tools/signal-backtest/`.

Each evaluator is a **checklist in the style of** a well-known investor, built from what they published or said in
public. These are not their own scores, and none of them endorsed this. The page would say that.

## How an evaluator works

- 5 to 7 yes/no checks, each in one plain sentence ("Makes at least 15 cents a year on each dollar the owners put
  in").
- The result is **"passes 5 of 7"**, along with the list of checks. It is not a buy or sell mark.
- When the data is missing, the check says **"can't check"** and doesn't count as a pass or a fail. The total is
  shown out of the checks that could be made.
- The thresholds are written down once, in a shared rules file (as `quality_rules.py` does), so the backtest and
  the app use the same numbers.

Data source for every check: the MSN `Stock` type in `src/app/api/microsoft-money.service.ts`, meaning `keyRatios` /
`companyMetrics`, `annualStatements` (about 5 fiscal years), `forecast.History`, `ownershipSummary` and `quote`.

---

## 1. Benjamin Graham: "Is it cheap and safe?"

Source: *The Intelligent Investor* (defensive investor criteria) and the "Graham number".
His idea is a margin of safety. Buy below what the assets and steady earnings are worth, and stay away from debt.

| # | Check | Field(s) |
|---|-------|----------|
| G1 | Not tiny: market value ≥ $2B (Graham's "adequate size", adjusted for inflation) | `quote.marketCap` |
| G2 | Can pay its bills: current ratio ≥ 2 | `companyMetrics.currentRatio` |
| G3 | Long-term debt below working capital, approximated as long-term debt ≤ assets − liabilities | `annualStatements[*].longTermDebt, assets, liabilities` |
| G4 | Made a profit every year on record | `annualStatements[*].eps > 0` |
| G5 | Profit per share grew ≥ 20% from the first year on record to the latest | `annualStatements[*].eps` |
| G6 | P/E ≤ 15 | `quote.peRatio` |
| G7 | P/E × P/B ≤ 22.5, which is the same as price ≤ the Graham number √(22.5 × EPS × book/share) | `keyMetrics.eps, bookValuePerShare` |

Adapted: Graham asked for 10 years of profits and 20 years of dividends. We only have about 5 years and no dividend
history, so G4 and G5 cover a shorter window, and the page has to say so. Few large US companies pass all seven
today, and that result is useful in its own right.

## 2. Warren Buffett: "A wonderful business at a fair price"

Source: Berkshire Hathaway shareholder letters and the "owner earnings" idea.
He looks for a durable advantage (a moat), shown by high, steady returns without much debt, and buys at a sensible
price.

| # | Check | Field(s) |
|---|-------|----------|
| B1 | Return on equity ≥ 15% in **every** year on record | `annualStatements[*].returnOnEquity` |
| B2 | Gross margin ≥ 40% on the 5-year average (pricing power) | `companyMetrics.averageGrossMargin5Year` |
| B3 | Little debt: long-term debt ≤ 4 years of net profit | `longTermDebt / netIncome` (latest year) |
| B4 | Profit per share higher in the latest year than in the first, with at most one down year | `annualStatements[*].eps` |
| B5 | Not buying back less than it issues: shares outstanding flat or falling | `annualStatements[*].sharesOutstanding` |
| B6 | Fair price: earnings yield (1 / P/E) ≥ the 10-year Treasury yield | `quote.peRatio`, plus a stored Treasury yield |

Can't be computed: "a business I understand" and "management I trust". The page says these are left to the reader.
Owner earnings needs capital spending, which the feed doesn't have (see Gaps).

## 3. Charlie Munger: "Invert: avoid the obvious mistakes"

Source: *Poor Charlie's Almanack*, Daily Journal and Berkshire meetings.
It overlaps with Buffett but has a different focus. Munger would pay more for a great business, and he starts by
listing the ways an investment could fail. This evaluator is a **quality and red-flag** checklist with a loose
price check.

| # | Check | Field(s) |
|---|-------|----------|
| M1 | Return on capital ≥ 15% on the 5-year average (the core quality test) | `companyMetrics.returnOnCapital5YearAverage` |
| M2 | Steady margins: net margin varied by ≤ 5 points across the years on record | `annualStatements[*].netProfitMargin` |
| M3 | Invert: no year with a loss | `annualStatements[*].netIncome` |
| M4 | Invert: debt/equity ≤ 1 | `keyMetrics.debtToEquityRatio` |
| M5 | Invert: no heavy dilution (shares up ≤ 5% over the years on record) | `sharesOutstanding` |
| M6 | Invert: sales not shrinking (5-year sales growth > 0) | `companyMetrics.revenue5YearAverageGrowthRate` |
| M7 | Not absurdly priced: P/E ≤ 30 *or* below its own 5-year average P/E | `peRatio`, `annualStatements[*].averagePE` |

Why it's separate from Buffett: B is "is it wonderful and fairly priced?", M is "what could ruin this?" A stock can
pass one and fail the other, and seeing that difference helps the reader.

## 4. Peter Lynch: "Growth you can pay for"

Source: *One Up on Wall Street* and *Beating the Street*.
He wants a growing business at a price that doesn't already assume the growth, ideally one that big funds haven't
piled into yet. Lynch also **sorts the stock into a type** first, because each type needs a different test.

Category, shown as a label: slow grower (< 5%/yr), stalwart (5–12%), fast grower (> 15%), cyclical, turnaround
(loss → profit), asset play. It is computed from `dilutedEPS3YearGrowth` / `revenue5YearAverageGrowthRate`, the sector,
and the sign of EPS across the years.

| # | Check | Field(s) |
|---|-------|----------|
| L1 | PEG ≤ 1 (P/E ÷ yearly profit growth), where ≤ 0.5 counts as "very cheap" | `companyMetrics.pEGrowthRatio` or `peRatio / dilutedEPS3YearGrowth` |
| L2 | With the dividend counted: (growth + dividend yield) ÷ P/E ≥ 1.5 | growth, `quote.yieldPercent`, `peRatio` |
| L3 | Little debt: debt/equity ≤ 0.5 (≤ 0.33 for fast growers) | `keyMetrics.debtToEquityRatio` |
| L4 | Insiders own a stake: insider ownership ≥ 5% | `ownershipSummary.insiderOwnershipPercent` |
| L5 | Not crowded: institutional ownership ≤ 60% | `ownershipSummary.institutionalOwnershipPercent` |
| L6 | Fast growers only: growth between 15% and 30%, since faster rarely lasts | growth |
| L7 | Stock not piling up: inventory turnover not worse than the industry | `companyMetrics` vs `industryMetrics.inventoryTurnover` |

This is the closest fit to what the app already does (DIP BUY = dropped while the business keeps growing). It's
the best first one to build and test.

## 5. Bill Ackman: "Great, simple business, temporarily out of favour"

Source: Pershing Square investor presentations and letters. His stated criteria are simple, predictable,
cash-generating businesses with high barriers to entry, a strong balance sheet and good governance, bought at a
discount to intrinsic value, held in a concentrated portfolio of about 10–12 names. Recent holdings follow that
pattern: large, dominant businesses (Brookfield, Amazon, Uber, Visa, Mastercard in 2026), often bought after a
fall.

| # | Check | Field(s) |
|---|-------|----------|
| A1 | Large and dominant: market value ≥ $20B | `quote.marketCap` |
| A2 | Predictable: sales grew in every year on record | `annualStatements[*].revenue` |
| A3 | High margins: operating margin ≥ 20% | `companyMetrics.operatingMargin` |
| A4 | Cash-generative: price/cash-flow ≤ 20, a cash yield of about 5% or more | `companyMetrics.priceCashFlowRatio` |
| A5 | Strong balance sheet: interest coverage ≥ 5× | `companyMetrics.interestCoverage` |
| A6 | Out of favour: P/E below its own 5-year average P/E | `peRatio`, `annualStatements[*].averagePE` |
| A7 | Out of favour: price ≥ 15% below its 52-week high (the app's own drop measure) | quote / chart |

A6 and A7 make this the evaluator that fits the "dropped while the business is fine" idea most directly. It's the
natural candidate to test **together with** DIP BUY ("does an Ackman pass make a DIP BUY better?").

Not computable: activism and catalysts (a new CEO, a spin-off). These are left to the reader, or to the existing
Claude Code news reader.

---

## Gaps in the data

| Missing | Hurts | Workaround |
|---------|-------|------------|
| Capital spending / free cash flow | Buffett owner earnings, Ackman FCF yield | Use operating cash flow (`priceCashFlowRatio`) and say it's before capital spending |
| Dividend history | Graham's 20-year dividend test | Dropped |
| Interest coverage (always empty) | Ackman's balance-sheet test | Long-term debt in years of profit |
| Current assets on their own | Graham G3 | Approximate with assets − liabilities, and say so |
| 10-year Treasury yield | Buffett B6 | Compare the P/E with its own 10-year average instead |

## Suggested order

1. **Lynch** is closest to the current DIP BUY logic and has the best data coverage.
2. **Ackman** is the natural "does quality improve a dip?" test.
3. **Graham** is simple, fully mechanical and a clear contrast.
4. **Buffett** and 5. **Munger** share code. Build them together and show both.

## Testing plan (to move any of them beyond "context only")

For each evaluator, write the hypothesis and its pass mark into the rules file **before** looking at the numbers,
for example: "Among DIP BUY stocks, those passing ≥ 5 of 7 Lynch checks beat those passing ≤ 3 by ≥ 3 points over 26
weeks". Run it on the tuning lists, then once on stocks not used. Use point-in-time statements (`sourceDate`, the same
look-ahead care as in the README), and report the result with its caveats, as `evidence.generated.ts` does today.
If an evaluator fails, it stays on the page as context, and the page says it was tested and didn't help.

## Known weakness, seen on the first run

The checklists mostly look backwards (10-year records, the P/E against its own history). A business whose profits
have stopped growing can therefore look "cheap and steady" to most of them: on 2026-11-28 Nike was "They agree:
worth buying" with 4 of 5, while Lynch's own check said "not growing". Read the open row, not only the summary.
This is exactly what the backtest should measure.

## Result of the test (pre-registered #10, 2026-11-29)

Both hypotheses failed: on 493 stocks over 1995–2025, stocks 4–5 checklists agreed to buy trailed the other stocks
by 2.6 points a year, and the "stay away" stocks beat them by 10 points. The numbers, the caveats (survivors) and
the per-investor context are in `tools/signal-backtest/README.md`, "Pre-registered #10". The page now says so.
