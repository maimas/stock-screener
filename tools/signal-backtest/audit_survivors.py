"""
Audit (2026-11-27): how much do lists of today's survivors flatter the tested DIP BUY edge?

Every list the tests use holds companies that exist today. Companies that dropped and then failed are missing, so
buying drops looks better than it was, and the missing ones are mostly loss-making, which may also hide a quality
effect (on 30 years of the seven used lists, `explore_quality_long.py`, loss-making drops did +8.6 points better
than other drops; the research says the opposite). The provider still serves the prices of failed companies, so
this script adds a list of US companies that failed between 2022 and mid-2026 to the six out-of-sample lists and
re-runs the shipped comparison (DIP BUY against every dip, 26 weeks, the same rows and window as the quoted table).

The list below was written from memory on 2026-11-27, by name only, BEFORE any of their prices, results or reports
were downloaded (for seven of them, SIVB FRC SBNY BBBY RAD WE BIG, only the first and last dates of their weekly
bars were seen, to check that the provider keeps failed companies). It is companies that went bankrupt, were
seized or wound down; companies whose ticker now belongs to a new company were left out (DBD, SPWR, WOLF).
Companies taken over are missing from the lists too and are not added here: that bias points the other way and is
not measured.

A position whose prices stop within its 26 weeks is counted at its last close (what a seller could have had).
This is an audit, not a test: nothing is recorded, and nothing changes in the app from it.

    python audit_survivors.py            # downloads the failed companies once (failed_*_cache.json), then reads them
"""
import importlib.util, json, os, random, statistics as st, sys
from collections import defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('bt', os.path.join(HERE, 'backtest.py'))
bt = importlib.util.module_from_spec(spec); spec.loader.exec_module(bt)
sys.path.insert(0, HERE)
import quality_rules as q
import audit_lookahead as la
from explore_quality_long import filed_statements, company_facts

FAILED = """
SIVB SBNY FRC SI FRBK
BBBY PRTY EXPR JOAN TUP BIG RAD CONN LL TCS SAVE BFX REV SDC VWE TUEM
NVTA CANO BBLN PEAR CLVS ENDP MNK AKU ATNX SIEN LCI HLTH LHDX ME AMRS
WE RIDE PTRA ARVL FSR NKLA GOEV ELMS BRDS VORB IRNT VIEW QNGY APPH SFT STRY KAL BOXD EBIX YELL AUD NOVA EVA
AKTS HYZN ZEVY FUV TTCF BHIL POL NIR RKLY XELA ENJY FSRD LILM
""".split()
FIRST, LAST = '2022-06-03', '2026-05-22'   # the window of the quoted table (`audit_lookahead.py` prints it)
DATA_END = '2026-11-01'                     # a series that ends before this has stopped trading
# Found when the names came back (2026-11-27): these tickers now belong to another company, so they are left out
# by name alone (Tata Consultancy, Canon, Minerals Technologies, Sienna Resources, Stark Novus, Aktis Oncology).
OTHER_COMPANY_NOW = {'TCS', 'CANO', 'MNK', 'SIEN', 'RIDE', 'AKTS'}
CLOSES_ONLY = []
# Added 2026-11-27, after the first run showed that the prices after a failure are over-the-counter prints that mean
# nothing (closes of $0.000001, weekly jumps of 99,900%): the day each company failed for its shareholders (the
# bankruptcy filing, the seizure or the announced wind-down), written from memory as public events BEFORE the
# corrected outcomes were computed; approximate to a few days, FUV, XELA and ZEVY the least certain. A position open
# on that day is counted at the first weekly close on or after it; later prices are not used; no position starts
# after it. Companies without a date here keep their prices as served.
FAILED_ON = {
    'AUD': '2024-01-07', 'BBBY': '2023-04-23', 'BHIL': '2025-03-20', 'BIG': '2024-09-09', 'BRDS': '2023-12-20',
    'CONN': '2024-07-23', 'EVA': '2024-03-12', 'EXPR': '2024-04-22', 'FRBK': '2024-04-26', 'FRC': '2023-05-01',
    'FSR': '2024-06-18', 'FUV': '2024-06-01', 'HLTH': '2024-05-20', 'JOAN': '2024-03-18', 'LL': '2024-08-11',
    'ME': '2025-03-23', 'NKLA': '2025-02-19', 'NOVA': '2025-06-08', 'NVTA': '2024-02-13', 'PTRA': '2023-08-07',
    'SAVE': '2024-11-18', 'SBNY': '2023-03-12', 'SDC': '2023-09-29', 'SFT': '2023-10-09', 'SI': '2023-03-08',
    'VIEW': '2024-04-02', 'VWE': '2024-07-24', 'XELA': '2025-03-03', 'YELL': '2023-08-06', 'ZEVY': '2023-12-01',
    'SIVB': '2023-03-10', 'PRTY': '2023-01-17', 'RAD': '2023-10-15', 'TUP': '2024-09-17', 'REV': '2022-06-15',
    'WE': '2023-11-06', 'GOEV': '2025-01-17', 'ARVL': '2024-04-12', 'AMRS': '2023-08-09', 'CLVS': '2022-12-11',
    'ENDP': '2022-08-16', 'PEAR': '2023-04-07', 'BBLN': '2023-08-09', 'LHDX': '2023-02-22', 'ATNX': '2023-05-14',
    'LCI': '2023-05-02', 'AKU': '2023-10-22', 'IRNT': '2023-10-02', 'APPH': '2023-07-23', 'STRY': '2023-02-20',
    'BOXD': '2023-04-02', 'EBIX': '2023-12-17', 'HYZN': '2024-12-27', 'TTCF': '2023-07-17', 'VORB': '2023-04-04',
    'TUEM': '2023-02-14', 'ELMS': '2022-06-12', 'QNGY': '2022-12-13', 'KAL': '2023-04-04', 'ENJY': '2022-06-30',
    'FSRD': '2022-11-07', 'LILM': '2024-10-24', 'POL': '2024-03-11', 'NIR': '2023-12-08', 'RKLY': '2023-01-24',
}


