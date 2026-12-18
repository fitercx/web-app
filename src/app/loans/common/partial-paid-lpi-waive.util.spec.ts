import { isPartiallyPaidLpi } from './partial-paid-lpi-waive.util';

describe('isPartiallyPaidLpi', () => {
  const lpi = {
    penalty: true,
    chargeTimeType: { value: 'Overdue Fees' },
    amountPaid: 10,
    amountOutstanding: 40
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
    expect(isPartiallyPaidLpi({ ...lpi, penalty: false, chargeTimeType: { value: 'Specified due date' } })).toBe(false);
  });
});
