/**
 * LMS-179. An overdue penalty is partially paid when some of it has been paid and some is still outstanding.
 * Operator waive is blocked only for that charge. Unpaid LPI on the same loan stay waivable, including a bulk
 * selection whose EMIs or dates exclude the partially paid LPI.
 */
export const PARTIAL_PAID_LPI_WAIVE_TOOLTIP = 'A partially paid LPI cannot be waived';
export const PARTIAL_PAID_LPI_BULK_SELECTION_MESSAGE =
  'This selection includes a partially paid LPI, which cannot be waived.';

/** ChargeTimeType.OVERDUE_INSTALLMENT. Match the enum id/code so the check does not depend on the English label. */
export const OVERDUE_INSTALLMENT_CHARGE_TIME_ID = 9;
export const OVERDUE_INSTALLMENT_CHARGE_TIME_CODE = 'chargeTimeType.overdueInstallment';

export function isOverdueInstallmentCharge(
  charge:
    | {
        chargeTimeType?: { id?: number; code?: string; value?: string };
      }
    | null
    | undefined
): boolean {
  const chargeTimeType = charge?.chargeTimeType;
  return (
    chargeTimeType?.id === OVERDUE_INSTALLMENT_CHARGE_TIME_ID ||
    chargeTimeType?.code === OVERDUE_INSTALLMENT_CHARGE_TIME_CODE
  );
}

export function isPartiallyPaidLpi(
  charge:
    | {
        penalty?: boolean;
        paid?: boolean;
        waived?: boolean;
        amountPaid?: number | string;
        amountOutstanding?: number | string;
        chargeTimeType?: { id?: number; code?: string; value?: string };
      }
    | null
    | undefined
): boolean {
  if (!charge?.penalty || charge.paid || charge.waived || !isOverdueInstallmentCharge(charge)) {
    return false;
  }
  return Number(charge.amountPaid || 0) > 0 && Number(charge.amountOutstanding || 0) > 0;
}

export function chargeDueDate(charge: { dueDate?: number[] | string | Date } | null | undefined): Date | null {
  const dueDate = charge?.dueDate;
  if (!dueDate) {
    return null;
  }
  if (dueDate instanceof Date) {
    return startOfDay(dueDate);
  }
  if (Array.isArray(dueDate) && dueDate.length >= 3) {
    return new Date(dueDate[0], dueDate[1] - 1, dueDate[2]);
  }
  if (typeof dueDate === 'string') {
    const parsed = new Date(dueDate);
    return Number.isNaN(parsed.getTime()) ? null : startOfDay(parsed);
  }
  return null;
}

export function bulkWaiveSelectionIncludesPartiallyPaidLpi(
  charges: any[] | null | undefined,
  selection: {
    waiveAll?: boolean;
    selectedEmiNumbers?: number[] | null;
    startDate?: Date | null;
    endDate?: Date | null;
  },
  installmentNumberForCharge?: (charge: any) => number | null
): boolean {
  const partialCharges = (charges || []).filter((charge) => isPartiallyPaidLpi(charge));
  if (!partialCharges.length) {
    return false;
  }
  if (selection?.waiveAll) {
    return true;
  }
  if (selection?.selectedEmiNumbers?.length) {
    return partialCharges.some((charge) => {
      const installmentNumber = installmentNumberForCharge ? installmentNumberForCharge(charge) : null;
      return installmentNumber != null && selection.selectedEmiNumbers.includes(installmentNumber);
    });
  }
  if (selection?.startDate) {
    const start = startOfDay(selection.startDate);
    const end = startOfDay(selection.endDate || selection.startDate);
    return partialCharges.some((charge) => {
      const dueDate = chargeDueDate(charge);
      return !!dueDate && dueDate.getTime() >= start.getTime() && dueDate.getTime() <= end.getTime();
    });
  }
  return false;
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}
