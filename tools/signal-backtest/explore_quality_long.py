"""
A free look, NOT a test (2026-11-27): on 30 years of month-end prices of the SEVEN lists already used for
long-history questions, does something about the company (from its yearly reports, as filed) tell the stocks that
dropped and then did well from the ones that did not? And does a different strategy than buying drops do better?

The owner asked to "continue researching - if the strategy needs to be changed or a new one established,
experiment with that as well". The research note `reports/Improving the buy and sell signal.md` (kept on this
computer) put profitability first, share issuance second and asset growth third. This look is the exploration
step of the project's workflow: whatever is chosen from it is to be written down and tested once on the eighth
list's 30 years, whose monthly prices have never been downloaded. Nothing here is recorded or shown in the app.

How to read it, written before the first run:
  - Every comparison is inside the same month and the same list: a group against every drop (or every stock) of
    that list in that month, so the market's own swings and the survivor bias of each list act on both sides.
    Each month counts the same; P is from resampling calendar years (overlapping 6-month windows).
  - A candidate is worth pre-registering only if its gap over every drop is positive on most of the seven lists,
    in both halves of 1994-2020, in the months after which the market fell, and on the typical (median) result,
    not only the average. Survivor lists flatter buying drops (the companies that fell and then failed are
    missing), so a strategy that does NOT buy drops and still wins here is the more robust finding.

    python explore_quality_long.py
"""
import json, os, random, statistics as st, sys
from collections import defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
SPY_ID = 'a23hqh'
ANNUAL = {'tuning': 'annual_cache.json', 'holdout': 'holdout_annual_cache.json',
          'validation': 'validation_annual_cache.json', 'midcap': 'midcap_annual_cache.json',
          'fresh': 'fresh_annual_cache.json', 'sixth': 'sixth_annual_cache.json',
          'seventh': 'seventh_annual_cache.json'}
DIP = 15
STALE_MONTHS = 18
LATE_FILING_DAYS = 400


def months_between(a, b):
    return (int(b[:4]) * 12 + int(b[5:7])) - (int(a[:4]) * 12 + int(a[5:7]))


def days_between(a, b):
    from datetime import date
    try:
        return (date.fromisoformat(b[:10]) - date.fromisoformat(a[:10])).days
    except ValueError:
        return None


def filed_statements(annual_rec):
    """Statements with an end date and a filing date no more than LATE_FILING_DAYS after it, sorted by end date."""
    out = []
    for s in (annual_rec or {}).values():
        end, filed = (s.get('endDate') or '')[:10], (s.get('sourceDate') or '')[:10]
        if not end or not filed:
            continue
        lag = days_between(end, filed)
        if lag is None or lag < 0 or lag > LATE_FILING_DAYS:
            continue
        out.append((end, filed[:7], s))
    return sorted(out, key=lambda x: x[0])


def company_facts(statements, month):
    """Facts from the two latest yearly reports filed BEFORE `month` (YYYY-MM), or None."""
    avail = [x for x in statements if x[1] < month]
    if len(avail) < 2 or months_between(avail[-1][0][:7], month) > STALE_MONTHS:
        return None
    cur, prev = avail[-1][2], avail[-2][2]
    assets, passets = cur.get('assets'), prev.get('assets')
    if not assets or assets <= 0:
        return None
    f = {}
    oi = cur.get('operatingIncome')
    f['opa'] = oi / assets if oi is not None else None
    liab = cur.get('liabilities')
    eq = assets - liab if liab is not None else None
    f['ope'] = oi / eq if oi is not None and eq and eq > 0 else None
    ni = cur.get('netIncome')
    f['profit'] = ni > 0 if ni is not None else None
    f['ag'] = assets / passets - 1 if passets and passets > 0 else None
    sh, psh = cur.get('sharesOutstanding'), prev.get('sharesOutstanding')
    iss = sh / psh - 1 if sh and psh and psh > 0 else None
    f['iss'] = iss if iss is not None and -0.3 < iss < 0.4 else None   # outside: most likely a split
    rv, prv = cur.get('revenue'), prev.get('revenue')
    f['revg'] = rv / prv - 1 if rv and prv and prv > 0 else None
    return f


