/**
 * Pre-registered #11 (idea B) and #12 (idea C): two ways the investor checklists might still help, found in the free
 * look after #10 (explore_investors.py), tested here on stocks that were never used for anything.
 *
 * ---------------------------------------------------------------------------------------------------------------
 * PRE-REGISTERED #11 and #12 (written 2026-11-29, BEFORE any data of the NINTH list was downloaded).
 * Rules: src/app/investors/evaluators.ts as registered for #10 (SHA-256 in investors_common.mjs; the script stops
 * if it changed). A stock-month is built as in #10 (investors_common.mjs: yearly statements filed by then, that
 * month's price); entry months 1995-01 .. 2025-10; 12-month outcomes; eligible = at least 3 of 5 have a view.
 *
 * NINTH list: S&P 500, MidCap 400 and SmallCap 600 members on Wikipedia on 2026-11-29 that are in none of the earlier
 * lists of tools/signal-backtest (1,331 symbols), minus second share classes (GOOG, FOX, NWS). 495 symbols, frozen
 * below. Mostly small companies. Today's members only (survivors).
 *
 *   #11 (B) "Among dips, the stocks Buffett's or Munger's checklist likes fall hard less often."
 *     Dip = month-end close at least 15% below the highest month-end high of the last 12 months.
 *     Q = dips that Buffett or Munger "likes"; R = the other eligible dips.
 *     Hard fall = a month-end close within the next 12 months at least 30% below the entry close.
 *     Monthly difference = share of hard falls in Q − share in R, in months with at least 5 of each.
 *     PASSES only if ALL hold:
 *       1. the mean monthly difference is < 0 with P(≥ 0) < 10% under a calendar-year cluster bootstrap
 *          (10,000 resamples, seed 10);
 *       2. the pooled 1-in-10 (10th percentile) 12-month return of Q is above that of R;
 *       3. the mean monthly difference is < 0 in both halves, entry 1995-2009 and 2010-2025.
 *   #12 (C) "Stocks Lynch's checklist avoids trail the other stocks."
 *     Monthly gap = mean 12-month return of Lynch "avoids" − mean of all eligible stock-months that month, months
 *     with at least 5 avoids. PASSES only if ALL hold:
 *       1. the mean monthly gap is < 0 with P(≥ 0) < 10% under the same bootstrap;
 *       2. the pooled median 12-month return of avoids is below that of the eligible stock-months that are not;
 *       3. the mean monthly gap is < 0 in both halves.
 *
 *   Consequences, fixed in advance:
 *     #11 PASS → the page may say that, in this test, dips Buffett's or Munger's checklist liked fell 30% or more
 *         less often, quoting both shares; whether the plan uses it (e.g. in sizes) is the owner's decision and a
 *         change of its own. FAIL → the page says it was tested on fresh stocks and did not hold.
 *     #12 PASS → the page may say that stocks Lynch's checklist avoids trailed the other stocks, quoting the gap.
 *         FAIL → the page says it was tested on fresh stocks and did not hold.
 *     Neither changes DIP BUY or the checklists.
 *   Context only: the return gap of Q against R, Buffett and Munger alone, all stock-months (not only dips),
 *   Lynch "likes", 1-in-10 cases, and the same numbers by era.
 * ---------------------------------------------------------------------------------------------------------------
 *
 *   node tools/signal-backtest/backtest_investors_fresh.mjs     downloads on first run (ninth_cache.json), then runs
 */
import fs from 'node:fs';
import path from 'node:path';
import {buildRows, clusterBootstrap, HERE, loadRules, loadUniverse, mean, median, pct, pts, quantile, ROOT} from './investors_common.mjs';

