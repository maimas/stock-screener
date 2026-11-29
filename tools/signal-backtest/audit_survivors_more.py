"""
Follow-up to audit_survivors.py (2026-11-27), same rows, nothing recorded. Three questions:

  1. Against the market (SPY is a fund, so it has no survivor bias): DIP BUYs over the same 26 weeks, on the six
     lists as quoted and with the failed companies added.
  2. Is "losing money" a risk of its own, or only the volatility the page already groups by? Bad case (1 in 10) of
     DIP BUYs by the page's volatility groups (under 35% a year, 35-45%, 45%+) and by the past year's profit.
  3. How heavily would failed companies have to count for the DIP BUY edge over every dip to go? The failed rows
     are counted 1, 2, 3 and 5 times (as if the lists' kind of company had failed that much more often).
  4. Does the rejection of a 20% stop-loss (tested twice on survivors) still hold with the failed companies?
     Counted as the tests count it (`quality_rules.stop_return`): sold at -20% if a weekly low touched it.

    python audit_survivors_more.py
"""
import importlib.util, os, statistics as st, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import audit_lookahead as la
import audit_survivors as a
import benchmark

VOL_LOW, VOL_HIGH = 35, 45


def vol_of(bars, t):
    rets = [bars[i][3] / bars[i - 1][3] - 1 for i in range(t - 51, t + 1) if bars[i - 1][3] > 0]
    return st.pstdev(rets) * 52 ** 0.5 * 100 if len(rets) > 10 else None


def add_failed_vol(fr, data):
    import quality_rules as q
    for r in fr:
        sym = r['sym'].split(':', 1)[1]
        ser = data['charts'][data['ids'][sym]]
        if 'pricesHigh' not in ser:
            ser = dict(ser, pricesHigh=ser['prices'], pricesLow=ser['prices'])
        bars = q.weekly_bars(ser)
        t = next(i for i, b in enumerate(bars) if b[0] == r['date'])
        r['vol'] = vol_of(bars, t)


def p10(xs):
    v = sorted(xs)
    return v[len(v) // 10] if v else float('nan')


def line(label, xs):
    if len(xs) < 20:
        print(f"  {label:52} n={len(xs):5} (too few)"); return
    v = [r['f26'] for r in xs]
    x = [r['x26'] for r in xs if r.get('x26') is not None]
    print(f"  {label:52} n={len(xs):5} mean {st.mean(v):+6.1f}% median {st.median(v):+6.1f}% 1-in-10 {p10(v):+6.1f}% "
          f"fell20 {sum(r['dd13'] <= -20 for r in xs) / len(xs):4.0%} | vs market: mean {st.mean(x):+5.1f} pts, "
          f"ahead {sum(d > 0 for d in x) / len(x):4.0%}")


if __name__ == '__main__':
    rows = la.rows_all()
    data, earn, annual = a.load_failed()
    fr = a.failed_rows(data, earn, annual)
    add_failed_vol(fr, data)
    spy = benchmark.load(a.bt)
    benchmark.add_excess(rows, spy)
    benchmark.add_excess(fr, spy)
    dip_buy = lambda r: r['f']['growth'] == 1

    for title, rs in (("six lists, as quoted", rows), ("six lists + failed companies", rows + fr)):
        print(f"\n== {title} ==")
        line("every dip", rs)
        line("DIP BUY", [r for r in rs if dip_buy(r)])
        spy_same = [r['spy26'] for r in rs if dip_buy(r) and r.get('spy26') is not None]
        print(f"  the market over the same 26 weeks as the DIP BUYs: mean {st.mean(spy_same):+.1f}% median "
              f"{st.median(spy_same):+.1f}% 1-in-10 {p10(spy_same):+.1f}%")
        print("  DIP BUYs by volatility and by the past year's profit:")
        for vlabel, vf in (("calm (< 35%)", lambda v: v is not None and v < VOL_LOW),
                           ("between (35-45%)", lambda v: v is not None and VOL_LOW <= v < VOL_HIGH),
                           ("volatile (45%+)", lambda v: v is not None and v >= VOL_HIGH)):
            for plabel, pf in (("profitable", lambda r: (r['ttm'] or 0) > 0),
                               ("losing money", lambda r: r['ttm'] is not None and r['ttm'] <= 0)):
                line(f"{vlabel}, {plabel}", [r for r in rs if dip_buy(r) and vf(r['vol']) and pf(r)])

    print("\n== How heavily failures would have to count for the DIP BUY edge to go ==")
    for k in (1, 2, 3, 5, 8):
        rs = rows + fr * k
        allm = st.mean(r['f26'] for r in rs)
        g = [r['f26'] for r in rs if dip_buy(r)]
        gp = [r['f26'] for r in rs if dip_buy(r) and (r['ttm'] or 0) > 0]
        x = [r['x26'] for r in rs if dip_buy(r) and r.get('x26') is not None]
        xp = [r['x26'] for r in rs if dip_buy(r) and (r['ttm'] or 0) > 0 and r.get('x26') is not None]
        print(f"  failed counted x{k} ({29 * k} companies' worth, {29 * k / (994 + 29 * k):.0%} of the stocks): "
              f"DIP BUY {st.mean(g):+5.1f}% vs every dip {allm:+5.1f}% (gap {st.mean(g) - allm:+4.1f}), vs market {st.mean(x):+5.1f} | "
              f"profitable DIP BUY {st.mean(gp):+5.1f}% (gap {st.mean(gp) - allm:+4.1f}), vs market {st.mean(xp):+5.1f}")

    print("\n== A 20% stop-loss on DIP BUYs, with and without the failed companies ==")
    import quality_rules as q
    for k in (0, 1, 2, 3):
        rs = [r for r in rows + fr * k if dip_buy(r)]
        hold = [r['f26'] for r in rs]
        stop = [q.stop_return(r) for r in rs]
        print(f"  failed counted x{k}: keep {st.mean(hold):+5.1f}% (1 in 10 {p10(hold):+6.1f}%, a loss in {sum(v < 0 for v in hold) / len(hold):4.0%}) | "
              f"20% stop {st.mean(stop):+5.1f}% (1 in 10 {p10(stop):+6.1f}%, a loss in {sum(v < 0 for v in stop) / len(stop):4.0%})")
