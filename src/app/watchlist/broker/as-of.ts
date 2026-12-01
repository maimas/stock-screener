/**
 * "as of 14:05": when the server last copied the practice account from Alpaca, in this computer's time; with the day
 * when that was not today ("as of Nov 19, 14:05"). When Alpaca did not answer the last time it was asked, it says so:
 * what is shown is then the copy from that time.
 */
export function asOfText(syncedAt: string, now: Date, stale = false): string {
  const at = new Date(syncedAt);
  const notAnswering = 'Alpaca is not answering';
  if (isNaN(at.getTime())) {
    return stale ? notAnswering : '';
  }
  const pad = (n: number) => String(n).padStart(2, '0');
  const sameDay = at.getFullYear() === now.getFullYear() && at.getMonth() === now.getMonth() && at.getDate() === now.getDate();
  const day = sameDay ? '' : `${at.toLocaleDateString('en-US', {month: 'short', day: 'numeric'})}, `;
  return `as of ${day}${pad(at.getHours())}:${pad(at.getMinutes())}` + (stale ? ` · ${notAnswering}` : '');
}
