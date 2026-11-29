'use strict';
/**
 * The broad list the recorder reads once a week (broad.js): the 202 stocks of the newest test, pre-registered #7 (the
 * seventh list, tools/signal-backtest/backtest_validation5.py), the symbols that test saved its prices under
 * (seventh_prices_cache.json). Written down once, on 2026-11-29, and never changed: a forward record is only worth
 * something on a list nobody picked for how it went. Companies that fail stay on it, so the record keeps them.
 */
const BROAD_LIST = Object.freeze([
  'ACI', 'ADC', 'ADTN', 'AL', 'AMCR', 'AMED', 'APG', 'APLE', 'ARCH', 'ASH', 'ASND', 'AUB', 'AWI', 'AX',
  'AZEK', 'AZTA', 'BB', 'BEKE', 'BGS', 'BHE', 'BIRK', 'BKH', 'BLKB', 'BNS', 'BOKF', 'CADE', 'CALM', 'CC',
  'CCK', 'CENX', 'CGNX', 'CHEF', 'CHRD', 'CIVI', 'CNI', 'CNMD', 'CNO', 'COLD', 'COTY', 'CUBI', 'CUZ', 'CVBF',
  'CVE', 'CVI', 'CVLT', 'CWT', 'CYTK', 'DEI', 'DIN', 'DNOW', 'DRH', 'DTM', 'EDU', 'EEFT', 'EG', 'ENS',
  'ENVA', 'EPRT', 'ERIE', 'ESNT', 'ETD', 'EVH', 'FBIN', 'FBP', 'FCPT', 'FELE', 'FHI', 'FIBK', 'FNB', 'FR',
  'FRME', 'FRT', 'FUL', 'FULT', 'FWRD', 'GBCI', 'GBX', 'GFI', 'GIB', 'GIL', 'GL', 'GLNG', 'GLPI', 'GOOS',
  'GVA', 'HCC', 'HGV', 'HL', 'HOMB', 'HRI', 'HSIC', 'HUN', 'HWC', 'ICL', 'IDA', 'INDB', 'INSW', 'IQ',
  'IRTC', 'JJSF', 'KGC', 'KMT', 'KNTK', 'KRG', 'KRO', 'LAC', 'LAZ', 'LBRT', 'LEG', 'LIVN', 'LNTH', 'LOCO',
  'LSTR', 'MATX', 'MC', 'MCY', 'MGA', 'MGEE', 'MGY', 'MMSI', 'MSEX', 'MSM', 'MUR', 'NAVI', 'NHI', 'NSA',
  'NSIT', 'NUS', 'NVCR', 'NVST', 'NWE', 'OHI', 'OR', 'PAAS', 'PAYO', 'PB', 'PBA', 'PBF', 'PCVX', 'PEB',
  'PECO', 'PFSI', 'PLAY', 'PLMR', 'PRVA', 'PTEN', 'PTLO', 'R', 'RCI', 'RDN', 'RDY', 'REXR', 'RPRX', 'RRR',
  'RVMD', 'SBCF', 'SBRA', 'SEM', 'SHG', 'SIG', 'SKT', 'SMTC', 'SPB', 'SPSC', 'SR', 'SSB', 'STC', 'STEP',
  'STNG', 'SUM', 'SWX', 'TALO', 'TDW', 'TECK', 'TEX', 'TFX', 'TGTX', 'THG', 'THS', 'TKO', 'TNK', 'TOWN',
  'TPG', 'TRMK', 'TU', 'UE', 'UGI', 'UI', 'USNA', 'VAC', 'VCTR', 'VIPS', 'VLY', 'VMI', 'WBS', 'WERN',
  'WES', 'WHR', 'WSFS', 'YUMC', 'ZI', 'ZTO',
]);

module.exports = {BROAD_LIST};
