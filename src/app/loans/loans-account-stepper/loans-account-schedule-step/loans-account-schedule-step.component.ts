import { Component, Input } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { LoansService } from 'app/loans/loans.service';
import { SettingsService } from 'app/settings/settings.service';

@Component({
  selector: 'mifosx-loans-account-schedule-step',
  templateUrl: './loans-account-schedule-step.component.html',
  styleUrls: ['./loans-account-schedule-step.component.scss']
})
export class LoansAccountScheduleStepComponent {
  /** Currency Code */
  @Input() currencyCode: string;
  /** Loans Account Template */
  @Input() loansAccountTemplate: any;
  /** Loans Account Product Template */
  @Input() loansAccountProductTemplate: any;
  /** Loans Account Data */
  @Input() loansAccount: any;
  /** The savings account is chosen when the drawdown is saved, so there is none to send yet. */
  @Input() usesSharedCollection = false;

  repaymentScheduleDetails: any = { periods: [] };

  loanId: any = null;

  constructor(
    private loansService: LoansService,
    private settingsService: SettingsService,
    private route: ActivatedRoute
  ) {
    this.loanId = this.route.snapshot.params['loanId'];
  }

  showRepaymentInfo(): void {
    this.repaymentScheduleDetails = { periods: [] };
    const locale = this.settingsService.language.code;
    const dateFormat = this.settingsService.dateFormat;

    // Remove LOC helper fields that shouldn't be sent to API for schedule calculation
    const { locType, buyerSupplierOptions, ...loansAccountForSchedule } = this.loansAccount;

    const payload = this.loansService.buildLoanRequestPayload(
      loansAccountForSchedule,
      this.loansAccountTemplate,
      this.loansAccountProductTemplate.calendarOptions,
      locale,
      dateFormat
    );
    delete payload['enableInstallmentLevelDelinquency'];
    if (this.usesSharedCollection) {
      // A standing instruction needs a linked account, and does not affect the schedule.
      delete payload.linkAccountId;
      payload.createStandingInstructionAtDisbursement = false;
    }

    if (this.loanId) {
      payload.accountNo = this.loansAccountTemplate.accountNo;
    }

    this.loansService.calculateLoanSchedule(payload).subscribe((response: any) => {
      this.repaymentScheduleDetails = response;
    });
  }
}