const NINTH = {
  sp500: `
LNT BRK-B BNY BF-B CBRE COR CPAY CSGP CRH ECHO EIX EVRG P EXE FDXF FERG FISV FOXA DOC HONA L MRSH NWSA NTRS OMC Q
RDDT SKYD SW SOLV SWK TPL VLTO VTRS VMRK VYLR`.split(/\s+/).filter(Boolean),
  sp400: `
AGNC AHR AVTR BBWI BCO BDC BHF BSY BTSG CAR CART CDP CHYM CNM CRBG CXT DLB ELAN ESAB EXLS EXPO FCFS FLG FLS G GAP
GEF GHC HR HZN IDCC IESC IRT JHX KBH KD KNF LEA LOPE MLI MMS MOG-A MSA MZTI NEU NLY NXST NXT ORA PK PSN RGLD RYN
SAIC SARO SGI SHC SIRI SN SOLS SPXC STWD TLN TRU TXNM ULS VAL VC VICR VNOM VOYA VVV WMG`.split(/\s+/).filter(Boolean),
  sp600: `
AAMI AAT ABG ABM ABR ACA ACIW ACMR ACT ADAM ADEA ADIG ADMA ADNT ADT ADUS AESI AGNT AGX AGYS AHCO AIN AIR ALG ALGT
AMN AMPH AMRX AMSF AMTM ANDE ANIP AORT AOSL APOG ARLO AROC ARR ASO ASTE ASTH ATEN ATMU AZZ BANF BBT BCPC BFAM BFH
BFS BGC BJRI BKE BLFS BMI BNL BOH BOOT BRC BXMT CALY CARG CASH CBRL CBU CCOI CCS CENT CENTA CERT CFFN CHCO CNK CNR
CNS CNXC CNXN COCO COLL CON CPF CPK CRC CRGY CRSR CRVL CSR CSW CTS CURB CVCO CVSA CWEN CWEN-A CWK CWST CXM CXW DAN
DAVE DBD DCH DCOM DEA DFH DFIN DGII DLX DMC DORM DV DXC DXPE ECG ECPG EFC EFOR EGBN EIG ENOV EPAC EPC ESE ESI EVTC
EYE EZPW FA FBK FBNC FBRT FCF FFBC FG FHB FIZZ FOXF FRPT FSS FTDR FTRE GEO GFF GIII GNL GNW GOLF GPOR GRBK GSHD GT
GTES GTM HAFC HASI HAYW HCSG HFWA HLIT HLX HMN HNI HOPE HRMY HSTM HTLD HTO HWKN HZO IART INDV INVA INVX IOSP IRDM
ITRI IVT JBGS JBSS JBTM JOE JXN KAI KFY KGS KN KOP KRMN KTB KWR LAUR LCII LEU LFST LGIH LIF LGND LKFN LMAT LNN LPG
LQDA LQDT LRN LTC LTH LUMN LZ MAN MATW MBC MBGL MBIN MCRI MD MDU MFP MHO MIR MLKN MMI MPT MRCY MRP MRTN MSGK MTH
MTRN MTUS MTX MXL MYRG NABL NATL NBHC NE NEO NGVT NHC NIC NPK NPO NSP NSSC NTCT NTST NWBI NWL NWN NX NXRT OGN OPLN
OSIS OSW PAHC PARR PATK PBH PBI PCRX PDFS PENG PFBC PHIN PI PIPR PLUS PMT POWL PPLI PRDO PRG PRGO PRKS PRLB PRSU
PSMT PTCT PTGX QDEL QNST RAMP RAL RCUS RDNT RELY RES REYN REX REZI RHI RITM RNST ROCK ROG RSI RUSHA RXO SAFE SABR
SAFT SAH SBH SBSI SCHL SCL SCSC SDGR SEI SEZL SFBS SHEN SHOO SKY SLVM SMP SMPL SNEX SPHR SPNT STAA STBA STRA SUPN
SXI SXT TBBK TDC TDS TFIN THRM TILE TMDX TNC TPC TR TRST TRUP UA UCB UFCS UFPT UNF UNIT UPBD USPH UTI UTL UVV VCEL
VCYT VGNT VIR VRRM VRTS VSAT VSEC VSNT VSTS VSXY VTOL VVX VYX WABC WAY WD WDFC WGO WHD WINA WKC WLY WOR WRBY WRLD WS
WSBC WT WWW XHR XNCR XPEL YOU ZD ZWS`.split(/\s+/).filter(Boolean),
};
const SPLIT = '2010-01', MIN = 5;
const CACHE = path.join(HERE, 'ninth_cache.json'), RESULT = path.join(HERE, 'investors_fresh_result.json');

