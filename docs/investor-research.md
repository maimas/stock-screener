# Borrowing their brains: what the research and our data say

Written 2026-11-29, after pre-registered #10 (`tools/signal-backtest/README.md`) found that agreement among the five
checklists on /investors did not pick better stocks. Goal: find where these investors' ideas can still help capture
gains, and what to test next. Nothing here is advice. The numbers marked **free look** come from
`tools/signal-backtest/explore_investors.py`. They were chosen after #10 on the same stocks, so none of them can ship.

## 1. What actually earned these investors their returns

| Investor | What the evidence says the returns came from | Can a screen copy it? |
|---|---|---|
| **Buffett** | Frazzini, Kabiller & Pedersen, *Buffett's Alpha* (FAJ 2018): Berkshire's stocks were **safe (low beta), cheap, high-quality and large**. Once those traits are accounted for, the stock-picking "alpha" disappears. The rest came from **leverage of about 1.7 to 1**, much of it cheap insurance float, held for decades without being forced to sell. A rules-based copy matched his returns. | The stock traits, yes. The cheap leverage and the patience, no. A quality screen without leverage gives a **safer** portfolio, not a richer one. |
| **Munger** | The same quality tilt, plus heavy concentration and very long holding ("the big money is in the waiting"). Novy-Marx (2013) showed profitability predicts returns about as well as cheapness does. Medhat & Novy-Marx (2025) argue profitability explains most of "quality" investing. | Profitability, yes. The judgment about which few businesses to concentrate in, no. |
| **Graham** | Cheapness and balance-sheet safety, at its best in **small, ignored companies** (net-nets). Piotroski's F-score (2000) is the best-known follow-on. It weakened in the US after 2000 but still works in international studies (Walkshäusl 2020). | Yes, but the edge sat mostly in small caps that this app's lists don't hold. |
| **Lynch** | Earnings growth at a fair price, plus his own fieldwork ("the stock follows the earnings"). He held hundreds of stocks and traded a lot. The quantitative side lives on as growth-at-a-reasonable-price and earnings-surprise effects. | The price-against-growth part, yes. The fieldwork, no. |
| **Ackman** | A few large, simple, cash-generating companies bought when out of favour, plus **activism**: he pushes for change. That has meant big wins and big losses (Valeant, Herbalife). | The screen, yes. The catalyst he creates, no. |

Two general findings apply to all of them:
- **Published rules fade.** McLean & Pontiff (JF 2016) found that published return predictors lose about a third of their excess return after publication, though not all of it. Greenblatt's Magic Formula (a Buffett and Munger-style screen) and the F-score both show this decay after 2000.
- **Copying the real trades worked for a while.** Copying Berkshire's disclosed holdings from its 13F filings earned about 6% a year above the market in 1980–2006 (Hughes et al.). A later student study found nothing in 2014–2017. 13F filings arrive up to 45 days after the quarter ends.

Buffett's own advice to people who don't analyse businesses full-time is a low-cost S&P 500 index fund (2013 letter).
That's worth keeping in mind as the benchmark any of this has to beat.

## 2. What our 30 years of data show (free look, 493 surviving stocks, 1995–2025)

| Group | Return vs other stocks, 12 months | Same, over 3 years | Bad case (1 in 10) | Fell 30%+ within the year | Avg. when the market fell |
|---|---|---|---|---|---|
| All stocks | 0 | 0 | −24.8% | 14.2% | −3.7% |
| Buffett likes | −3.5 pts | −8.3 | **−20.2%** | **9.9%** | −2.6% |
| Munger likes | −2.5 pts | −10.7 | **−20.8%** | **10.6%** | −3.1% |
| 4–5 agree to buy | −2.6 pts | −7.8 | −22.9% | 13.4% | **+1.1%** |
| Lynch likes | +0.1 pts | −3.2 | −24.5% | 14.9% | −1.0% |
| Lynch avoids | **−5.1 pts** | −16.3 | −20.7% | 9.9% | −4.9% |
| A dip (≥15% below high) | +2.7 pts | +19.5 | −31.2% | 20.6% | −3.9% |
| A dip that Lynch likes | +2.2 pts | +5.5 | −27.4% | 19.1% | +2.2% |

What this says:

1. **Their ideas protect more than they earn.** The stocks Buffett's and Munger's checklists liked fell 30% or more
   about a third less often (10% against 14%), and their bad year was about 4–5 points milder. They paid for it with
   about 3 points a year less return. That matches *Buffett's Alpha*: a quality tilt is a low-risk tilt. Buffett
   turned it into high returns with leverage and decades of patience.
