import { Component, Inject } from '@angular/core';
import { UntypedFormBuilder, UntypedFormGroup, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';
import { SharedCollectionService } from 'app/shared/shared-collection/shared-collection.service';
import {
  CollectionAccount,
  CollectionLoan,
  openLoans,
  roundMoney,
  suggestAllocation
} from 'app/shared/shared-collection/shared-collection.util';

export interface AllocateCollectionDialogData {
  clientId: string;
  locId: string;
  currencyCode: string;
  account: CollectionAccount;
}

/** Splits unallocated money across drawdowns. Suggests oldest due first; ops can change it and must confirm. */
@Component({
  selector: 'mifosx-allocate-collection-dialog',
  templateUrl: './allocate-collection-dialog.component.html',
  styleUrls: ['./allocate-collection-dialog.component.scss']
})
export class AllocateCollectionDialogComponent {
  form: UntypedFormGroup;
  loans: CollectionLoan[];
  maxDate: Date;
  isSubmitting = false;
  /** One key per dialog, so a retry after a timeout does not allocate twice. */
  private readonly requestKey = `ui-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

  constructor(
    private formBuilder: UntypedFormBuilder,
    private collectionService: SharedCollectionService,
    private dateUtils: Dates,
    private dialogRef: MatDialogRef<AllocateCollectionDialogComponent>,
    settingsService: SettingsService,
    @Inject(MAT_DIALOG_DATA) public data: AllocateCollectionDialogData
  ) {
    this.maxDate = settingsService.businessDate;
    this.loans = openLoans(data.account);
    const suggestion = suggestAllocation(this.loans, data.account.unallocated);
    this.form = this.formBuilder.group({
      valueDate: [
        this.maxDate,
        Validators.required
      ],
      amounts: this.formBuilder.array(
        this.loans.map((loan) =>
          this.formBuilder.control(suggestion.get(loan.loanId), [
            Validators.min(0),
            Validators.max(this.needed(loan))])
        )
      )
    });
  }

  needed(loan: CollectionLoan): number {
    return roundMoney(loan.totalOutstanding - loan.reserved);
  }

  dueDate(loan: CollectionLoan): Date | null {
    return loan.nextDueDate ? this.dateUtils.parseDate(loan.nextDueDate) : null;
  }

  get allocated(): number {
    return roundMoney(this.form.value.amounts.reduce((total: number, amount: any) => total + Number(amount || 0), 0));
  }

  get remaining(): number {
    return roundMoney(this.data.account.unallocated - this.allocated);
  }

  get canSubmit(): boolean {
    return this.form.valid && !this.isSubmitting && this.allocated > 0 && this.remaining >= 0;
  }

  submit(): void {
    if (!this.canSubmit) {
      return;
    }
    const valueDate = this.dateUtils.formatDate(this.form.value.valueDate, 'yyyy-MM-dd');
    const allocations = this.loans
      .map((loan, index) => ({
        loanId: loan.loanId,
        amount: roundMoney(Number(this.form.value.amounts[index] || 0)),
        valueDate
      }))
      .filter((line) => line.amount > 0);
    this.isSubmitting = true;
    this.collectionService
      .allocate(this.data.clientId, this.data.locId, {
        savingsAccountId: this.data.account.savingsAccountId,
        requestKey: this.requestKey,
        allocations
      })
      .subscribe({
        next: () => this.dialogRef.close(true),
        error: () => (this.isSubmitting = false)
      });
  }
}
