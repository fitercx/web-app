/** Angular Imports */
import { Component, OnInit } from '@angular/core';
import { UntypedFormBuilder, Validators } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';

/** Custom Services */
import { Dates } from 'app/core/utils/dates';
import { SettingsService } from 'app/settings/settings.service';

/**
 * Loan transactions report. Runs the table report instead of the Pentaho
 * "Client Loan Account Schedule" export, which has no reporting engine.
 */
@Component({
  selector: 'mifosx-export-transactions',
  templateUrl: './export-transactions.component.html',
  styleUrls: ['./export-transactions.component.scss']
})
export class ExportTransactionsComponent implements OnInit {
  /** Minimum date allowed. */
  minDate = new Date(2000, 0, 1);
  /** Maximum date allowed. */
  maxDate = new Date();
  /** Transactions Report Form */
  transactionsReportForm: any;
  /** Numeric loan id passed to the table report. */
  loanId: any;

  constructor(
    private formBuilder: UntypedFormBuilder,
    private dateUtils: Dates,
    private route: ActivatedRoute,
    private router: Router,
    private settingsService: SettingsService
  ) {
    this.route.parent.parent.data.subscribe((data: { loanDetailsData: any }) => {
      this.loanId = data.loanDetailsData.id;
    });
  }

  ngOnInit() {
    this.maxDate = this.settingsService.businessDate;
    this.createTransactionsReportForm();
  }

  /**
   * Creates the transactions report form.
   */
  createTransactionsReportForm() {
    this.transactionsReportForm = this.formBuilder.group({
      fromDate: [
        '',
        Validators.required
      ],
      toDate: [
        this.settingsService.businessDate,
        Validators.required
      ]
    });
  }

  /**
   * Opens the loan account transactions table report for the chosen value dates.
   */
  generate() {
    const dateFormat = Dates.DEFAULT_DATEFORMAT;
    this.router.navigate(
      [
        '/reports/run',
        'Loan Account Transactions Report'
      ],
      {
        queryParams: {
          type: 'Table',
          LoanAccount: this.loanId,
          startDateSelect: this.dateUtils.formatDate(this.transactionsReportForm.value.fromDate, dateFormat),
          endDateSelect: this.dateUtils.formatDate(this.transactionsReportForm.value.toDate, dateFormat)
        }
      }
    );
  }
}
