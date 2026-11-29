"""
A FREE LOOK after pre-registered #10 (2026-11-29). Not a test: everything here was chosen after #10's result was
seen, on the same stocks, so nothing in it may ship. It looks for where the investor checklists might still help,
following what the research says these investors' returns came from (docs/investor-research.md):

  1. Risk, not return: do the stocks they like lose less (bad cases, big falls, years when the market fell)?
  2. Patience: do the gaps look different over 3 years than over 1?
  3. Lynch alone, and the checklists inside the app's own dips.

Reads investors_rows_cache.json, written by backtest_investors.mjs.
    python explore_investors.py
"""
import json, os, statistics as st
from collections import defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
rows = json.load(open(os.path.join(HERE, 'investors_rows_cache.json'), encoding='utf-8'))
by_month = defaultdict(list)
for r in rows:
    by_month[r['month']].append(r)


def q(xs, p):
    s = sorted(xs)
    return s[min(len(s) - 1, max(0, int(round(p * (len(s) - 1)))))]


def gap(f, key='ret', months=None, least=5):
    """Mean over months of (group mean - all mean), months where the group has >= `least` with the value."""
    out = []
    for m, rs in by_month.items():
        if months and not months(m):
            continue
        g = [r[key] for r in rs if f(r) and r.get(key) is not None]
        a = [r[key] for r in rs if r.get(key) is not None]
        if len(g) >= least:
            out.append(st.mean(g) - st.mean(a))
    return (st.mean(out) * 100, len(out)) if out else (float('nan'), 0)


def line(label, f):
    g = [r for r in rows if f(r)]
    if not g:
        return
    ret = [r['ret'] for r in g]
    down = [r['ret'] for r in g if r['spy'] is not None and r['spy'] < 0]
    g36, n36 = gap(f, 'ret36')
    g12, _ = gap(f)
    print(f"  {label:<30}{len(g):>7}  {g12:+6.1f}  {g36:+6.1f}  {q(ret, .1) * 100:+6.1f}%  "
          f"{sum(r['worst'] <= -0.30 for r in g) / len(g) * 100:5.1f}%  {sum(x < 0 for x in ret) / len(ret) * 100:5.1f}%  "
          f"{(st.mean(down) * 100 if down else float('nan')):+6.1f}%")


INV = ['graham', 'buffett', 'munger', 'lynch', 'ackman']
print(f"{len(rows):,} stock-months, 1995-2025 (survivors only; see #10)\n")
print("  group                         months  gap12  gap36  1-in-10  fell30%  loss12  when market fell")
print("  (gap = points a year vs all stocks that month; 1-in-10 = 10th percentile 12-month return;")
print("   fell30% = share whose price was 30%+ below entry at some month-end within the year;")
print("   loss12 = share down after 12 months; when market fell = mean 12-month return when SPY fell)")
line('all with a view', lambda r: True)
for a in ['agree-buy', 'lean-buy', 'split', 'lean-avoid', 'agree-avoid']:
    line(a, lambda r, a=a: r['agreement'] == a)
for i in INV:
    line(f'{i} likes', lambda r, i=i: r['verdicts'][i] == 'likes')
    line(f'{i} avoids', lambda r, i=i: r['verdicts'][i] == 'avoids')

print("\n  Inside the app's kind of dip (>= 15% below the 12-month high):")
line('any dip', lambda r: r['dip'])
line('dip, agree-buy', lambda r: r['dip'] and r['agreement'] == 'agree-buy')
line('dip, 3+ like', lambda r: r['dip'] and sum(v == 'likes' for v in r['verdicts'].values()) >= 3)
line('dip, agree-avoid', lambda r: r['dip'] and r['agreement'] == 'agree-avoid')
for i in INV:
    line(f'dip, {i} likes', lambda r, i=i: r['dip'] and r['verdicts'][i] == 'likes')

print("\n  Lynch likes, by era (gap12 pts / months):")
for a, b in [('1995', '1999'), ('2000', '2002'), ('2003', '2007'), ('2008', '2009'), ('2010', '2019'), ('2020', '2022'), ('2023', '2025')]:
    g, n = gap(lambda r: r['verdicts']['lynch'] == 'likes', months=lambda m: a <= m[:4] <= b)
    g2, n2 = gap(lambda r: r['verdicts']['lynch'] == 'avoids', months=lambda m: a <= m[:4] <= b)
    print(f"    {a}-{b}  likes {g:+6.1f} ({n})   avoids {g2:+6.1f} ({n2})")
