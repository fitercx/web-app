import { Component, EventEmitter, Input, OnChanges, Output } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { AlertService } from 'app/core/alert/alert.service';
import { SharedCollectionService } from 'app/shared/shared-collection/shared-collection.service';
import {
  CollectionAccount,
  CollectionLoan,
  CollectionSummary,
  openLoans
} from 'app/shared/shared-collection/shared-collection.util';
import { ConfirmationDialogComponent } from 'app/shared/confirmation-dialog/confirmation-dialog.component';
import { AllocateCollectionDialogComponent } from '../allocate-collection-dialog/allocate-collection-dialog.component';

/** Shared collection accounts of a LOC: what came in, what is held for each drawdown, and what still needs a split. */
@Component({
  selector: 'mifosx-shared-collection-card',
  templateUrl: './shared-collection-card.component.html',
  styleUrls: ['./shared-collection-card.component.scss']
})
export class SharedCollectionCardComponent implements OnChanges {
  @Input() clientId: string;
  @Input() locId: string;
  @Input() currencyCode = '';
  /** Non-recourse facilities keep one account per drawdown. */
  @Input() supported = false;
  @Output() changed = new EventEmitter<void>();

  summary: CollectionSummary | null = null;
  isBusy = false;

  constructor(
    private collectionService: SharedCollectionService,
    private dialog: MatDialog,
    private alertService: AlertService
  ) {}

  ngOnChanges(): void {
    if (this.supported && this.clientId && this.locId) {
      this.load();
    }
  }

  canAllocate(account: CollectionAccount): boolean {
    return account.unallocated > 0 && openLoans(account).length > 0;
  }

  heldLoans(account: CollectionAccount): CollectionLoan[] {
    return account.loans.filter((loan) => loan.reserved > 0);
  }

  toggleEnabled(): void {
    const enable = !this.summary.sharedCollectionEnabled;
    this.dialog
      .open(ConfirmationDialogComponent, {
        data: {
          heading: enable ? 'Turn on shared accounts' : 'Turn off shared accounts',
          dialogContext: enable
            ? 'New drawdowns will use a shared collection account. Existing drawdowns keep their own accounts.'
            : 'New drawdowns will get their own account again. Drawdowns already on a shared account stay on it.',
          type: 'Mild'
        }
      })
      .afterClosed()
      .subscribe((response: any) => {
        if (response?.confirm) {
          this.run(this.collectionService.setEnabled(this.clientId, this.locId, enable), 'Shared accounts updated.');
        }
      });
  }

  allocate(account: CollectionAccount): void {
    this.dialog
      .open(AllocateCollectionDialogComponent, {
        width: '820px',
        data: { account, currencyCode: this.currencyCode, clientId: this.clientId, locId: this.locId }
      })
      .afterClosed()
      .subscribe((saved: boolean) => {
        if (saved) {
          this.load();
          this.changed.emit();
        }
      });
  }

  release(account: CollectionAccount, loan: CollectionLoan): void {
    this.dialog
      .open(ConfirmationDialogComponent, {
        data: {
          heading: 'Release reserved money',
          dialogContext: `Return ${this.currencyCode} ${loan.reserved} held for loan ${loan.loanAccountNo} to unallocated?`,
          type: 'Mild'
        }
      })
      .afterClosed()
      .subscribe((response: any) => {
        if (response?.confirm) {
          this.run(
            this.collectionService.release(this.clientId, this.locId, {
              savingsAccountId: account.savingsAccountId,
              loanId: loan.loanId,
              amount: loan.reserved,
              requestKey: `release-${loan.loanId}-${Date.now()}`
            }),
            'Money released.'
          );
        }
      });
  }

  private load(): void {
    this.collectionService.getSummary(this.clientId, this.locId).subscribe({
      next: (summary) => (this.summary = summary),
      error: () => (this.summary = null)
    });
  }

  private run(request: any, message: string): void {
    this.isBusy = true;
    request.subscribe({
      next: () => {
        this.isBusy = false;
        this.alertService.alert({ type: 'Shared collection', message });
        this.load();
        this.changed.emit();
      },
      error: () => (this.isBusy = false)
    });
  }
}
