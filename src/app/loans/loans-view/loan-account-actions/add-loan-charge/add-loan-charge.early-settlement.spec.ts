import { UntypedFormBuilder } from '@angular/forms';

import { AddLoanChargeComponent } from './add-loan-charge.component';

describe('AddLoanChargeComponent early settlement due date', () => {
  const specifiedDueDate = { id: 2, value: 'Specified due date' };
  const disbursement = { id: 1, value: 'Disbursement' };
  const businessDate = new Date(2026, 5, 15, 14, 30, 0);

  function createComponent(): AddLoanChargeComponent {
    const route = {
      data: {
        subscribe: (fn: (data: { actionButtonData: any }) => void): void => {
          fn({
            actionButtonData: {
              chargeOptions: [
                {
                  id: 11,
                  name: 'Processing Fee',
                  amount: 100,
                  currency: { name: 'UAE Dirham' },
                  chargeCalculationType: { value: 'Flat' },
                  chargeTimeType: specifiedDueDate
                },
                {
                  id: 12,
                  name: 'Early Settlement Fee',
                  amount: 250,
                  currency: { name: 'UAE Dirham' },
                  chargeCalculationType: { value: 'Flat' },
                  chargeTimeType: specifiedDueDate
                },
                {
                  id: 13,
                  name: 'Disbursement Fee',
                  amount: 50,
                  currency: { name: 'UAE Dirham' },
                  chargeCalculationType: { value: 'Flat' },
                  chargeTimeType: disbursement
                }
              ]
            }
          });
        }
      },
      snapshot: { params: { loanId: '14680' } }
    };
    const component = new AddLoanChargeComponent(
      new UntypedFormBuilder(),
      route as any,
      {} as any,
      {} as any,
      {} as any,
      {
        businessDate,
        maxFutureDate: new Date(2027, 0, 1)
      } as any
    );
    component.ngOnInit();
    return component;
  }

  function selectCharge(component: AddLoanChargeComponent, chargeId: number): void {
    component.loanChargeForm.controls.chargeId.setValue(chargeId);
  }

  it('defaults the early settlement due date to the business date', () => {
    const component = createComponent();
    selectCharge(component, 12);

    const dueDate: Date = component.loanChargeForm.get('dueDate').value;
    expect(component.earlySettlementChargeSelected).toBe(true);
    expect(dueDate.getFullYear()).toBe(2026);
    expect(dueDate.getMonth()).toBe(5);
    expect(dueDate.getDate()).toBe(15);
    expect(dueDate.getHours()).toBe(0);
    expect(component.minDate.getTime()).toBe(dueDate.getTime());
  });

  it('updates an existing due date control when switching specified-due-date charges', () => {
    const component = createComponent();
    selectCharge(component, 11);
    expect(component.loanChargeForm.get('dueDate').value).toBe('');

    expect(() => selectCharge(component, 12)).not.toThrow();
    const dueDate: Date = component.loanChargeForm.get('dueDate').value;
    expect(dueDate.getDate()).toBe(15);
    expect(component.earlySettlementChargeSelected).toBe(true);

    selectCharge(component, 11);
    expect(component.loanChargeForm.get('dueDate').value).toBe('');
    expect(component.earlySettlementChargeSelected).toBe(false);
  });
});
