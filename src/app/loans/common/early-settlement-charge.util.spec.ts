import { isEarlySettlementChargeName } from './early-settlement-charge.util';

describe('isEarlySettlementChargeName', () => {
  it('matches the product early settlement fee name', () => {
    expect(isEarlySettlementChargeName('Early Settlement Fee')).toBe(true);
  });

  it('matches the backend aliases regardless of case', () => {
    expect(isEarlySettlementChargeName('Foreclosure Fee')).toBe(true);
    expect(isEarlySettlementChargeName('PREPAYMENT CHARGE')).toBe(true);
    expect(isEarlySettlementChargeName('Early Closure Fee')).toBe(true);
  });

  it('is false for unrelated charges and empty names', () => {
    expect(isEarlySettlementChargeName('Daily Late Repayment Fee')).toBe(false);
    expect(isEarlySettlementChargeName('Processing Fee')).toBe(false);
    expect(isEarlySettlementChargeName('')).toBe(false);
    expect(isEarlySettlementChargeName(null)).toBe(false);
    expect(isEarlySettlementChargeName(undefined)).toBe(false);
  });
});
