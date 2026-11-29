"""
Audit (2026-11-27): does the test of "growing" see the future?

`fundamentals()` builds the EPS outlook on a dip date from the NEXT quarter's `EpsForecast` in the earnings history.
That stored forecast is the consensus the quarter's surprise is measured against (EpsSurprise = EpsActual -
EpsForecast in 99.2% of quarters), i.e. the consensus as it stood at the report, up to ~13 weeks after the dip date.
The live page only sees the consensus of the day. This script re-runs the shipped comparison (DIP BUY = dipped 15%+
and growing, against every dip, 26 weeks) on the six out-of-sample lists the app quotes, with versions of "growing"
that cannot see ahead, and prints them beside the tested one. It is an audit of a shipped test: it adds no rule,
records nothing (no quoted.py) and downloads nothing (it stops if a cache is missing).

    python audit_lookahead.py
"""
import importlib.util, os, random, statistics as st, sys
from collections import defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('bt', os.path.join(HERE, 'backtest.py'))
bt = importlib.util.module_from_spec(spec); spec.loader.exec_module(bt)
sys.path.insert(0, HERE)
import quality_rules as q

LISTS = ('holdout', 'validation', 'midcap', 'fresh', 'sixth', 'seventh')


def load_list(name):
    files = [os.path.join(HERE, f'{name}_{k}_cache.json') for k in ('prices', 'earn', 'annual')]
    missing = [f for f in files if not os.path.exists(f)]
    if missing:
        sys.exit(f"missing {missing}: this audit never downloads")
    bt.CACHE = files[0]
    data = bt.load()
    earn, annual = q.fetch_fundamentals(bt, list(data['ids'].values()), files[1], files[2])
    return data, earn


def trailing_eps_growth(earn_rec, date):
    """Last 4 reported quarters' EPS against the 4 before, in %, from actuals released before `date` only."""
    qs = ((earn_rec or {}).get('History') or {}).get('quarterly') or {}
    past = [qs[k] for k in sorted(qs) if (qs[k].get('EarningReleaseDate') or '')[:10] and qs[k]['EarningReleaseDate'][:10] < date]
    eps = [x.get('EpsActual') for x in past[-8:]]
    if len(eps) < 8 or None in eps:
        return None
    now, before = sum(eps[-4:]), sum(eps[:4])
    return (now / before - 1) * 100 if now > 0 and before > 0 else None


def ttm_eps(earn_rec, date):
    """Sum of the last 4 reported quarters' EPS released before `date`, or None."""
    qs = ((earn_rec or {}).get('History') or {}).get('quarterly') or {}
    past = [qs[k] for k in sorted(qs) if (qs[k].get('EarningReleaseDate') or '')[:10] and qs[k]['EarningReleaseDate'][:10] < date]
    eps = [x.get('EpsActual') for x in past[-4:]]
    return sum(eps) if len(eps) == 4 and None not in eps else None


def rows_all():
    out = []
    for name in LISTS:
        data, earn = load_list(name)
        for r in q.build_rows(data, earn, {}):   # annual statements are not used by "growing"
            if r['f'] and r['dip']:
                rec = earn.get(data['ids'][r['sym']])
                r['sym'] = f"{name}:{r['sym']}"
                r['list'] = name
                r['trail'] = trailing_eps_growth(rec, r['date'])
                r['ttm'] = ttm_eps(rec, r['date'])
                out.append(r)
    return out


def ge(x, k):
    return x is not None and x >= k


VERSIONS = [
    ("tested: profit outlook >= 10% (consensus AT the report) or sales >= 15%",
     lambda f, r: f['growth'] == 1),
    ("sales >= 15% only (no forecast)",
     lambda f, r: ge(f['rev_g'], 15)),
    ("sales, or profit outlook when the report is <= 14 days away",
     lambda f, r: ge(f['rev_g'], 15) or (ge(f['eps_outlook'], 10) and (f['days_to_report'] or 999) <= 14)),
    ("sales, or profit outlook when the report is <= 30 days away",
     lambda f, r: ge(f['rev_g'], 15) or (ge(f['eps_outlook'], 10) and (f['days_to_report'] or 999) <= 30)),
    ("sales, or past-year profit up >= 10% (actuals only)",
     lambda f, r: ge(f['rev_g'], 15) or ge(r['trail'], 10)),
]


