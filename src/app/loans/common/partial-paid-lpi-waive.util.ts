/**
 * LMS-179. An overdue penalty is partially paid when some of it has been paid and some is still outstanding.
 * The operator waive actions are disabled for that charge. Unpaid LPI and other fees stay waivable.
 */
export const PARTIAL_PAID_LPI_WAIVE_TOOLTIP = 'A partially paid LPI cannot be waived';

export function isPartiallyPaidLpi(
  charge:
    | {
        penalty?: boolean;
        paid?: boolean;
        waived?: boolean;
        amountPaid?: number | string;
        amountOutstanding?: number | string;
        chargeTimeType?: { value?: string };
      }
    | null
    | undefined
): boolean {
  if (!charge?.penalty || charge.paid || charge.waived) {
    return false;
  }
  const chargeTime = charge.chargeTimeType?.value;
  if (typeof chargeTime !== 'string' || !chargeTime.toLowerCase().includes('overdue')) {
    return false;
  }
  return Number(charge.amountPaid || 0) > 0 && Number(charge.amountOutstanding || 0) > 0;
}
