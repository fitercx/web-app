/** Angular Imports */
import { Component, OnInit, Input } from '@angular/core';
import { UntypedFormGroup, UntypedFormBuilder, Validators, UntypedFormControl } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';

/** RxJS Imports */
import { forkJoin, of } from 'rxjs';
import { catchError, switchMap } from 'rxjs/operators';

/** Custom Services */
import { LoansService } from 'app/loans/loans.service';
import { SettingsService } from 'app/settings/settings.service';
import { Dates } from 'app/core/utils/dates';
import { Currency } from 'app/shared/models/general.model';
import { AlertService } from 'app/core/alert/alert.service';
import { SavingsService } from 'app/savings/savings.service';
import {
  allocateRepaymentPreview,
  CROSS_EMI_AMOUNT_EXCEEDS_OVERDUE_MESSAGE,
  CROSS_EMI_OVERDUE_CLEARED_MESSAGE,
  crossEmiOverdueTotal as sumCrossEmiOverdue,
  isCrossEmiPrincipalInterestFeesStrategy,
  applyPreDateLpiFloor,
  amountAttemptsEarlyFullSettlement,
  isBeforeLastInstallmentDueDate,
  buildDueInstallmentBuckets,
  buildBackdateLimitMessage,
  RepaymentPaymentAllocation,
  computeAuthoritativeSettlementCap,
  computePenaltyWaivedByBackdate,
  computeProjectedOverpayment,
  computeSavingsBalanceAsOf,
  computeScheduleCloseCap,
  computeSettlementRequired,
  computeLpiOnlyPeriodOutstanding,
  OverduePenaltyCharge,
  reconcileAsOfDateAmounts,
  SchedulePeriod
} from 'app/loans/common/backdated-settlement.util';

/**
 * Loan Make Repayment Component
 */
@Component({
  selector: 'mifosx-make-repayment',
  templateUrl: './make-repayment.component.html',
  styleUrls: ['./make-repayment.component.scss']
})
export class MakeRepaymentComponent implements OnInit {
  @Input() dataObject: any;
  /** Loan Id */
  loanId: string;
  /** Payment Type Options */
  paymentTypes: any;
  /** Show payment details */
  showPaymentDetails = false;
  /**
   * Minimum Date allowed — backend-computed per loan and per environment by
   * BackdatedRepaymentValidator#computeEarliestAllowedTransactionDate on the server, driven by the
   * `backdated-transaction-max-days` global configuration: that many days before the business date (or the loan's
   * disbursement date if later), or the start of the loan's first instalment period when the config is disabled.
   * Applied from the resolver-loaded penalty template's `earliestAllowedTransactionDate` in ngOnInit.
   * Maximum allows FUTURE dates so the ops team can preview the amount a customer would owe on a future pay date
   * (LPI keeps accruing until then). A repayment can never actually be recorded with a future date — the backend
   * rejects it — so the Submit button is disabled while a future date is selected (see isFutureDateSelected).
   */
  minDate = new Date(2000, 0, 1);
  maxDate = new Date();
  /** Clear, on-screen explanation of why minDate is where it is — shown next to the transaction date field. */
  backdateLimitMessage = '';
  /** Repayment Loan Form */
  repaymentLoanForm: UntypedFormGroup;
  currency: Currency | null = null;

  penaltyTemplate: Number;

  linkedSavingsAccountId?: number;
  linkedSavingsAccountAccountNo?: string;
  linkedSavingsAccountProductName?: string;
  linkedSavingsAccountAvailableBalance = 0;
  availableBalanceAsOfDate = 0;
  private savingsTransactions: any[] = [];
  private loanSummary: any;
  private repaymentSchedulePeriods: SchedulePeriod[] = [];
  private loanCharges: OverduePenaltyCharge[] = [];
  fullLoanOutstanding = 0;

  /**
   * Baseline principal/interest outstanding captured from the resolver's initial
   * penalty template (loaded for business date). The /template/penalties endpoint
   * returns 0 for these fields when no installment falls on the selected future date,
   * so we always fall back to these resolver-loaded values for display.
   */
  private baselinePrincipalOutstanding: number = 0;
  private baselineRemainingPrincipalOutstanding: number = 0;
  private baselineInterestOutstanding: number = 0;
  /** Baseline penalty/LPI due (business date), used to detect waived/accrued charges on date change. */
  private baselinePenaltyAmountDue: number = 0;

  /**
   * Clear, user-facing messages describing how the currently selected transaction date affects
   * interest and charges, compared to the amounts due on today's business date. Populated only
   * after the operator actually changes the date (see refreshPenaltyTemplate).
   */
  dateImpactMessages: string[] = [];
  /** From /template/penalties — true when the selected date is an installment due date. */
  onInstallmentDueDate = false;
  /** How the entered amount will be applied — must match the principal/interest/fee/penalty fields. */
  settlementPreviewMessage: string | null = null;
  overpaymentWarning: string | null = null;
  /** Outcome of this repayment transaction (Active / Closed / Foreclosed / Overpaid). */
  repaymentOutcomeNotice: string | null = null;
  /** Foreclosure quote for the selected date. Used when Make Repayment would fully settle before the last due date. */
  foreclosureQuote: any = null;
  earlyFullSettlementActive = false;
  /** Loan transaction-processing strategy. The entered-amount split follows this order. */
  transactionProcessingStrategyCode: string | null = null;
  private paymentAllocations: RepaymentPaymentAllocation[] | null = null;

