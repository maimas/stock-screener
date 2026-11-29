// Written by tools/signal-backtest/investors_evidence.mjs from the results of pre-registered #10-#13. Do not edit.
// Fractions: 0.205 = 20.5%; gaps are fractions of a year's return (0.067 = 6.7 points).
export const INVESTOR_EVIDENCE = {
  "agreement": {
    "stocks": 493,
    "from": "1995",
    "to": "2025",
    "buyPass": false,
    "buyGap": -0.0258,
    "avoidPass": false,
    "avoidGap": 0.1002
  },
  "qualityDips": {
    "stocks": 474,
    "pass": true,
    "likedFellHard": 0.2055,
    "otherFellHard": 0.2846,
    "likedMean": 0.1702,
    "otherMean": 0.2368
  },
  "lynchAvoids": {
    "stocks": 474,
    "pass": true,
    "gap": -0.0667
  },
  "copyFilings": {
    "pass": false,
    "buys": 80,
    "meanExcess": -0.0351,
    "medianExcess": -0.0683
  }
} as const;
