import { bulkWaiveSelectionIncludesPartiallyPaidLpi, isPartiallyPaidLpi } from './partial-paid-lpi-waive.util';

describe('isPartiallyPaidLpi', () => {
  const lpi = {
    penalty: true,
    chargeTimeType: { id: 9, code: 'chargeTimeType.overdueInstallment', value: 'Overdue Fees' },
    amountPaid: 10,
    amountOutstanding: 40,
    dueDate: [
      2026,
      12,
      1
    ]
  };

  it('is true when an overdue penalty has both a paid amount and an outstanding amount', () => {
    expect(isPartiallyPaidLpi(lpi)).toBe(true);
  });

  it('is false for an unpaid overdue penalty', () => {
    expect(isPartiallyPaidLpi({ ...lpi, amountPaid: 0 })).toBe(false);
  });

  it('is false when the overdue penalty is fully paid', () => {
    expect(isPartiallyPaidLpi({ ...lpi, paid: true, amountOutstanding: 0 })).toBe(false);
  });

  it('is false for a partially paid fee that is not an overdue penalty', () => {
    expect(
      isPartiallyPaidLpi({
        ...lpi,
        penalty: false,
        chargeTimeType: { id: 2, code: 'chargeTimeType.specifiedDueDate', value: 'Specified due date' }
      })
    ).toBe(false);
  });

  it('matches an overdue installment by enum id even when the English label is missing', () => {
    expect(isPartiallyPaidLpi({ ...lpi, chargeTimeType: { id: 9 } })).toBe(true);
  });

  it('matches an overdue installment by enum code even when the English label is missing', () => {
    expect(isPartiallyPaidLpi({ ...lpi, chargeTimeType: { code: 'chargeTimeType.overdueInstallment' } })).toBe(true);
  });

  it('is false when only the English overdue label is present', () => {
    expect(isPartiallyPaidLpi({ ...lpi, chargeTimeType: { value: 'Overdue Fees' } })).toBe(false);
  });
});

describe('bulkWaiveSelectionIncludesPartiallyPaidLpi', () => {
  const partialLpi = {
    penalty: true,
    chargeTimeType: { id: 9, code: 'chargeTimeType.overdueInstallment' },
    amountPaid: 1.56,
    amountOutstanding: 1.56,
    dueDate: [
      2026,
      12,
      1
    ]
  };
  const unpaidLpi = {
    penalty: true,
    chargeTimeType: { id: 9, code: 'chargeTimeType.overdueInstallment' },
    amountPaid: 0,
    amountOutstanding: 3.12,
    dueDate: [
      2026,
      12,
      2
    ]
  };
  const charges = [
    partialLpi,
    unpaidLpi
  ];

  it('is true for waive-all when a partially paid LPI is on the loan', () => {
    expect(bulkWaiveSelectionIncludesPartiallyPaidLpi(charges, { waiveAll: true })).toBe(true);
  });

  it('is false for a date range that excludes the partially paid LPI', () => {
    expect(
      bulkWaiveSelectionIncludesPartiallyPaidLpi(charges, {
        startDate: new Date(2026, 11, 2),
        endDate: new Date(2026, 11, 2)
      })
    ).toBe(false);
  });

  it('is true for a date range that includes the partially paid LPI', () => {
    expect(
      bulkWaiveSelectionIncludesPartiallyPaidLpi(charges, {
        startDate: new Date(2026, 11, 1),
        endDate: new Date(2026, 11, 2)
      })
    ).toBe(true);
  });

  it('is false for an EMI selection that excludes the partially paid LPI', () => {
    expect(
      bulkWaiveSelectionIncludesPartiallyPaidLpi(charges, { selectedEmiNumbers: [2] }, (charge) =>
        charge === partialLpi ? 1 : 2
      )
    ).toBe(false);
  });

  it('is true for an EMI selection that includes the partially paid LPI', () => {
    expect(
      bulkWaiveSelectionIncludesPartiallyPaidLpi(charges, { selectedEmiNumbers: [1] }, (charge) =>
        charge === partialLpi ? 1 : 2
      )
    ).toBe(true);
  });

  it('is false for waive-all when no LPI is partially paid', () => {
    expect(bulkWaiveSelectionIncludesPartiallyPaidLpi([unpaidLpi], { waiveAll: true })).toBe(false);
  });

  it('matches a date range after the charges tab has parsed due dates into Date objects', () => {
    const parsedCharges = [
      { ...partialLpi, dueDate: new Date(2026, 11, 1) },
      { ...unpaidLpi, dueDate: new Date(2026, 11, 2) }
    ];
    expect(
      bulkWaiveSelectionIncludesPartiallyPaidLpi(parsedCharges, {
        startDate: new Date(2026, 11, 2),
        endDate: new Date(2026, 11, 2)
      })
    ).toBe(false);
    expect(
      bulkWaiveSelectionIncludesPartiallyPaidLpi(parsedCharges, {
        startDate: new Date(2026, 11, 1),
        endDate: new Date(2026, 11, 1)
      })
    ).toBe(true);
  });
});