def load_failed():
    files = {k: os.path.join(HERE, f'failed_{k}_cache.json') for k in ('prices', 'earn', 'annual')}
    bt.CACHE = files['prices']
    bt.SYMBOLS = FAILED
    data = bt.load()
    earn, annual = q.fetch_fundamentals(bt, list(data['ids'].values()), files['earn'], files['annual'])
    return data, earn, annual


def failed_rows(data, earn, annual):
    """build_rows for companies that may stop trading: the exit is the last close when prices end early."""
    rows = []
    for sym, sid in data['ids'].items():
        ser = data['charts'].get(sid)
        if not ser or sym in OTHER_COMPANY_NOW:
            continue
        if 'pricesHigh' not in ser or 'pricesLow' not in ser:   # some failed companies keep closes only
            ser = dict(ser, pricesHigh=ser['prices'], pricesLow=ser['prices'])
            CLOSES_ONLY.append(sym)
        bars = q.weekly_bars(ser)
        if not bars:
            continue
        failed_on = FAILED_ON.get(sym)
        if failed_on:
            after = [i for i, b in enumerate(bars) if b[0] >= failed_on]
            if after:
                bars = bars[:after[0] + 1]   # the first close on or after the failure is the last price used
        stopped = bars[-1][0] < DATA_END or bool(failed_on)
        closes = [b[3] for b in bars]
        stm = filed_statements(annual.get(sid))
        for t in range(56, len(bars), 4):   # every 4 weeks from week 56, as build_rows does
            date = bars[t][0]
            if not (FIRST <= date <= LAST) or (failed_on and date >= failed_on):
                continue
            if t + 26 >= len(bars) and not stopped:
                continue
            c = closes[t]
            if c <= 0:
                continue
            hi52 = max(b[1] for b in bars[t - 51:t + 1]); dip = (hi52 - c) / hi52 * 100
            if dip < q.DIP_PERCENT:
                continue
            f = q.fundamentals(earn.get(sid), annual.get(sid), date, c)
            if not f:
                continue
            end = min(t + 26, len(bars) - 1)
            rows.append(dict(sym=f'failed:{sym}', list='failed', date=date, dip=True, f=f,
                             f26=(closes[end] / c - 1) * 100,
                             dd13=(min([b[2] for b in bars[t + 1:min(t + 14, len(bars))]] or [c]) / c - 1) * 100,
                             dd26=(min([b[2] for b in bars[t + 1:end + 1]] or [c]) / c - 1) * 100,
                             cut=t + 26 >= len(bars), trail=la.trailing_eps_growth(earn.get(sid), date),
                             ttm=la.ttm_eps(earn.get(sid), date),
                             facts=company_facts(stm, date[:7]) if stm else None))
    return rows


