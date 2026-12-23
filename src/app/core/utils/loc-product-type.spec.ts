import {
  LocProductType,
  getDefaultAdvancePercentage,
  getDefaultInterestChargeTimeCode,
  getLocBadgeLabel,
  getLoanProductDisplayLabel,
  getLocDisplayName,
  getLocProductTypeId,
  getLocProductTypeOptionLabel,
  getLocTypeLabel,
  isAnyLocProductType,
  isPayable,
  isReceivableFamily,
  isReceivableInvoiceFinancing,
  isReceivableNonRecourse,
  isShortDisbursedReceivable,
  toLocProductType
} from './loc-product-type';

describe('loc-product-type', () => {
  it('resolves codes, ids and numeric strings', () => {
    expect(toLocProductType('RECEIVABLE')).toBe(LocProductType.RECEIVABLE);
    expect(toLocProductType('payable')).toBe(LocProductType.PAYABLE);
    expect(toLocProductType(3)).toBe(LocProductType.RECEIVABLE_NON_RECOURSE);
    expect(toLocProductType('3')).toBe(LocProductType.RECEIVABLE_NON_RECOURSE);
    expect(toLocProductType(4)).toBe(LocProductType.RECEIVABLE_INVOICE_FINANCING);
    expect(toLocProductType('receivable_invoice_financing')).toBe(LocProductType.RECEIVABLE_INVOICE_FINANCING);
    expect(toLocProductType(null)).toBeNull();
    expect(toLocProductType('')).toBeNull();
    expect(toLocProductType('UNKNOWN')).toBeNull();
    expect(toLocProductType(9)).toBeNull();
  });

  it('maps types back to ids', () => {
    expect(getLocProductTypeId('RECEIVABLE')).toBe(1);
    expect(getLocProductTypeId('PAYABLE')).toBe(2);
    expect(getLocProductTypeId('RECEIVABLE_NON_RECOURSE')).toBe(3);
    expect(getLocProductTypeId('RECEIVABLE_INVOICE_FINANCING')).toBe(4);
    expect(getLocProductTypeId(undefined)).toBeNull();
  });

  it('treats non-recourse and invoice financing as receivable family but not short disbursed', () => {
    expect(isReceivableFamily('RECEIVABLE')).toBe(true);
    expect(isReceivableFamily('RECEIVABLE_NON_RECOURSE')).toBe(true);
    expect(isReceivableFamily('RECEIVABLE_INVOICE_FINANCING')).toBe(true);
    expect(isReceivableFamily('PAYABLE')).toBe(false);
    expect(isReceivableFamily(null)).toBe(false);

    expect(isShortDisbursedReceivable('RECEIVABLE')).toBe(true);
    expect(isShortDisbursedReceivable('RECEIVABLE_NON_RECOURSE')).toBe(false);
    expect(isShortDisbursedReceivable('RECEIVABLE_INVOICE_FINANCING')).toBe(false);
    expect(isShortDisbursedReceivable('PAYABLE')).toBe(false);

    expect(isReceivableNonRecourse(3)).toBe(true);
    expect(isReceivableNonRecourse(4)).toBe(false);
    expect(isReceivableInvoiceFinancing(4)).toBe(true);
    expect(isReceivableInvoiceFinancing(3)).toBe(false);
    expect(isPayable(2)).toBe(true);
    expect(isAnyLocProductType('RECEIVABLE_NON_RECOURSE')).toBe(true);
    expect(isAnyLocProductType('RECEIVABLE_INVOICE_FINANCING')).toBe(true);
    expect(isAnyLocProductType(undefined)).toBe(false);
  });

  it('picks LOC form defaults', () => {
    expect(getDefaultInterestChargeTimeCode(1)).toBe('UPFRONT');
    expect(getDefaultInterestChargeTimeCode(2)).toBe('POST_DISBURSEMENT');
    expect(getDefaultInterestChargeTimeCode(3)).toBe('POST_DISBURSEMENT');
    expect(getDefaultInterestChargeTimeCode(4)).toBe('POST_DISBURSEMENT');
    expect(getDefaultInterestChargeTimeCode('')).toBeNull();

    expect(getDefaultAdvancePercentage(1)).toBe('90');
    expect(getDefaultAdvancePercentage(3)).toBe('90');
    expect(getDefaultAdvancePercentage(4)).toBe('90');
    expect(getDefaultAdvancePercentage('payable')).toBe('100');
    expect(getDefaultAdvancePercentage(null)).toBeNull();
  });

  it('builds labels', () => {
    expect(getLocBadgeLabel('RECEIVABLE_NON_RECOURSE')).toBe('LOC FACTORING');
    expect(getLocBadgeLabel('RECEIVABLE_INVOICE_FINANCING')).toBe('LOC INVOICE FINANCING');
    expect(getLocBadgeLabel('PAYABLE')).toBe('LOC PAYABLE');
    expect(getLocBadgeLabel(undefined)).toBe('LOC RECEIVABLE');
    expect(getLocDisplayName(3)).toBe('LOC Factoring');
    expect(getLocDisplayName(4)).toBe('LOC Invoice Financing');
    expect(getLocDisplayName(2)).toBe('LOC Payable');

    expect(getLocTypeLabel('RECEIVABLE')).toBe('Receivable');
    expect(getLocTypeLabel('PAYABLE')).toBe('Payable');
    expect(getLocTypeLabel('RECEIVABLE_NON_RECOURSE')).toBe('Factoring');
    expect(getLocTypeLabel('RECEIVABLE_INVOICE_FINANCING')).toBe('Invoice Financing');
    expect(getLocTypeLabel(undefined)).toBe('Receivable');
  });

  it('shows user-facing names in backend-provided labels', () => {
    expect(
      getLocProductTypeOptionLabel({
        id: 3,
        code: 'RECEIVABLE_NON_RECOURSE',
        value: 'Receivable non recourse product type'
      })
    ).toBe('Factoring');
    expect(getLocProductTypeOptionLabel({ id: 3 })).toBe('Factoring');
    expect(
      getLocProductTypeOptionLabel({
        id: 4,
        code: 'RECEIVABLE_INVOICE_FINANCING',
        value: 'Receivable invoice financing product type'
      })
    ).toBe('Invoice Financing');
    expect(getLocProductTypeOptionLabel({ id: 4 })).toBe('Invoice Financing');
    expect(getLocProductTypeOptionLabel({ id: 1, code: 'RECEIVABLE', value: 'Receivable product type' })).toBe(
      'Receivable product type'
    );
    expect(getLocProductTypeOptionLabel({ id: 2, code: 'PAYABLE' })).toBe('PAYABLE');
    expect(getLocProductTypeOptionLabel({ code: 'OTHER', value: 'Other' })).toBe('Other');

    expect(getLoanProductDisplayLabel('Invoice Discounting (Non-Recourse)')).toBe('Factoring');
    expect(getLoanProductDisplayLabel('Invoice Financing')).toBe('Invoice Financing');
    expect(getLoanProductDisplayLabel('Invoice Discounting')).toBe('Invoice Discounting');
    expect(getLoanProductDisplayLabel(null)).toBe('');
  });
});
