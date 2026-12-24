import { Component, Input, OnInit } from '@angular/core';
import { UntypedFormBuilder, UntypedFormGroup, Validators } from '@angular/forms';
import { LoansService } from 'app/loans/loans.service';
import { ActivatedRoute, Router } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';

/** Custom Services */
import { SettingsService } from 'app/settings/settings.service';
import { Dates } from 'app/core/utils/dates';
import {
  buildBackdateLimitMessage,
  computeAuthoritativeSettlementCap,
  computePenaltyWaivedByBackdate,
  formatWaivedLpiMessage,
  computeProjectedOverpayment,
  computeSavingsBalanceAsOf,
  computeScheduleCloseCap,
  computeSettlementRequired,
  computeUnearnedInterest,
  isRealEmiDueOnDate,
  isSameCalendarDate,
  lastAllowedLocForeclosureDate,
  LOC_FORECLOSURE_DUE_OR_OVERDUE_ERROR_CODE,
  reconcilePenaltyWithLedger,
  roundAmount,
  SchedulePeriod
} from 'app/loans/common/backdated-settlement.util';
import {
  SettlementSummaryFootnote,
  SettlementSummaryLine
} from 'app/shared/settlement-summary-card/settlement-summary-card.component';
import { SharedCollectionService } from 'app/shared/shared-collection/shared-collection.service';
import { LoanReserveHistory, reserveAsOf } from 'app/shared/shared-collection/shared-collection.util';
import { SavingsService } from 'app/savings/savings.service';
import { isShortDisbursedReceivable } from 'app/core/utils/loc-product-type';

@Component({
  selector: 'mifosx-foreclosure',
  templateUrl: './foreclosure.component.html',
  styleUrls: ['./foreclosure.component.scss']
})
export class ForeclosureComponent implements OnInit {
  @Input() dataObject: any;

  loanId: any;
  foreclosureForm: UntypedFormGroup;
  /**
   * Minimum Date allowed — backend-computed per loan and per environment by
   * BackdatedRepaymentValidator#computeEarliestAllowedTransactionDate on the server, driven by the
   * `backdated-transaction-max-days` global configuration: that many days before the business date (or the loan's
   * disbursement date if later), or the start of the loan's first instalment period when the config is disabled.
   * Replaced with the real value once the foreclosure template loads (see captureLinkedAccount), so
   * the calendar never lets an operator pick a date the server would reject. Note: this is separate from (and
   * looser than) the "cannot be earlier than the loan's last non-waiver transaction date" rule the backend also
   * enforces unconditionally on every foreclosure - that rule changes after every transaction, so it is surfaced
   * only as a clear error message on submit/date-change instead of being folded into this minDate.
   */
  minDate = new Date(2000, 0, 1);
  /** Maximum Date allowed. */
  maxDate = new Date();
  /** Clear, on-screen explanation of why minDate is where it is — shown next to the transaction date field. */
  backdateLimitMessage = '';
  /** Set when the backend rejects the currently-selected date (e.g. before the loan's last transaction date). */
  dateErrorMessage: string | null = null;
  foreclosuredata: any;
  /** Linked Savings Account fields (from foreclosure template additionalAttributes) */
  linkedSavingsAccountId?: number;
  linkedSavingsAccountAccountNo?: string;
  linkedSavingsAccountProductName?: string;
  linkedSavingsAccountAvailableBalance?: number;
  /** Running balance of the linked savings account as of the selected transaction date. */
  availableBalanceAsOfDate = 0;
  /** Set when the account is shared with other drawdowns. Only the money held for this loan can be used. */
  loanReserve: LoanReserveHistory | null = null;
  accountBalanceAsOfDate = 0;
  private savingsTransactions: any[] = [];
  private savingsAccountLoadStarted = false;
  private savingsTransactionsLoaded = false;
  isReceivableLineOfCredit?: boolean = false;
  /** True when this drawdown belongs to a line of credit (payable or receivable). */
  isLineOfCreditDrawdown = false;
  currencySymbol?: string;

  /** Baseline interest/penalty portions (business date), captured from the initial foreclosure template. */
  private baselineInterestPortion = 0;
  private baselinePenaltyChargesPortion = 0;
  /** Loan's scheduled maturity date — injected by the resolver alongside the foreclosure template. */
  maturityDate: Date | null = null;
  /** Product penalty grace days after maturity before daily LPI stops (RBF / factor-rate). */
  penaltyGracePeriodDays: number | null = null;
  /** Backend hint: closure quote is post-maturity grace-period LPI only. */
  postMaturityGracePeriodLpiClosure = false;
  /** Whether the selected date constitutes a true early foreclosure or a normal on-due-date closure. */
  closureTypeInfo: { type: 'foreclosure' | 'normal_closure'; message: string } | null = null;
  /** Server says this foreclosure date should include the product early-settlement fee. */
  earlyClosureChargeApplicable = false;
  /** Cap returned by the foreclosure template. Ops may enter any amount from 0 up to this. */
  earlyClosureChargeMaxAmount = 0;
  /** Early-settlement amount already included in the template fee and total. */
  private quotedEarlyClosureCharge = 0;
  /** True when that amount is already a loan charge, so the schedule cap already contains it. */
  private earlyClosureChargeAlreadyApplied = false;
  /** Full loan summary and schedule — used for due-EMI hints and outstanding reconciliation. */
  private loanSummary: any;
  private repaymentSchedule: any;
  fullLoanOutstanding = 0;
  isTemplateLoading = false;
  /** Projected LPI from /future-charges when a future date is selected (preview only). */
  private additionalFutureLpiAmount = 0;
  /** Authoritative LPI as of the selected date (from /template/penalties). */
  private penaltyTemplateData: any;
  /** Outcome notice when foreclosure quote would close the loan but move it to Overpaid. */
  foreclosureOutcomeNotice: string | null = null;
  /** Today's template was rejected because the loan is on/past its unpaid due date. */
  private dueDateForeclosureBlocked = false;