  /**
   * @param {FormBuilder} formBuilder Form Builder.
   * @param {LoansService} loanService Loan Service.
   * @param {ActivatedRoute} route Activated Route.
   * @param {Router} router Router for navigation.
   * @param {SettingsService} settingsService Settings Service
   */
  constructor(
    private formBuilder: UntypedFormBuilder,
    private loanService: LoansService,
    private route: ActivatedRoute,
    private router: Router,
    private dateUtils: Dates,
    private settingsService: SettingsService,
    private alertService: AlertService,
    private savingsService: SavingsService
  ) {
    this.loanId = this.route.snapshot.params['loanId'];
  }

  /**
   * Creates the repayment loan form
   * and initialize with the required values
   */
  ngOnInit() {
    // Allow selecting a future date so ops can preview the amount due on a future pay date (LPI accrues until
    // then). Actual submission with a future date stays blocked — the backend rejects it and the Submit button is
    // disabled while a future date is selected (see isFutureDateSelected). Generous 5-year window covers any loan.
    const business = new Date(this.settingsService.businessDate);
    this.maxDate = new Date(business.getFullYear() + 5, business.getMonth(), business.getDate());
    this.createRepaymentLoanForm();
    this.setRepaymentLoanDetails();
    if (this.dataObject.repaymentTemplate.currency) {
      this.currency = this.dataObject.repaymentTemplate.currency;
    }

    // Capture resolver-loaded outstanding amounts as baseline fallback values.
    if (this.dataObject.penaltyTemplate) {
      this.baselinePrincipalOutstanding = this.dataObject.penaltyTemplate.principalOutstanding || 0;
      this.baselineRemainingPrincipalOutstanding =
        this.dataObject.penaltyTemplate.remainingPrincipalOutstanding || this.baselinePrincipalOutstanding;
      this.baselineInterestOutstanding = this.dataObject.penaltyTemplate.interestOutstanding || 0;
      this.baselinePenaltyAmountDue = this.dataObject.penaltyTemplate.penaltyAmountDue || 0;
      this.applyEarliestAllowedDate(this.dataObject.penaltyTemplate.earliestAllowedTransactionDate);
    }

    this.repaymentLoanForm.get('transactionDate')?.valueChanges.subscribe((newDate: Date) => {
      if (newDate) {
        const formattedDate = this.dateUtils.formatDate(newDate, this.settingsService.dateFormat);
        this.refreshPenaltyTemplate(formattedDate);
        this.refreshSavingsBalanceAsOfDate(newDate);
      }
    });

    this.repaymentLoanForm.get('transactionAmount')?.valueChanges.subscribe(() => {
      this.applyOverpaymentAmountRestriction();
      this.maybeApplyEarlyFullSettlement();
    });

    const initialDate = this.dateUtils.formatDate(this.settingsService.businessDate, this.settingsService.dateFormat);
    this.refreshPenaltyTemplate(initialDate);
    this.loadLinkedSavingsAndSummary();
  }

  /**
   * Creates the create close form.
   */
  createRepaymentLoanForm() {
    this.repaymentLoanForm = this.formBuilder.group({
      transactionDate: [
        this.settingsService.businessDate,
        Validators.required
      ],
      transactionAmount: [
        '',
        Validators.required
      ],
      externalId: '',
      paymentTypeId: '',
      note: ''
    });
  }

  setRepaymentLoanDetails() {
    this.paymentTypes = this.dataObject.repaymentTemplate.paymentTypeOptions;
  }

  /**
   * Add payment detail fields to the UI.
   */
  addPaymentDetails() {
    this.showPaymentDetails = !this.showPaymentDetails;
    if (this.showPaymentDetails) {
      this.repaymentLoanForm.addControl('accountNumber', new UntypedFormControl(''));
      this.repaymentLoanForm.addControl('checkNumber', new UntypedFormControl(''));
      this.repaymentLoanForm.addControl('routingCode', new UntypedFormControl(''));
      this.repaymentLoanForm.addControl('receiptNumber', new UntypedFormControl(''));
      this.repaymentLoanForm.addControl('bankNumber', new UntypedFormControl(''));
    } else {
      this.repaymentLoanForm.removeControl('accountNumber');
      this.repaymentLoanForm.removeControl('checkNumber');
      this.repaymentLoanForm.removeControl('routingCode');
      this.repaymentLoanForm.removeControl('receiptNumber');
      this.repaymentLoanForm.removeControl('bankNumber');
    }
  }