const {panelOf, hash} = await loadRules();
const data = await loadUniverse(CACHE, NINTH);
const rows = buildRows(data, panelOf);
const byMonth = new Map();
for (const r of rows) (byMonth.get(r.month) ?? byMonth.set(r.month, []).get(r.month)).push(r);
const fellHard = r => r.worst <= -0.30 ? 1 : 0;

// --- #11 ---
const isQ = r => r.dip && (r.verdicts.buffett === 'likes' || r.verdicts.munger === 'likes');
const isR = r => r.dip && !isQ(r);
const diffs = [];
for (const [month, rs] of byMonth) {
  const q = rs.filter(isQ), o = rs.filter(isR);
  if (q.length >= MIN && o.length >= MIN) diffs.push({month, cluster: month.slice(0, 4), value: mean(q.map(fellHard)) - mean(o.map(fellHard))});
}
const B = (() => {
  const d = mean(diffs.map(x => x.value)), p = clusterBootstrap(diffs, 'below');
  const h1 = mean(diffs.filter(x => x.month < SPLIT).map(x => x.value)), h2 = mean(diffs.filter(x => x.month >= SPLIT).map(x => x.value));
  const Q = rows.filter(isQ), R = rows.filter(isR);
  const tests = [d < 0 && p < 0.10, quantile(Q.map(r => r.ret), 0.1) > quantile(R.map(r => r.ret), 0.1), h1 < 0 && h2 < 0];
  return {months: diffs.length, q: Q.length, r: R.length, meanDiff: d, p, firstHalf: h1, secondHalf: h2,
    qHard: mean(Q.map(fellHard)), rHard: mean(R.map(fellHard)), qBad: quantile(Q.map(r => r.ret), 0.1), rBad: quantile(R.map(r => r.ret), 0.1),
    qMean: mean(Q.map(r => r.ret)), rMean: mean(R.map(r => r.ret)), tests, pass: tests.every(Boolean)};
})();

// --- #12 ---
function monthlyGaps(f) {
  const out = [];
  for (const [month, rs] of byMonth) {
    const g = rs.filter(f);
    if (g.length >= MIN) out.push({month, cluster: month.slice(0, 4), value: mean(g.map(r => r.ret)) - mean(rs.map(r => r.ret))});
  }
  return out;
}
const isAvoid = r => r.verdicts.lynch === 'avoids';
const C = (() => {
  const g = monthlyGaps(isAvoid);
  const d = mean(g.map(x => x.value)), p = clusterBootstrap(g, 'below');
  const h1 = mean(g.filter(x => x.month < SPLIT).map(x => x.value)), h2 = mean(g.filter(x => x.month >= SPLIT).map(x => x.value));
  const am = median(rows.filter(isAvoid).map(r => r.ret)), om = median(rows.filter(r => !isAvoid(r)).map(r => r.ret));
  const tests = [d < 0 && p < 0.10, am < om, h1 < 0 && h2 < 0];
  return {months: g.length, n: rows.filter(isAvoid).length, meanGap: d, p, firstHalf: h1, secondHalf: h2, avoidMedian: am, otherMedian: om,
    tests, pass: tests.every(Boolean)};
})();

