"""
A free look, NOT a test (2026-11-27), on 30 years of month-end prices of the SEVEN lists already used for
long-history questions: among stocks that dropped 15%+, is a loss in the last filed yearly report a risk of its
own, beyond how volatile the stock is? `audit_survivors_more.py` found, on the weekly 2022-2026 lists with 29
failed companies added, that volatile DIP BUYs that were losing money had a bad case (1 in 10) of -52.8% against
-42.9% for volatile profitable ones. If it holds over 30 years it can be written down and tested once on the eighth
list's 30 years, which have never been downloaded.

How to read it, written before the first run: lists of today's survivors make a loss-maker's bad case look
milder than it was (the ones that failed are missing), so a gap that shows here is, if anything, understated. It is
worth a test only if loss-makers have the worse bad case inside each volatility group that has enough of them, in
both halves of 1994-2020, in the months after which the market fell, and on most of the seven lists.

    python explore_loss_risk_long.py
"""
import os, random, statistics as st, sys
from collections import defaultdict

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import explore_quality_long as eq

VOL_LOW, VOL_HIGH = 35, 45


def p10(v):
    v = sorted(v)
    return v[len(v) // 10] if v else float('nan')


def boot_p10_gap(a, b, n=1000, seed=11):
    """Year-cluster bootstrap of p10(a) - p10(b); returns (5th, 95th, share <= 0)."""
    ya, yb = defaultdict(list), defaultdict(list)
    for r in a:
        ya[r['year']].append(r['f6'])
    for r in b:
        yb[r['year']].append(r['f6'])
    years = sorted(set(ya) | set(yb)); rng = random.Random(seed); d = []
    for _ in range(n):
        pick = [rng.choice(years) for _ in years]
        va = [x for y in pick for x in ya.get(y, [])]
        vb = [x for y in pick for x in yb.get(y, [])]
        if len(va) >= 20 and len(vb) >= 20:
            d.append(p10(va) - p10(vb))
    d.sort()
    return d[int(.05 * len(d))], d[int(.95 * len(d))], sum(x >= 0 for x in d) / len(d)


def line(label, xs):
    if len(xs) < 40:
        print(f"  {label:44} n={len(xs):6} (too few)"); return
    v = [r['f6'] for r in xs]
    print(f"  {label:44} n={len(xs):6} mean {st.mean(v):+6.1f}% median {st.median(v):+6.1f}% 1-in-10 {p10(v):+6.1f}% "
          f"fell 20%+ in 6 months {sum(r['low6'] <= -20 for r in xs) / len(xs):4.0%}")


def compare(label, loss, prof):
    if len(loss) < 40 or len(prof) < 40:
        print(f"  {label}: too few"); return
    g = p10([r['f6'] for r in loss]) - p10([r['f6'] for r in prof])
    lo, hi, p = boot_p10_gap(loss, prof)
    halves = []
    for a, b in (('1994', '2007'), ('2008', '2020'), ('2021', '2026')):
        la = [r['f6'] for r in loss if a <= r['year'] <= b]; lp = [r['f6'] for r in prof if a <= r['year'] <= b]
        halves.append(f"{a}-{b} {p10(la) - p10(lp):+5.1f}" if len(la) >= 20 and len(lp) >= 20 else f"{a}-{b}  n/a")
    fell = [r['f6'] for r in loss if r['mkt6'] < 0]; fp = [r['f6'] for r in prof if r['mkt6'] < 0]
    lists = defaultdict(lambda: ([], []))
    for r in loss:
        lists[r['list']][0].append(r['f6'])
    for r in prof:
        lists[r['list']][1].append(r['f6'])
    worse = sum(p10(a) < p10(b) for a, b in lists.values() if len(a) >= 20 and len(b) >= 20)
    counted = sum(1 for a, b in lists.values() if len(a) >= 20 and len(b) >= 20)
    print(f"  {label}: loss-makers' bad case minus profitable ones' {g:+5.1f} pts, 90% CI [{lo:+5.1f}, {hi:+5.1f}], "
          f"P(not worse) {p:5.1%} | {' | '.join(halves)} | market fell {p10(fell) - p10(fp):+5.1f} | worse on {worse} of {counted} lists")


if __name__ == '__main__':
    universes, series = eq.load()
    rows = [r for r in eq.build(universes, series) if r['dd'] >= eq.DIP and r['vol'] is not None]
    print(f"drops of 15%+ on the seven used lists: {len({r['sym'] for r in rows})} stocks, {len(rows)} stock-months")
    groups = (("calm (< 35% a year)", lambda v: v < VOL_LOW), ("between (35-45%)", lambda v: VOL_LOW <= v < VOL_HIGH),
              ("volatile (45%+)", lambda v: v >= VOL_HIGH), ("all", lambda v: True))
    for kind, is_loss, is_prof in (
            ("net loss in the last yearly report", lambda r: r['profit'] is False, lambda r: r['profit'] is True),
            ("operating loss in the last yearly report", lambda r: r['opa'] is not None and r['opa'] < 0,
             lambda r: r['opa'] is not None and r['opa'] >= 0)):
        print(f"\n== {kind} ==")
        for glabel, gf in groups:
            loss = [r for r in rows if gf(r['vol']) and is_loss(r)]
            prof = [r for r in rows if gf(r['vol']) and is_prof(r)]
            line(f"{glabel}, loss", loss)
            line(f"{glabel}, profit", prof)
            compare(f"  -> {glabel}", loss, prof)
