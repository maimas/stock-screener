import {INVESTOR_EVIDENCE} from './investor-evidence.generated';

/** What the pre-registered tests (#10-#13) found, as the page says it. The figures come from the generated file. */
export type Finding = { worked: boolean, title: string, text: string };

type Evidence = {
  agreement: { stocks: number, from: string, to: string, buyPass: boolean, buyGap: number, avoidPass: boolean, avoidGap: number },
  qualityDips: { stocks: number, pass: boolean, likedFellHard: number, otherFellHard: number, likedMean: number, otherMean: number },
  lynchAvoids: { stocks: number, pass: boolean, gap: number },
  copyFilings: { pass: boolean, buys: number, meanExcess: number, medianExcess: number },
};

const percent = (v: number) => `${Math.round(v * 100)}%`;
const points = (v: number) => `${Math.abs(Math.round(v * 100))} points`;

export function findings(e: Evidence = INVESTOR_EVIDENCE): Finding[] {
  const {agreement: a, qualityDips: q, lynchAvoids: l, copyFilings: c} = e;
  const agreementPaid = a.buyPass || a.avoidPass;
  return [
    {
      worked: agreementPaid,
      title: agreementPaid ? 'When they agree, it helped' : 'When they agree: it did not pay',
      text: `On ${a.stocks} stocks from ${a.from} to ${a.to}, the stocks 4 or 5 of the five checklists (Buffett and Munger counted apart) agreed to buy did `
        + `${a.buyGap < 0 ? `${points(a.buyGap)} a year worse` : `${points(a.buyGap)} a year better`} than the other stocks, and the stocks they agreed `
        + `to stay away from did ${a.avoidGap > 0 ? `${points(a.avoidGap)} a year better` : `${points(a.avoidGap)} a year worse`}. `
        + `"They agree" is not a reason to buy or to sell.`,
    },
    {
      worked: q.pass,
      title: q.pass ? 'Buffett or Munger likes a stock that dropped: fewer big falls' : 'Buffett or Munger likes a stock that dropped: no fewer big falls',
      text: q.pass
        ? `Tested on ${q.stocks} stocks no earlier test had used: of the stocks that had dropped 15% or more, `
          + `${percent(q.likedFellHard)} of those Buffett's or Munger's checklist liked fell another 30% or more within a year, `
          + `against ${percent(q.otherFellHard)} of the others. They also earned less: ${percent(q.likedMean)} a year on average, `
          + `against ${percent(q.otherMean)}. Safer, not richer.`
        : `Tested on ${q.stocks} stocks no earlier test had used, and it did not hold.`,
    },
    {
      worked: l.pass,
      title: l.pass ? 'Lynch avoids it: those stocks trailed' : 'Lynch avoids it: no difference',
      text: l.pass
        ? `Tested on ${l.stocks} stocks no earlier test had used: the stocks Lynch's checklist avoided (expensive for their `
          + `growth) did ${points(l.gap)} a year worse than the other stocks.`
        : `Tested on ${l.stocks} stocks no earlier test had used, and it did not hold.`,
    },
    {
      worked: c.pass,
      title: c.pass ? 'Copying Berkshire\'s and Pershing Square\'s new buys beat the market' : 'Copying Berkshire\'s and Pershing Square\'s new buys: did not beat the market',
      text: `${c.buys} new buys from their SEC filings of 2013 to 2025, bought when the filing came out and kept a year: `
        + `the typical one did ${points(c.medianExcess)} ${c.medianExcess < 0 ? 'worse' : 'better'} than the market.`,
    },
  ];
}