const listed = Object.values(NINTH).flat().length;
const stocks = new Set(rows.map(r => r.symbol)).size;
console.log(`Pre-registered #11 and #12 on the NINTH list: ${stocks} stocks with a view (of ${listed} listed, ${Object.values(data.ids).filter(Boolean).length} found),`
  + ` ${rows.length.toLocaleString()} stock-months, entry 1995-01..2025-10. Data downloaded ${data.downloaded.slice(0, 10)}.\n`);
const ok = t => t ? 'ok' : 'NOT MET';
console.log(`#11 (B) among dips, Buffett or Munger "likes" fall hard less often: ${B.pass ? 'PASS' : 'FAIL'}`);
console.log(`  ${B.q.toLocaleString()} liked dips, ${B.r.toLocaleString()} other dips, ${B.months} months with at least ${MIN} of each`);
console.log(`  fell 30%+ within the year: liked ${pct(B.qHard)}, other dips ${pct(B.rHard)}`);
console.log(`  1. mean monthly difference ${pts(B.meanDiff)} pts, P(≥ 0) = ${(B.p * 100).toFixed(1)}%  ${ok(B.tests[0])}`);
console.log(`  2. 1-in-10 12-month return: liked ${pct(B.qBad)}, other dips ${pct(B.rBad)}  ${ok(B.tests[1])}`);
console.log(`  3. halves: 1995-2009 ${pts(B.firstHalf)}, 2010-2025 ${pts(B.secondHalf)}  ${ok(B.tests[2])}`);
console.log(`  context: mean 12-month return liked ${pct(B.qMean)}, other dips ${pct(B.rMean)}\n`);
console.log(`#12 (C) stocks Lynch's checklist avoids trail the rest: ${C.pass ? 'PASS' : 'FAIL'}`);
console.log(`  ${C.n.toLocaleString()} stock-months avoided, ${C.months} months with at least ${MIN}`);
console.log(`  1. mean monthly gap ${pts(C.meanGap)} pts a year, P(≥ 0) = ${(C.p * 100).toFixed(1)}%  ${ok(C.tests[0])}`);
console.log(`  2. median 12-month return: avoided ${pct(C.avoidMedian)}, the rest ${pct(C.otherMedian)}  ${ok(C.tests[1])}`);
console.log(`  3. halves: 1995-2009 ${pts(C.firstHalf)}, 2010-2025 ${pts(C.secondHalf)}  ${ok(C.tests[2])}\n`);

console.log('CONTEXT ONLY (cannot ship anything)');
console.log('  group                          months  gap12   fell30%  1-in-10');
const line = (label, f) => {
  const g = rows.filter(f); if (!g.length) return;
  const gaps = monthlyGaps(f);
  console.log(`  ${label.padEnd(30)} ${String(g.length).padStart(6)}  ${pts(gaps.length ? mean(gaps.map(x => x.value)) : NaN)}  ${pct(mean(g.map(fellHard)))}  ${pct(quantile(g.map(r => r.ret), 0.1))}`);
};
line('all with a view', () => true);
line('agree-buy', r => r.agreement === 'agree-buy');
line('agree-avoid', r => r.agreement === 'agree-avoid');
for (const i of ['graham', 'buffett', 'munger', 'lynch', 'ackman']) { line(`${i} likes`, r => r.verdicts[i] === 'likes'); line(`${i} avoids`, r => r.verdicts[i] === 'avoids'); }
line('any dip', r => r.dip);
line('dip, Buffett or Munger likes', isQ);
line('dip, Buffett likes', r => r.dip && r.verdicts.buffett === 'likes');
line('dip, Munger likes', r => r.dip && r.verdicts.munger === 'likes');
line('dip, Lynch avoids', r => r.dip && isAvoid(r));

fs.writeFileSync(RESULT, JSON.stringify({tests: 'pre-registered #11 and #12', rules_sha256: hash, data_downloaded: data.downloaded,
  stocks, stock_months: rows.length, B, C}, null, 2) + '\n');
console.log(`\nRecorded in ${path.relative(ROOT, RESULT)}.`);