  /** Submits the repayment form */
  submit() {
    if (this.isFutureDateSelected || this.enteredAmountExceedsCap || this.crossEmiRepaymentBlocked) {
      return;
    }
    if (this.earlyFullSettlementActive) {
      this.submitEarlyFullSettlementAsForeclosure();
      return;
    }
    if (this.crossEmiAmountExceedsOverdue) {
      this.alertService.alert({
        type: 'Repayment',
        message: `${CROSS_EMI_AMOUNT_EXCEEDS_OVERDUE_MESSAGE} Overdue amount is ${this.currencyLabel} ${this.crossEmiOverdueTotal.toFixed(2)}.`
      });
      return;
    }
    const repaymentLoanFormData = this.repaymentLoanForm.value;
    const locale = this.settingsService.language.code;
    const dateFormat = this.settingsService.dateFormat;
    const prevTransactionDate: Date = this.repaymentLoanForm.value.transactionDate;
    if (repaymentLoanFormData.transactionDate instanceof Date) {
      repaymentLoanFormData.transactionDate = this.dateUtils.formatDate(prevTransactionDate, dateFormat);
    }
    const data = {
      ...repaymentLoanFormData,
      dateFormat,
      locale
    };
    const command = this.dataObject.repaymentTemplate.type.code.split('.')[1];
    data['transactionAmount'] = this.capRepaymentAmount(data['transactionAmount'] * 1);
    this.loanService.submitLoanActionButton(this.loanId, data, command).subscribe((response: any) => {
      this.notifyBackdatedLpiWaived(response?.changes);
      this.router.navigate(['../../transactions'], { relativeTo: this.route });
    });
  }

  /**
   * When a backdated repayment auto-waives LPI accrued on/after the value date, the backend returns the
   * summary in `changes`. Surface it so the operator knows the waiver was recorded on the loan (Charges tab
   * and repayment schedule show the waived rows/amounts after refresh).
   */
  private notifyBackdatedLpiWaived(changes: any): void {
    const chargesWaived = Number(changes?.chargesWaived || 0);
    if (!chargesWaived) {
      return;
    }
    const currencyLabel = this.currency?.displaySymbol || this.currency?.code || '';
    const amount = this.roundAmount(Number(changes?.totalAmountWaived || 0));
    const days = Number(changes?.daysCovered || 0);
    const dayText = days === 1 ? '1 day' : `${days} days`;
    this.alertService.alert({
      type: 'Backdated Settlement',
      message:
        `Backdated repayment: ${currencyLabel} ${amount.toFixed(2)} of late-payment interest ` +
        `(${chargesWaived} charge(s) over ${dayText}) was automatically waived. ` +
        `See the Charges tab and repayment schedule Waived column for details.`
    });
  }

  private refreshPenaltyTemplate(transactionDate: string): void {
    const businessDate = this.settingsService.businessDate;
    const selectedDate = this.dateUtils.parseDate(transactionDate);
    const isFutureDate = selectedDate && businessDate && selectedDate.getTime() > businessDate.getTime();
    const isBackdated = !!(selectedDate && businessDate && selectedDate.getTime() < businessDate.getTime());

    forkJoin({
      penaltyTemplate: this.loanService.getLoanPenaltiesTemplate(this.loanId, transactionDate),
      repaymentTemplate: this.loanService.getLoanRepaymentTemplate(this.loanId, transactionDate),
      foreclosureQuote: this.loanService
        .getForeclosureData(this.loanId, {
          command: 'foreclosure',
          dateFormat: this.settingsService.dateFormat,
          locale: this.settingsService.language.code,
          transactionDate
        })
        .pipe(catchError(() => of(null)))
    })
      .pipe(
        switchMap(({ penaltyTemplate, repaymentTemplate, foreclosureQuote }: any) => {
          this.dataObject.penaltyTemplate = penaltyTemplate;
          this.foreclosureQuote = foreclosureQuote;
          if (isFutureDate) {
            return this.loanService.getFutureLPICharges(this.loanId, transactionDate).pipe(
              switchMap((futureLPI: any) => of({ penaltyTemplate, repaymentTemplate, futureLPI })),
              catchError(() => of({ penaltyTemplate, repaymentTemplate, futureLPI: null as any }))
            );
          }
          return of({ penaltyTemplate, repaymentTemplate, futureLPI: null as any });
        })
      )
      .subscribe(({ penaltyTemplate, repaymentTemplate, futureLPI }: any) => {
        this.onInstallmentDueDate = !!penaltyTemplate?.onInstallmentDueDate;
        const additionalLPIAmount = Number(futureLPI?.totalLPIAmount || 0);
        const reconciled = reconcileAsOfDateAmounts({
          penaltyTemplate,
          repaymentTemplate,
          loanSummary: this.loanSummary,
          feeFallback: Number(this.dataObject.repaymentTemplate?.feeChargesPortion || 0),
          taxFallback: Number(this.dataObject.repaymentTemplate?.taxChargesPortion || 0),
          isBackdated,
          isBusinessDate: !isBackdated && !isFutureDate,
          additionalPenalty: additionalLPIAmount,
          lpiOnlyScheduleOutstanding:
            !isBackdated && !isFutureDate ? computeLpiOnlyPeriodOutstanding(this.repaymentSchedulePeriods) : 0
        });

        const withPreDateLpi = applyPreDateLpiFloor(
          reconciled,
          Number(penaltyTemplate?.penaltyAmountDue || 0) + additionalLPIAmount,
          this.onInstallmentDueDate
        );

        this.dataObject.penaltyTemplate.principalOutstanding = withPreDateLpi.principal;
        this.dataObject.penaltyTemplate.remainingPrincipalOutstanding = withPreDateLpi.remainingPrincipal;
        this.dataObject.penaltyTemplate.interestOutstanding = withPreDateLpi.interest;
        this.dataObject.penaltyTemplate.penaltyAmountDue = withPreDateLpi.penalty;

        this.dateImpactMessages = this.buildDateImpactMessages(withPreDateLpi.penalty, transactionDate);

        const rawSuggested = this.isCrossEmiStrategy ? this.crossEmiOverdueTotal : this.dueAsOfDateTotal;
        const totalAmount = this.capRepaymentAmount(rawSuggested);
        this.repaymentLoanForm.patchValue(
          {
            transactionAmount: totalAmount
          },
          { emitEvent: false }
        );
        this.maybeApplyEarlyFullSettlement(transactionDate);
      });
  }