def table(title, rows):
    print(f"\n== {title}: {len({r['sym'] for r in rows})} stocks, {len(rows)} dips ==")
    n, m, med, up, fell = la.stats(rows)
    print(f"{'every dip':62} n={n:6} mean {m:+5.1f}% median {med:+5.1f}% up {up:4.0%} fell20 {fell:4.0%}")
    groups = [
        ("DIP BUY as tested", lambda f, r: f['growth'] == 1),
        ("DIP BUY, sales half only", lambda f, r: la.ge(f['rev_g'], 15)),
        ("DIP BUY and profitable (past 4 quarters' profit > 0)", lambda f, r: f['growth'] == 1 and (r['ttm'] or 0) > 0),
        ("DIP BUY and losing money (past 4 quarters)", lambda f, r: f['growth'] == 1 and r['ttm'] is not None and r['ttm'] <= 0),
        ("DIP BUY and operating profit >= 5% of assets", lambda f, r: f['growth'] == 1 and la.ge((r['facts'] or {}).get('opa'), .05)),
        ("DIP BUY and operating profit < 0", lambda f, r: f['growth'] == 1 and (r['facts'] or {}).get('opa') is not None and r['facts']['opa'] < 0),
    ]
    for label, fn in groups:
        g = [r for r in rows if fn(r['f'], r)]
        if not g:
            continue
        n, m, med, up, fell = la.stats(g)
        gap, lo, hi, p = la.boot_gap(rows, fn)
        p10 = sorted(r['f26'] for r in g)[len(g) // 10]
        print(f"{label:62} n={n:6} mean {m:+5.1f}% median {med:+5.1f}% up {up:4.0%} fell20 {fell:4.0%} 1-in-10 {p10:+6.1f}% | "
              f"gap {gap:+4.1f} [{lo:+4.1f}, {hi:+4.1f}] P {p:5.1%}")


if __name__ == '__main__':
    rows = la.rows_all()
    annual_by_list = {name: json.load(open(os.path.join(HERE, f'{name}_annual_cache.json'), encoding='utf-8'))
                      for name in la.LISTS}
    ids_by_list = {}
    for name in la.LISTS:
        ids_by_list[name] = json.load(open(os.path.join(HERE, f'{name}_prices_cache.json'), encoding='utf-8'))['ids']
    # company facts are keyed by the provider's id
    for r in rows:
        sym = r['sym'].split(':', 1)[1]
        sid = ids_by_list[r['list']].get(sym)
        stm = filed_statements(annual_by_list[r['list']].get(sid)) if sid else None
        r['facts'] = company_facts(stm, r['date'][:7]) if stm else None
    data, earn, annual = load_failed()
    print("failed companies found:", len(data['ids']), "of", len(FAILED), "| with weekly prices:", len(data['charts']))
    print("names as the provider gives them:", ', '.join(f"{s}={(earn.get(i) or {}).get('DisplayName', '?')}" for s, i in data['ids'].items()))
    fr = failed_rows(data, earn, annual)
    print(f"failed companies with a dip that the rule could judge in {FIRST}..{LAST}: {len({r['sym'] for r in fr})}, "
          f"{len(fr)} dips, {sum(r['f']['growth'] == 1 for r in fr)} of them DIP BUYs, {sum(r['cut'] for r in fr)} counted at a last close")
    print(f"closes only (no weekly highs and lows): {', '.join(CLOSES_ONLY) or 'none'}")
    table("The six out-of-sample lists, as quoted", rows)
    table("The six lists with the failed companies added", rows + fr)
    print("\nThe failed companies' DIP BUYs alone:")
    g = [r for r in fr if r['f']['growth'] == 1]
    if g:
        n, m, med, up, fell = la.stats(g)
        print(f"  n={n} from {len({r['sym'] for r in g})} companies: mean {m:+.1f}% median {med:+.1f}% up {up:.0%}")
