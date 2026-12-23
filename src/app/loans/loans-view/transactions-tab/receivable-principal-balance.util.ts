import { sortTransactionsByValueDate } from 'app/core/utils/transaction-chronology';

export interface PrincipalBalanceTransaction {
  id: number;
  date?: number[] | Date | string | null;
  amount?: number;
  principalPortion?: number;
  outstandingLoanBalance?: number | null;
  reversed?: boolean;
  type?: {
    id?: number;
    disbursement?: boolean;
    accrual?: boolean;
    chargeback?: boolean;
    creditBalanceRefund?: boolean;
  };
}

/**
 * Receivable LOC stores the funded amount on the disbursement row and then
 * subtracts both principal and interest. Loan Balance is remaining principal:
 * start from the net principal and subtract only principal portions.
 */
export function receivablePrincipalLoanBalances(
  transactions: PrincipalBalanceTransaction[] = [],
  loanPrincipal: number
): Map<number, number> {
  const balances = new Map<number, number>();
  const ordered = sortTransactionsByValueDate(transactions)
    .slice()
    .reverse()
    .filter((transaction) => !transaction.reversed && !transaction.type?.accrual && hasStoredBalance(transaction));

  let balance = 0;
  let disbursed = false;
  const principal = Number(loanPrincipal) || 0;

  for (const transaction of ordered) {
    if (isDisbursement(transaction)) {
      if (!disbursed && principal > 0) {
        balance = principal;
      } else {
        balance = roundMoney(balance + amountOf(transaction));
      }
      disbursed = true;
    } else if (transaction.type?.chargeback || transaction.type?.creditBalanceRefund) {
      balance = roundMoney(balance + principalPortionOf(transaction));
    } else {
      balance = roundMoney(balance - principalPortionOf(transaction));
    }

    if (balance < 0) {
      balance = 0;
    }
    balances.set(transaction.id, balance);
  }

  return balances;
}

function hasStoredBalance(transaction: PrincipalBalanceTransaction): boolean {
  return transaction.outstandingLoanBalance !== null && transaction.outstandingLoanBalance !== undefined;
}

function isDisbursement(transaction: PrincipalBalanceTransaction): boolean {
  return !!transaction.type?.disbursement || transaction.type?.id === 1;
}

function amountOf(transaction: PrincipalBalanceTransaction): number {
  return Number(transaction.amount) || 0;
}

function principalPortionOf(transaction: PrincipalBalanceTransaction): number {
  const principal = Number(transaction.principalPortion);
  if (Number.isFinite(principal) && principal !== 0) {
    return principal;
  }
  if (transaction.type?.chargeback || transaction.type?.creditBalanceRefund) {
    return amountOf(transaction);
  }
  return 0;
}

function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 1e6) / 1e6;
}