  /**
   * Sets the calendar's minDate from the backend-computed `earliestAllowedTransactionDate` (see
   * BackdatedRepaymentValidator on the server) and a matching on-screen explanation, so an operator is stopped from
   * ever picking a date the server would reject, rather than finding out only after submitting.
   */
  private applyEarliestAllowedDate(earliestAllowedTransactionDate: any): void {
    if (!earliestAllowedTransactionDate) {
      return;
    }
    const parsed = this.dateUtils.parseDate(earliestAllowedTransactionDate);
    if (!parsed) {
      return;
    }
    this.minDate = parsed;
    this.backdateLimitMessage = buildBackdateLimitMessage(
      this.dateUtils.formatDate(parsed, this.settingsService.dateFormat)
    );
  }

  /**
   * Builds clear, plain-language messages explaining how the selected transaction date changes the
   * interest and penalty/LPI amounts due, compared to what would be due if repaid on today's business date.
   */
  private buildDateImpactMessages(totalPenaltyAmount: number, transactionDate: string): string[] {
    const messages: string[] = [];
    const round = (value: number) => Math.round(value * 100) / 100;
    const currencyLabel = this.currency?.displaySymbol || this.currency?.code || '';
    const formattedDate = transactionDate;

    const penaltyDelta = round(this.baselinePenaltyAmountDue - totalPenaltyAmount);
    if (this.onInstallmentDueDate && totalPenaltyAmount <= 0.01) {
      messages.push(
        `This date is an installment due date. Late-payment interest for this installment is dated after the due date, ` +
          `so it is not included in the amount due. It is waived only when this repayment closes the loan.`
      );
    } else if (penaltyDelta < -0.01) {
      const selected = this.toComparableDate(this.dateUtils.parseDate(transactionDate) || transactionDate);
      const business = this.toComparableDate(this.settingsService.businessDate);
      const daysAhead =
        selected && business && selected.getTime() > business.getTime()
          ? Math.round((selected.getTime() - business.getTime()) / (24 * 60 * 60 * 1000))
          : 0;
      const dayText = daysAhead === 1 ? '1 day' : `${Math.max(daysAhead, 0)} days`;
      messages.push(
        `Selecting a future date (${formattedDate}, ${dayText} after today) adds ${currencyLabel} ${Math.abs(penaltyDelta).toFixed(2)} ` +
          `of additional late-payment interest (LPI) that would accrue between today and then. Preview only — ` +
          `the backend cannot record a future-dated repayment.`
      );
    }

    return messages;
  }

  private loadLinkedSavingsAndSummary(): void {
    this.loanService
      .getLoanAccountResource(this.loanId, 'summary,linkedAccount,repaymentSchedule,charges')
      .pipe(
        catchError(() => of(null)),
        switchMap((loanDetails: any) => {
          this.applyLoanSummary(loanDetails);
          this.captureLinkedSavingsFromLoanDetails(loanDetails);
          this.maybeApplyEarlyFullSettlement();
          if (!this.linkedSavingsAccountId) {
            return of(null);
          }
          return this.savingsService
            .getSavingsAccountData(String(this.linkedSavingsAccountId))
            .pipe(catchError(() => of(null)));
        })
      )
      .subscribe({
        next: (savingsAccount: any) => {
          this.captureSavingsTransactions(savingsAccount);
          this.refreshSavingsBalanceAsOfDate();
        }
      });
  }

  private applyLoanSummary(loanDetails: any): void {
    this.transactionProcessingStrategyCode = loanDetails?.transactionProcessingStrategyCode || null;
    this.paymentAllocations = Array.isArray(loanDetails?.paymentAllocation) ? loanDetails.paymentAllocation : null;
    this.loanSummary = loanDetails?.summary || null;
    this.fullLoanOutstanding = this.roundAmount(Number(this.loanSummary?.totalOutstanding || 0));
    this.repaymentSchedulePeriods = Array.isArray(loanDetails?.repaymentSchedule?.periods)
      ? loanDetails.repaymentSchedule.periods
      : [];
    this.loanCharges = Array.isArray(loanDetails?.charges) ? loanDetails.charges : [];
    this.mergePostDueLpiFromSchedule();
    this.recapTransactionAmountIfOverpayRisk();
    if (this.isCrossEmiStrategy && this.repaymentLoanForm) {
      const overdue = this.crossEmiOverdueTotal;
      this.repaymentLoanForm.patchValue({ transactionAmount: overdue > 0.01 ? overdue : '' }, { emitEvent: false });
    }
  }

