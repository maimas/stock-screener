/**
 * Writes the tested figures of the investor page (pre-registered #10-#13) into
 * src/app/investors/investor-evidence.generated.ts, from the result files the tests record. Nothing on the page is
 * typed in by hand: re-run a test, then this.
 *
 *   node tools/signal-backtest/investors_evidence.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import {HERE, ROOT} from './investors_common.mjs';

const read = name => JSON.parse(fs.readFileSync(path.join(HERE, name), 'utf8'));
const r10 = read('investors_result.json'), fresh = read('investors_fresh_result.json'), a = read('clone13f_result.json');
const round = (v, d = 4) => Math.round(v * 10 ** d) / 10 ** d;

const evidence = {
  agreement: {  // #10
    stocks: r10.stocks, from: r10.window[0].slice(0, 4), to: r10.window[1].slice(0, 4),
    buyPass: r10.H1.pass, buyGap: round(r10.H1.meanGap), avoidPass: r10.H2.pass, avoidGap: round(r10.H2.meanGap),
  },
  qualityDips: {  // #11
    stocks: fresh.stocks, pass: fresh.B.pass, likedFellHard: round(fresh.B.qHard), otherFellHard: round(fresh.B.rHard),
    likedMean: round(fresh.B.qMean), otherMean: round(fresh.B.rMean),
  },
  lynchAvoids: {  // #12
    stocks: fresh.stocks, pass: fresh.C.pass, gap: round(fresh.C.meanGap),
  },
  copyFilings: {  // #13
    pass: a.pass, buys: a.priced, meanExcess: round(a.meanExcess), medianExcess: round(a.medianExcess),
  },
};

const out = path.join(ROOT, 'src/app/investors/investor-evidence.generated.ts');
fs.writeFileSync(out, `// Written by tools/signal-backtest/investors_evidence.mjs from the results of pre-registered #10-#13. Do not edit.
// Fractions: 0.205 = 20.5%; gaps are fractions of a year's return (0.067 = 6.7 points).
export const INVESTOR_EVIDENCE = ${JSON.stringify(evidence, null, 2)} as const;
`);
console.log(`Wrote ${path.relative(ROOT, out)}.`);