  /**
   * @param {FormBuilder} formBuilder Form Builder.
   * @param {LoansService} systemService Loan Service.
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
    private savingsService: SavingsService,
    private sharedCollectionService: SharedCollectionService
  ) {
    this.loanId = this.route.snapshot.params['loanId'];
  }

  ngOnInit() {
    this.dataObject = this.dataObject || {};
    // Foreclosure cannot be recorded in the future — calendar max is today's business date.
    const business = new Date(this.settingsService.businessDate);
    this.maxDate = new Date(business.getFullYear(), business.getMonth(), business.getDate());
    this.createforeclosureForm();
    this.onChanges();
    this.setupMutualExclusion();
    this.dateErrorMessage = this.dataObject.foreclosureTemplateError || null;
    this.dueDateForeclosureBlocked = this.isLocDueDateForeclosureError(
      this.dataObject.foreclosureTemplateErrorCode,
      this.dateErrorMessage
    );
    // Capture linked account from initial resolver-provided template (dataObject)
    this.captureLinkedAccount(this.dataObject);
    if (!this.backdateLimitMessage) {
      this.applyDefaultBackdateWindow();
    }
    this.currencySymbol =
      this.currencySymbol || this.dataObject.currency?.displaySymbol || this.dataObject.currency?.code;
    this.baselineInterestPortion = Number(this.dataObject.interestPortion || 0);
    this.baselinePenaltyChargesPortion = Number(this.dataObject.penaltyChargesPortion || 0);
    this.foreclosuredata = this.dataObject.foreclosureTemplateError ? null : this.dataObject;
    this.captureTemplateMetadata(this.dataObject);
    this.maturityDate = this.parseDateField(this.dataObject.expectedMaturityDate) || this.maturityDate;
    // Show the closure-type banner immediately on open for the default (business-date) selection, not only
    // after the operator changes the date. valueChanges does not fire for the form's initial value.
    this.updateClosureTypeInfo();
    this.loadLoanContext();
  }

  /** After schedule/LOC context loads, refresh settlement for the default transaction date. */
  private refreshSettlementForSelectedDate(): void {
    this.fetchPenaltiesForInitialDate();
  }

  /** Loads /template/penalties for the default date so LPI matches make-repayment / transfer. */
  private fetchPenaltiesForInitialDate(): void {
    const transactionDate = this.foreclosureForm.get('transactionDate').value;
    const formatted = this.dateUtils.formatDate(transactionDate, this.settingsService.dateFormat);
    this.loanService
      .getLoanPenaltiesTemplate(String(this.loanId), formatted)
      .pipe(catchError(() => of(null)))
      .subscribe((penaltyTemplate: any) => {
        this.penaltyTemplateData = penaltyTemplate;
        // /template/penalties is not blocked when the foreclosure template is (LOC due/overdue), so it is the one
        // source of the backend's backdate floor that is available on every path — and the floor is what bounds the
        // last-allowed-date suggestion below, so it has to be applied before that runs.
        this.applyEarliestAllowedDate(penaltyTemplate?.earliestAllowedTransactionDate);
        if (this.tryApplyLastAllowedLocForeclosureDate()) {
          return;
        }
        this.patchForeclosureFormFromTemplate(transactionDate);
        this.updateClosureTypeInfo();
        this.updateForeclosureOverpaymentPreview();
      });
  }

  /** Loads authoritative loan summary/schedule for outstanding reconciliation and EMI hints. */
  private loadLoanContext(): void {
    this.loanService
      .getLoanAccountResource(String(this.loanId), 'summary,repaymentSchedule,timeline,linkedAccount')
      .pipe(catchError(() => of(null)))
      .subscribe((loanDetails: any) => {
        this.loanSummary = loanDetails?.summary || null;
        this.repaymentSchedule = loanDetails?.repaymentSchedule || null;
        this.isLineOfCreditDrawdown = !!(
          loanDetails?.lineOfCreditId || loanDetails?.additionalProperties?.lineOfCreditId
        );
        this.applyMaturityDate(loanDetails?.timeline?.expectedMaturityDate);
        if (loanDetails?.penaltyGracePeriod != null) {
          this.penaltyGracePeriodDays = Number(loanDetails.penaltyGracePeriod);
        }
        this.fullLoanOutstanding = roundAmount(Number(this.loanSummary?.totalOutstanding || 0));
        this.captureLinkedSavingsFromLoanDetails(loanDetails);
        this.applyReceivableFlagFromLoanDetails(loanDetails);
        this.refreshSettlementForSelectedDate();
      });
  }

  private isLocDueDateForeclosureError(code?: string, message?: string | null): boolean {
    return (
      code === LOC_FORECLOSURE_DUE_OR_OVERDUE_ERROR_CODE ||
      !!(message && message.includes('on or past its earliest unpaid installment due date'))
    );
  }

  /**
   * When today's template was blocked as due/overdue, move the date to the last allowed backdate
   * so the quote can load without requiring the operator to guess the unpaid due date.
   */
  private tryApplyLastAllowedLocForeclosureDate(): boolean {
    if (!this.dueDateForeclosureBlocked) {
      return false;
    }
    const selected = this.toComparableDate(this.foreclosureForm.get('transactionDate').value);
    const business = this.toComparableDate(this.settingsService.businessDate);
    if (!selected || !business || selected.getTime() !== business.getTime()) {
      return false;
    }
    const suggested = lastAllowedLocForeclosureDate(
      this.repaymentSchedule?.periods,
      (value) => this.toComparableDate(value),
      this.toComparableDate(this.minDate),
      this.toComparableDate(this.maxDate)
    );
    if (!suggested) {
      return false;
    }
    this.foreclosureForm.patchValue({ transactionDate: suggested });
    return true;
  }

  /** Linked savings from GET /loans/{id}?associations=linkedAccount when the foreclosure template is blocked. */
  private captureLinkedSavingsFromLoanDetails(loanDetails: any): void {
    if (this.linkedSavingsAccountId || !loanDetails?.linkedAccount?.id) {
      return;
    }
    this.linkedSavingsAccountId = loanDetails.linkedAccount.id;
    this.linkedSavingsAccountAccountNo = loanDetails.linkedAccount.accountNo;
    this.linkedSavingsAccountProductName = loanDetails.linkedAccount.productName;
    this.ensureLinkedSavingsTransactionsLoaded();
  }

