"""
Pre-registered #10 (written 2026-11-27, before the eighth list's monthly history was downloaded): among stocks that
dropped 15%+, is losing money a risk of its own, beyond how volatile the stock is?

WHY. The page sizes each DIP BUY so that its tested bad half-year (the result 1 in 10 did worse than) costs the same
as any other's, with the bad case taken from the stock's volatility group (calm, between, volatile). Two free
looks of 2026-11-27 say that a company losing money has a worse bad case than its volatility group's:
  - `explore_loss_risk_long.py`, 30 years of month-end prices of the seven lists already used for long-history
    questions: with a net loss in the last filed yearly report, the bad case was worse than with a profit by 7.9
    points among calm stocks, 10.3 between and 10.8 among volatile ones; in 1994-2007, 2008-2020 and 2021-2026, in
    the months after which the market fell, and on 6 or 7 of the 7 lists.
  - `audit_survivors_more.py`, the weekly 2022-2026 lists with 29 failed companies added: volatile DIP BUYs that
    were losing money, 1 in 10 lost 52.8% or more, against 42.9% for volatile profitable ones; on the lists of
    survivors alone the two were the same. Lists of today's companies hide this risk (the loss-makers that failed
    are missing), so a gap that shows on survivors is, if anything, understated.

REVIEWED before the download (2026-11-27, by a reviewer who ran this script on the used lists and read the raw
bars; its eight findings are answered here): the first draft's overall gap mostly measured that loss-makers are
more volatile (median 52.7% a year against 33.1%), so the main mark is now the gap INSIDE volatility fifths; the
sizing ratio is against the whole group (whose bad case the page already uses), never below 1, and estimated on
all eight lists together; drops are measured on closes, because the provider's monthly high and low are the last
trading day's, not the month's; rows that cross an unadjusted split, spin-off or a wrong series are left out by a
rule that reads no outcome; and "losing money" on the page is the same yearly-report net loss as here.

DATA (fixed before the download). The EIGHTH list (`eighth_prices_cache.json`'s 201 stocks, the 202 kept back for
#9). Its WEEKLY prices from 2020-07 on were used by #9; its monthly history has never been downloaded and its yearly
reports (`eighth_annual_cache.json`, saved for #9) have never been put beside any outcome. Monthly history from the
provider (Charts type=All), split-adjusted, with SPY, downloaded on the first run into `eighth_monthly_cache.json`.
The first whole download is the result; a later run can never change a verdict.
  Drop       = a month-end close 15%+ below the highest month-end close of the 12 months up to it.
  Clean row  = the 12 months before and the 6 after are 19 consecutive calendar months, none with a close more than
               4 times or under a quarter of the month before (an unadjusted split, merger or spin-off, or another
               company's prices; a real move that large is rare in these lists, and leaving it out can only make a
               loss-maker's bad case look milder, which works against a pass).
  Volatility = the 12 monthly returns up to that month (stdev x sqrt 12). For the test, drops are put in fifths by
               it (cut points from all the test's drops); the page's own groups are reported beside. The page
               measures volatility on 52 weekly returns; the two put a stock in the same one of the page's three
               groups 77% of the time on 2022-2026 data (the reviewer's count), which is why the consequence is ONE
               ratio for every group rather than one per group.
  Loss       = net income below 0 in the latest yearly report FILED before that month (`sourceDate`; a report
               filed more than 400 days after its year's end, or a latest year ended more than 18 months before,
               counts as no report). Profit = net income above 0. (Filing dates before 1997 are mostly the year's
               end plus 90 days, the old deadline; the reviewer judged the look-ahead risk small.)
  Result     = the close 6 months later against the entry close; "bad case" = its 10th percentile.
  Entries    = months 1994-01 .. 2019-12 only, so that every outcome ends (2020-06) before the weekly prices #9
               looked at (from 2020-07-02). 2020-2026 is reported as context and cannot change a verdict.
  Matched gap = in each volatility fifth, the loss-makers' bad case minus the profitable ones'; averaged over the
               fifths with weights = the number of loss-making drops in each.

PASS MARKS (P from resampling calendar years, as the 6-month windows overlap):
  M1  The matched gap is -2 points or worse, with P(gap >= 0) under 10%.
  M2  The matched gap is below 0 in both halves, 1994-2006 and 2007-2019.
  M3  The matched gap is below 0 in the months after which the market (SPY) fell over the 6 months.
  The test PASSES only if M1, M2 and M3 all hold. A FAIL whose 90% range reaches past -2 reads "not shown", not
  "no extra risk".
  How the mark was set, before the download: the matched gap on the used lists is -8.0 points (`--explore`). With
  a mark of -3, `--power` (100 random 201-stock lists from the used lists) passed 87% of them as seen, 34% with half
  the gap (half the loss-makers' results replaced by profitable ones' of the same year and fifth) and 0% with none.
  A 2-point worse bad case already changes a size by about 6%, so the mark was lowered to -2 to give a real effect
  of half the size a fairer chance. At -2: 87% as seen, 37% with half the gap, 0% with none (M1 alone 46% at half;
  the matched gap of one 201-stock list ranges -5.6 .. 0.0 in 8 of 10 draws at half the gap, so the limit is the
  size of one list, not the marks). So a FAIL is likely if the true effect is half of what the used lists show.

CONSEQUENCES, fixed now:
  PASS -> the page treats "losing money" (a net loss in the latest yearly report filed, from the yearly reports it
          already receives) as a risk of its own: such a DIP BUY's tested bad case is multiplied by ONE ratio, the
          loss-makers' bad case against their whole volatility fifth's, averaged over the fifths with the same
          weights, never below 1, computed on all eight lists' 1994-2019 drops together (this list decides whether
          the ratio is used; the pooled lists say how large it is, as the page's other figures pool their lists).
          A smaller size follows from the sizing rule as it stands. A stock's details say it in one line. No mark,
          no order, no new reason to sell.
  FAIL -> nothing changes on the page; the free looks stay in the README as looks.
  Either way the average is not part of this test: on lists of survivors it flatters the loss-makers.

Reported for context only: means, medians, how many fell another 20%+, the page's three volatility groups, the
gap over all drops without matching, the operating-loss version, 2020-2026.

    python backtest_loss_risk.py --explore   # the same code on the seven used lists (no download)
    python backtest_loss_risk.py --power     # pass rates on 201-stock draws from the used lists (no download)
    python backtest_loss_risk.py             # the eighth list: downloads its monthly history once, then the test
"""
import json, os, random, statistics as st, sys
from collections import defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import explore_quality_long as eq

