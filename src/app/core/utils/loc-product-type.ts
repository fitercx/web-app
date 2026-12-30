/**
 * Line of credit product types, mirroring the backend `LocProductType` enum.
 * The backend returns the code (enum name) on LOC/loan payloads and the id on template options.
 */
export enum LocProductType {
  RECEIVABLE = 'RECEIVABLE',
  PAYABLE = 'PAYABLE',
  RECEIVABLE_NON_RECOURSE = 'RECEIVABLE_NON_RECOURSE',
  RECEIVABLE_INVOICE_FINANCING = 'RECEIVABLE_INVOICE_FINANCING'
}

export type LocProductTypeInput = LocProductType | string | number | null | undefined;

const LOC_PRODUCT_TYPE_BY_ID: Record<number, LocProductType> = {
  1: LocProductType.RECEIVABLE,
  2: LocProductType.PAYABLE,
  3: LocProductType.RECEIVABLE_NON_RECOURSE,
  4: LocProductType.RECEIVABLE_INVOICE_FINANCING
};

function assertNever(value: never): never {
  throw new Error(`Unhandled LOC product type: ${value}`);
}

/** Resolves a code (any case), numeric id, or numeric string to a `LocProductType`. */
export function toLocProductType(input: LocProductTypeInput): LocProductType | null {
  if (input === null || input === undefined || input === '') {
    return null;
  }
  if (typeof input === 'number' || /^\d+$/.test(String(input).trim())) {
    return LOC_PRODUCT_TYPE_BY_ID[Number(input)] ?? null;
  }
  const code = String(input).trim().toUpperCase();
  return (Object.values(LocProductType) as string[]).includes(code) ? (code as LocProductType) : null;
}

export function getLocProductTypeId(input: LocProductTypeInput): number | null {
  const type = toLocProductType(input);
  if (type === null) {
    return null;
  }
  switch (type) {
    case LocProductType.RECEIVABLE:
      return 1;
    case LocProductType.PAYABLE:
      return 2;
    case LocProductType.RECEIVABLE_NON_RECOURSE:
      return 3;
    case LocProductType.RECEIVABLE_INVOICE_FINANCING:
      return 4;
    default:
      return assertNever(type);
  }
}

/** Buyer / invoice / advance semantics: receivable, receivable non-recourse and invoice financing. */
export function isReceivableFamily(input: LocProductTypeInput): boolean {
  const type = toLocProductType(input);
  if (type === null) {
    return false;
  }
  switch (type) {
    case LocProductType.RECEIVABLE:
    case LocProductType.RECEIVABLE_NON_RECOURSE:
    case LocProductType.RECEIVABLE_INVOICE_FINANCING:
      return true;
    case LocProductType.PAYABLE:
      return false;
    default:
      return assertNever(type);
  }
}

/** Receivable financing with short disbursal (interest deducted upfront). Excludes non-recourse and invoice financing. */
export function isShortDisbursedReceivable(input: LocProductTypeInput): boolean {
  const type = toLocProductType(input);
  if (type === null) {
    return false;
  }
  switch (type) {
    case LocProductType.RECEIVABLE:
      return true;
    case LocProductType.PAYABLE:
    case LocProductType.RECEIVABLE_NON_RECOURSE:
    case LocProductType.RECEIVABLE_INVOICE_FINANCING:
      return false;
    default:
      return assertNever(type);
  }
}

export function isReceivableNonRecourse(input: LocProductTypeInput): boolean {
  return toLocProductType(input) === LocProductType.RECEIVABLE_NON_RECOURSE;
}

export function isReceivableInvoiceFinancing(input: LocProductTypeInput): boolean {
  return toLocProductType(input) === LocProductType.RECEIVABLE_INVOICE_FINANCING;
}

export function isPayable(input: LocProductTypeInput): boolean {
  return toLocProductType(input) === LocProductType.PAYABLE;
}

export function isAnyLocProductType(input: LocProductTypeInput): boolean {
  return toLocProductType(input) !== null;
}