  private applyReceivableFlagFromLoanDetails(loanDetails: any): void {
    if (this.isReceivableLineOfCredit || !loanDetails) {
      return;
    }
    // Short-disbursed receivable only; non-recourse has no refund leg or "Disbursal" wording
    this.isReceivableLineOfCredit = isShortDisbursedReceivable(
      loanDetails.locType || loanDetails.additionalProperties?.locProductType
    );
  }

  /**
   * Placeholder calendar min for the moment between opening the screen and the first backend response carrying
   * `earliestAllowedTransactionDate`. Deliberately the tightest (production) window, since guessing a looser one
   * client-side would let an operator pick a date the server rejects; both minDate and the message are replaced by
   * the real per-environment floor as soon as applyEarliestAllowedDate runs.
   */
  private applyDefaultBackdateWindow(): void {
    const business = this.toComparableDate(this.settingsService.businessDate);
    if (!business) {
      return;
    }
    this.minDate = new Date(business.getFullYear(), business.getMonth(), business.getDate() - 30);
    this.backdateLimitMessage = buildBackdateLimitMessage(
      this.dateUtils.formatDate(this.minDate, this.settingsService.dateFormat)
    );
  }

  private applyMaturityDate(raw: any): void {
    const parsed = this.parseDateField(raw);
    if (parsed) {
      this.maturityDate = parsed;
    }
  }

  /** Parses a Fineract date value — either a [year, month, day] array or an ISO string. */
  private parseDateField(raw: any): Date | null {
    if (!raw) {
      return null;
    }
    if (Array.isArray(raw) && raw.length >= 3) {
      return new Date(raw[0], raw[1] - 1, raw[2]);
    }
    const parsed = this.dateUtils.parseDate(raw);
    return parsed || null;
  }

  createforeclosureForm() {
    this.foreclosureForm = this.formBuilder.group({
      transactionDate: [
        this.parseDateField(this.dataObject?.date) || new Date(this.settingsService.businessDate),
        Validators.required
      ],
      outstandingPrincipalPortion: [{ value: this.dataObject?.principalPortion || 0, disabled: true }],
      outstandingInterestPortion: [{ value: this.dataObject?.interestPortion || 0, disabled: true }],
      outstandingFeeChargesPortion: [{ value: this.dataObject?.feeChargesPortion || 0, disabled: true }],
      outstandingPenaltyChargesPortion: [{ value: this.dataObject?.penaltyChargesPortion || 0, disabled: true }],
      outstandingTaxChargesPortion: [{ value: this.dataObject?.taxChargesPortion || 0, disabled: true }],
      transactionAmount: [{ value: this.dataObject?.amount, disabled: true }],
      earlyClosureChargeAmount: [{ value: 0, disabled: true }],
      isForcedClosure: [false],
      isRestructured: [false],
      note: [
        '',
        Validators.required
      ]
    });
  }

  /** Headline total for the settlement card — always the system-computed foreclosure quote. */
  get settlementCardTotal(): number {
    return this.dueAsOfDateTotal;
  }

  get settlementCardEyebrow(): string | null {
    return null;
  }

  get settlementCardLines(): SettlementSummaryLine[] {
    return this.settlementLines;
  }

  get settlementCardFootnotes(): Array<string | SettlementSummaryFootnote> {
    return this.summaryFootnotes;
  }

  onChanges(): void {
    this.foreclosureForm.get('transactionDate').valueChanges.subscribe((val) => {
      this.retrieveLoanForeclosureTemplate(val);
    });
  }

  retrieveLoanForeclosureTemplate(val: any) {
    const dateFormat = this.settingsService.dateFormat;
    const transactionDateFormatted = this.dateUtils.formatDate(val, dateFormat);
    const data = {
      command: 'foreclosure',
      dateFormat: this.settingsService.dateFormat,
      locale: this.settingsService.language.code,
      transactionDate: transactionDateFormatted
    };
    this.dateErrorMessage = null;
    this.isTemplateLoading = true;
    const selectedDate = this.toComparableDate(val);
    const businessDate = this.toComparableDate(this.settingsService.businessDate);
    const isFutureDate = !!(selectedDate && businessDate && selectedDate.getTime() > businessDate.getTime());

    this.loanService
      .getForeclosureData(this.loanId, data)
      .pipe(
        switchMap((response: any) => {
          const penaltyTemplate$ = this.loanService
            .getLoanPenaltiesTemplate(String(this.loanId), transactionDateFormatted)
            .pipe(catchError(() => of(null)));
          const futureLpi$ = isFutureDate
            ? this.loanService
                .getFutureLPICharges(String(this.loanId), transactionDateFormatted)
                .pipe(catchError(() => of(null)))
            : of(null);
          return forkJoin({ penaltyTemplate: penaltyTemplate$, futureLpi: futureLpi$ }).pipe(
            map(({ penaltyTemplate, futureLpi }) => ({ response, penaltyTemplate, futureLpi }))
          );
        })
      )
      .subscribe({
        next: ({ response, penaltyTemplate, futureLpi }: any) => {
          this.additionalFutureLpiAmount = Number(futureLpi?.totalLPIAmount || 0);
          this.penaltyTemplateData = penaltyTemplate;
          this.foreclosuredata = response;
          this.captureTemplateMetadata(this.foreclosuredata);
          this.applyMaturityDate(this.foreclosuredata?.expectedMaturityDate);
          this.captureLinkedAccount(this.foreclosuredata);
          this.currencySymbol =
            this.currencySymbol || this.foreclosuredata.currency?.displaySymbol || this.foreclosuredata.currency?.code;

          this.patchForeclosureFormFromTemplate(val);
          this.updateClosureTypeInfo();
          this.updateForeclosureOverpaymentPreview();
          this.refreshSavingsBalanceAsOfDate(val);
          this.isTemplateLoading = false;
        },
        error: (err: any) => {
          this.dateErrorMessage =
            err?.error?.errors?.[0]?.defaultUserMessage ||
            err?.error?.defaultUserMessage ||
            'This foreclosure date is not allowed for this loan. Please choose a different date.';
          this.isTemplateLoading = false;
        }
      });
  }