SPY_ID = 'a23hqh'
DIP = 15
VOL_LOW, VOL_HIGH = 35, 45
FIRST, LAST = '1994-01', '2019-12'
EIGHTH_MONTHLY = os.path.join(HERE, 'eighth_monthly_cache.json')
M1_MARK, P_MARK = -2.0, 0.10
JUMP = 4.0
FIFTHS = 5
HALF = '2006'


def month_index(m):
    return int(m[:4]) * 12 + int(m[5:7])


def closes_of(bars):
    return [(m, c) for m, h, l, c in bars if c is not None and c > 0]


def clean_window(closes, t, before=12, after=6):
    """True when months t-before .. t+after are consecutive and no month's close jumps 4x up or down."""
    lo, hi = t - before, t + after
    if lo < 0 or hi >= len(closes):
        return False
    if month_index(closes[hi][0]) - month_index(closes[lo][0]) != before + after:
        return False
    for k in range(lo + 1, hi + 1):
        ratio = closes[k][1] / closes[k - 1][1]
        if ratio > JUMP or ratio < 1 / JUMP:
            return False
    return True


def build(universes, series, annual_files, horizon=6, counts=None):
    spy = dict(closes_of(series[SPY_ID]))
    rows = []
    for name, syms in universes.items():
        annual = json.load(open(os.path.join(HERE, annual_files[name]), encoding='utf-8'))
        for sym, sid in syms.items():
            closes = closes_of(series.get(sid) or [])
            stm = eq.filed_statements(annual.get(sid))
            if not stm:
                continue
            for t in range(12, len(closes) - horizon):
                month, c = closes[t]
                if month < FIRST:
                    continue
                hi = max(x[1] for x in closes[t - 11:t + 1])
                if (hi - c) / hi * 100 < DIP:
                    continue
                end = closes[t + horizon][0]
                if month not in spy or end not in spy:
                    continue
                if not clean_window(closes, t):
                    if counts is not None:
                        counts['left out'] = counts.get('left out', 0) + 1
                        counts.setdefault('stocks', set()).add(f'{name}:{sym}')
                    continue
                avail = [x for x in stm if x[1] < month]
                if not avail or month_index(month) - month_index(avail[-1][0][:7]) > eq.STALE_MONTHS:
                    continue
                ni = avail[-1][2].get('netIncome')
                f = eq.company_facts(stm, month)
                rets = [closes[k][1] / closes[k - 1][1] - 1 for k in range(t - 11, t + 1)]
                rows.append(dict(list=name, sym=f'{name}:{sym}', month=month, year=month[:4],
                                 vol=st.pstdev(rets) * 12 ** 0.5 * 100,
                                 loss=ni is not None and ni < 0, profit=ni is not None and ni > 0,
                                 oploss=bool(f) and f['opa'] is not None and f['opa'] < 0,
                                 opprofit=bool(f) and f['opa'] is not None and f['opa'] >= 0,
                                 f6=(closes[t + horizon][1] / c - 1) * 100,
                                 low6=(min(x[1] for x in closes[t + 1:t + horizon + 1]) / c - 1) * 100,
                                 mkt6=(spy[end] / spy[month] - 1) * 100))
    return rows


