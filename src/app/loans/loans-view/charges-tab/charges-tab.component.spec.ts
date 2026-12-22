import { async, ComponentFixture, TestBed } from '@angular/core/testing';

import { ChargesTabComponent } from './charges-tab.component';

describe('ChargesTabComponent', () => {
  let component: ChargesTabComponent;
  let fixture: ComponentFixture<ChargesTabComponent>;

  beforeEach(async(() => {
    TestBed.configureTestingModule({
      declarations: [ChargesTabComponent]
    }).compileComponents();
  }));

  beforeEach(() => {
    fixture = TestBed.createComponent(ChargesTabComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('shows when a paid LPI was reversed and paid again', () => {
    const charge = {
      paid: true,
      isReversed: true,
      penalty: true,
      name: 'Daily Late Repayment Fee'
    };

    expect(component.chargeStatusLabel(charge)).toBe('Paid (reversed earlier)');
    expect(component.chargeStatusClass(charge)).toBe('charge-status--paid-reversed-earlier');
  });

  it('keeps the normal paid label when the LPI has no reversal history', () => {
    expect(
      component.chargeStatusLabel({
        paid: true,
        isReversed: false,
        penalty: true,
        name: 'Daily Late Repayment Fee'
      })
    ).toBe('Paid');
  });

  it('keeps paid LPI reversal unavailable in the UI', () => {
    spyOn(component.dialog, 'open');

    component.undoPaidCharge({ id: 1, name: 'Daily Late Repayment Fee' });

    expect(component.lpiReversalAvailable).toBe(false);
    expect(component.dialog.open).not.toHaveBeenCalled();
  });

  it('disables waive only for the partially paid overdue penalty', () => {
    const partialLpi = {
      penalty: true,
      chargeTimeType: { id: 9, code: 'chargeTimeType.overdueInstallment' },
      amountPaid: 10,
      amountOutstanding: 40
    };
    const unpaidLpi = { ...partialLpi, amountPaid: 0 };

    expect(component.isPartiallyPaidLpi(partialLpi)).toBe(true);
    expect(component.isPartiallyPaidLpi(unpaidLpi)).toBe(false);
  });

  it('blocks a bulk selection only when it includes the partially paid LPI', () => {
    component.chargesData = [
      {
        penalty: true,
        chargeTimeType: { id: 9, code: 'chargeTimeType.overdueInstallment' },
        amountPaid: 1.56,
        amountOutstanding: 1.56,
        dueDate: new Date(2026, 11, 1),
        installmentNumber: 1
      },
      {
        penalty: true,
        chargeTimeType: { id: 9, code: 'chargeTimeType.overdueInstallment' },
        amountPaid: 0,
        amountOutstanding: 3.12,
        dueDate: new Date(2026, 11, 2),
        installmentNumber: 2
      }
    ];

    expect(component.bulkSelectionIncludesPartiallyPaidLpi({ waiveAll: true })).toBe(true);
    expect(component.bulkSelectionIncludesPartiallyPaidLpi({ selectedEmiNumbers: [2] })).toBe(false);
    expect(component.bulkSelectionIncludesPartiallyPaidLpi({ selectedEmiNumbers: [1] })).toBe(true);
    expect(
      component.bulkSelectionIncludesPartiallyPaidLpi({
        startDate: new Date(2026, 11, 2),
        endDate: new Date(2026, 11, 2)
      })
    ).toBe(false);
  });
});