2. **Waiting longer didn't help on these stocks.** The gaps grew over 3 years instead of shrinking. Part of that
   is the list itself: these are companies that exist today, so a weak company from 1998 is on it only because it
   later did very well, and that effect grows with time.
3. **Lynch's "avoid" was the only steady signal.** The stocks his checklist avoided (expensive for their growth)
   trailed the other stocks in all seven periods from 1995 to 2025, by 2 to 10 points a year. Lynch's "likes"
   roughly matched the rest.
4. **Survivors bias everything here against quality.** Companies that went bankrupt aren't in the data, so the
   real bad cases of the "avoid" stocks were worse than shown. The protection is probably understated and the
   return cost overstated. The data source only has companies that still trade, so this can't be fully fixed.

## 3. How to use their wisdom to capture gains: ideas worth testing

Each idea needs its own pre-registered test on stocks not used to find it, like every rule in this app.

| # | Idea | Why it could capture gains | What the test needs |
|---|---|---|---|
| A | **Copy the trades of the investors who are still active.** New positions in Berkshire's and Pershing Square's 13F filings, bought on the filing date and held a year or more. | This borrows their actual brains, not a checklist. Historical evidence was strong (about 6% a year in 1980–2006), with weaker signs lately. | Free 13F data from SEC EDGAR, since about 1999. The SEC asks automated users to identify themselves with a contact, so you would choose what to send. |
| B | **Quality as a safety check inside DIP BUY.** Prefer dips that Buffett's or Munger's checklist likes. | Fits the app's own goal ("reduce the risk and not lose money"). Fewer 30% falls means the per-stock loss limit allows a larger position for the same risk. | A pre-registered test of the bad cases (not the average return) on the next fresh list. |
| C | **Lynch's "avoid" as a filter.** Don't buy what Lynch's checklist avoids (expensive for its growth). | The steadiest pattern in the data, across all seven periods. | A pre-registered test on fresh stocks. Data on today's fund ownership and dividends would let all of Lynch's checks run. |
| D | **Fix the survivor problem first.** Rebuild S&P 500 membership month by month from the public list of index changes. | Every result above leans against quality because the failures are missing. | Membership changes are public; prices for companies that no longer trade are not in our source, so some of the bias remains. |

Recommended order: **A** first (closest to "borrow their brain", and fully testable), then **B** (directly serves the
app's loss limit), then **C**.

## Sources

- Frazzini, Kabiller, Pedersen, *Buffett's Alpha*, FAJ 2018: [NBER w19681](https://www.nber.org/papers/w19681), [SSRN](https://papers.ssrn.com/abstract=3197185)
- Novy-Marx, *The Other Side of Value: The Gross Profitability Premium*: [NBER w15940](https://www.nber.org/papers/W15940)
- McLean & Pontiff, *Does Academic Research Destroy Stock Return Predictability?*, JF 2016: [paper](https://Www.Gwern.net/doc/economics/2016-mclean.pdf)
- Piotroski F-score internationally, Walkshäusl 2020: [paper](https://epub.uni-regensburg.de/44019/); US decay: [CXO summary](https://www.cxoadvisory.com/fundamental-valuation/revisiting-performance-of-piotroskis-fscore/)
- Magic Formula out of sample: [Quantpedia](https://quantpedia.com/out-of-sample-test-of-formula-investing-strategies/)
- Mimicking Berkshire's 13F holdings: [CXO summary of Hughes et al.](https://www.cxoadvisory.com/?p=7307), [2014–2017 student study](https://thesis.eur.nl/pub/49468/)

## 4. Results of the tests (2026-11-29)

| Idea | Test | Result |
|---|---|---|
| A. Copy Berkshire's and Pershing Square's new buys | #13, 80 buys 2013–2025 | **Failed**: the typical copy trailed the market by 6.8 points over a year; only 32 of 80 beat it |
| B. Prefer dips that Buffett or Munger likes | #11, 474 fresh stocks | **Passed**: 20.5% of them fell another 30%+ within a year, against 28.5% of other dips; they also earned less (17% against 24% a year) |
| C. Lynch's "avoid" as a filter | #12, 474 fresh stocks | **Passed**: those stocks trailed the others by 6.7 points a year |

So the usable lessons are: **Buffett and Munger help you lose less** (at a cost in return), and **Lynch helps you
avoid paying too much for slow growth**. Neither creates gains on its own, and copying the famous names' trades
did not either. Details and limits: `tools/signal-backtest/README.md`, "Pre-registered #11, #12, #13".
