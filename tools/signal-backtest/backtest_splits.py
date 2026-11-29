"""
Pre-registered #11 and #12 (quality_rules.py, committed in 6b284e8 before this script existed): share-split jumps in
the tested weekly prices, and what a guard against price jumps would cost the tested DIP BUYs. Reads the price,
earnings and annual caches only (nothing is downloaded: every cache must exist) and records nothing.

    python backtest_splits.py
"""
import importlib.util, math, os, statistics, sys
from collections import defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('bt', os.path.join(HERE, 'backtest.py'))
bt = importlib.util.module_from_spec(spec); spec.loader.exec_module(bt)
sys.path.insert(0, HERE)
import quality_rules as q

ALL_LISTS = ('tuning', 'holdout', 'validation', 'midcap', 'fresh', 'sixth', 'seventh', 'eighth')
QUOTED = ('holdout', 'validation', 'midcap', 'fresh', 'sixth', 'seventh')
LOG_RATIOS = [math.log(k) for k in q.SPLIT_RATIOS]


def cache(name, kind):
    path = os.path.join(HERE, 'backtest_cache.json' if (name, kind) == ('tuning', 'prices') else f'{name}_{kind}_cache.json')
    if name == 'tuning' and kind != 'prices':
        path = os.path.join(HERE, {'earn': 'earn_hist_cache.json', 'annual': 'annual_cache.json'}[kind])
    if not os.path.exists(path):
        sys.exit(f'missing cache {path}: this script downloads nothing')
    return path


def prices(name):
    bt.CACHE = cache(name, 'prices')
    return bt.load()


def where(r):
    """'jump' within the window of a split ratio, 'control' in the band just outside it, else None."""
    if not r or r <= 0:
        return None
    x = math.log(r)
    d = min(abs(x - k) for k in LOG_RATIOS)
    if d <= q.SPLIT_WINDOW:
        return 'jump'
    lo, hi = q.SPLIT_CONTROL
    if lo < d <= hi:
        return 'control'
    return None


def guard(r):
    """#12's guard: split-like or impossible."""
    return bool(r) and r > 0 and (where(r) == 'jump' or r <= q.JUMP_DOWN or r >= q.JUMP_UP)


def ratios(bars):
    closes = [b[3] for b in bars]
    return [None] + [closes[i] / closes[i - 1] if closes[i - 1] else None for i in range(1, len(closes))]


def scan(name, data):
    """Every jump bar and the count of control bars of one list."""
    jumps, controls = [], 0
    for sym, sid in data['ids'].items():
        ser = data['charts'].get(sid)
        if not ser:
            continue
        bars = q.weekly_bars(ser)
        for i, r in enumerate(ratios(bars)):
            w = where(r)
            if w == 'jump':
                jumps.append((name, sym, bars[i][0], bars[i - 1][3], bars[i][3], r))
            elif w == 'control':
                controls += 1
    return jumps, controls