  /** Paying today: add LPI from additional/dummy schedule rows that the repayment template omitted. */
  private mergePostDueLpiFromSchedule(): void {
    if (this.isFutureDateSelected) {
      return;
    }
    const selected = this.toComparableDate(this.repaymentLoanForm?.get('transactionDate')?.value);
    const business = this.toComparableDate(this.settingsService.businessDate);
    if (selected && business && selected.getTime() < business.getTime()) {
      return;
    }
    const extra = computeLpiOnlyPeriodOutstanding(this.repaymentSchedulePeriods);
    const current = this.penaltyAsOfDate;
    if (extra <= 0.01 || current + 0.01 >= extra) {
      return;
    }
    if (!this.dataObject.penaltyTemplate) {
      return;
    }
    this.dataObject.penaltyTemplate.penaltyAmountDue = this.roundAmount(current + extra);
    this.maybeApplyEarlyFullSettlement();
  }

  /** After schedule loads, lower a template-prefilled amount so Make Repayment does not post an overpay. */
  private recapTransactionAmountIfOverpayRisk(): void {
    const current = Number(this.repaymentLoanForm?.get('transactionAmount')?.value || 0);
    if (!current) {
      return;
    }
    const capped = this.capRepaymentAmount(current);
    if (capped + 0.01 < current) {
      this.repaymentLoanForm.patchValue({ transactionAmount: capped }, { emitEvent: false });
      this.maybeApplyEarlyFullSettlement();
    }
  }

  /** Caps to repaymentCapWithoutOverpay when schedule/template overstate same-day interest (PF/RF bullet). */
  private capRepaymentAmount(amount: number): number {
    const cap = this.repaymentCapWithoutOverpay;
    if (cap > 0.01 && amount > cap + 0.01) {
      return cap;
    }
    return this.roundAmount(amount);
  }

  /** Linked savings from GET /loans/{id}?associations=linkedAccount — not foreclosure template (blocked when overdue). */
  private captureLinkedSavingsFromLoanDetails(loanDetails: any): void {
    const linked = loanDetails?.linkedAccount;
    if (!linked?.id) {
      return;
    }
    this.linkedSavingsAccountId = linked.id;
    this.linkedSavingsAccountAccountNo = linked.accountNo;
    this.linkedSavingsAccountProductName = linked.productName;
  }

  private captureSavingsTransactions(savingsAccount: any): void {
    if (!savingsAccount) {
      return;
    }
    this.savingsTransactions = Array.isArray(savingsAccount.transactions) ? savingsAccount.transactions : [];
    const currentAvailable = Number(
      savingsAccount.summary?.availableBalance ??
        savingsAccount.summary?.accountBalance ??
        this.linkedSavingsAccountAvailableBalance
    );
    if (!Number.isNaN(currentAvailable)) {
      this.linkedSavingsAccountAvailableBalance = currentAvailable;
    }
  }

  private refreshSavingsBalanceAsOfDate(
    transactionDateValue: Date = this.repaymentLoanForm?.value?.transactionDate
  ): void {
    this.availableBalanceAsOfDate = computeSavingsBalanceAsOf(
      this.savingsTransactions,
      this.toComparableDate(transactionDateValue),
      (value) => this.toComparableDate(value),
      this.linkedSavingsAccountAvailableBalance
    );
  }

