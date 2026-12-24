/** Angular Imports */
import { Component, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { MatDialog } from '@angular/material/dialog';

/** Custom Services */
import { ClientsService } from '../../clients.service';
import { SettingsService } from 'app/settings/settings.service';
import { AlertService } from 'app/core/alert/alert.service';
import { AuthenticationService } from 'app/core/authentication/authentication.service';

/** Custom Components */
import { FormDialogComponent } from 'app/shared/form-dialog/form-dialog.component';
import { ManageApprovedBuyersDialogComponent } from '../manage-approved-buyers-dialog/manage-approved-buyers-dialog.component';
import {
  EditBlockedAmountDialogComponent,
  EditBlockedAmountDialogResult
} from './edit-blocked-amount-dialog/edit-blocked-amount-dialog.component';
import {
  ChangeExpiryDateDialogComponent,
  ChangeExpiryDateDialogResult
} from './change-expiry-date-dialog/change-expiry-date-dialog.component';
import {
  FacilityStatusDialogComponent,
  FacilityStatusDialogResult
} from './facility-status-dialog/facility-status-dialog.component';
import { RejectCommentDialogComponent } from 'app/shared/reject-comment-dialog/reject-comment-dialog.component';

/** Custom Models */
import { ApprovedBuyer, ManageApprovedBuyersDialogData } from '../../models/credit-line.model';
import { LocProductType, getLocBadgeLabel, toLocProductType } from 'app/core/utils/loc-product-type';

/** Form Field Models */
import { DatepickerBase } from 'app/shared/form-dialog/formfield/model/datepicker-base';
import { InputBase } from 'app/shared/form-dialog/formfield/model/input-base';

/**
 * View LOC Details component.
 */
@Component({
  selector: 'mifosx-view-loc-details',
  templateUrl: './view-loc-details.component.html',
  styleUrls: ['./view-loc-details.component.scss']
})
export class ViewLocDetailsComponent implements OnInit {
  clientId: string;
  locId: string;
  clientName: string = 'John Doe'; // Mocked client name
  locDetails: any;
  activeLoans: any[] = [];
  transactionHistory: any[] = [];
  displayedColumns: string[] = [
    'loanId',
    'disbursedDate',
    'loanAmount',
    'outstanding',
    'nextPayment',
    'status',
    'actions'
  ];
  dateFormat: string = 'yyyy-MM-dd';
  locale: string = 'en';

  // Chart properties
  circumference = 2 * Math.PI * 15.9155; // ~100
  strokeDashoffset = this.circumference;
  blockedAmountActionAllowed = true;
  pendingExpiry: any = null;
  pendingFacilityStatus: any = null;
  currentUserId: number | null = null;

  /**
   * Extract approved buyers from various possible data structures
   */
  private extractApprovedBuyers(data: any): string[] {
    // Handle various possible field names and structures
    const possibleFields = [
      'approvedBuyersList',
      'approved_buyers_list',
      'approvedBuyers',
      'approved_buyers',
      'buyersList',
      'buyers_list',
      'buyers'
    ];

    for (const field of possibleFields) {
      const value = data[field];
      if (Array.isArray(value)) {
        // If it's already an array of strings, return it
        if (value.every((item) => typeof item === 'string')) {
          return value;
        }
        // If it's an array of objects, extract names
        if (value.every((item) => typeof item === 'object' && item !== null)) {
          return value
            .map(
              (buyer) =>
                buyer.name ||
                buyer.buyerName ||
                buyer.buyer_name ||
                buyer.companyName ||
                buyer.company_name ||
                buyer.displayName ||
                buyer.display_name ||
                String(buyer)
            )
            .filter(Boolean);
        }
      }
      // Handle comma-separated string
      if (typeof value === 'string' && value.trim()) {
        return value
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
      }
    }

    return [];
  }

  /**
   * Utility: accept backend date arrays [YYYY, M, D] or ISO strings and return a Date
   */
  private parseDate(value: any): Date | null {
    if (!value) {
      return null;
    }
    if (Array.isArray(value) && value.length >= 3) {
      // backend uses 1-based months in arrays
      const [
        y,
        m,
        d
      ] = value;
      return new Date(y, (m as number) - 1, d);
    }
    try {
      const dt = new Date(value);
      return isNaN(dt.getTime()) ? null : dt;
    } catch (e) {
      return null;
    }
  }

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private dialog: MatDialog,
    private clientsService: ClientsService,
    private settingsService: SettingsService,
    private alertService: AlertService,
    private authenticationService: AuthenticationService
  ) {
    this.clientId = this.route.parent?.snapshot.paramMap.get('clientId') || '';
    this.locId = this.route.snapshot.paramMap.get('locId') || '';
    this.currentUserId = this.authenticationService.getCredentials()?.userId ?? null;
  }

  get supportsSharedCollection(): boolean {
    return [
      LocProductType.RECEIVABLE,
      LocProductType.PAYABLE
    ].includes(this.locDetails?.productType);
  }

  ngOnInit() {
    // Prefer fetching real LOC details from resolver; fallback to API call if resolver data not available
    try {
      this.dateFormat = this.settingsService.dateFormat || this.dateFormat;
      this.locale = this.settingsService.language?.code || this.settingsService.languageCode || this.locale;
    } catch (e) {
      // ignore
    }

    // Check resolver data first (this is the preferred and efficient approach)
    const resolved = this.route.snapshot.data['locData'] || this.route.parent?.snapshot.data['locData'];
    if (resolved) {
      this.processLocData(resolved);
    } else if (this.clientsService && this.locId) {
      // Fallback: Only make API call if resolver data is not available
      this.clientsService.getClientCreditLine(this.clientId, this.locId).subscribe(
        (data: any) => {
          this.processLocData(data);
        },
        (err) => {
          console.error('Failed to load LOC details:', err);
        }
      );
    } else {
      console.warn('No LOC data available from resolver or service');
    }
    this.loadPendingExpiryChange();
    this.loadPendingFacilityStatusChange();
  }

  /**
   * Process LOC data from backend
   */
  private processLocData(data: any): void {
    const rawStatusObj = data?.status; // keep entire backend object {id, code, value}
    const rawStatus = rawStatusObj?.code || rawStatusObj?.value || data?.status;

    // Access timeline data for activation date (consistent with audit trail implementation)
    const timelineData = data.timeLineData || data;

    this.locDetails = {
      id: data.id,
      externalId: data.externalId,
      name: data.name,
      type: getLocBadgeLabel(data.productType),
      productType: toLocProductType(data.productType) ?? LocProductType.RECEIVABLE,
      status: rawStatusObj || rawStatus, // retain original object for pipe consumption (expects code)
      activationDate: this.parseDate(timelineData.activatedOnDate),
      nextReviewDate: this.parseDate(data.interimReviewDate),
      interestRate: data.interestRateOverride,
      annualInterestRate: data.annualInterestRate,
      creditLimit: data.maximumAmount,
      blockedAmount: data.blockedAmount || 0,
      approvedCreditFacilityAmount: data.approvedCreditFacilityAmount,
      availableBalance: this.isBlockedStatus(rawStatusObj || rawStatus) ? 0 : data.availableBalance,

      consumedAmount: data.consumedAmount,
      tenorDays: data.tenorDays,
      activeLoans: data.activeLoans,
      totalRepaid: data.totalRepaid,
      utilization: data.utilizationPercentage ?? 0,
      avgUtilization: data.avgUtilization,
      performance: data.performance,
      charges: Array.isArray(data.charges) ? data.charges : [],
      currency: data.currency,

      // Date fields
      startDate: this.parseDate(data.startDate),
      endDate: this.parseDate(data.endDate),

      // LOC specific fields
      advancePercentage: data.advancePercentage,
      cashMarginType: data.cashMarginType,
      cashMarginValue: data.cashMarginValue,
      rateType: data.rateType,
      interestChargeTime: data.interestChargeTime,

      // Business fields
      distributionPartner: data.distributionPartner,
      reviewPeriod: data.reviewPeriod,
      loanOfficerId: data.loanOfficerId,
      loanOfficerName: data.loanOfficerName,

      // Approved Buyers - handle multiple possible field names and structures
      approvedBuyersList: this.extractApprovedBuyers(data),

      // Settlement Account fields
      settlementSavingsAccountId: data.settlementSavingsAccountId,
      settlementSavingsAccountNo: data.settlementSavingsAccountNo,
      settlementSavingsAccountBalance: data.settlementSavingsAccountBalance,

      // Client/Company details
      clientCompanyName: data.clientCompanyName,
      clientContactPersonName: data.clientContactPersonName,
      clientContactPersonPhone: data.clientContactPersonPhone,
      clientContactPersonEmail: data.clientContactPersonEmail,

      // Authorized Signatory details
      authorizedSignatoryName: data.authorizedSignatoryName,
      authorizedSignatoryPhone: data.authorizedSignatoryPhone,
      authorizedSignatoryEmail: data.authorizedSignatoryEmail,

      // Other fields
      va: data.va,
      specialConditions: data.specialConditions,

      // Client information from nested client object
      clientId: data.clientId,
      clientName: data.client?.displayName,
      clientAccountNo: data.client?.accountNo,
      clientExternalId: data.client?.externalId,
      clientStatus: data.client?.status?.value,
      clientLegalForm: data.client?.legalForm?.value,
      officeName: data.client?.officeName,

      // Audit fields
      createdDate: this.parseDate(data.createdDate),
      lastModifiedDate: this.parseDate(data.lastModifiedDate),
      createdByUsername: data.createdByUsername,
      lastModifiedByUsername: data.lastModifiedByUsername
    };

    this.activeLoans = data.activeLoansList || [];
    this.transactionHistory = data.transactionHistory || [];

    // Update chart based on utilization
    this.updateChart();

    // Fetch client name if available
    if (this.locDetails.clientName) {
      this.clientName = this.locDetails.clientName;
    }
  }

  /**
   * Update chart values based on utilization
   */
  private updateChart(): void {
    if (this.locDetails && typeof this.locDetails.utilization === 'number') {
      const utilizationPercentage = Math.max(0, Math.min(100, this.locDetails.utilization));
      this.strokeDashoffset = this.circumference - (utilizationPercentage / 100) * this.circumference;
    } else {
      this.strokeDashoffset = this.circumference; // 0% utilization
    }
  }

  /**
   * Check if LOC is active
   */
  isActive(): boolean {
    return this.locDetails?.status?.code === 'status.active';
  }

  isBlocked(): boolean {
    return this.isBlockedStatus(this.locDetails?.status);
  }

  private isBlockedStatus(status: any): boolean {
    const code = typeof status === 'string' ? status : status?.code;
    const value = typeof status === 'string' ? status : status?.value;
    return code === 'status.blocked' || value === 'Blocked' || value === 'BLOCKED';
  }

  /**
   * Handle actions from menu
   */
  doAction(action: string): void {
    switch (action) {
      case 'Edit':
        this.router.navigate(['edit'], { relativeTo: this.route });
        break;
      case 'New Drawdown':
        // Navigate to loan creation page with LOC ID as query parameter
        const queryParams: any = {
          lineOfCreditId: this.locId,
          lineOfCreditType: this.locDetails.productType
        };
        this.router.navigate(
          [
            '../../',
            'loans-accounts',
            'create'
          ],
          { relativeTo: this.route, queryParams }
        );
        break;
      case 'Approve':
        this.openActionDialog('approve');
        break;
      case 'Activate':
        this.openActionDialog('activate');
        break;
      case 'Deactivate':
        this.openActionDialog('deactivate');
        break;
      case 'Reactivate':
        this.openActionDialog('reactivate');
        break;
      case 'Close':
        this.openActionDialog('close');
        break;
      case 'Update Approved Facility Limit':
        this.openUpdateApprovedFacilityLimitDialog();
        break;
      case 'Edit Blocked Amount':
        this.openEditBlockedAmountDialog();
        break;
      case 'Change Expiry Date':
        this.openChangeExpiryDateDialog();
        break;
      case 'Block Facility':
        this.openFacilityStatusDialog('BLOCKED');
        break;
      case 'Unblock Facility':
        this.openFacilityStatusDialog('ACTIVE');
        break;
      default:
    }
  }

  canChangeExpiryDate(): boolean {
    const code = this.locDetails?.status?.code;
    return code === 'status.active' || code === 'status.inactive';
  }

  isExpiryChangeMaker(): boolean {
    return (
      this.pendingExpiry?.makerUserId != null && Number(this.pendingExpiry.makerUserId) === Number(this.currentUserId)
    );
  }

  openChangeExpiryDateDialog(): void {
    if (this.pendingExpiry?.commandId) {
      this.alertService.alert({
        type: 'Line of Credit',
        message: 'An expiry change is already pending approval for this facility.'
      });
      return;
    }
    const dialogRef = this.dialog.open(ChangeExpiryDateDialogComponent, {
      width: '560px',
      data: {
        currentEndDate: this.locDetails?.endDate || null,
        startDate: this.locDetails?.startDate || null,
        nextReviewDate: this.locDetails?.nextReviewDate || null
      }
    });
    dialogRef.afterClosed().subscribe((result?: ChangeExpiryDateDialogResult) => {
      if (!result) {
        return;
      }
      this.clientsService.submitLocExpiryChange(this.clientId, this.locId, result).subscribe(
        (response: any) => {
          const awaitingApproval = response?.rollbackTransaction === true;
          const inactiveMessage = response?.changes?.message;
          this.alertService.alert({
            type: 'Line of Credit',
            message: awaitingApproval
              ? 'Expiry change submitted for checker approval.'
              : inactiveMessage || 'Expiry date updated.'
          });
          this.refreshLocData();
        },
        (error) => {
          this.alertService.alert({ type: 'Line of Credit', message: this.extractApiErrorMessage(error) });
        }
      );
    });
  }

  approveExpiryChange(): void {
    if (!this.pendingExpiry?.commandId) {
      return;
    }
    this.clientsService.approveLocExpiryChange(this.pendingExpiry.commandId).subscribe(
      (response: any) => {
        this.alertService.alert({
          type: 'Line of Credit',
          message: response?.changes?.message || 'Expiry date updated.'
        });
        this.refreshLocData();
      },
      (error) => {
        this.alertService.alert({ type: 'Line of Credit', message: this.extractApiErrorMessage(error) });
      }
    );
  }

  rejectExpiryChange(): void {
    if (!this.pendingExpiry?.commandId) {
      return;
    }
    const dialogRef = this.dialog.open(RejectCommentDialogComponent, { width: '480px' });
    dialogRef.afterClosed().subscribe((comment?: string) => {
      if (!comment) {
        return;
      }
      this.clientsService
        .rejectLocExpiryChange(this.clientId, this.locId, this.pendingExpiry.commandId, comment)
        .subscribe(
          () => {
            this.alertService.alert({ type: 'Line of Credit', message: 'Expiry change rejected.' });
            this.refreshLocData();
          },
          (error) => {
            this.alertService.alert({ type: 'Line of Credit', message: this.extractApiErrorMessage(error) });
          }
        );
    });
  }

  withdrawExpiryChange(): void {
    if (!this.pendingExpiry?.commandId) {
      return;
    }
    this.clientsService.withdrawLocExpiryChange(this.clientId, this.locId, this.pendingExpiry.commandId).subscribe(
      () => {
        this.alertService.alert({ type: 'Line of Credit', message: 'Expiry change withdrawn.' });
        this.refreshLocData();
      },
      (error) => {
        this.alertService.alert({ type: 'Line of Credit', message: this.extractApiErrorMessage(error) });
      }
    );
  }

  openFacilityStatusDialog(targetStatus: 'BLOCKED' | 'ACTIVE'): void {
    if (this.pendingFacilityStatus?.commandId) {
      this.alertService.alert({
        type: 'Line of Credit',
        message: 'A facility status change is already pending approval for this facility.'
      });
      return;
    }
    const dialogRef = this.dialog.open(FacilityStatusDialogComponent, {
      width: '560px',
      data: { targetStatus }
    });
    dialogRef.afterClosed().subscribe((result?: FacilityStatusDialogResult) => {
      if (!result) {
        return;
      }
      this.clientsService.submitLocFacilityStatusChange(this.clientId, this.locId, result).subscribe(
        (response: any) => {
          const awaitingApproval = response?.rollbackTransaction === true;
          this.alertService.alert({
            type: 'Line of Credit',
            message: awaitingApproval
              ? 'Facility status change submitted for checker approval. The facility stays in its current status until then.'
              : 'Facility status updated.'
          });
          this.refreshLocData();
        },
        (error) => {
          this.alertService.alert({ type: 'Line of Credit', message: this.extractApiErrorMessage(error) });
        }
      );
    });
  }

  isFacilityStatusMaker(): boolean {
    return (
      this.pendingFacilityStatus?.makerUserId != null &&
      Number(this.pendingFacilityStatus.makerUserId) === Number(this.currentUserId)
    );
  }

  approveFacilityStatusChange(): void {
    if (!this.pendingFacilityStatus?.commandId) {
      return;
    }
    this.clientsService.approveLocExpiryChange(this.pendingFacilityStatus.commandId).subscribe(
      () => {
        this.alertService.alert({ type: 'Line of Credit', message: 'Facility status change approved.' });
        this.refreshLocData();
      },
      (error) => {
        this.alertService.alert({ type: 'Line of Credit', message: this.extractApiErrorMessage(error) });
      }
    );
  }

  rejectFacilityStatusChange(): void {
    if (!this.pendingFacilityStatus?.commandId) {
      return;
    }
    const dialogRef = this.dialog.open(RejectCommentDialogComponent, { width: '480px' });
    dialogRef.afterClosed().subscribe((comment?: string) => {
      if (!comment) {
        return;
      }
      this.clientsService
        .rejectLocFacilityStatusChange(this.clientId, this.locId, this.pendingFacilityStatus.commandId, comment)
        .subscribe(
          () => {
            this.alertService.alert({ type: 'Line of Credit', message: 'Facility status change rejected.' });
            this.refreshLocData();
          },
          (error) => {
            this.alertService.alert({ type: 'Line of Credit', message: this.extractApiErrorMessage(error) });
          }
        );
    });
  }

  withdrawFacilityStatusChange(): void {
    if (!this.pendingFacilityStatus?.commandId) {
      return;
    }
    this.clientsService
      .withdrawLocFacilityStatusChange(this.clientId, this.locId, this.pendingFacilityStatus.commandId)
      .subscribe(
        () => {
          this.alertService.alert({ type: 'Line of Credit', message: 'Facility status change withdrawn.' });
          this.refreshLocData();
        },
        (error) => {
          this.alertService.alert({ type: 'Line of Credit', message: this.extractApiErrorMessage(error) });
        }
      );
  }

  private loadPendingFacilityStatusChange(): void {
    if (!this.clientId || !this.locId) {
      return;
    }
    this.clientsService.getPendingLocFacilityStatusChange(this.clientId, this.locId).subscribe(
      (pending: any) => {
        this.pendingFacilityStatus = pending?.commandId ? pending : null;
      },
      () => {
        this.pendingFacilityStatus = null;
      }
    );
  }

  private loadPendingExpiryChange(): void {
    if (!this.clientId || !this.locId) {
      return;
    }
    this.clientsService.getPendingLocExpiryChange(this.clientId, this.locId).subscribe(
      (pending: any) => {
        this.pendingExpiry = pending?.commandId ? pending : null;
      },
      () => {
        this.pendingExpiry = null;
      }
    );
  }

  openEditBlockedAmountDialog(): void {
    const dialogRef = this.dialog.open(EditBlockedAmountDialogComponent, {
      width: '560px',
      data: {
        currentBlockedAmount: Number(this.locDetails?.blockedAmount || 0),
        currencyCode: this.getCurrencyCode(),
        currencyDecimalPlaces: 2
      }
    });

    dialogRef.afterClosed().subscribe((result?: EditBlockedAmountDialogResult) => {
      if (!result) {
        return;
      }

      const request =
        result.action === 'blockamount'
          ? this.clientsService.blockLocAmount(this.clientId, this.locId, result.payload)
          : this.clientsService.unblockLocAmount(this.clientId, this.locId, result.payload);

      request.subscribe(
        () => {
          const formattedAmount = new Intl.NumberFormat(undefined, {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
          }).format(result.payload.amount);
          const actionLabel = result.action === 'blockamount' ? 'Blocked amount updated' : 'Blocked amount reduced';
          this.alertService.alert({
            type: 'Line of Credit',
            message: `${actionLabel}: ${formattedAmount} ${this.getCurrencyCode()}`.trim()
          });
          this.refreshLocData();
        },
        (error) => {
          if (error?.status === 401 || error?.status === 403) {
            this.blockedAmountActionAllowed = false;
          }
          this.alertService.alert({ type: 'Line of Credit', message: this.extractApiErrorMessage(error) });
        }
      );
    });
  }

  canEditBlockedAmount(): boolean {
    return this.isActive() && this.blockedAmountActionAllowed;
  }

  /**
   * Open manage approved buyers dialog
   */
  openManageApprovedBuyersDialog(): void {
    const dialogData: ManageApprovedBuyersDialogData = {
      clientId: this.clientId,
      lineOfCreditId: this.locId,
      currentVendors: [], // Will be loaded from API in the dialog
      locType: this.locDetails?.productType ?? LocProductType.RECEIVABLE,
      isActive: this.isActive()
    };

    const dialogRef = this.dialog.open(ManageApprovedBuyersDialogComponent, {
      width: '800px',
      maxHeight: '90vh',
      data: dialogData,
      disableClose: true
    });

    dialogRef.afterClosed().subscribe((result) => {
      if (result && result.success) {
        // Refresh the LOC data from the server to get updated vendor list
        this.refreshLocData();

        // Show success message
        console.log('Vendors updated successfully');
      }
    });
  }

  /**
   * Extract current buyers as objects for the dialog
   */
  private extractCurrentBuyersAsObjects(): ApprovedBuyer[] {
    if (!this.locDetails?.approvedBuyersList || !Array.isArray(this.locDetails.approvedBuyersList)) {
      return [];
    }

    // For now, we only have names, so we'll create objects with name as both code and name
    // In the future, if the backend provides full objects, this can be updated
    return this.locDetails.approvedBuyersList.map((name: string, index: number) => ({
      code: name.replace(/\s+/g, '_').toUpperCase(), // Generate a code from name
      name: name,
      externalId: '' // Empty for now
    }));
  }

  /**
   * Refresh LOC data from server
   */
  private refreshLocData(): void {
    if (this.clientsService && this.locId) {
      this.clientsService.getClientCreditLine(this.clientId, this.locId).subscribe(
        (data: any) => {
          this.processLocData(data);
          this.loadPendingExpiryChange();
          this.loadPendingFacilityStatusChange();
        },
        (err) => {
          console.error('Failed to refresh LOC details:', err);
        }
      );
    }
  }

  private extractApiErrorMessage(error: any): string {
    const firstValidationMessage = error?.error?.errors?.[0]?.defaultUserMessage;
    return (
      firstValidationMessage ||
      error?.error?.defaultUserMessage ||
      error?.error?.userMessage ||
      error?.error?.developerMessage ||
      error?.message ||
      'Request failed. Please review your input and try again.'
    );
  }

  private getCurrencyCode(): string {
    if (typeof this.locDetails?.currency === 'string') {
      return this.locDetails.currency;
    }
    return this.locDetails?.currency?.code || '';
  }

  /**
   * Open action dialog with date and note fields
   */
  private openActionDialog(action: string): void {
    const actionTitle = this.getActionTitle(action);
    const dateFieldLabel = this.getDateFieldLabel(action);

    const dialogRef = this.dialog.open(FormDialogComponent, {
      data: {
        formfields: [
          new DatepickerBase({
            controlName: 'actionDate',
            label: dateFieldLabel,
            value: new Date(),
            required: true,
            order: 1,
            maxDate: new Date()
          }),
          new InputBase({
            controlName: 'note',
            label: 'Notes (Optional)',
            value: '',
            required: false,
            order: 2,
            controlType: 'textarea',
            rows: 3
          })

        ],
        layout: {
          addButtonText: `${actionTitle} LOC`,
          cancelButtonText: 'Cancel'
        },
        pristine: false
      },
      width: '600px',
      minWidth: '600px'
    });

    dialogRef.afterClosed().subscribe((response: any) => {
      if (response && response.data) {
        const formValue = response.data.value;
        const payload = this.buildActionPayload(action, formValue.actionDate, formValue.note);
        this.performLocAction(action, payload);
      }
    });
  }

  /**
   * Open dialog for updating approved facility limit
   */
  private openUpdateApprovedFacilityLimitDialog(): void {
    const dialogRef = this.dialog.open(FormDialogComponent, {
      data: {
        formfields: [
          new DatepickerBase({
            controlName: 'actionDate',
            label: 'Action Date',
            value: new Date(),
            required: true,
            order: 1,
            maxDate: new Date()
          }),
          new InputBase({
            controlName: 'amount',
            label: 'New Approved Facility Limit',
            value: '',
            required: true,
            order: 2,
            controlType: 'number',
            validators: [
              'required',
              'min(0.01)'
            ]
          }),
          new InputBase({
            controlName: 'note',
            label: 'Notes (Optional)',
            value: '',
            required: false,
            order: 3,
            controlType: 'textarea',
            rows: 3
          })

        ],
        layout: {
          addButtonText: 'Update Approved Facility Limit',
          cancelButtonText: 'Cancel'
        },
        pristine: false
      },
      width: '600px',
      minWidth: '600px'
    });

    dialogRef.afterClosed().subscribe((response: any) => {
      if (response && response.data) {
        const formValue = response.data.value;
        const payload = this.buildAdjustCreditLimitPayload(formValue.actionDate, formValue.amount);
        this.performAdjustCreditLimit(payload);
      }
    });
  }

  /**
   * Get action title for display
   */
  private getActionTitle(action: string): string {
    const titles: { [key: string]: string } = {
      approve: 'Approve',
      activate: 'Activate',
      deactivate: 'Deactivate',
      reactivate: 'Reactivate',
      suspend: 'Suspend',
      close: 'Close'
    };
    return titles[action] || action;
  }

  /**
   * Build payload for adjust credit limit action
   */
  private buildAdjustCreditLimitPayload(actionDate: Date, amount: number): any {
    const formattedDate = this.formatDateForPayload(actionDate);
    return {
      locale: this.locale,
      dateFormat: this.dateFormat,
      actionDate: formattedDate,
      amount: String(amount)
    };
  }

  /**
   * Perform adjust credit limit API call
   */
  private performAdjustCreditLimit(payload: any): void {
    this.clientsService.adjustCreditLimit(this.clientId, this.locId, payload).subscribe(
      (response: any) => {
        this.alertService.alert({
          type: 'Line of Credit',
          message: 'Approved Facility Limit updated successfully'
        });
        this.refreshLocData();
      },
      (error: any) => {
        console.error('Adjust credit limit failed:', error);
        this.alertService.alert({
          type: 'Line of Credit',
          message: this.extractApiErrorMessage(error)
        });
      }
    );
  }

  /**
   * Get date field label for display
   */
  private getDateFieldLabel(action: string): string {
    const labels: { [key: string]: string } = {
      approve: 'Approval Date',
      activate: 'Activation Date',
      deactivate: 'Deactivation Date',
      reactivate: 'Reactivation Date',
      suspend: 'Suspension Date',
      close: 'Closure Date'
    };
    return labels[action] || `${action} Date`;
  }

  /**
   * Build payload for LOC action with locale, dateFormat, and date
   */
  private buildActionPayload(action: string, actionDate: Date, note?: string): any {
    const formattedDate = this.formatDateForPayload(actionDate);
    const dateFieldName = this.getDateFieldName(action);

    const payload: any = {
      locale: this.locale,
      dateFormat: this.dateFormat,
      [dateFieldName]: formattedDate
    };

    if (note && note.trim()) {
      payload.note = note.trim();
    }

    return payload;
  }

  /**
   * Format date according to the expected API format
   */
  private formatDateForPayload(date: Date): string {
    const day = String(date.getDate()).padStart(2, '0');
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const year = date.getFullYear();

    // Format according to the dateFormat setting
    if (this.dateFormat.includes('dd')) {
      return `${day} ${this.getMonthName(date.getMonth())} ${year}`;
    }

    return `${day} ${month} ${year}`;
  }

  /**
   * Get month name for date formatting
   */
  private getMonthName(monthIndex: number): string {
    const months = [
      'January',
      'February',
      'March',
      'April',
      'May',
      'June',
      'July',
      'August',
      'September',
      'October',
      'November',
      'December'
    ];
    return months[monthIndex];
  }

  /**
   * Get the appropriate date field name for the action
   */
  private getDateFieldName(action: string): string {
    return 'actionDate';
  }

  /**
   * Perform LOC action via API
   */
  private performLocAction(action: string, payload?: any): void {
    if (this.clientsService && typeof (this.clientsService as any).performLocAction === 'function') {
      (this.clientsService as any).performLocAction(this.clientId, this.locId, action, payload).subscribe(
        (response: any) => {
          // Reload the page after successful action
          window.location.reload();
        },
        (error: any) => {
          console.error(`LOC ${action} failed:`, error);
        }
      );
    }
  }

  /**
   * Confirm action dialog
   */
  private confirmAction(title: string, message: string, onConfirm: () => void): void {
    // You would typically use MatDialog here
    if (confirm(message)) {
      onConfirm();
    }
  }

  /**
   * View loan details
   */
  viewLoanDetails(loanId: string): void {
    this.router.navigate([
      '/loans',
      loanId
    ]);
  }

  /**
   * Make payment for a loan
   */
  makePayment(loanId: string): void {
    this.router.navigate([
      '/loans',
      loanId,
      'make-payment'
    ]);
  }

  // Charges Summary Methods

  /**
   * Get total number of charges
   */
  getTotalChargesCount(): number {
    return this.locDetails?.charges?.length || 0;
  }

  /**
   * Get number of active charges
   */
  getActiveChargesCount(): number {
    if (!this.locDetails?.charges) return 0;
    return this.locDetails.charges.filter((charge: any) => charge.active && !charge.paid && !charge.waived).length;
  }

  /**
   * Get number of pending charges (outstanding > 0)
   */
  getPendingChargesCount(): number {
    if (!this.locDetails?.charges) return 0;
    return this.locDetails.charges.filter((charge: any) => charge.amountOutstanding > 0).length;
  }

  /**
   * Get total amount of all charges
   */
  getTotalChargesAmount(): number {
    if (!this.locDetails?.charges) return 0;
    return this.locDetails.charges.reduce((total: number, charge: any) => total + (charge.amount || 0), 0);
  }

  getTotalTaxesAmount(): number {
    if (!this.locDetails?.charges) return 0;
    return this.locDetails.charges.reduce((total: number, charge: any) => total + (charge.taxAmount || 0), 0);
  }

  /**
   * Get total paid amount across all charges
   */
  getTotalPaidAmount(): number {
    if (!this.locDetails?.charges) return 0;
    let total = this.locDetails.charges.reduce((total: number, charge: any) => total + (charge.amountPaid || 0), 0);
    if (total > 0) {
      total = total + this.getTotalTaxesAmount();
    }

    return total;
  }

  /**
   * Get total waived amount across all charges
   */
  getTotalWaivedAmount(): number {
    if (!this.locDetails?.charges) return 0;
    return this.locDetails.charges.reduce((total: number, charge: any) => total + (charge.amountWaived || 0), 0);
  }

  /**
   * Get total outstanding amount across all charges
   */
  getTotalOutstandingAmount(): number {
    if (!this.locDetails?.charges) return 0;
    let total = this.locDetails.charges.reduce(
      (total: number, charge: any) => total + (charge.amountOutstanding || 0),
      0
    );
    if (total > 0) {
      total = total + this.getTotalTaxesAmount();
    }

    return total;
  }

  /**
   * Get overall completion percentage for all charges
   */
  getOverallCompletionPercentage(): number {
    const totalAmount = this.getTotalChargesAmount();
    if (totalAmount === 0) return 0;

    const completedAmount = this.getTotalPaidAmount() + this.getTotalWaivedAmount();
    return (completedAmount / totalAmount) * 100;
  }

  /**
   * Navigate to charges tab/view
   */
  viewAllCharges(): void {
    this.router.navigate(['./charges'], { relativeTo: this.route });
  }

  /**
   * Get formatted utilization percentage
   */
  getUtilizationPercentage(): string {
    if (!this.locDetails || typeof this.locDetails.utilization !== 'number') {
      return '0.0';
    }
    return this.locDetails.utilization.toFixed(1);
  }

  /**
   * Get numeric utilization percentage for calculations
   */
  getUtilizationValue(): number {
    if (!this.locDetails || typeof this.locDetails.utilization !== 'number') {
      return 0;
    }
    return Math.max(0, Math.min(100, this.locDetails.utilization));
  }

  /**
   * Check if LOC can be edited (only when status is submitted or approved)
   */
  canEditLoc(): boolean {
    return this.locDetails?.status?.code === 'status.submitted' || this.locDetails?.status?.code === 'status.approved';
  }
}
