import { HttpClient } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { CollectionSummary, LoanReserveHistory, SharedSavingsAccount } from './shared-collection.util';

/** Shared LOC collection accounts: one savings account used by several drawdowns. */
@Injectable({ providedIn: 'root' })
export class SharedCollectionService {
  constructor(private http: HttpClient) {}

  getSummary(clientId: string | number, locId: string | number): Observable<CollectionSummary> {
    return this.http.get<CollectionSummary>(`${this.locUrl(clientId, locId)}/collectionaccounts`);
  }

  /** `shared` is false for an ordinary savings account. */
  getBySavingsAccount(savingsAccountId: string | number): Observable<SharedSavingsAccount> {
    return this.http.get<SharedSavingsAccount>(`/v1/clients/collectionaccounts/${savingsAccountId}`);
  }

  getLoanReserve(savingsAccountId: string | number, loanId: string | number): Observable<LoanReserveHistory> {
    return this.http.get<LoanReserveHistory>(`/v1/clients/collectionreserves/${savingsAccountId}/${loanId}`);
  }

  setEnabled(clientId: string | number, locId: string | number, enabled: boolean): Observable<any> {
    return this.http.post(`${this.locUrl(clientId, locId)}/setsharedcollection`, { enabled });
  }

  /** Returns the shared account (`resourceId`) and opens it on first use. */
  open(
    clientId: string | number,
    locId: string | number,
    approvedBuyerId?: number
  ): Observable<{ resourceId: number }> {
    return this.http.post<{ resourceId: number }>(`${this.locUrl(clientId, locId)}/collectionaccounts`, {
      approvedBuyerId,
      locale: 'en'
    });
  }

  allocate(
    clientId: string | number,
    locId: string | number,
    payload: {
      savingsAccountId: number;
      requestKey: string;
      allocations: { loanId: number; amount: number; valueDate: string }[];
    }
  ): Observable<any> {
    return this.http.post(`${this.locUrl(clientId, locId)}/allocatecollection`, { ...payload, locale: 'en' });
  }

  release(
    clientId: string | number,
    locId: string | number,
    payload: { savingsAccountId: number; loanId: number; amount: number; requestKey: string }
  ): Observable<any> {
    return this.http.post(`${this.locUrl(clientId, locId)}/releasecollection`, { ...payload, locale: 'en' });
  }

  private locUrl(clientId: string | number, locId: string | number): string {
    return `/v1/clients/${clientId}/creditlines/${locId}`;
  }
}
