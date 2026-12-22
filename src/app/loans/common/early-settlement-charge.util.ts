/**
 * Name match for the product early-settlement fee.
 * Keep the keywords aligned with EarlyClosureChargeSupport.isEarlySettlementCharge.
 */
export function isEarlySettlementChargeName(name: string | null | undefined): boolean {
  const lowerName = (name || '').toLowerCase();
  return (
    lowerName.includes('foreclosure') ||
    lowerName.includes('early settlement') ||
    lowerName.includes('prepayment') ||
    lowerName.includes('early closure')
  );
}