def main():
    print('#11 jump bars (within 2% of a split ratio) against control bars (the same width just outside)')
    all_jumps, all_controls = [], 0
    for name in ALL_LISTS:
        data = prices(name)
        jumps, controls = scan(name, data)
        all_jumps += jumps; all_controls += controls
        print(f'  {name:10} {len(data["ids"]):4} stocks: {len(jumps):3} jump bars, {controls:3} control bars')
    spike = len(all_jumps) / all_controls if all_controls else float('inf')
    fault = len(all_jumps) >= q.SPLIT_MIN_BARS and len(all_jumps) >= q.SPLIT_SPIKE * all_controls
    print(f'  all eight: {len(all_jumps)} jump bars, {all_controls} control bars, ratio {spike:.2f}'
          f' -> #11 {"FAULT" if fault else "CLEAN"} (FAULT needs >= {q.SPLIT_MIN_BARS} and >= {q.SPLIT_SPIKE}x the control)')
    by_ratio = defaultdict(int)
    for j in all_jumps:
        by_ratio[min(q.SPLIT_RATIOS, key=lambda k: abs(math.log(j[5]) - math.log(k)))] += 1
    print('  jump bars by ratio: ' + ', '.join(f'{k:.3g}: {n}' for k, n in sorted(by_ratio.items())))
    for j in all_jumps:
        print(f'    {j[0]}:{j[1]} week of {j[2]}: {j[3]:.4g} -> {j[4]:.4g} (x{j[5]:.3f})')
    try:
        bt.CACHE = os.path.join(HERE, 'failed_prices_cache.json')
        failed = bt.load() if os.path.exists(bt.CACHE) else None
        if failed:
            fj, fc = scan('failed', failed)
            print(f'  apart, the failed companies: {len(fj)} jump bars, {fc} control bars (not part of the verdict)')
    except Exception as e:   # the failed companies' cache is context only
        print('  failed companies not read:', e)

    print('\nThe quoted table (six lists, build_rows as in backtest_summary.py)')
    rows, jump_stocks = [], set()
    guard_rows = jump_rows = 0
    jump_set = {(j[0], j[1]) for j in all_jumps}
    for name in QUOTED:
        data = prices(name)
        earn, annual = q.fetch_fundamentals(bt, list(data['ids'].values()), cache(name, 'earn'), cache(name, 'annual'))
        by_sym = {}
        for sym, sid in data['ids'].items():
            ser = data['charts'].get(sid)
            if ser:
                bars = q.weekly_bars(ser)
                by_sym[sym] = ({b[0]: i for i, b in enumerate(bars)}, ratios(bars), [b[0] for b in bars])
        for r in q.build_rows(data, earn, annual):
            if not (r['f'] and r['dip']):
                continue
            at, rs, days = by_sym[r['sym']]
            t = at[r['date']]
            window = rs[t - 51:t + 1]
            r = dict(r, sym=f"{name}:{r['sym']}",
                     jump=any(where(x) == 'jump' for x in window), guarded=any(guard(x) for x in window))
            rows.append(r)
            if (name, r['sym'].split(':', 1)[1]) in jump_set:
                jump_stocks.add(r['sym'])
    dip_buys = [r for r in rows if q.dip_buy(r)]
    print(f'  {len(set(r["sym"] for r in rows))} stocks, {len(rows)} dips, {len(dip_buys)} DIP BUYs (the README: 994, 16,652, 4,603)')
    affected = [r for r in dip_buys if r['jump']]
    print(f'  #11 DIP BUY rows with a jump bar in the 52 weeks up to the entry: {len(affected)} '
          f'({len(affected) / len(dip_buys):.2%}) from {len(set(r["sym"] for r in affected))} stocks')
    kept = [r for r in dip_buys if r['sym'] not in jump_stocks]
    for label, xs in (('as quoted', dip_buys), ('without the stocks that have a jump bar', kept)):
        print(f'    DIP BUY {label}: n {len(xs)}, mean {statistics.mean(r["f26"] for r in xs):+.2f}%, '
              f'median {statistics.median(r["f26"] for r in xs):+.2f}%')
    moved = max(abs(statistics.mean(r['f26'] for r in dip_buys) - statistics.mean(r['f26'] for r in kept)),
                abs(statistics.median(r['f26'] for r in dip_buys) - statistics.median(r['f26'] for r in kept)))
    print(f'    largest move of mean or median: {moved:.2f} points (re-record at {q.SPLIT_MOVE_POINTS} or more, if FAULT)')

    fired = [r for r in dip_buys if r['guarded']]
    share = len(fired) / len(dip_buys)
    print(f'\n#12 the guard (split-like, or a week at x{q.JUMP_DOWN} or less, or x{q.JUMP_UP} or more) in the 52 weeks up to the entry:')
    print(f'  fires on {len(fired)} of {len(dip_buys)} DIP BUY rows ({share:.2%}), {len(set(r["sym"] for r in fired))} stocks; '
          f'{sum(r["jump"] for r in fired)} of them on a jump bar of #11')
    print(f'  -> #12 {"WITHHOLD" if share <= q.GUARD_MAX_SHARE else "FLAG ONLY"} (WITHHOLD needs at most {q.GUARD_MAX_SHARE:.0%})')
    if fired:
        print(f'  context, not part of the test: those rows mean {statistics.mean(r["f26"] for r in fired):+.1f}%, '
              f'median {statistics.median(r["f26"] for r in fired):+.1f}%')


if __name__ == '__main__':
    main()