def load():
    a = json.load(open(os.path.join(HERE, 'monthly_cache.json'), encoding='utf-8'))
    b = json.load(open(os.path.join(HERE, 'several_monthly_cache.json'), encoding='utf-8'))
    series = dict(a['series']); series.update(b['series'])
    universes = dict(a['universes']); universes.update(b['universes'])
    return universes, series


def build(universes, series, horizon=6):
    spy = {r[0]: r[3] for r in series[SPY_ID]}
    spy_months = sorted(spy)
    rows = []
    for name, syms in universes.items():
        annual = json.load(open(os.path.join(HERE, ANNUAL[name]), encoding='utf-8'))
        for sym, sid in syms.items():
            bars = series.get(sid) or []
            stm = filed_statements(annual.get(sid))
            if not stm:
                continue
            for t in range(12, len(bars) - horizon):
                month, c = bars[t][0], bars[t][3]
                if month < '1994-01' or month not in spy:
                    continue
                f = company_facts(stm, month)
                if f is None:
                    continue
                hi = max(x[1] for x in bars[t - 11:t + 1])
                i = spy_months.index(month)
                if i + horizon >= len(spy_months):
                    continue
                rets = [bars[k][3] / bars[k - 1][3] - 1 for k in range(t - 11, t + 1) if bars[k - 1][3] > 0]
                rows.append(dict(list=name, sym=f'{name}:{sym}', month=month, year=month[:4],
                                 vol=st.pstdev(rets) * 12 ** 0.5 * 100 if len(rets) >= 10 else None,
                                 low6=(min(x[3] for x in bars[t + 1:t + horizon + 1]) / c - 1) * 100,
                                 dd=(hi - c) / hi * 100, mom=(bars[t - 1][3] / bars[t - 12][3] - 1) * 100,
                                 f6=(bars[t + horizon][3] / c - 1) * 100,
                                 mkt6=(spy[spy_months[i + horizon]] / spy[month] - 1) * 100, **f))
    return rows


def ge(x, k):
    return x is not None and x >= k


def le(x, k):
    return x is not None and x <= k


def by_cell(rows):
    cells = defaultdict(list)
    for r in rows:
        cells[(r['list'], r['month'])].append(r)
    return cells


def month_gaps(cells, pick, base, min_n=3):
    """(list, month, gap, market6, group's rows) for every cell with min_n in the group and in the base."""
    out = []
    for (lst, month), xs in cells.items():
        b = [r for r in xs if base(r, xs)]
        g = [r for r in b if pick(r, xs)]
        if len(g) >= min_n and len(b) >= min_n:
            out.append((lst, month, st.mean(r['f6'] for r in g) - st.mean(r['f6'] for r in b),
                        st.median(r['f6'] for r in g) - st.median(r['f6'] for r in b), xs[0]['mkt6'], g))
    return out


def year_boot(gaps, n=1000, seed=7):
    years = defaultdict(list)
    for x in gaps:
        years[x[1][:4]].append(x[2])
    keys = sorted(years); rng = random.Random(seed); ms = []
    for _ in range(n):
        v = [g for k in (rng.choice(keys) for _ in keys) for g in years[k]]
        ms.append(st.mean(v))
    return sum(m <= 0 for m in ms) / len(ms)


