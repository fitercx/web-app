import { receivablePrincipalLoanBalances } from './receivable-principal-balance.util';

describe('receivablePrincipalLoanBalances', () => {
  it('shows net principal on the Careever disbursement and keeps later principal balances', () => {
    const balances = receivablePrincipalLoanBalances(
      [
        {
          id: 33230,
          date: [
            2026,
            7,
            30
          ],
          amount: 298878.5,
          outstandingLoanBalance: 315199.81,
          type: { id: 1, disbursement: true }
        },
        {
          id: 63234,
          date: [
            2026,
            10,
            28
          ],
          amount: 79773.36,
          principalPortion: 63452.05,
          outstandingLoanBalance: 235426.45,
          type: { id: 2 }
        },
        {
          id: 72574,
          date: [
            2026,
            11,
            25
          ],
          amount: 49230.93,
          principalPortion: 44006.43,
          outstandingLoanBalance: 191420.02,
          type: { id: 2 }
        }
      ],
      298878.5
    );

    expect(balances.get(33230)).toBe(298878.5);
    expect(balances.get(63234)).toBe(235426.45);
    expect(balances.get(72574)).toBe(191420.02);
  });

  it('does not reduce principal when a receivable repayment pays only interest', () => {
    const balances = receivablePrincipalLoanBalances(
      [
        {
          id: 1,
          date: [
            2026,
            11,
            17
          ],
          amount: 12000,
          outstandingLoanBalance: 12000,
          type: { id: 1, disbursement: true }
        },
        {
          id: 2,
          date: [
            2026,
            12,
            22
          ],
          amount: 100,
          principalPortion: 0,
          outstandingLoanBalance: 11900,
          type: { id: 2 }
        }
      ],
      12000
    );

    expect(balances.get(1)).toBe(12000);
    expect(balances.get(2)).toBe(12000);
  });
});
