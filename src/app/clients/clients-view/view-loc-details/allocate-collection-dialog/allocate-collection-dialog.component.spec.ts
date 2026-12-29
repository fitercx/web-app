import { UntypedFormBuilder } from '@angular/forms';
import { of, throwError } from 'rxjs';
import { AllocateCollectionDialogComponent } from './allocate-collection-dialog.component';

describe('AllocateCollectionDialogComponent', () => {
  const service = { allocate: jasmine.createSpy('allocate') };
  const dialogRef = { close: jasmine.createSpy('close') };

  const create = () =>
    new AllocateCollectionDialogComponent(
      new UntypedFormBuilder(),
      service as any,
      { formatDate: () => '2026-12-24', parseDate: () => new Date() } as any,
      dialogRef as any,
      { businessDate: new Date(2026, 11, 24) } as any,
      {
        clientId: '1',
        locId: '2',
        currencyCode: 'AED',
        account: {
          savingsAccountId: 9,
          unallocated: 70,
          loans: [
            { loanId: 11, loanStatusId: 300, totalOutstanding: 50, reserved: 0 },
            { loanId: 12, loanStatusId: 300, totalOutstanding: 40, reserved: 0 }
          ]
        } as any
      }
    );

  beforeEach(() => {
    service.allocate.calls.reset();
    dialogRef.close.calls.reset();
  });

  it('starts with the oldest due suggestion and sends it with one request key', () => {
    service.allocate.and.returnValue(of({}));
    const dialog = create();
    dialog.submit();
    const [
      clientId,
      locId,
      payload
    ] = service.allocate.calls.mostRecent().args;
    expect([
      clientId,
      locId
    ]).toEqual([
      '1',
      '2'
    ]);
    expect(payload.savingsAccountId).toBe(9);
    expect(payload.requestKey).toBeTruthy();
    expect(payload.allocations).toEqual([
      { loanId: 11, amount: 50, valueDate: '2026-12-24' },
      { loanId: 12, amount: 20, valueDate: '2026-12-24' }
    ]);
    expect(dialogRef.close).toHaveBeenCalledWith(true);
  });

  it('blocks allocating more than is unallocated', () => {
    const dialog = create();
    dialog.form.get('amounts').setValue([
      50,
      21
    ]);
    expect(dialog.remaining).toBe(-1);
    expect(dialog.canSubmit).toBe(false);
  });

  it('blocks allocating more than a drawdown needs', () => {
    const dialog = create();
    dialog.form.get('amounts').setValue([
      51,
      0
    ]);
    expect(dialog.canSubmit).toBe(false);
  });

  it('reuses the request key when a failed attempt is retried', () => {
    service.allocate.and.returnValue(throwError(() => new Error('timeout')));
    const dialog = create();
    dialog.submit();
    dialog.submit();
    const keys = service.allocate.calls.allArgs().map((args) => args[2].requestKey);
    expect(keys.length).toBe(2);
    expect(keys[0]).toBe(keys[1]);
  });
});
