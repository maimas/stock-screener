# Research signals (the Signals page, /signals)

Untested in this app. The page shows signals that held up out of sample in published studies; none has been through
the app's own pre-registered tests (tools/signal-backtest). The page says so at the top. Not investment advice.
The test of the score is planned and not run: pre-registered #14 in `tools/signal-backtest/README.md` says what it asks,
which parts of the score are in it and what would count as a pass.

## What the page shows

- **Market backdrop** (from FRED, the St. Louis Fed's public data, through the `/fred` route in `proxy.conf.json`).
  Four warning signs: credit (Baa spread `BAA10Y` up more than 1 point in 3 months, or above its 10-year 80th
  percentile), the yield curve (`T10Y3M` averaged below 0 over 3 months), jobs (`SAHMREALTIME` at 0.5 or more), and
  panic (the market down over 12 months and `VIXCLS` above its 10-year 80th percentile). None on: Calm; one: Caution;
  two or more, or panic alone: Stress. A sign whose series did not come is unknown, not off. The backdrop sets the
  score's weights; it is a warning, not a market-timing call.
- **Score, 0-100**: where a stock stands among the stocks loaded. Five parts (sleeves), each the average of its
  figures' sector-neutral percentile ranks (sectors with fewer than 10 stocks rank against the whole list), figures
  clipped at the 1st/99th percentile first. A part needs half its figures; the score needs three parts.

  | Part | Calm | Caution | Stress | Figures (from MSN) |
  | --- | --- | --- | --- | --- |
  | Momentum | 25 | 25 | 12.5 | 12-1 month price change; price / 52-week high |
  | Quality | 25 | 30 | 35 | gross margin x sales / assets; operating cash / assets; safety (debts / assets, swings of yearly ROA) |
  | Value | 20 | 15 | 20 | EBITDA / EV; E/P; B/M (free cash / EV: no data) |
  | Expectations | 15 | 15 | 15 | no data: forecast revisions need a paid source, insider buying needs Form 4 |
  | Capital | 15 | 15 | 17.5 | change in shares; growth of assets (days to cover: no data) |

  Weights are fixed and round on purpose. Do not fit them to a backtest. Expectations has no data, so the other parts'
  weights are rescaled.
- **Left out before scoring**: price $5 or less, market value $300M or less, $2M a day of trading or less; then the 5%
  of the list (10% in Stress) with the most signs of distress (Campbell-Hilscher-Szilagyi inputs the data allows: debt,
  losses, a weak year against the market, swings, small size, price-to-book, a low price; their cash input is missing).
- **Swing now**: RiskMetrics volatility (lambda 0.94) of daily log returns, annualised; a ▲ when it is a quarter above
  the year's own volatility.
- **What moves it**: 156 weeks of excess returns regressed on the market's excess return and the weekly changes in the
  10-year yield (`DGS10`), the Baa spread, oil (`DCOILWTICO`, log) and the dollar (`DTWEXBGS`, log); cash is the
  3-month bill (`DTB3`). A link is named only where |t| > 2. The past, not a forecast.
- **Piotroski**: the 7 of his 9 tests this data allows (the current ratio and gross margin changes are missing).

## Known limits

- The data is today's, not point-in-time; the list is today's companies. Nothing here is a backtest.
- Units of `ebit`, `depreciation` and `enterpriseValue` are read against sales and market value (`toDollars`).
- Share counts may not be split-adjusted: a split between the two reports is taken out, and a change beyond +50% / -33%
  is not trusted.
- Ranks are relative to the list loaded: score a list of at least a few dozen stocks.

## Code

`src/app/signals/research-signals.ts` (all the math, with `research-signals.spec.ts` checked against a Python
reference), `src/app/api/fred.ts` and `src/app/signals/fred.service.ts` (FRED), `src/app/signals/signals.component.*`
(the page).

## Next, in order

1. Run pre-registered #14 (`tools/signal-backtest/README.md`, written 2027-01-01) once, as written, before showing the
   score beside the plan. It stops if `research-signals.ts` has changed since.
2. Add the missing data: forecast revisions (paid), Form 4 insider buys and FINRA short interest (both free).
3. Kalman-filtered betas and an HMM regime as challengers to the fixed rules.
