import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { LoansAccountScheduleStepComponent } from './loans-account-schedule-step.component';

describe('LoansAccountScheduleStepComponent', () => {
  let component: LoansAccountScheduleStepComponent;
  let fixture: ComponentFixture<LoansAccountScheduleStepComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      declarations: [LoansAccountScheduleStepComponent]
    }).compileComponents();
  });

  beforeEach(() => {
    fixture = TestBed.createComponent(LoansAccountScheduleStepComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});

describe('LoansAccountScheduleStepComponent schedule preview', () => {
  const schedulePayload = (usesSharedCollection: boolean, linkAccountId: any) => {
    const loansService = {
      buildLoanRequestPayload: (loan: any) => ({ ...loan }),
      calculateLoanSchedule: jasmine.createSpy('calculateLoanSchedule').and.returnValue(of({ periods: [] }))
    };
    const step = new LoansAccountScheduleStepComponent(
      loansService as any,
      { language: { code: 'en' }, dateFormat: 'dd MMMM yyyy' } as any,
      { snapshot: { params: {} } } as any
    );
    step.loansAccount = { principal: 100, linkAccountId, createStandingInstructionAtDisbursement: true };
    step.loansAccountTemplate = {};
    step.loansAccountProductTemplate = {};
    step.usesSharedCollection = usesSharedCollection;
    step.showRepaymentInfo();
    return loansService.calculateLoanSchedule.calls.mostRecent().args[0];
  };

  it('previews a shared account drawdown before its account is known', () => {
    expect(schedulePayload(true, '')).toEqual({ principal: 100, createStandingInstructionAtDisbursement: false });
  });

  it('leaves other loans unchanged', () => {
    expect(schedulePayload(false, 7)).toEqual({
      principal: 100,
      linkAccountId: 7,
      createStandingInstructionAtDisbursement: true
    });
  });
});
