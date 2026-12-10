/** Preview of the documented demo policy; actual refunds need a server quote. */
export function refundPreviewGrosze(start: string, paidGrosze: number, now: number): number {
  const hoursUntilStart = (Date.parse(start) - now) / 3_600_000;
  if (hoursUntilStart >= 24) return paidGrosze;
  if (hoursUntilStart >= 2) return Math.floor(paidGrosze / 2);
  return 0;
}