def stats(xs):
    v = [r['f26'] for r in xs]
    return len(v), st.mean(v), st.median(v), sum(x > 0 for x in v) / len(v), sum(r['dd13'] <= -20 for r in xs) / len(xs)


def boot_gap(rows, fn, n=2000, seed=42):
    """Stock-cluster bootstrap of mean(group) - mean(every dip), as backtest_summary.py does."""
    per = defaultdict(list)
    for r in rows:
        per[r['sym']].append(r)
    syms = sorted(per); rng = random.Random(seed); diffs = []
    for _ in range(n):
        s = [rng.choice(syms) for _ in syms]
        allr = [r['f26'] for x in s for r in per[x]]
        g = [r['f26'] for x in s for r in per[x] if fn(r['f'], r)]
        if g:
            diffs.append(st.mean(g) - st.mean(allr))
    diffs.sort()
    return st.mean(diffs), diffs[int(.05 * len(diffs))], diffs[int(.95 * len(diffs))], sum(d <= 0 for d in diffs) / len(diffs)


if __name__ == '__main__':
    rows = rows_all()
    print(f"six out-of-sample lists: {len({r['sym'] for r in rows})} stocks, {len(rows)} dips, "
          f"{min(r['date'] for r in rows)} .. {max(r['date'] for r in rows)}\n")
    n, m, med, up, fell = stats(rows)
    print(f"{'every dip':72} n={n:6} mean {m:+5.1f}% median {med:+5.1f}% up {up:4.0%} fell20 {fell:4.0%}")
    for label, fn in VERSIONS:
        g = [r for r in rows if fn(r['f'], r)]
        n, m, med, up, fell = stats(g)
        gap, lo, hi, p = boot_gap(rows, fn)
        print(f"{label:72} n={n:6} mean {m:+5.1f}% median {med:+5.1f}% up {up:4.0%} fell20 {fell:4.0%} | "
              f"gap {gap:+4.1f} [{lo:+4.1f}, {hi:+4.1f}] P {p:5.1%}")

    tested = VERSIONS[0][1]
    eps_only = [r for r in rows if tested(r['f'], r) and not ge(r['f']['rev_g'], 15)]
    print(f"\nDIP BUYs that are growing by the profit outlook alone: {len(eps_only)} of "
          f"{sum(tested(r['f'], r) for r in rows)}")
    near = [r for r in eps_only if (r['f']['days_to_report'] or 999) <= 14]
    far = [r for r in eps_only if (r['f']['days_to_report'] or 999) > 45]
    for label, xs in (("  report <= 14 days away (stored forecast close to the page's)", near),
                      ("  report > 45 days away (more revisions still to come)", far)):
        if xs:
            n, m, med, up, fell = stats(xs)
            print(f"{label:72} n={n:6} mean {m:+5.1f}% median {med:+5.1f}% up {up:4.0%} fell20 {fell:4.0%}")

    print("\nBy list, gap against every dip (tested | sales only | sales or report <= 30 days | sales or past-year profit):")
    for name in LISTS:
        xs = [r for r in rows if r['list'] == name]
        allm = st.mean(r['f26'] for r in xs)
        cells = []
        for _, fn in (VERSIONS[0], VERSIONS[1], VERSIONS[3], VERSIONS[4]):
            g = [r['f26'] for r in xs if fn(r['f'], r)]
            cells.append(f"{st.mean(g) - allm:+5.1f} (n {len(g):4})" if g else '   -   ')
        print(f"  {name:10} " + ' | '.join(cells))