def p10(v):
    v = sorted(v)
    return v[len(v) // 10] if v else float('nan')


def fifth_cuts(rows):
    v = sorted(r['vol'] for r in rows)
    return [v[len(v) * k // FIFTHS] for k in range(1, FIFTHS)]


def fifth(vol, cuts):
    return sum(vol >= c for c in cuts)


def matched_gap(rows, cuts, min_n=20):
    """Weighted mean over volatility fifths of p10(loss) - p10(profit); None if no fifth has both."""
    by = defaultdict(lambda: ([], []))
    for r in rows:
        if r['loss']:
            by[fifth(r['vol'], cuts)][0].append(r['f6'])
        elif r['profit']:
            by[fifth(r['vol'], cuts)][1].append(r['f6'])
    num = den = 0
    for k, (a, b) in by.items():
        if len(a) >= min_n and len(b) >= min_n:
            num += len(a) * (p10(a) - p10(b)); den += len(a)
    return num / den if den else None


def matched_ratio(rows, cuts, min_n=20):
    """Weighted mean over fifths of p10(loss) / p10(whole fifth), never below 1."""
    by = defaultdict(lambda: ([], []))
    for r in rows:
        k = fifth(r['vol'], cuts)
        by[k][1].append(r['f6'])
        if r['loss']:
            by[k][0].append(r['f6'])
    num = den = 0
    for k, (a, allv) in by.items():
        if len(a) >= min_n and p10(allv) < 0:
            num += len(a) * (p10(a) / p10(allv)); den += len(a)
    return max(1.0, num / den) if den else 1.0


def boot(rows, cuts, n=2000, seed=10):
    years = defaultdict(list)
    for r in rows:
        years[r['year']].append(r)
    keys = sorted(years); rng = random.Random(seed); d = []
    for _ in range(n):
        g = matched_gap([x for y in (rng.choice(keys) for _ in keys) for x in years[y]], cuts)
        if g is not None:
            d.append(g)
    d.sort()
    return d[int(.05 * len(d))], d[int(.95 * len(d))], sum(x >= 0 for x in d) / len(d)


def verdict_of(test, n_boot=2000):
    cuts = fifth_cuts(test)
    g = matched_gap(test, cuts)
    lo, hi, p = boot(test, cuts, n_boot)
    h1 = matched_gap([r for r in test if r['year'] <= HALF], cuts)
    h2 = matched_gap([r for r in test if r['year'] > HALF], cuts)
    fell = matched_gap([r for r in test if r['mkt6'] < 0], cuts)
    m1 = g is not None and g <= M1_MARK and p < P_MARK
    m2 = h1 is not None and h2 is not None and h1 < 0 and h2 < 0
    m3 = fell is not None and fell < 0
    return dict(cuts=cuts, gap=g, lo=lo, hi=hi, p=p, h1=h1, h2=h2, fell=fell, m1=m1, m2=m2, m3=m3,
                verdict='PASS' if m1 and m2 and m3 else 'FAIL')


def line(label, xs):
    if not xs:
        print(f"  {label:40} n=0"); return
    v = [r['f6'] for r in xs]
    print(f"  {label:40} n={len(xs):6} from {len({r['sym'] for r in xs}):4} stocks: mean {st.mean(v):+6.1f}% median "
          f"{st.median(v):+6.1f}% bad case {p10(v):+6.1f}% fell 20%+ {sum(r['low6'] <= -20 for r in xs) / len(xs):4.0%}")


def evaluate(rows, title):
    test = [r for r in rows if FIRST <= r['month'] <= LAST]
    print(f"\n== {title}: {len({r['sym'] for r in test})} stocks, {len(test)} drops, entries {FIRST} .. {LAST} ==")
    v = verdict_of(test)
    loss = [r for r in test if r['loss']]; prof = [r for r in test if r['profit']]
    line("all drops, net loss", loss); line("all drops, profit", prof)
    print(f"  volatility fifths cut at {', '.join(f'{c:.0f}%' for c in v['cuts'])} a year")
    for k in range(FIFTHS):
        a = [r for r in loss if fifth(r['vol'], v['cuts']) == k]; b = [r for r in prof if fifth(r['vol'], v['cuts']) == k]
        print(f"    fifth {k + 1}: loss n={len(a):5} bad case {p10([r['f6'] for r in a]):+6.1f}% | profit n={len(b):6} bad case {p10([r['f6'] for r in b]):+6.1f}%")
    print(f"\n  M1 matched gap {v['gap']:+.1f} pts (mark {M1_MARK:+.0f}), 90% CI [{v['lo']:+.1f}, {v['hi']:+.1f}], P(gap >= 0) {v['p']:.1%} -> {'yes' if v['m1'] else 'no'}")
    print(f"  M2 1994-{HALF} {v['h1']:+.1f}, {int(HALF) + 1}-2019 {v['h2']:+.1f} -> {'yes' if v['m2'] else 'no'}")
    print(f"  M3 months after which the market fell {v['fell']:+.1f} -> {'yes' if v['m3'] else 'no'}")
    print(f"\n  Pre-registered #10 (losing money is a risk of its own): {v['verdict']}")
    if v['verdict'] == 'FAIL' and v['lo'] < M1_MARK:
        print("  (the 90% range reaches past the mark: read as 'not shown', not 'no extra risk')")
    print(f"  ratio on this list (loss-makers' bad case / whole fifth's, weighted, at least 1): {matched_ratio(test, v['cuts']):.2f}")

    print("\n  Context only:")
    for label, vf in (("calm (under 35%)", lambda x: x < VOL_LOW), ("between (35-45%)", lambda x: VOL_LOW <= x < VOL_HIGH),
                      ("volatile (45%+)", lambda x: x >= VOL_HIGH)):
        a = [r for r in loss if vf(r['vol'])]; b = [r for r in prof if vf(r['vol'])]
        line(f"{label}, net loss", a); line(f"{label}, profit", b)
    print(f"  unmatched gap over all drops: {p10([r['f6'] for r in loss]) - p10([r['f6'] for r in prof]):+.1f} pts")
    ol = [r for r in test if r['oploss']]; op = [r for r in test if r['opprofit']]
    print(f"  operating loss instead of net loss, unmatched: {p10([r['f6'] for r in ol]) - p10([r['f6'] for r in op]):+.1f} pts")
    late = [r for r in rows if r['month'] > LAST]
    if late:
        g = matched_gap(late, v['cuts'])
        print(f"  2020-2026 entries (not part of the test): matched gap {g:+.1f} pts" if g is not None else "  2020-2026: too few")
    return v


def power(rows, draws=100, size=201, seed=3):
    """Pass rates on random 201-stock lists drawn from the used lists: as seen, with half the gap, with none."""
    test = [r for r in rows if FIRST <= r['month'] <= LAST]
    by_stock = defaultdict(list)
    for r in test:
        by_stock[r['sym']].append(r)
    stocks = sorted(by_stock); rng = random.Random(seed)
    cells = defaultdict(list)                     # year x fifth -> profitable results, for diluting
    cuts_all = fifth_cuts(test)
    for r in test:
        if r['profit']:
            cells[(r['year'], fifth(r['vol'], cuts_all))].append(r['f6'])
    out = {'as seen': 0, 'half': 0, 'none': 0}
    parts, gaps = {}, {}
    for _ in range(draws):
        sample = [x for s in rng.sample(stocks, size) for x in by_stock[s]]
        for scen in out:
            rs = sample
            if scen != 'as seen':
                share = 0.5 if scen == 'half' else 1.0
                rs = []
                for r in sample:
                    pool = cells.get((r['year'], fifth(r['vol'], cuts_all)))
                    if r['loss'] and pool and rng.random() < share:
                        r = dict(r, f6=rng.choice(pool))   # a loss-maker's result drawn from profitable ones like it
                    rs.append(r)
            v = verdict_of(rs, n_boot=100)
            out[scen] += v['verdict'] == 'PASS'
            for m in ('m1', 'm2', 'm3'):
                parts[(scen, m)] = parts.get((scen, m), 0) + bool(v[m])
            gaps.setdefault(scen, []).append(v['gap'])
    print(f"\nPower on {draws} random {size}-stock lists from the used lists (entries {FIRST}..{LAST}): "
          + ', '.join(f"{k}: {v / draws:.0%} pass" for k, v in out.items()))
    for scen in out:
        g = sorted(x for x in gaps[scen] if x is not None)
        print(f"  {scen:8} M1 {parts[(scen, 'm1')] / draws:4.0%}  M2 {parts[(scen, 'm2')] / draws:4.0%}  "
              f"M3 {parts[(scen, 'm3')] / draws:4.0%}  | matched gap median {g[len(g) // 2]:+.1f}, middle 80% {g[len(g) // 10]:+.1f} .. {g[9 * len(g) // 10]:+.1f}")


def load_eighth():
    if os.path.exists(EIGHTH_MONTHLY):
        return json.load(open(EIGHTH_MONTHLY, encoding='utf-8'))
    import importlib.util
    spec = importlib.util.spec_from_file_location('bt', os.path.join(HERE, 'backtest.py'))
    bt = importlib.util.module_from_spec(spec); spec.loader.exec_module(bt)
    ids = json.load(open(os.path.join(HERE, 'eighth_prices_cache.json'), encoding='utf-8'))['ids']
    out = {'universes': {'eighth': ids}, 'series': {}}
    want = sorted(set(ids.values()) | {SPY_ID})
    for i in range(0, len(want), 15):
        for c in bt.flat(bt.get(f"https://assets.msn.com/service/Finance/Charts?{bt.Q}&ids={','.join(want[i:i + 15])}&type=All")):
            if isinstance(c, dict) and c.get('series'):
                s = c['series']
                out['series'][c['instrumentId']] = [(t[:7], h, l, p) for t, h, l, p in
                                                    zip(s['timeStamps'], s.get('pricesHigh') or s['prices'],
                                                        s.get('pricesLow') or s['prices'], s['prices'])
                                                    if p is not None and p > 0]
    got = sum(1 for sid in ids.values() if out['series'].get(sid))
    if SPY_ID not in out['series'] or got < 0.9 * len(ids):
        sys.exit(f"thin download ({got} of {len(ids)} stocks, SPY {'yes' if SPY_ID in out['series'] else 'no'}): nothing saved, no result")
    json.dump(out, open(EIGHTH_MONTHLY, 'w', encoding='utf-8'))
    return out


if __name__ == '__main__':
    counts = {}
    if '--explore' in sys.argv or '--power' in sys.argv:
        universes, series = eq.load()
        rows = build(universes, series, eq.ANNUAL, counts=counts)
        print(f"left out by the clean-row rule: {counts.get('left out', 0)} drops of {len(counts.get('stocks', ()))} stocks")
        if '--power' in sys.argv:
            power(rows)
        else:
            evaluate(rows, 'EXPLORATION on the seven used lists')
        sys.exit(0)
    data = load_eighth()
    print(f"eighth list: {len(data['universes']['eighth'])} stocks, monthly history for "
          f"{sum(1 for sid in data['universes']['eighth'].values() if data['series'].get(sid))}")
    rows = build(data['universes'], data['series'], {'eighth': 'eighth_annual_cache.json'}, counts=counts)
    print(f"left out by the clean-row rule: {counts.get('left out', 0)} drops of {len(counts.get('stocks', ()))} stocks")
    v = evaluate(rows, 'PRE-REGISTERED #10, the eighth list')
    ratio, pooled_stocks = 1.0, 0
    if v['verdict'] == 'PASS':
        universes, series = eq.load()
        pooled = [r for r in build(universes, series, eq.ANNUAL) + rows if FIRST <= r['month'] <= LAST]
        ratio, pooled_stocks = matched_ratio(pooled, fifth_cuts(pooled)), len({r['sym'] for r in pooled})
        print(f"\nThe ratio the page would use, all eight lists' 1994-2019 drops together "
              f"({pooled_stocks} stocks): {ratio:.2f}")
    # Recorded for the page (see quoted.py; added after the first run, which it repeats to the decimal). The
    # verdict was fixed by the first whole download; a re-run reads the same saved prices.
    test = [r for r in rows if FIRST <= r['month'] <= LAST]
    import quoted
    quoted.put('lossRisk', dict(
        verdict=v['verdict'], listStocks=len(data['universes']['eighth']), stocks=len({r['sym'] for r in test}),
        drops=len(test), fromYear=int(FIRST[:4]), toYear=int(LAST[:4]), mark=M1_MARK,
        gap=v['gap'], low=v['lo'], high=v['hi'], p=v['p'], halves=[v['h1'], v['h2']], marketFell=v['fell'],
        lossBadCase=p10([r['f6'] for r in test if r['loss']]), profitBadCase=p10([r['f6'] for r in test if r['profit']]),
        ratio=ratio, pooledStocks=pooled_stocks))