/** Default LOC interest charge time code: upfront only for short-disbursed receivable. */
export function getDefaultInterestChargeTimeCode(input: LocProductTypeInput): 'UPFRONT' | 'POST_DISBURSEMENT' | null {
  const type = toLocProductType(input);
  if (type === null) {
    return null;
  }
  switch (type) {
    case LocProductType.RECEIVABLE:
      return 'UPFRONT';
    case LocProductType.PAYABLE:
    case LocProductType.RECEIVABLE_NON_RECOURSE:
    case LocProductType.RECEIVABLE_INVOICE_FINANCING:
      return 'POST_DISBURSEMENT';
    default:
      return assertNever(type);
  }
}

/** Default advance percentage: 90% for the receivable family, 100% for payable. */
export function getDefaultAdvancePercentage(input: LocProductTypeInput): string | null {
  const type = toLocProductType(input);
  if (type === null) {
    return null;
  }
  return isReceivableFamily(type) ? '90' : '100';
}

/** User-facing name of the non-recourse product; the backend code stays RECEIVABLE_NON_RECOURSE. */
export const FACTORING_DISPLAY_NAME = 'Factoring';

/** User-facing name of the invoice financing product; the backend code is RECEIVABLE_INVOICE_FINANCING. */
export const INVOICE_FINANCING_DISPLAY_NAME = 'Invoice Financing';

/** Backend loan product label for non-recourse loans (CredX loan search SQL). */
const NON_RECOURSE_LOAN_PRODUCT_LABEL = 'Invoice Discounting (Non-Recourse)';

/** Label for a backend LOC product type option (`{ id, code, value }`). */
export function getLocProductTypeOptionLabel(option: { id?: number | string; code?: string; value?: string }): string {
  const type = toLocProductType(option.code) ?? toLocProductType(option.id);
  const backendLabel = option.value || option.code || '';
  if (type === null) {
    return backendLabel;
  }
  switch (type) {
    case LocProductType.RECEIVABLE:
    case LocProductType.PAYABLE:
      return backendLabel;
    case LocProductType.RECEIVABLE_NON_RECOURSE:
      return FACTORING_DISPLAY_NAME;
    case LocProductType.RECEIVABLE_INVOICE_FINANCING:
      return INVOICE_FINANCING_DISPLAY_NAME;
    default:
      return assertNever(type);
  }
}

/** Maps backend loan product labels to their display name. */
export function getLoanProductDisplayLabel(label: string | null | undefined): string {
  return label === NON_RECOURSE_LOAN_PRODUCT_LABEL ? FACTORING_DISPLAY_NAME : label || '';
}

/** Short type label for LOC lists, e.g. "Receivable" or "Factoring". */
export function getLocTypeLabel(input: LocProductTypeInput): string {
  const type = toLocProductType(input) ?? LocProductType.RECEIVABLE;
  switch (type) {
    case LocProductType.RECEIVABLE:
      return 'Receivable';
    case LocProductType.PAYABLE:
      return 'Payable';
    case LocProductType.RECEIVABLE_NON_RECOURSE:
      return FACTORING_DISPLAY_NAME;
    case LocProductType.RECEIVABLE_INVOICE_FINANCING:
      return INVOICE_FINANCING_DISPLAY_NAME;
    default:
      return assertNever(type);
  }
}

/** Badge text shown on LOC screens, e.g. "LOC FACTORING". */
export function getLocBadgeLabel(input: LocProductTypeInput): string {
  const type = toLocProductType(input) ?? LocProductType.RECEIVABLE;
  switch (type) {
    case LocProductType.RECEIVABLE:
      return 'LOC RECEIVABLE';
    case LocProductType.PAYABLE:
      return 'LOC PAYABLE';
    case LocProductType.RECEIVABLE_NON_RECOURSE:
      return 'LOC FACTORING';
    case LocProductType.RECEIVABLE_INVOICE_FINANCING:
      return 'LOC INVOICE FINANCING';
    default:
      return assertNever(type);
  }
}

/** Title-case display name, e.g. "LOC Factoring". */
export function getLocDisplayName(input: LocProductTypeInput): string {
  const type = toLocProductType(input) ?? LocProductType.RECEIVABLE;
  switch (type) {
    case LocProductType.RECEIVABLE:
      return 'LOC Receivable';
    case LocProductType.PAYABLE:
      return 'LOC Payable';
    case LocProductType.RECEIVABLE_NON_RECOURSE:
      return 'LOC Factoring';
    case LocProductType.RECEIVABLE_INVOICE_FINANCING:
      return 'LOC Invoice Financing';
    default:
      return assertNever(type);
  }
}