  /** Patches display-only breakdown fields from the foreclosure template (not penalties / ledger reconcile). */
  private patchForeclosureFormFromTemplate(transactionDateValue?: any): void {
    if (!this.foreclosuredata || !this.foreclosureForm) {
      return;
    }
    this.foreclosureForm.patchValue({
      outstandingPrincipalPortion: this.foreclosuredata.principalPortion,
      outstandingInterestPortion: this.foreclosuredata.interestPortion,
      outstandingFeeChargesPortion: this.foreclosuredata.feeChargesPortion,
      outstandingPenaltyChargesPortion: this.foreclosuredata.penaltyChargesPortion,
      outstandingTaxChargesPortion: this.foreclosuredata.taxChargesPortion,
      transactionAmount: this.foreclosuredata.amount
    });
  }

  /** Authoritative as-of-date settlement from /template/penalties (repayment / transfer path). */
  private patchDisplayFromPenaltiesTemplate(transactionDateValue: any): void {
    if (!this.foreclosureForm) {
      return;
    }
    const principal = Number(
      this.penaltyTemplateData?.principalOutstanding ?? this.foreclosuredata?.principalPortion ?? 0
    );
    const interest = Number(
      this.penaltyTemplateData?.interestOutstanding ?? this.foreclosuredata?.interestPortion ?? 0
    );
    const fee = Number(this.loanSummary?.feeChargesOutstanding ?? this.foreclosuredata?.feeChargesPortion ?? 0);
    const tax = Number(this.loanSummary?.taxChargesOutstanding ?? this.foreclosuredata?.taxChargesPortion ?? 0);
    const templatePenalty = Number(this.penaltyTemplateData?.penaltyAmountDue || 0) + this.additionalFutureLpiAmount;
    const dueWithoutPenalty = roundAmount(principal + interest + fee + tax);
    const onBusinessDate = isSameCalendarDate(transactionDateValue, this.settingsService.businessDate, (value) =>
      this.toComparableDate(value)
    );
    const penaltyPortion = roundAmount(
      onBusinessDate
        ? templatePenalty
        : reconcilePenaltyWithLedger({
            penaltyFromTemplate: templatePenalty,
            penaltyInSummary: Number(this.loanSummary?.penaltyChargesOutstanding ?? this.baselinePenaltyChargesPortion),
            fullLoanOutstanding: this.fullLoanOutstanding,
            dueWithoutPenaltyReconcile: dueWithoutPenalty,
            isBusinessDate: onBusinessDate,
            onInstallmentDueDate: !!this.penaltyTemplateData?.onInstallmentDueDate,
            hasRealEmiDueOnDate: isRealEmiDueOnDate(this.repaymentSchedule?.periods, transactionDateValue, (value) =>
              this.toComparableDate(value)
            )
          })
    );
    const transactionAmount = roundAmount(dueWithoutPenalty + penaltyPortion);
    this.foreclosureForm.patchValue({
      outstandingPrincipalPortion: principal,
      outstandingInterestPortion: interest,
      outstandingFeeChargesPortion: fee,
      outstandingPenaltyChargesPortion: penaltyPortion,
      outstandingTaxChargesPortion: tax,
      transactionAmount
    });
  }

  /**
   * Sets closureTypeInfo based on whether the selected transaction date is before (foreclosure)
   * or on/after (normal closure) the loan's scheduled maturity date.
   */
  private updateClosureTypeInfo(): void {
    if (!this.maturityDate) {
      this.closureTypeInfo = null;
      return;
    }
    const selectedVal = this.foreclosureForm.get('transactionDate').value;
    if (!selectedVal) {
      this.closureTypeInfo = null;
      return;
    }
    const selected = selectedVal instanceof Date ? selectedVal : new Date(selectedVal);
    // Strip time-of-day for a pure date comparison.
    const selectedDay = new Date(selected.getFullYear(), selected.getMonth(), selected.getDate());
    const maturityDay = new Date(
      this.maturityDate.getFullYear(),
      this.maturityDate.getMonth(),
      this.maturityDate.getDate()
    );
    const maturityFormatted = this.dateUtils.formatDate(this.maturityDate, this.settingsService.dateFormat);

    if (selectedDay < maturityDay) {
      this.closureTypeInfo = {
        type: 'foreclosure',
        message: `Before scheduled maturity (${maturityFormatted}) — early-repayment interest discount applies.`
      };
    } else {
      this.closureTypeInfo = {
        type: 'normal_closure',
        message: `On or after scheduled maturity (${maturityFormatted}) — regular closure, no early discount.`
      };
    }
  }

  /** Extract linked savings account details (if present) from a foreclosure template source object. */
  private captureLinkedAccount(source: any): void {
    if (!source) {
      return;
    }
    const additional = source.additionalAttributes;
    if (additional) {
      this.currencySymbol = source.currency?.displaySymbol;
      this.linkedSavingsAccountId = additional.linkedSavingsAccountId;
      this.linkedSavingsAccountAccountNo = additional.linkedSavingsAccountAccountNo;
      this.linkedSavingsAccountProductName = additional.linkedSavingsAccountProductName;
      this.linkedSavingsAccountAvailableBalance = Number(additional.linkedSavingsAccountAvailableBalance || 0);
      this.isReceivableLineOfCredit = additional.isReceivableLineOfCredit;
      this.applyEarliestAllowedDate(additional.earliestAllowedTransactionDate);
      this.ensureLinkedSavingsTransactionsLoaded();
      this.refreshSavingsBalanceAsOfDate(this.foreclosureForm?.get('transactionDate')?.value);
    }
  }

  private ensureLinkedSavingsTransactionsLoaded(): void {
    if (!this.linkedSavingsAccountId || this.savingsAccountLoadStarted) {
      return;
    }
    this.savingsAccountLoadStarted = true;
    this.loadLinkedSavingsTransactions();
  }

