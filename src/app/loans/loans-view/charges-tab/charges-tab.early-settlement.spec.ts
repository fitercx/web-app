import { ChargesTabComponent } from './charges-tab.component';

describe('ChargesTabComponent early settlement remove', () => {
  function createComponent(): ChargesTabComponent {
    const component = new ChargesTabComponent(
      {} as any,
      { parent: { data: { subscribe: (): void => undefined } } } as any,
      {} as any,
      {} as any,
      { instant: (key: string): string => key } as any,
      {
        open: (): { afterClosed: () => { subscribe: () => void } } => ({
          afterClosed: (): { subscribe: () => void } => ({ subscribe: (): void => undefined })
        })
      } as any,
      {} as any,
      {} as any,
      {} as any
    );
    component.status = 'Active';
    component.isReadOnlyView = false;
    return component;
  }

  const unpaidFee = {
    name: 'Early Settlement Fee',
    paid: false,
    waived: false,
    isReversed: false,
    amountPaid: 0,
    amountOutstanding: 250
  };

  it('allows removing an unpaid early settlement fee on an active loan', () => {
    expect(createComponent().canRemoveEarlySettlementCharge(unpaidFee)).toBe(true);
  });

  it('hides remove when the fee is paid, waived, reversed, or partly collected', () => {
    const component = createComponent();
    expect(component.canRemoveEarlySettlementCharge({ ...unpaidFee, paid: true })).toBe(false);
    expect(component.canRemoveEarlySettlementCharge({ ...unpaidFee, waived: true })).toBe(false);
    expect(component.canRemoveEarlySettlementCharge({ ...unpaidFee, isReversed: true })).toBe(false);
    expect(component.canRemoveEarlySettlementCharge({ ...unpaidFee, amountPaid: 10 })).toBe(false);
    expect(component.canRemoveEarlySettlementCharge({ ...unpaidFee, amountOutstanding: 0 })).toBe(false);
  });

  it('hides remove for other charges, closed loans, and read-only views', () => {
    const component = createComponent();
    expect(component.canRemoveEarlySettlementCharge({ ...unpaidFee, name: 'Processing Fee' })).toBe(false);

    component.status = 'Closed (obligations met)';
    expect(component.canRemoveEarlySettlementCharge(unpaidFee)).toBe(false);

    component.status = 'Active';
    component.isReadOnlyView = true;
    expect(component.canRemoveEarlySettlementCharge(unpaidFee)).toBe(false);
  });
});
