import { Component, Inject } from '@angular/core';
import { FormBuilder, FormGroup, Validators } from '@angular/forms';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';

export interface FacilityStatusDialogData {
  targetStatus: 'BLOCKED' | 'ACTIVE';
}

export interface FacilityStatusDialogResult {
  targetStatus: 'BLOCKED' | 'ACTIVE';
  reason: string;
}

@Component({
  selector: 'mifosx-facility-status-dialog',
  templateUrl: './facility-status-dialog.component.html',
  styleUrls: ['./facility-status-dialog.component.scss']
})
export class FacilityStatusDialogComponent {
  form: FormGroup;
  submitting = false;

  constructor(
    private formBuilder: FormBuilder,
    private dialogRef: MatDialogRef<FacilityStatusDialogComponent>,
    @Inject(MAT_DIALOG_DATA) public data: FacilityStatusDialogData
  ) {
    this.form = this.formBuilder.group({
      reason: [
        '',
        [
          Validators.required,
          Validators.maxLength(1000)]
      ]
    });
  }

  get isBlock(): boolean {
    return this.data.targetStatus === 'BLOCKED';
  }

  submit(): void {
    if (this.form.invalid || this.submitting) {
      this.form.markAllAsTouched();
      return;
    }
    this.submitting = true;
    const result: FacilityStatusDialogResult = {
      targetStatus: this.data.targetStatus,
      reason: (this.form.value.reason || '').trim()
    };
    this.dialogRef.close(result);
  }

  cancel(): void {
    this.dialogRef.close();
  }
}