  private loadLinkedSavingsTransactions(): void {
    if (!this.linkedSavingsAccountId) {
      return;
    }
    forkJoin({
      savingsAccount: this.savingsService
        .getSavingsAccountData(String(this.linkedSavingsAccountId))
        .pipe(catchError(() => of(null))),
      reserve: this.sharedCollectionService
        .getLoanReserve(this.linkedSavingsAccountId, this.loanId)
        .pipe(catchError(() => of(null)))
    }).subscribe(({ savingsAccount, reserve }: any) => {
      this.loanReserve = reserve?.shared ? reserve : null;
      if (!savingsAccount) {
        this.savingsAccountLoadStarted = false;
        return;
      }
      this.captureSavingsTransactions(savingsAccount);
      this.refreshSavingsBalanceAsOfDate(this.foreclosureForm?.get('transactionDate')?.value);
    });
  }

  private captureSavingsTransactions(savingsAccount: any): void {
    if (!savingsAccount) {
      return;
    }
    this.savingsTransactions = Array.isArray(savingsAccount.transactions) ? savingsAccount.transactions : [];
    this.savingsTransactionsLoaded = true;
    const currentAvailable = Number(
      savingsAccount.summary?.availableBalance ??
        savingsAccount.summary?.accountBalance ??
        this.linkedSavingsAccountAvailableBalance ??
        0
    );
    if (!Number.isNaN(currentAvailable)) {
      this.linkedSavingsAccountAvailableBalance = currentAvailable;
    }
  }