def show(label, gaps):
    if len(gaps) < 24:
        print(f"{label:58} too few months"); return
    g = [x[2] for x in gaps]
    h1 = [x[2] for x in gaps if x[1] <= '2007-12']
    h2 = [x[2] for x in gaps if '2008-01' <= x[1] <= '2020-12']
    h3 = [x[2] for x in gaps if x[1] >= '2021-01']
    down = [x[2] for x in gaps if x[4] < 0]
    lists = defaultdict(list)
    for x in gaps:
        lists[x[0]].append(x[2])
    pos_lists = sum(st.mean(v) > 0 for v in lists.values())
    picked = [r['f6'] for x in gaps for r in x[5]]
    p10 = sorted(picked)[len(picked) // 10]
    print(f"{label:58} gap {st.mean(g):+5.1f} med-gap {st.mean(x[3] for x in gaps):+5.1f} ahead {sum(v > 0 for v in g) / len(g):4.0%} "
          f"P {year_boot(gaps):5.1%} | 94-07 {st.mean(h1) if h1 else float('nan'):+5.1f} 08-20 {st.mean(h2) if h2 else float('nan'):+5.1f} "
          f"21-26 {st.mean(h3) if h3 else float('nan'):+5.1f} mkt-fell {st.mean(down) if down else float('nan'):+5.1f} | "
          f"lists+ {pos_lists}/{len(lists)} | picks mean {st.mean(picked):+5.1f} p10 {p10:+5.1f} n {len(picked)}")


if __name__ == '__main__':
    universes, series = load()
    rows = build(universes, series)
    print(f"{len({r['sym'] for r in rows})} stocks, {len(rows)} stock-months, {min(r['month'] for r in rows)} .. {max(r['month'] for r in rows)}")
    cells = by_cell(rows)

    memo = {}

    def med(xs, k):
        key = ('med', id(xs), k)
        if key not in memo:
            v = sorted(r[k] for r in xs if r[k] is not None)
            memo[key] = v[len(v) // 2] if v else None
        return memo[key]

    def mom_cut(xs):
        key = ('mom', id(xs))
        if key not in memo:
            v = sorted(x['mom'] for x in xs)
            memo[key] = v[(2 * len(v)) // 3]
        return memo[key]

    drop = lambda r, xs: r['dd'] >= DIP
    anyone = lambda r, xs: True

    print("\n== Among stocks that dropped 15%+: the group against every drop of the same list and month ==")
    cands = [
        ("operating profit / assets >= 10%", lambda r, xs: ge(r['opa'], .10)),
        ("operating profit / assets >= 5%", lambda r, xs: ge(r['opa'], .05)),
        ("operating profit / assets in the top half of the drops", None),
        ("operating profit / equity >= 15%", lambda r, xs: ge(r['ope'], .15)),
        ("made a profit last year", lambda r, xs: r['profit'] is True),
        ("shares outstanding not up (buyback or flat)", lambda r, xs: le(r['iss'], 0)),
        ("shares outstanding down 1%+", lambda r, xs: le(r['iss'], -0.01)),
        ("shares up 3%+ (issuing)", lambda r, xs: ge(r['iss'], .03)),
        ("assets grew under 5%", lambda r, xs: le(r['ag'], .05)),
        ("assets grew 20%+", lambda r, xs: ge(r['ag'], .20)),
        ("sales grew 15%+ (the #4 stand-in, for reference)", lambda r, xs: ge(r['revg'], .15)),
        ("op/assets >= 10% and shares not up", lambda r, xs: ge(r['opa'], .10) and le(r['iss'], 0)),
        ("op/assets >= 10% and sales grew 15%+", lambda r, xs: ge(r['opa'], .10) and ge(r['revg'], .15)),
        ("op/assets < 0 (operating loss)", lambda r, xs: r['opa'] is not None and r['opa'] < 0),
    ]
    for label, fn in cands:
        if fn is None:
            drops_of = {}

            def fn(r, xs):
                if id(xs) not in drops_of:
                    drops_of[id(xs)] = [x for x in xs if x['dd'] >= DIP]
                m = med(drops_of[id(xs)], 'opa')
                return m is not None and ge(r['opa'], m)
        show(label, month_gaps(cells, fn, drop))

    print("\n== Other strategies: the group against EVERY stock of the same list and month ==")
    alts = [
        ("every drop of 15%+ (the app's starting point)", lambda r, xs: r['dd'] >= DIP),
        ("drop 15%+ and op/assets >= 10%", lambda r, xs: r['dd'] >= DIP and ge(r['opa'], .10)),
        ("within 5% of its 12-month high", lambda r, xs: r['dd'] < 5),
        ("within 5% of its high and op/assets >= 10%", lambda r, xs: r['dd'] < 5 and ge(r['opa'], .10)),
        ("op/assets >= 10% (any stock)", lambda r, xs: ge(r['opa'], .10)),
        ("op/assets >= 10% and shares not up (any stock)", lambda r, xs: ge(r['opa'], .10) and le(r['iss'], 0)),
        ("past-year rise in the top third of its list", None),
        ("top third by past-year rise and op/assets >= 10%", None),
    ]
    for label, fn in alts:
        if fn is None:
            both = label.startswith('top third')
            def fn(r, xs, both=both):
                return r['mom'] >= mom_cut(xs) and (ge(r['opa'], .10) if both else True)
        show(label, month_gaps(cells, fn, anyone))
