import { CollectionAccount, CollectionLoan, openLoans, reserveAsOf, suggestAllocation } from './shared-collection.util';

const loan = (loanId: number, totalOutstanding: number, reserved = 0, loanStatusId = 300): CollectionLoan => ({
  loanId,
  loanAccountNo: String(loanId),
  loanStatusId,
  totalOutstanding,
  reserved
});

describe('shared collection calculations', () => {
  it('suggests the oldest due drawdown first and stops when the money runs out', () => {
    const result = suggestAllocation(
      [
        loan(1, 60, 10),
        loan(2, 40),
        loan(3, 30)],
      70
    );
    expect([...result.values()]).toEqual([
      50,
      20,
      0
    ]);
  });

  it('suggests nothing when there is no unallocated money', () => {
    expect([...suggestAllocation([loan(1, 60)], 0).values()]).toEqual([0]);
  });

  it('does not lose cents', () => {
    const result = suggestAllocation(
      [
        loan(1, 0.1),
        loan(2, 0.2)],
      0.3
    );
    expect([...result.values()]).toEqual([
      0.1,
      0.2
    ]);
  });

  it('lists only active drawdowns that still need money', () => {
    const account = {
      loans: [
        loan(1, 50, 50),
        loan(2, 50, 20),
        loan(3, 50, 0, 600)]
    } as CollectionAccount;
    expect(openLoans(account).map((item) => item.loanId)).toEqual([2]);
  });

  it('counts only money that arrived by the value date', () => {
    const history = { shared: true, movements: [{ valueDate: [
            2026,
            12,
            20
          ], amount: 100 }] };
    expect(reserveAsOf(history, new Date(2026, 11, 19))).toBe(0);
    expect(reserveAsOf(history, new Date(2026, 11, 20))).toBe(100);
  });

  it('does not offer money that was used after the value date', () => {
    const history = {
      shared: true,
      movements: [
        { valueDate: [
            2026,
            12,
            10
          ], amount: 100 },
        { valueDate: [
            2026,
            12,
            15
          ], amount: -80 }
      ]
    };
    expect(reserveAsOf(history, new Date(2026, 11, 12))).toBe(20);
  });
});