  private refreshSavingsBalanceAsOfDate(
    transactionDateValue: Date = this.foreclosureForm?.get('transactionDate')?.value
  ): void {
    const asOf = this.toComparableDate(transactionDateValue);
    const isBusinessDate = isSameCalendarDate(transactionDateValue, this.settingsService.businessDate, (value) =>
      this.toComparableDate(value)
    );
    // Do not show today's balance as a stand-in for a backdate while transaction history is still loading.
    const fallback =
      this.savingsTransactionsLoaded || isBusinessDate ? Number(this.linkedSavingsAccountAvailableBalance || 0) : 0;
    this.availableBalanceAsOfDate = computeSavingsBalanceAsOf(
      this.savingsTransactions,
      asOf,
      (value) => this.toComparableDate(value),
      fallback
    );
    if (this.loanReserve && asOf) {
      this.accountBalanceAsOfDate = this.availableBalanceAsOfDate;
      this.availableBalanceAsOfDate = Math.min(this.availableBalanceAsOfDate, reserveAsOf(this.loanReserve, asOf));
    }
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

  get isFutureDateSelected(): boolean {
    const raw = this.foreclosureForm?.value?.transactionDate;
    const selected =
      raw instanceof Date ? new Date(raw.getFullYear(), raw.getMonth(), raw.getDate()) : this.parseDateField(raw);
    const businessRaw = this.settingsService.businessDate;
    const business =
      businessRaw instanceof Date
        ? new Date(businessRaw.getFullYear(), businessRaw.getMonth(), businessRaw.getDate())
        : this.parseDateField(businessRaw);
    return !!(selected && business && selected.getTime() > business.getTime());
  }

  get selectedTransactionDateLabel(): string {
    const value = this.foreclosureForm?.value?.transactionDate;
    return value ? this.dateUtils.formatDate(value, this.settingsService.dateFormat) : '';
  }

  get isSelectedBusinessDate(): boolean {
    return isSameCalendarDate(
      this.foreclosureForm?.value?.transactionDate,
      this.settingsService.businessDate,
      (value) => this.toComparableDate(value)
    );
  }

  /** Non-future reasons Submit stays disabled (future date uses compact preview banner instead). */
  get submitBlockedReason(): string | null {
    if (this.isFutureDateSelected || this.dateErrorMessage) {
      return null;
    }
    if (this.isTemplateLoading) {
      return 'Loading foreclosure details…';
    }
    if (this.foreclosureForm?.get('earlyClosureChargeAmount')?.invalid) {
      return `Early settlement fee must be from 0 to ${this.currencySymbol || ''} ${this.formatAmount(this.earlyClosureChargeMaxAmount)}.`;
    }
    if (!this.foreclosureForm?.valid) {
      return 'Enter a Note before submitting.';
    }
    return null;
  }

  private get formRawValue(): Record<string, any> {
    return this.foreclosureForm?.getRawValue() || {};
  }

  /** Foreclosure amount as of the selected date (P + I + fees + tax + LPI still due). */
  get dueAsOfDateTotal(): number {
    const templateAmount = roundAmount(
      Number(this.formRawValue.transactionAmount || this.foreclosuredata?.amount || 0)
    );
    return roundAmount(templateAmount + this.earlyClosureChargeDelta);
  }

  /** Ops-entered early-settlement fee. Zero waives it. */
  get earlyClosureChargeInput(): number {
    if (!this.earlyClosureChargeApplicable) {
      return 0;
    }
    return roundAmount(Number(this.formRawValue.earlyClosureChargeAmount || 0));
  }

  /** Difference between the entered fee and the amount already inside the template total. */
  private get earlyClosureChargeDelta(): number {
    if (!this.earlyClosureChargeApplicable) {
      return 0;
    }
    return roundAmount(this.earlyClosureChargeInput - this.quotedEarlyClosureCharge);
  }

  get penaltyAsOfDate(): number {
    return roundAmount(Number(this.formRawValue.outstandingPenaltyChargesPortion || 0));
  }

  get penaltyInSummary(): number {
    return roundAmount(Number(this.loanSummary?.penaltyChargesOutstanding ?? this.baselinePenaltyChargesPortion));
  }

  /** LPI on the loan today that is excluded when foreclosing on the selected (earlier) date. */
  get penaltyWaivedByBackdate(): number {
    return computePenaltyWaivedByBackdate(this.penaltyInSummary, this.penaltyAsOfDate);
  }

  get outstandingAfterWaiver(): number {
    return computeSettlementRequired({
      principal: Number(this.formRawValue.outstandingPrincipalPortion || 0),
      interest: Number(this.formRawValue.outstandingInterestPortion || 0),
      fee: Number(this.formRawValue.outstandingFeeChargesPortion || 0),
      tax: Number(this.formRawValue.outstandingTaxChargesPortion || 0),
      penalty: this.penaltyAsOfDate
    });
  }

  get settlementLines(): SettlementSummaryLine[] {
    const principalLabel = this.isReceivableLineOfCredit ? 'Disbursal' : 'Principal';
    const otherFees = roundAmount(
      Math.max(Number(this.formRawValue.outstandingFeeChargesPortion || 0) - this.quotedEarlyClosureCharge, 0)
    );
    const lines: SettlementSummaryLine[] = [
      { label: principalLabel, amount: Number(this.formRawValue.outstandingPrincipalPortion || 0) },
      { label: 'Interest', amount: Number(this.formRawValue.outstandingInterestPortion || 0) },
      { label: 'Fees', amount: otherFees }
    ];
    if (this.earlyClosureChargeInput > 0.01) {
      lines.push({ label: 'Early settlement fee', amount: this.earlyClosureChargeInput });
    }
    const penalty = Number(this.formRawValue.outstandingPenaltyChargesPortion || 0);
    if (penalty > 0.01) {
      lines.push({ label: 'LPI', amount: penalty });
    }
    lines.push({ label: 'Tax', amount: Number(this.formRawValue.outstandingTaxChargesPortion || 0) });
    return lines.filter((line) => line.amount > 0.01);
  }

  /** Early foreclosure vs normal closure — hidden when due-date block applies. */
  get settlementBadge(): string | null {
    if (this.isPostMaturityGracePeriodClosure) {
      return 'Post-maturity LPI';
    }
    if (this.closureTypeInfo?.type === 'foreclosure') {
      return 'Early foreclosure';
    }
    if (this.closureTypeInfo?.type === 'normal_closure') {
      return 'Normal closure';
    }
    return null;
  }

  get settlementSubtitle(): string | null {
    if (this.isPostMaturityGracePeriodClosure) {
      const graceHint =
        this.penaltyGracePeriodDays != null ? ` (${this.penaltyGracePeriodDays}-day penalty grace after maturity)` : '';
      return (
        `Post-maturity LPI closure${graceHint} — remaining grace-period LPI only; ` +
        'should close as Closed (obligations met), not Overpaid'
      );
    }
    if (this.willBecomeOverpaid) {
      return (
        `Quoted total exceeds schedule close cap by ~${this.currencySymbol} ${this.formatAmount(this.projectedOverpaymentAmount)} — ` +
        'loan may become Overpaid instead of Closed'
      );
    }
    if (this.linkedSavingsAccountAccountNo) {
      return 'This amount is deducted from the linked savings account and closes the loan';
    }
    return null;
  }

  /**
   * After scheduled maturity, RBF/factor-rate products accrue LPI through the penalty grace window.
   * The schedule shows a GRACE_PERIOD_APPLIED row (P/I zero, LPI only) — normal closure, not early foreclosure.
   */
  get isPostMaturityGracePeriodClosure(): boolean {
    if (this.postMaturityGracePeriodLpiClosure) {
      return true;
    }
    if (!this.maturityDate) {
      return false;
    }
    const selected = this.toComparableDate(this.foreclosureForm?.value?.transactionDate);
    if (!selected || selected.getTime() <= this.maturityDate.getTime()) {
      return false;
    }
    const principal = Number(this.formRawValue.outstandingPrincipalPortion || 0);
    const interest = Number(this.formRawValue.outstandingInterestPortion || 0);
    return principal <= 0.01 && interest <= 0.01 && this.penaltyAsOfDate > 0.01;
  }

  private captureTemplateMetadata(source: any): void {
    const attrs = source?.additionalAttributes;
    if (!attrs) {
      this.applyEarlyClosureCharge(null);
      return;
    }
    if (attrs.expectedMaturityDate) {
      this.maturityDate = this.parseDateField(attrs.expectedMaturityDate) || this.maturityDate;
    }
    if (attrs.penaltyGracePeriodDays != null) {
      this.penaltyGracePeriodDays = Number(attrs.penaltyGracePeriodDays);
    }
    this.postMaturityGracePeriodLpiClosure = !!attrs.postMaturityGracePeriodLpiClosure;
    this.applyEarlyClosureCharge(attrs);
  }

  /** Binds the editable early-settlement fee to the foreclosure template. The server owns the cap. */
  private applyEarlyClosureCharge(attrs: any): void {
    const control = this.foreclosureForm?.get('earlyClosureChargeAmount');
    this.earlyClosureChargeApplicable = !!attrs?.earlyClosureChargeApplicable;
    this.earlyClosureChargeMaxAmount = roundAmount(Number(attrs?.earlyClosureChargeMaxAmount || 0));
    this.quotedEarlyClosureCharge = this.earlyClosureChargeApplicable
      ? roundAmount(Number(attrs?.earlyClosureChargeAmount || 0))
      : 0;
    this.earlyClosureChargeAlreadyApplied = !!attrs?.earlyClosureChargeAlreadyApplied;
    if (!control) {
      return;
    }
    if (this.earlyClosureChargeApplicable) {
      control.setValidators([
        Validators.required,
        Validators.min(0),
        Validators.max(this.earlyClosureChargeMaxAmount)]);
      control.setValue(this.quotedEarlyClosureCharge, { emitEvent: false });
      control.enable({ emitEvent: false });
    } else {
      control.clearValidators();
      control.setValue(0, { emitEvent: false });
      control.disable({ emitEvent: false });
    }
    control.updateValueAndValidity({ emitEvent: false });
  }

  /** Overdue LPI on the schedule (repayment-schedule column), often higher than the foreclosure LPI line. */
  get scheduleOverduePenaltyOutstanding(): number {
    const periods = this.repaymentSchedule?.periods;
    if (!Array.isArray(periods)) {
      return 0;
    }
    const selected = this.toComparableDate(this.foreclosureForm?.value?.transactionDate);
    if (!selected) {
      return 0;
    }
    return roundAmount(
      periods
        .filter((period: any) => this.isRealOutstandingInstallment(period))
        .filter((period: any) => {
          const dueDate = this.toComparableDate(period.dueDate);
          return dueDate && dueDate.getTime() < selected.getTime();
        })
        .reduce((sum: number, period: any) => sum + this.getPeriodComponentOutstanding(period, 'penalty'), 0)
    );
  }

  /** Sum of every unpaid real installment — conservative cap for full close without Overpaid. */
  get scheduleFullRepaymentCap(): number {
    const periods = this.repaymentSchedule?.periods as SchedulePeriod[] | undefined;
    return computeScheduleCloseCap(periods);
  }

  /**
   * Maximum the backend can absorb on closure without moving the loan to Overpaid — same logic as Make Repayment.
   */
  get settlementCapWithoutOverpay(): number {
    const cap = computeAuthoritativeSettlementCap({
      outstandingAfterWaiver: this.outstandingAfterWaiver,
      fullLoanOutstanding: this.fullLoanOutstanding,
      scheduleCloseCap: this.scheduleFullRepaymentCap,
      datedRepaymentTemplateAmount: this.datedForeclosureTemplateAmount
    });
    if (!cap) {
      return cap;
    }
    // A fee that is not on the loan yet is absent from the schedule cap. The template total already
    // includes the quoted fee, and an edit moves both the total and this allowance by the same delta.
    const allowance = this.earlyClosureChargeAlreadyApplied
      ? this.earlyClosureChargeDelta
      : this.earlyClosureChargeInput;
    return roundAmount(cap + allowance);
  }

  /** Raw foreclosure template amount before authoritative cap reconciliation. */
  get datedForeclosureTemplateAmount(): number {
    return roundAmount(Number(this.foreclosuredata?.amount || 0));
  }

  get projectedOverpaymentAmount(): number {
    return computeProjectedOverpayment(this.dueAsOfDateTotal, this.settlementCapWithoutOverpay);
  }

  get willBecomeOverpaid(): boolean {
    return this.projectedOverpaymentAmount > 0.01;
  }

  /** @deprecated Use projectedOverpaymentAmount — kept for settlement card footnotes. */
  get foreclosureOverpaymentRisk(): number {
    return this.projectedOverpaymentAmount;
  }

  private updateForeclosureOverpaymentPreview(): void {
    this.foreclosureOutcomeNotice = null;
    if (!this.willBecomeOverpaid) {
      return;
    }
    const excess = this.projectedOverpaymentAmount;
    this.foreclosureOutcomeNotice =
      `After foreclosure the loan will become Overpaid by ${this.currencySymbol} ${this.formatAmount(excess)} ` +
      `(status Overpaid, not Closed).`;
  }

  get settlementClosesLoan(): boolean {
    return true;
  }

  get showSettlementPreview(): boolean {
    return !this.dateErrorMessage;
  }

  get settlementLedgerDelta(): number {
    if (this.isSelectedBusinessDate) {
      const delta = this.fullOutstandingVsDueDelta;
      if (delta <= 0.01) {
        return 0;
      }
      if (this.unearnedInterest > 0.01 && this.penaltyAsOfDate <= 0.01) {
        return 0;
      }
      return Math.max(roundAmount(delta - this.unearnedInterest), 0);
    }
    return this.penaltyWaivedByBackdate > 0.01 ? this.penaltyWaivedByBackdate : 0;
  }

  get summaryFootnotes(): Array<string | SettlementSummaryFootnote> {
    const notes: Array<string | SettlementSummaryFootnote> = [];
    if (this.isPostMaturityGracePeriodClosure) {
      notes.push(
        'GRACE_PERIOD_APPLIED on the schedule is post-maturity penalty grace LPI (no principal/interest due). ' +
          'All EMIs are already paid — this payment clears remaining LPI only.'
      );
    }
    const waivedLpiNote = this.waivedLpiFootnote;
    if (waivedLpiNote) {
      notes.push(waivedLpiNote);
    }
    if (this.prepaidInterestNettedIntoQuote > 0.01) {
      notes.push(
        `${this.currencySymbol} ${this.formatAmount(this.prepaidInterestNettedIntoQuote)} of interest already paid is included in this total. ` +
          'It is not deducted again.'
      );
    }
    if (this.unearnedInterest > 0.01 && this.closureTypeInfo?.type === 'foreclosure') {
      notes.push(
        `Future interest of ${this.currencySymbol} ${this.formatAmount(this.unearnedInterest)} is not charged and is not part of the amount deducted.`
      );
    }
    if (this.isRealEmiDueOnSelectedDate && this.penaltyAsOfDate <= 0.01 && this.settlementLedgerDelta <= 0.01) {
      notes.push('No LPI on installment due date');
    }
    const penaltyGap = roundAmount(this.scheduleOverduePenaltyOutstanding - this.penaltyAsOfDate);
    if (penaltyGap > 0.01 && !this.willBecomeOverpaid) {
      notes.push(
        `Schedule overdue LPI ${this.currencySymbol} ${this.formatAmount(this.scheduleOverduePenaltyOutstanding)} ` +
          `vs quote LPI ${this.currencySymbol} ${this.formatAmount(this.penaltyAsOfDate)} — ` +
          `paying the quoted total may overpay by ~${this.currencySymbol} ${this.formatAmount(penaltyGap)}`
      );
    }
    if (this.willBecomeOverpaid) {
      notes.push(
        `Quoted foreclosure total ${this.currencySymbol} ${this.formatAmount(this.dueAsOfDateTotal)} exceeds the ` +
          `schedule close cap ${this.currencySymbol} ${this.formatAmount(this.settlementCapWithoutOverpay)} by ` +
          `${this.currencySymbol} ${this.formatAmount(this.projectedOverpaymentAmount)}.`
      );
    }
    if (this.isFutureDateSelected && this.additionalFutureLpiAmount > 0.01) {
      notes.push(
        `+${this.currencySymbol} ${this.formatAmount(this.additionalFutureLpiAmount)} projected LPI (preview)`
      );
    }
    return notes;
  }

  /** Shown when backdating: LPI from the selected date until today is waived and not in the quote. */
  get waivedLpiFootnote(): string | null {
    if (this.penaltyWaivedByBackdate <= 0.01) {
      return null;
    }
    const fromDate = this.foreclosureForm?.value?.transactionDate;
    const fromDateLabel = fromDate ? this.dateUtils.formatDate(fromDate, 'dd-MMM') : '';
    if (!fromDateLabel) {
      return null;
    }
    return formatWaivedLpiMessage(
      this.currencySymbol,
      this.formatDisplayAmount(this.penaltyWaivedByBackdate),
      fromDateLabel
    );
  }

  get isRealEmiDueOnSelectedDate(): boolean {
    return isRealEmiDueOnDate(this.repaymentSchedule?.periods, this.foreclosureForm?.value?.transactionDate, (value) =>
      this.toComparableDate(value)
    );
  }

  get fullOutstandingVsDueDelta(): number {
    return roundAmount(this.fullLoanOutstanding - this.dueAsOfDateTotal);
  }

  /**
   * Interest already collected for days after the foreclosure date, and already subtracted from the quote principal.
   * The savings debit is the settlement total; this amount is not a second deduction.
   */
  get prepaidInterestNettedIntoQuote(): number {
    const quotedPrincipal = Number(this.formRawValue.outstandingPrincipalPortion || 0);
    const principalOutstanding = Number(this.loanSummary?.principalOutstanding ?? 0);
    return Math.max(roundAmount(principalOutstanding - quotedPrincipal), 0);
  }

  /**
   * Interest waived by early foreclosure — ledger full-period interest minus foreclosure quote interest,
   * or the account-list vs settlement gap when the template rolls discount into principal only.
   */
  get unearnedInterest(): number {
    const interestAsOfDate = Number(this.formRawValue.outstandingInterestPortion || 0);
    const fromSummary = computeUnearnedInterest(Number(this.loanSummary?.interestOutstanding ?? 0), interestAsOfDate);
    if (fromSummary > 0.01) {
      return fromSummary;
    }
    const fromBaseline = roundAmount(this.baselineInterestPortion - interestAsOfDate);
    if (fromBaseline > 0.01) {
      return fromBaseline;
    }
    if (this.closureTypeInfo?.type === 'foreclosure' && this.penaltyAsOfDate <= 0.01) {
      return Math.max(roundAmount(this.fullOutstandingVsDueDelta - this.prepaidInterestNettedIntoQuote), 0);
    }
    return 0;
  }

  private isRealOutstandingInstallment(period: any): boolean {
    if (!period || period.complete || period.obligationsMetOnDate || period.downPaymentPeriod || period.isAdditional) {
      return false;
    }
    const periodNumber = Number(period.period);
    if (!periodNumber || periodNumber < 1 || Number(period.principalDisbursed || 0) > 0) {
      return false;
    }
    return this.getPeriodOutstandingAmount(period) > 0;
  }

  private getPeriodOutstandingAmount(period: any): number {
    const explicitOutstanding = Number(period.totalOutstandingForPeriod ?? 0);
    if (explicitOutstanding > 0) {
      return explicitOutstanding;
    }
    const due = Number(period.totalDueForPeriod ?? 0);
    const paid = Number(period.totalPaidForPeriod ?? 0);
    return Math.max(roundAmount(due - paid), 0);
  }

  private getPeriodComponentOutstanding(
    period: any,
    component: 'penalty' | 'fee' | 'tax' | 'interest' | 'principal'
  ): number {
    const fieldMap: Record<string, [string, string, string]> = {
      penalty: [
        'penaltyChargesOutstanding',
        'penaltyChargesDue',
        'penaltyChargesPaid'
      ],
      fee: [
        'feeChargesOutstanding',
        'feeChargesDue',
        'feeChargesPaid'
      ],
      tax: [
        'taxChargesOutstanding',
        'taxChargesDue',
        'taxChargesPaid'
      ],
      interest: [
        'interestOutstanding',
        'interestDue',
        'interestPaid'
      ],
      principal: [
        'principalOutstanding',
        'principalDue',
        'principalPaid'
      ]
    };
    const [
      outstandingField,
      dueField,
      paidField
    ] = fieldMap[component];
    const explicit = Number(period?.[outstandingField] ?? NaN);
    if (!Number.isNaN(explicit) && explicit > 0) {
      return roundAmount(explicit);
    }
    const due = Number(period?.[dueField] ?? 0);
    const paid = Number(period?.[paidField] ?? 0);
    return roundAmount(Math.max(due - paid, 0));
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

  private formatAmount(value: number): string {
    return roundAmount(value).toLocaleString(undefined, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    });
  }

  private formatDisplayAmount(value: number): string {
    const decimals = Number(this.settingsService.decimals);
    const fractionDigits = Number.isFinite(decimals) ? decimals : 3;
    return Number(value || 0).toLocaleString('en-US', {
      minimumFractionDigits: fractionDigits,
      maximumFractionDigits: fractionDigits
    });
  }

  submit() {
    if (this.isFutureDateSelected || this.dateErrorMessage) {
      return;
    }
    const formValue = this.foreclosureForm.value;
    const locale = this.settingsService.language.code;
    const dateFormat = this.settingsService.dateFormat;
    let transactionDate = formValue.transactionDate;
    if (transactionDate instanceof Date) {
      transactionDate = this.dateUtils.formatDate(transactionDate, dateFormat);
    }
    // Disabled breakdown fields must not be posted.
    const data: {
      transactionDate: string;
      note: string;
      isForcedClosure: boolean;
      isRestructured: boolean;
      dateFormat: string;
      locale: string;
      earlyClosureChargeAmount?: number;
    } = {
      transactionDate,
      note: formValue.note,
      isForcedClosure: !!formValue.isForcedClosure,
      isRestructured: !!formValue.isRestructured,
      dateFormat,
      locale
    };
    if (this.earlyClosureChargeApplicable) {
      data.earlyClosureChargeAmount = this.earlyClosureChargeInput;
    }

    this.loanService.loanForclosureData(this.loanId, data).subscribe(() => {
      this.router.navigate([`../../general`], { relativeTo: this.route });
    });
  }

  /** Forced closure and restructured are mutually exclusive — same as CRED-72 / CRED-108. */
  private setupMutualExclusion(): void {
    const forcedControl = this.foreclosureForm.get('isForcedClosure');
    const restructuredControl = this.foreclosureForm.get('isRestructured');

    forcedControl.valueChanges.subscribe((isForced) => {
      if (isForced && restructuredControl.value) {
        restructuredControl.setValue(false, { emitEvent: false });
      }
    });

    restructuredControl.valueChanges.subscribe((isRestructured) => {
      if (isRestructured && forcedControl.value) {
        forcedControl.setValue(false, { emitEvent: false });
      }
    });
  }
}