  private toComparableDate(value: any): Date | null {
    if (!value) {
      return null;
    }
    if (value instanceof Date) {
      return new Date(value.getFullYear(), value.getMonth(), value.getDate());
    }
    if (Array.isArray(value)) {
      return new Date(value[0], value[1] - 1, value[2]);
    }
    const parsed = this.dateUtils.parseDate(value);
    return parsed ? new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate()) : null;
  }

  get selectedTransactionDateLabel(): string {
    const value = this.repaymentLoanForm?.value?.transactionDate;
    return value ? this.dateUtils.formatDate(value, this.settingsService.dateFormat) : '';
  }

  /** Selected transaction date as dd-MMM (e.g. 18-Aug) for waived-LPI copy. */
  get selectedTransactionDateShortLabel(): string {
    const value = this.repaymentLoanForm?.value?.transactionDate;
    return value ? this.dateUtils.formatDate(value, 'dd-MMM') : '';
  }

  /**
   * True when the selected transaction date is after the business date. A future date is preview-only: the amounts
   * shown reflect what the customer would owe on that date (with LPI accrued until then), but a repayment cannot be
   * recorded in the future — the backend rejects it — so the Submit button is disabled while this is true.
   */
  get isFutureDateSelected(): boolean {
    const selected = this.toComparableDate(this.repaymentLoanForm?.value?.transactionDate);
    const business = this.toComparableDate(this.settingsService.businessDate);
    return !!(selected && business && selected.getTime() > business.getTime());
  }

  /** Principal of EMIs due on or before the selected date (the required due, not full remaining P). */
  get principalAsOfDate(): number {
    return Number(this.dataObject?.penaltyTemplate?.principalOutstanding || this.baselinePrincipalOutstanding || 0);
  }

  /** Remaining principal across every EMI — used as the close-amount / allocation cap. */
  get remainingPrincipalAsOfDate(): number {
    return Number(
      this.dataObject?.penaltyTemplate?.remainingPrincipalOutstanding ||
        this.loanSummary?.principalOutstanding ||
        this.baselineRemainingPrincipalOutstanding ||
        this.principalAsOfDate
    );
  }

  get interestAsOfDate(): number {
    return Number(this.dataObject?.penaltyTemplate?.interestOutstanding || 0);
  }

  get feeAsOfDate(): number {
    return Number(this.dataObject?.repaymentTemplate?.feeChargesPortion || 0);
  }

  /** Tax from the repayment template — not date-scoped; /template/penalties does not return tax. */
  get taxAsOfDate(): number {
    return Number(this.dataObject?.repaymentTemplate?.taxChargesPortion || 0);
  }

  get penaltyAsOfDate(): number {
    return Number(this.dataObject?.penaltyTemplate?.penaltyAmountDue || 0);
  }

  get dueAsOfDateTotal(): number {
    return this.roundAmount(
      this.principalAsOfDate + this.interestAsOfDate + this.feeAsOfDate + this.taxAsOfDate + this.penaltyAsOfDate
    );
  }

  get penaltyInSummary(): number {
    return Number(this.loanSummary?.penaltyChargesOutstanding ?? this.baselinePenaltyAmountDue);
  }

  get penaltyWaivedByBackdate(): number {
    const fromTemplate = Number(this.dataObject?.penaltyTemplate?.lpiWaivedOnSettlement || 0);
    if (fromTemplate > 0.01) {
      return this.roundAmount(fromTemplate);
    }
    const penaltyAsOfToday = Math.max(this.penaltyInSummary, this.baselinePenaltyAmountDue);
    return computePenaltyWaivedByBackdate(penaltyAsOfToday, this.penaltyAsOfDate);
  }

  get outstandingAfterWaiver(): number {
    return computeSettlementRequired({
      principal: this.remainingPrincipalAsOfDate,
      interest: this.interestAsOfDate,
      fee: this.feeAsOfDate,
      tax: this.taxAsOfDate,
      penalty: this.penaltyAsOfDate
    });
  }

  /** Repayment schedule total for all unpaid installments — cap for a full repay via Make Repayment. */
  get scheduleFullRepaymentCap(): number {
    return computeScheduleCloseCap(this.repaymentSchedulePeriods);
  }

  /**
   * Maximum this repayment can apply without moving the loan to Overpaid — remaining principal plus
   * interest/fees/tax/LPI as of the selected date (not a single EMI due). On a backdate, LPI after
   * that date is waived, so this is lower than today's ledger outstanding.
   */
  get repaymentOnlyCap(): number {
    return computeAuthoritativeSettlementCap({
      outstandingAfterWaiver: this.outstandingAfterWaiver,
      fullLoanOutstanding: this.fullLoanOutstanding,
      scheduleCloseCap: this.scheduleFullRepaymentCap
    });
  }

  get foreclosureSettlementAmount(): number {
    return this.roundAmount(Number(this.foreclosureQuote?.amount || 0));
  }

  get repaymentCapWithoutOverpay(): number {
    if (this.earlyFullSettlementActive && this.foreclosureSettlementAmount > 0.01) {
      return this.foreclosureSettlementAmount;
    }
    return this.repaymentOnlyCap;
  }

  get projectedOverpaymentAmount(): number {
    const amount = Number(this.repaymentLoanForm?.get('transactionAmount')?.value || 0);
    return computeProjectedOverpayment(amount, this.repaymentCapWithoutOverpay);
  }

  get willBecomeOverpaid(): boolean {
    return this.projectedOverpaymentAmount > 0.01;
  }

  get enteredAmountExceedsCap(): boolean {
    const cap = this.repaymentCapWithoutOverpay;
    const amount = Number(this.repaymentLoanForm?.get('transactionAmount')?.value || 0);
    return cap > 0.01 && amount > cap + 0.01;
  }

  private applyOverpaymentAmountRestriction(): void {
    const control = this.repaymentLoanForm.get('transactionAmount');
    if (!control) {
      return;
    }
    const errors = { ...(control.errors || {}) };
    delete errors.totalOutstandingExceeded;
    if (this.enteredAmountExceedsCap) {
      errors.totalOutstandingExceeded = true;
      control.markAsTouched();
    }
    control.setErrors(Object.keys(errors).length ? errors : null);
  }

  /** True when this Make Repayment amount would fully settle outstanding (loan status Closed). */
  willFullyRepayLoan(amount: number): boolean {
    const cap = this.repaymentCapWithoutOverpay;
    return cap > 0.01 && this.roundAmount(amount) + 0.01 >= cap;
  }

  get isCrossEmiStrategy(): boolean {
    return isCrossEmiPrincipalInterestFeesStrategy(this.transactionProcessingStrategyCode);
  }

  get crossEmiOverdueTotal(): number {
    return this.isCrossEmiStrategy ? sumCrossEmiOverdue(this.overdueInstallmentBuckets()) : 0;
  }

  get crossEmiRepaymentBlocked(): boolean {
    return this.isCrossEmiStrategy && this.crossEmiOverdueTotal <= 0.01;
  }

  get crossEmiAmountExceedsOverdue(): boolean {
    const amount = Number(this.repaymentLoanForm?.get('transactionAmount')?.value || 0);
    return this.isCrossEmiStrategy && !this.crossEmiRepaymentBlocked && amount > this.crossEmiOverdueTotal + 0.01;
  }

  get crossEmiOverdueClearedMessage(): string {
    return CROSS_EMI_OVERDUE_CLEARED_MESSAGE;
  }

  get crossEmiAmountExceedsMessage(): string {
    return CROSS_EMI_AMOUNT_EXCEEDS_OVERDUE_MESSAGE;
  }

  /**
   * Entered amount is split the way the loan's stored repayment strategy will post it.
   * Cross-EMI pays overdue principal, then overdue interest, then overdue fees, then overdue LPI.
   */
  private get currentSettlementAllocation() {
    const amount = Number(this.repaymentLoanForm?.get('transactionAmount')?.value || 0);
    return this.allocateEnteredAmount(amount);
  }

  private allocateEnteredAmount(amount: number) {
    return allocateRepaymentPreview(
      this.transactionProcessingStrategyCode,
      amount,
      {
        penalty: this.penaltyAsOfDate,
        fee: this.feeAsOfDate,
        tax: this.taxAsOfDate,
        interest: this.interestAsOfDate,
        principal: this.remainingPrincipalAsOfDate
      },
      this.overdueInstallmentBuckets(),
      this.paymentAllocations
    );
  }

  get allocationDisplayLines(): Array<{ label: string; amount: number; translate: boolean }> {
    if (this.earlyFullSettlementActive && this.foreclosureQuote) {
      return [
        { label: 'Principal', amount: Number(this.foreclosureQuote.principalPortion || 0), translate: false },
        { label: 'Interest', amount: Number(this.foreclosureQuote.interestPortion || 0), translate: false },
        { label: 'LPI', amount: Number(this.foreclosureQuote.penaltyChargesPortion || 0), translate: false },
        { label: 'Fees', amount: Number(this.foreclosureQuote.feeChargesPortion || 0), translate: true },
        { label: 'Taxes', amount: Number(this.foreclosureQuote.taxChargesPortion || 0), translate: true }
      ].filter((line) => line.amount > 0.01);
    }
    const allocation = this.currentSettlementAllocation;
    const labels: Record<string, { label: string; translate: boolean }> = {
      principal: { label: 'Principal', translate: false },
      interest: { label: 'Interest', translate: false },
      penalty: { label: 'LPI', translate: false },
      fee: { label: 'Fees', translate: true },
      tax: { label: 'Taxes', translate: true }
    };
    return ([
        'principal',
        'interest',
        'penalty',
        'fee',
        'tax'
      ] as const)
      .map((key) => ({
        label: labels[key].label,
        translate: labels[key].translate,
        amount: allocation[key]
      }))
      .filter((line) => line.amount > 0.01);
  }

  private overdueInstallmentBuckets() {
    return buildDueInstallmentBuckets({
      periods: this.repaymentSchedulePeriods,
      charges: this.loanCharges,
      transactionDate: this.toComparableDate(this.repaymentLoanForm?.get('transactionDate')?.value),
      overdueOnly: this.isCrossEmiStrategy
    });
  }

  get currencyLabel(): string {
    return this.currency?.displaySymbol || this.currency?.code || '';
  }

  private updateSettlementPreview(transactionDate?: string): void {
    const dateLabel = transactionDate || this.selectedTransactionDateLabel;
    const amount = Number(this.repaymentLoanForm?.get('transactionAmount')?.value || 0);
    this.overpaymentWarning = null;
    this.repaymentOutcomeNotice = null;

    if (!amount || amount <= 0) {
      this.settlementPreviewMessage =
        'Enter an amount to see how it will be applied to principal, interest, fees and any late-payment interest still due on the selected date.';
      return;
    }

    const allocation = this.allocateEnteredAmount(amount);
    const oldestFirst = this.overdueInstallmentBuckets().length > 1;

    const portionPhrase: Record<string, string> = {
      penalty: 'to late payment interest (LPI)',
      fee: 'to fees',
      tax: 'to tax',
      interest: 'to interest',
      principal: 'to principal'
    };
    const parts: string[] = [];
    for (const key of [
      'principal',
      'interest',
      'penalty',
      'fee',
      'tax'
    ] as const) {
      const portion = allocation[key];
      if (portion > 0.01) {
        parts.push(`${this.currencyLabel} ${portion.toFixed(2)} ${portionPhrase[key]}`);
      }
    }

    const lines = [
      `Of the entered amount (${this.currencyLabel} ${amount.toFixed(2)}), ` +
        (parts.length
          ? `${parts.join(', ')} will be applied with this repayment (as at ${dateLabel})` +
            (oldestFirst ? `, clearing the oldest overdue installment before the next.` : '.')
          : `no outstanding balance remains to allocate (as at ${dateLabel}).`)
    ];

    if (this.earlyFullSettlementActive && this.foreclosureSettlementAmount > 0.01) {
      this.settlementPreviewMessage =
        `This Make Repayment fully settles the loan before the last installment due date, so it is posted as foreclosure. ` +
        `Interest is prorated to ${dateLabel} and the early-settlement fee is included. ` +
        `The amount deducted is ${this.currencyLabel} ${this.foreclosureSettlementAmount.toFixed(2)}.`;
      this.repaymentOutcomeNotice = `After this settlement the loan status will become Foreclosed.`;
      return;
    }

    const repaymentCap = this.repaymentCapWithoutOverpay;
    const projectedOverpay = this.projectedOverpaymentAmount;
    const excess = Math.max(projectedOverpay, allocation.unallocated);
    const fullyRepays = this.willFullyRepayLoan(amount);

    if (excess > 0.01) {
      const capLabel =
        repaymentCap > 0.01
          ? `${this.currencyLabel} ${repaymentCap.toFixed(2)}`
          : `${this.currencyLabel} ${this.outstandingAfterWaiver.toFixed(2)}`;
      lines.push(
        `Excess of ${this.currencyLabel} ${excess.toFixed(2)} over the maximum this repayment can apply (${capLabel} as at ${dateLabel}).`
      );
      this.overpaymentWarning =
        `This Make Repayment exceeds what the backend can apply by ${this.currencyLabel} ${excess.toFixed(2)}. ` +
        `The loan will move to Overpaid status — this is not Early Closure / Foreclosure.`;
      if (fullyRepays || allocation.unallocated > 0.01) {
        this.repaymentOutcomeNotice =
          `After this repayment the loan will become Overpaid by ${this.currencyLabel} ${excess.toFixed(2)} ` +
          `(status Overpaid, not Closed).`;
      }
    } else if (fullyRepays) {
      const repayLine =
        `This Make Repayment covers the full outstanding as of ${dateLabel} ` +
        `(${this.currencyLabel} ${repaymentCap.toFixed(2)}) — the loan status will become Closed.`;
      if (this.penaltyWaivedByBackdate > 0.01) {
        lines.push(`${repayLine} Late-payment interest accrued after ${dateLabel} is waived and is not charged.`);
      } else {
        lines.push(repayLine);
      }
      this.repaymentOutcomeNotice = `After this repayment the loan will be fully repaid (status Closed).`;
    } else if (this.dueAsOfDateTotal > 0.01 && this.roundAmount(amount) + 0.01 >= this.dueAsOfDateTotal) {
      const remaining = this.roundAmount(this.repaymentCapWithoutOverpay - amount);
      lines.push(
        `This is a partial Make Repayment for the amount due as of ${dateLabel}. The loan will remain Active with approximately ` +
          `${this.currencyLabel} ${Math.max(remaining, 0).toFixed(2)} still outstanding.`
      );
    }

    this.settlementPreviewMessage = lines.join(' ');
  }

  private maybeApplyEarlyFullSettlement(transactionDate?: string): void {
    const amount = Number(this.repaymentLoanForm?.get('transactionAmount')?.value || 0);
    const foreclosureAmount = this.foreclosureSettlementAmount;
    const closesByRepayment = this.repaymentOnlyCap > 0.01 && this.roundAmount(amount) + 0.01 >= this.repaymentOnlyCap;
    const beforeLastDue = isBeforeLastInstallmentDueDate(
      this.repaymentSchedulePeriods,
      this.toComparableDate(this.repaymentLoanForm?.value?.transactionDate),
      (value) => this.toComparableDate(value)
    );
    this.earlyFullSettlementActive =
      beforeLastDue &&
      foreclosureAmount > 0.01 &&
      (closesByRepayment ||
        amountAttemptsEarlyFullSettlement(amount, this.remainingPrincipalAsOfDate, foreclosureAmount));
    if (this.earlyFullSettlementActive && Math.abs(this.roundAmount(amount) - foreclosureAmount) > 0.01) {
      this.repaymentLoanForm.patchValue({ transactionAmount: foreclosureAmount }, { emitEvent: false });
    }
    this.applyOverpaymentAmountRestriction();
    this.updateSettlementPreview(transactionDate);
  }

  private submitEarlyFullSettlementAsForeclosure(): void {
    const locale = this.settingsService.language.code;
    const dateFormat = this.settingsService.dateFormat;
    const prevTransactionDate: Date = this.repaymentLoanForm.value.transactionDate;
    const transactionDate =
      prevTransactionDate instanceof Date
        ? this.dateUtils.formatDate(prevTransactionDate, dateFormat)
        : this.repaymentLoanForm.value.transactionDate;
    this.loanService
      .loanForclosureData(this.loanId, {
        transactionDate,
        note: this.repaymentLoanForm.value.note || '',
        isForcedClosure: false,
        isRestructured: false,
        dateFormat,
        locale
      })
      .subscribe(() => {
        this.router.navigate(['../../transactions'], { relativeTo: this.route });
      });
  }

  private roundAmount(value: number): number {
    return Math.round(value * 100) / 100;
  }
}
