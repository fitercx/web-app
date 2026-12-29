/** Money held for one drawdown inside a shared collection account. */
export interface CollectionLoan {
  loanId: number;
  loanAccountNo: string;
  invoiceNo?: string;
  loanStatusId: number;
  nextDueDate?: number[];
  totalOutstanding: number;
  reserved: number;
}

export interface CollectionAccount {
  savingsAccountId: number;
  savingsAccountNo: string;
  approvedBuyerId?: number;
  approvedBuyerName?: string;
  balance: number;
  reserved: number;
  unallocated: number;
  loans: CollectionLoan[];
}

export interface CollectionSummary {
  lineOfCreditId: number;
  sharedCollectionEnabled: boolean;
  accounts: CollectionAccount[];
}

export interface SharedSavingsAccount {
  savingsAccountId: number;
  shared: boolean;
  clientId?: number;
  lineOfCreditId?: number;
  account?: CollectionAccount;
}

export interface LoanReserveHistory {
  shared: boolean;
  movements: { valueDate: number[]; amount: number }[];
}

const ACTIVE_LOAN_STATUS = 300;

export function roundMoney(value: number): number {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

/** Drawdowns that can still take money. The API returns them oldest due first. */
export function openLoans(account: CollectionAccount): CollectionLoan[] {
  return account.loans.filter(
    (loan) => loan.loanStatusId === ACTIVE_LOAN_STATUS && roundMoney(loan.totalOutstanding - loan.reserved) > 0
  );
}

/** Fills drawdowns in order until the unallocated money runs out. */
export function suggestAllocation(loans: CollectionLoan[], unallocated: number): Map<number, number> {
  let remaining = roundMoney(unallocated);
  const suggestion = new Map<number, number>();
  for (const loan of loans) {
    const amount = Math.max(0, Math.min(remaining, roundMoney(loan.totalOutstanding - loan.reserved)));
    suggestion.set(loan.loanId, roundMoney(amount));
    remaining = roundMoney(remaining - amount);
  }
  return suggestion;
}

/**
 * What the loan may spend on `asOf`: the lowest reserve from that day on, because money used later cannot be spent
 * earlier. Same rule as the server.
 */
export function reserveAsOf(history: LoanReserveHistory, asOf: Date): number {
  const day = new Date(asOf.getFullYear(), asOf.getMonth(), asOf.getDate()).getTime();
  let running = 0;
  let lowest: number | null = null;
  for (const movement of history.movements) {
    const [
      year,
      month,
      date
    ] = movement.valueDate;
    if (new Date(year, month - 1, date).getTime() > day && lowest === null) {
      lowest = running;
    }
    running += Number(movement.amount);
    if (lowest !== null) {
      lowest = Math.min(lowest, running);
    }
  }
  return Math.max(0, roundMoney(lowest === null ? running : lowest));
}
