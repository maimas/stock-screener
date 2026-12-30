import {Stock} from "../api/microsoft-money.service";

/**
 * ETFs and other funds have no earnings of their own, so the Signal can't judge them. The provider also tags some
 * partnerships as "etf" (e.g. Energy Transfer LP), so the name must look like a fund too; those show "NO DATA" instead.
 */
export function isFund(stock: Stock): boolean {
  const type = `${stock.quote?.securityType ?? ''} ${stock.equity?.analysis?.assetCategory ?? ''}`;
  const name = `${stock.quote?.displayName ?? ''} ${stock.quote?.shortName ?? ''}`;
  return /etf|fund/i.test(type) && /\b(etf|fund|trust|index|portfolio)\b/i.test(name);
}
