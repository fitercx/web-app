/** Angular Imports */
import { Injectable } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';

/** rxjs Imports */
import { Observable } from 'rxjs';
import { UpdateBlockedAmountRequest } from './models/credit-line.model';
/**
 * Clients service.
 */
@Injectable({
  providedIn: 'root'
})
export class ClientsService {
  /**
   * @param {HttpClient} http Http Client to send requests.
   */
  constructor(private http: HttpClient) {}

  getFilteredClients(
    orderBy: string,
    sortOrder: string,
    orphansOnly: boolean,
    displayName: string,
    officeId?: any
  ): Observable<any> {
    let httpParams = new HttpParams()
      .set('displayName', displayName)
      .set('orphansOnly', orphansOnly.toString())
      .set('sortOrder', sortOrder)
      .set('orderBy', orderBy);
    if (officeId) {
      httpParams = httpParams.set('officeId', officeId);
    }
    return this.http.get('/clients', { params: httpParams });
  }

  getClients(orderBy: string, sortOrder: string, offset: number, limit: number): Observable<any> {
    const httpParams = new HttpParams()
      .set('offset', offset.toString())
      .set('limit', limit.toString())
      .set('sortOrder', sortOrder)
      .set('orderBy', orderBy);
    return this.http.get('/clients', { params: httpParams });
  }

  getClientTemplate(): Observable<any> {
    return this.http.get('/clients/template');
  }

  getClientWithOfficeTemplate(officeId: number): Observable<any> {
    return this.http.get(`/clients/template?officeId=${officeId}&staffInSelectedOfficeOnly=true`);
  }

  getClientData(clientId: string) {
    return this.http.get(`/clients/${clientId}`);
  }

  createClient(client: any) {
    return this.http.post(`/clients`, client);
  }

  updateClient(clientId: string, client: any) {
    return this.http.put(`/clients/${clientId}`, client);
  }

  deleteClient(clientId: string) {
    return this.http.delete(`/clients/${clientId}`);
  }

  getClientDataAndTemplate(clientId: string) {
    const httpParams = new HttpParams().set('template', 'true').set('staffInSelectedOfficeOnly', 'true');
    return this.http.get(`/clients/${clientId}`, { params: httpParams });
  }

  getClientDatatables() {
    const httpParams = new HttpParams().set('apptable', 'm_client');
    return this.http.get(`/datatables`, { params: httpParams });
  }

  getClientDatatable(clientId: string, datatableName: string) {
    const httpParams = new HttpParams().set('genericResultSet', 'true');
    return this.http.get(`/datatables/${datatableName}/${clientId}`, { params: httpParams });
  }

  addClientDatatableEntry(clientId: string, datatableName: string, data: any) {
    const httpParams = new HttpParams().set('genericResultSet', 'true');
    return this.http.post(`/datatables/${datatableName}/${clientId}`, data, { params: httpParams });
  }

  editClientDatatableEntry(clientId: string, datatableName: string, data: any) {
    const httpParams = new HttpParams().set('genericResultSet', 'true');
    return this.http.put(`/datatables/${datatableName}/${clientId}`, data, { params: httpParams });
  }

  deleteDatatableContent(clientId: string, datatableName: string) {
    const httpParams = new HttpParams().set('genericResultSet', 'true');
    return this.http.delete(`/datatables/${datatableName}/${clientId}`, { params: httpParams });
  }

  getClientAccountData(clientId: string) {
    return this.http.get(`/clients/${clientId}/accounts`);
  }

  getClientChargesData(clientId: string) {
    const httpParams = new HttpParams().set('pendingPayment', 'true');
    return this.http.get(`/clients/${clientId}/charges`, { params: httpParams });
  }

  getSelectedChargeData(clientId: string, chargeId: string) {
    const httpParams = new HttpParams().set('associations', 'all');
    return this.http.get(`/clients/${clientId}/charges/${chargeId}`, { params: httpParams });
  }

  /**
   * @param chargeData Charge Data to be waived.
   */
  waiveClientCharge(chargeData: any) {
    const httpParams = new HttpParams().set('command', 'waive');
    return this.http.post(`/clients/${chargeData.clientId}/charges/${chargeData.resourceType}`, chargeData, {
      params: httpParams
    });
  }

  getAllClientCharges(clientId: string) {
    return this.http.get(`/clients/${clientId}/charges`);
  }

  /**
   * @param transactionData Transaction Data to be undone.
   */
  undoTransaction(transactionData: any) {
    return this.http.post(
      `/clients/${transactionData.clientId}/transactions/${transactionData.transactionId}?command=undo`,
      transactionData
    );
  }

  /**
   * @param clientId Client Id of the relevant charge.
   * @param chargeId Charge Id to be deleted.
   */
  deleteCharge(clientId: string, chargeId: string) {
    return this.http.delete(`/clients/${clientId}/charges/${chargeId}?associations=all`);
  }

  /*
   * @param clientId Client Id of payer.
   * @param chargeId Charge Id of the charge to be paid.
   */
  getClientTransactionPay(clientId: string, chargeId: string) {
    return this.http.get(`/clients/${clientId}/charges/${chargeId}`);
  }

  /**
   * @param clientId Client Id of the payment.
   * @param chargeId Charge Id of the payment.
   * @param payment  Client Payment data.
   */
  payClientCharge(clientId: string, chargeId: string, payment: any) {
    const httpParams = new HttpParams().set('command', 'paycharge');
    return this.http.post(`/clients/${clientId}/charges/${chargeId}?command=paycharge`, payment, {
      params: httpParams
    });
  }

  getClientSummary(clientId: string) {
    const httpParams = new HttpParams().set('R_clientId', clientId).set('genericResultSet', 'false');
    return this.http.get(`/runreports/ClientSummary`, { params: httpParams });
  }

  getClientProfileImage(clientId: string) {
    const httpParams = new HttpParams().set('maxHeight', '150');
    return this.http
      .skipErrorHandler()
      .get(`/clients/${clientId}/images`, { params: httpParams, responseType: 'text' });
  }

  uploadClientProfileImage(clientId: string, image: File) {
    const formData = new FormData();
    formData.append('file', image);
    formData.append('filename', 'file');
    return this.http.post(`/clients/${clientId}/images`, formData);
  }

  uploadCapturedClientProfileImage(clientId: string, imageURL: string) {
    return this.http.post(`/clients/${clientId}/images`, imageURL);
  }

  deleteClientProfileImage(clientId: string) {
    return this.http.delete(`/clients/${clientId}/images`);
  }

  uploadClientSignatureImage(clientId: string, signature: File) {
    const formData = new FormData();
    formData.append('file', signature);
    formData.append('name', 'clientSignature');
    formData.append('description', 'Client signature');
    return this.http.post(`/clients/${clientId}/documents`, formData);
  }

  getClientSignatureImage(clientId: string, documentId: string) {
    return this.http.get(`/clients/${clientId}/documents/${documentId}/attachment`, { responseType: 'blob' });
  }

  getClientFamilyMembers(clientId: string) {
    return this.http.get(`/clients/${clientId}/familymembers`);
  }

  getClientFamilyMember(clientId: string, familyMemberId: string) {
    return this.http.get(`/clients/${clientId}/familymembers/${familyMemberId}`);
  }

  addFamilyMember(clientId: string, familyMemberData: any) {
    return this.http.post(`/clients/${clientId}/familymembers`, familyMemberData);
  }

  editFamilyMember(clientId: string, familyMemberId: any, familyMemberData: any) {
    return this.http.put(`/clients/${clientId}/familymembers/${familyMemberId}`, familyMemberData);
  }

  deleteFamilyMember(clientId: string, familyMemberId: string) {
    return this.http.delete(`/clients/${clientId}/familymembers/${familyMemberId}`);
  }

  getClientIdentifiers(clientId: string) {
    return this.http.get(`/clients/${clientId}/identifiers`);
  }

  getClientIdentifierTemplate(clientId: string) {
    return this.http.get(`/clients/${clientId}/identifiers/template`);
  }

  addClientIdentifier(clientId: string, identifierData: any) {
    return this.http.post(`/clients/${clientId}/identifiers`, identifierData);
  }

  deleteClientIdentifier(clientId: string, identifierId: string) {
    return this.http.delete(`/clients/${clientId}/identifiers/${identifierId}`);
  }

  getClientIdentificationDocuments(documentId: string) {
    return this.http.get(`/client_identifiers/${documentId}/documents`);
  }

  downloadClientIdentificationDocument(parentEntityId: string, documentId: string) {
    return this.http.get(`/client_identifiers/${parentEntityId}/documents/${documentId}/attachment`, {
      responseType: 'blob'
    });
  }

  uploadClientIdentifierDocument(identifierId: string, documentData: any) {
    return this.http.post(`/client_identifiers/${identifierId}/documents`, documentData);
  }

  getClientDocuments(clientId: string) {
    return this.http.get(`/clients/${clientId}/documents`);
  }

  downloadClientDocument(parentEntityId: string, documentId: string) {
    return this.http.get(`/clients/${parentEntityId}/documents/${documentId}/attachment`, { responseType: 'blob' });
  }

  uploadClientDocument(clientId: string, documentData: any) {
    return this.http.post(`/clients/${clientId}/documents`, documentData);
  }

  deleteClientDocument(parentEntityId: string, documentId: string) {
    return this.http.delete(`/clients/${parentEntityId}/documents/${documentId}`);
  }

  getClientNotes(clientId: string) {
    return this.http.get(`/clients/${clientId}/notes`);
  }

  /**
   * Gets client notes with document attachments (includes presigned URLs for viewing)
   * @param clientId Client ID
   */
  getClientNotesWithDocuments(clientId: string) {
    return this.http.get(`/clients/${clientId}/notes-with-documents`);
  }

  createClientNote(clientId: string, noteData: any) {
    return this.http.post(`/clients/${clientId}/notes`, noteData);
  }

  /**
   * Creates a client note with document attachments
   * @param clientId Client ID
   * @param noteData Note data with documents
   */
  createClientNoteWithDocuments(clientId: string, noteData: any) {
    return this.http.post(`/clients/${clientId}/notes-with-documents`, noteData);
  }

  editClientNote(clientId: string, noteId: string, noteData: any) {
    return this.http.put(`/clients/${clientId}/notes/${noteId}`, noteData);
  }

  deleteClientNote(clientId: string, noteId: string) {
    return this.http.delete(`/clients/${clientId}/notes/${noteId}`);
  }

  getAddressFieldConfiguration() {
    return this.http.get(`/fieldconfiguration/ADDRESS`);
  }

  getClientAddressData(clientId: string) {
    return this.http.get(`/client/${clientId}/addresses`);
  }

  getClientAddressTemplate() {
    return this.http.get(`/client/addresses/template`);
  }

  createClientAddress(clientId: string, addressTypeId: string, addressData: any) {
    return this.http.post(`/client/${clientId}/addresses?type=${addressTypeId}`, addressData);
  }

  editClientAddress(clientId: string, addressTypeId: string, addressData: any) {
    return this.http.put(`/client/${clientId}/addresses?type=${addressTypeId}`, addressData);
  }

  executeClientCommand(clientId: string, command: string, data: any): Observable<any> {
    const httpParams = new HttpParams().set('command', command);
    return this.http.post(`/clients/${clientId}`, data, { params: httpParams });
  }

  getClientCommandTemplate(command: string): Observable<any> {
    const httpParams = new HttpParams().set('commandParam', command);
    return this.http.get(`/clients/template`, { params: httpParams });
  }

  getClientTransferProposalDate(clientId: any): Observable<any> {
    return this.http.get(`/clients/${clientId}/transferproposaldate`);
  }

  getClientChargeTemplate(clientId: any): Observable<any> {
    return this.http.get(`/clients/${clientId}/charges/template`);
  }

  /**
   * Returns LOC template for a client
   * @param clientId Client Id
   */
  getClientLocTemplate(clientId: any): Observable<any> {
    return this.http.get(`/clients/${clientId}/creditlines/template`);
  }

  /**
   * Get all credit lines for a client
   * @param clientId Client Id
   */
  getClientCreditLines(clientId: string): Observable<any> {
    // Updated to use versioned endpoint returning objects with shape { lineOfCredit, loans }
    return this.http.get(`/v1/clients/${clientId}/creditlines`);
  }

  /**
   * Retrieve a single credit line (LOC) for a client
   * @param clientId Client Id
   * @param locId LOC Id
   */
  getClientCreditLine(clientId: string, locId: string) {
    return this.http.get(`/v1/clients/${clientId}/creditlines/${locId}`);
  }

  /**
   * Create a credit line for a client (LOC)
   * Posts to v1/clients/{clientId}/creditlines
   */
  createClientCreditLine(clientId: string, creditLineData: any) {
    return this.http.post(`/v1/clients/${clientId}/creditlines`, creditLineData);
  }

  /**
   * Update a credit line for a client (LOC)
   * PUT to v1/clients/{clientId}/creditlines/{locId}
   */
  updateClientCreditLine(clientId: string, locId: string, creditLineData: any) {
    return this.http.put(`/v1/clients/${clientId}/creditlines/${locId}`, creditLineData);
  }

  /**
   * Retrieve transactions for a single credit line (LOC)
   * @param clientId Client Id
   * @param locId LOC Id
   */
  getCreditLineTransactions(clientId: string, locId: string, offset: number = 0, limit: number = 20) {
    const httpParams = new HttpParams().set('offset', offset.toString()).set('limit', limit.toString());
    return this.http.get(`/v1/clients/${clientId}/creditlines/${locId}/transactions`, { params: httpParams });
  }

  /**
   * Perform action on a credit line (LOC)
   * POST to v1/clients/{clientId}/creditlines/{locId}/{action}
   * @param clientId Client Id
   * @param locId LOC Id
   * @param action Action to perform (approve, activate, deactivate, reactivate, suspend, close)
   * @param actionData Optional data for the action
   */
  performLocAction(clientId: string, locId: string, action: string, actionData: any = {}) {
    return this.http.post(`/v1/clients/${clientId}/creditlines/${locId}/${action}`, actionData);
  }

  submitLocExpiryChange(clientId: string, locId: string, payload: any): Observable<any> {
    return this.http.post(`/v1/clients/${clientId}/creditlines/${locId}/changeexpirydate`, payload);
  }

  getPendingLocExpiryChange(clientId: string, locId: string): Observable<any> {
    return this.http.get(`/v1/clients/${clientId}/creditlines/${locId}/changeexpirydate/pending`);
  }

  approveLocExpiryChange(commandId: number): Observable<any> {
    const httpParams = new HttpParams().set('command', 'approve');
    return this.http.post(`/makercheckers/${commandId}`, {}, { params: httpParams });
  }

  rejectLocExpiryChange(clientId: string, locId: string, commandId: number, rejectionComment: string): Observable<any> {
    const httpParams = new HttpParams().set('command', 'reject');
    return this.http.post(
      `/v1/clients/${clientId}/creditlines/${locId}/changeexpirydate/${commandId}`,
      { rejectionComment },
      { params: httpParams }
    );
  }

  withdrawLocExpiryChange(clientId: string, locId: string, commandId: number): Observable<any> {
    return this.http.delete(`/v1/clients/${clientId}/creditlines/${locId}/changeexpirydate/${commandId}`);
  }

  submitLocFacilityStatusChange(clientId: string, locId: string, payload: any): Observable<any> {
    return this.http.post(`/v1/clients/${clientId}/creditlines/${locId}/changefacilitystatus`, payload);
  }

  getPendingLocFacilityStatusChange(clientId: string, locId: string): Observable<any> {
    return this.http.get(`/v1/clients/${clientId}/creditlines/${locId}/changefacilitystatus/pending`);
  }

  rejectLocFacilityStatusChange(
    clientId: string,
    locId: string,
    commandId: number,
    rejectionComment: string
  ): Observable<any> {
    const httpParams = new HttpParams().set('command', 'reject');
    return this.http.post(
      `/v1/clients/${clientId}/creditlines/${locId}/changefacilitystatus/${commandId}`,
      { rejectionComment },
      { params: httpParams }
    );
  }

  withdrawLocFacilityStatusChange(clientId: string, locId: string, commandId: number): Observable<any> {
    return this.http.delete(`/v1/clients/${clientId}/creditlines/${locId}/changefacilitystatus/${commandId}`);
  }

  blockLocAmount(clientId: string, locId: string, payload: UpdateBlockedAmountRequest): Observable<any> {
    return this.http.post(`/v1/clients/${clientId}/creditlines/${locId}/blockamount`, payload);
  }

  unblockLocAmount(clientId: string, locId: string, payload: UpdateBlockedAmountRequest): Observable<any> {
    return this.http.post(`/v1/clients/${clientId}/creditlines/${locId}/unblockamount`, payload);
  }

  /**
   * Adjust credit limit for a line of credit
   * POST /v1/clients/{clientId}/creditlines/{lineOfCreditId}/adjustcreditlimit
   * @param clientId Client Id
   * @param locId LOC Id
   * @param payload Payload with locale, dateFormat, actionDate, and amount
   */
  adjustCreditLimit(clientId: string, locId: string, payload: any): Observable<any> {
    return this.http.post(`/v1/clients/${clientId}/creditlines/${locId}/adjustcreditlimit`, payload);
  }

  /**
   * GET /v1/lineofcredits/{locId}/charges
   * Get all charges for a line of credit
   */
  getLocCharges(clientId: string, locId: string): Observable<any> {
    return this.http.get(`/v1/lineofcredits/${locId}/charges`);
  }

  /**
   * POST /v1/lineofcredits/{locId}/charges
   * Create a new charge for a line of credit
   */
  createLocCharge(clientId: string, locId: string, chargeData: any): Observable<any> {
    return this.http.post(`/v1/lineofcredits/${locId}/charges`, chargeData);
  }

  /**
   * PUT /v1/lineofcredits/{locId}/charges/{chargeId}
   * Update an existing charge for a line of credit
   */
  updateLocCharge(clientId: string, locId: string, chargeId: number, chargeData: any): Observable<any> {
    return this.http.put(`/v1/lineofcredits/${locId}/charges/${chargeId}`, chargeData);
  }

  /**
   * DELETE /v1/lineofcredits/{locId}/charges/{chargeId}
   * Delete a charge from a line of credit (only allowed if LOC is not approved)
   */
  deleteLocCharge(clientId: string, locId: string, chargeId: number): Observable<any> {
    return this.http.delete(`/v1/lineofcredits/${locId}/charges/${chargeId}`);
  }

  /**
   * POST /v1/lineofcredits/{locId}/charges/{chargeId}/waive
   * Waive a charge
   */
  waiveLocCharge(clientId: string, locId: string, chargeId: number, waiveData: any): Observable<any> {
    return this.http.post(`/v1/lineofcredits/${locId}/charges/${chargeId}/waive`, waiveData);
  }

  /**
   * POST /v1/lineofcredits/{locId}/charges/{chargeId}/pay
   * Pay a charge
   */
  payLocCharge(clientId: string, locId: string, chargeId: number, paymentData: any): Observable<any> {
    return this.http.post(`/v1/lineofcredits/${locId}/charges/${chargeId}/pay`, paymentData);
  }

  getLoans(clientId: string, locId: string, offset: number = 0, limit: number = 20): Observable<any> {
    const httpParams = new HttpParams()
      .set('clientId', clientId)
      .set('locId', locId)
      .set('offset', offset.toString())
      .set('limit', limit.toString());
    return this.http.get('/v1/loans', { params: httpParams });
  }

  getChargeAndTemplate(chargeId: any): Observable<any> {
    const httpParams = new HttpParams().set('template', 'true');
    return this.http.get(`/charges/${chargeId}`, { params: httpParams });
  }

  createClientCharge(clientId: any, charge: any) {
    return this.http.post(`/clients/${clientId}/charges`, charge);
  }

  getClientReportTemplates() {
    const httpParams = new HttpParams().set('entityId', '0').set('typeId', '0');
    return this.http.get('/templates', { params: httpParams });
  }

  retrieveClientReportTemplate(templateId: string, clientId: string) {
    const httpParams = new HttpParams().set('clientId', clientId);
    return this.http.post(`/templates/${templateId}`, {}, { params: httpParams, responseType: 'text' });
  }

  /**
   * @returns {Observable<any>} Offices data
   */
  getOffices(): Observable<any> {
    return this.http.get('/offices');
  }

  /**
   * returns the list of survey data of the particular Client
   * @param clientId
   */
  getSurveys(clientId: string) {
    return this.http.get(`/surveys/scorecards/clients/${clientId}`);
  }

  /**
   * returns the list of survey types and questions
   */
  getAllSurveysType() {
    return this.http.get('/surveys');
  }

  /**
   * returns the response from the post request for that survey
   * @param surveyId
   * @param surveyData Survey Data submitted by client
   */
  createNewSurvey(surveyId: Number, surveyData: any) {
    return this.http.post(`/surveys/scorecards/${surveyId}`, surveyData);
  }

  /**
   * @param userData User Data.
   */
  createSelfServiceUser(userData: any) {
    return this.http.post(`/users`, userData);
  }

  /**
   * @param clientId Client ID.
   * @param collateralData Collateral Data
   */
  createClientCollateral(clientId: any, collateralData: any) {
    return this.http.post(`/clients/${clientId}/collaterals`, collateralData);
  }

  /**
   * @param clientId Client ID.
   */
  getCollateralTemplate(clientId: any) {
    return this.http.get(`/clients/${clientId}/collaterals/template`);
  }

  searchByText(text: string, page: number, pageSize: number, sortAttribute: string = '', sortDirection: string = '') {
    let request: any = {
      request: {
        text
      },
      page,
      size: pageSize
    };
    if (sortAttribute !== '' && sortDirection !== '') {
      request = {
        ...request,
        sorts: [
          {
            direction: sortDirection,
            property: sortAttribute
          }
        ]
      };
    }
    return this.http.post(`/v2/clients/search`, request);
  }

  /**
   * Get all vendors for a Line of Credit
   * GET /api/v1/clients/{clientId}/creditlines/{lineOfCreditId}/vendors
   * @param clientId Client ID who owns the Line of Credit
   * @param lineOfCreditId Line of Credit ID to get vendors for
   * @returns Observable of vendors array
   */
  getVendors(clientId: string, lineOfCreditId: string): Observable<any> {
    return this.http.get(`/clients/${clientId}/creditlines/${lineOfCreditId}/vendors`);
  }

  /**
   * Create a new vendor for a Line of Credit
   * POST /api/v1/clients/{clientId}/creditlines/{lineOfCreditId}/vendors
   * @param clientId Client ID who owns the Line of Credit
   * @param lineOfCreditId Line of Credit ID to create vendor for
   * @param vendorData Vendor data (name, creditLimit, losExternalId)
   * @returns Observable of the API response
   */
  createVendor(clientId: string, lineOfCreditId: string, vendorData: any): Observable<any> {
    return this.http.post(`/clients/${clientId}/creditlines/${lineOfCreditId}/vendors`, vendorData);
  }

  /**
   * Update an existing vendor
   * PUT /api/v1/clients/{clientId}/creditlines/{lineOfCreditId}/vendors/{vendorId}
   * @param clientId Client ID who owns the Line of Credit
   * @param lineOfCreditId Line of Credit ID
   * @param vendorId Vendor ID to update
   * @param vendorData Updated vendor data (only name can be updated)
   * @returns Observable of the API response
   */
  updateVendor(clientId: string, lineOfCreditId: string, vendorId: string, vendorData: any): Observable<any> {
    return this.http.put(`/clients/${clientId}/creditlines/${lineOfCreditId}/vendors/${vendorId}`, vendorData);
  }

  /**
   * Delete a vendor
   * DELETE /api/v1/clients/{clientId}/creditlines/{lineOfCreditId}/vendors/{vendorId}
   * @param clientId Client ID who owns the Line of Credit
   * @param lineOfCreditId Line of Credit ID
   * @param vendorId Vendor ID to delete
   * @returns Observable of the API response
   */
  deleteVendor(clientId: string, lineOfCreditId: string, vendorId: string): Observable<any> {
    return this.http.delete(`/clients/${clientId}/creditlines/${lineOfCreditId}/vendors/${vendorId}`);
  }

  /**
   * Get vendor by LOS external ID
   * GET /api/v1/clients/vendors/los-external-id/{losExternalId}
   * @param losExternalId LOS external ID to search for
   * @returns Observable of vendor data
   */
  getVendorByLosExternalId(losExternalId: string): Observable<any> {
    return this.http.get(`/clients/vendors/los-external-id/${losExternalId}`);
  }

  /**
   * Bulk disburse multiple loans under a Line of Credit
   * POST /v1/clients/{clientId}/creditlines/{lineOfCreditId}/bulkdisburse
   * @param clientId Client ID who owns the Line of Credit
   * @param lineOfCreditId Line of Credit ID
   * @param bulkDisburseData Bulk disbursement request data
   * @returns Observable of bulk disbursement response
   */
  bulkDisburseLOCLoans(
    clientId: string,
    lineOfCreditId: string,
    bulkDisburseData: BulkLoanDisbursementRequest
  ): Observable<BulkLoanDisbursementResponse> {
    return this.http.post<BulkLoanDisbursementResponse>(
      `/v1/clients/${clientId}/creditlines/${lineOfCreditId}/bulkdisburse`,
      bulkDisburseData
    );
  }
}

/**
 * Request payload for bulk loan disbursement under a Line of Credit.
 */
export interface BulkLoanDisbursementRequest {
  /** List of individual loan disbursement requests */
  loans: SingleLoanDisbursementRequest[];
  /** Actual disbursement date for all loans (if not specified per loan) */
  actualDisbursementDate?: string;
  /** Date format pattern */
  dateFormat?: string;
  /** Locale for formatting */
  locale?: string;
  /** Payment type ID for the disbursement */
  paymentTypeId?: number;
  /** Whether to auto-withdraw from savings after disbursement */
  autoWithdrawFromSavings?: boolean;
  /** Payment type ID for withdrawal transaction (required if autoWithdrawFromSavings is true) */
  withdrawalPaymentTypeId?: number;
  /** Note to be added to all disbursement transactions */
  note?: string;
}

/**
 * Individual loan disbursement request within a bulk operation.
 */
export interface SingleLoanDisbursementRequest {
  /** Loan ID to disburse */
  loanId: number;
  /** Override actual disbursement date for this specific loan */
  actualDisbursementDate?: string;
  /** Transaction amount (optional, defaults to approved amount) */
  transactionAmount?: number;
  /** Whether to disburse in invoice currency (for LOC loans) */
  disburseInInvoiceCurrency?: boolean;
  /** Override withdrawal amount for this loan */
  withdrawalAmount?: number;
  /** External transaction ID */
  externalId?: string;
  /** Note specific to this loan disbursement */
  note?: string;
}

/**
 * Response payload for bulk loan disbursement operation.
 */
export interface BulkLoanDisbursementResponse {
  /** Line of Credit ID for which disbursement was processed */
  lineOfCreditId: number;
  /** Total number of loans in the request */
  totalRequested: number;
  /** Number of loans successfully disbursed */
  totalSuccessful: number;
  /** Number of loans that failed to disburse */
  totalFailed: number;
  /** Total amount disbursed across all successful loans */
  totalAmountDisbursed: number;
  /** Overall status: COMPLETE, PARTIAL, or FAILED */
  status: 'COMPLETE' | 'PARTIAL' | 'FAILED';
  /** List of individual loan disbursement results */
  loanResults: SingleLoanDisbursementResult[];
}

/**
 * Result for a single loan disbursement within the bulk operation.
 */
export interface SingleLoanDisbursementResult {
  /** Loan ID */
  loanId: number;
  /** Client ID associated with the loan */
  clientId?: number;
  /** Whether disbursement was successful */
  success: boolean;
  /** Amount disbursed (if successful) */
  amountDisbursed?: number;
  /** Net amount disbursed (after fees/charges) */
  netAmountDisbursed?: number;
  /** Transaction ID of the disbursement (if successful) */
  transactionId?: number;
  /** Resource ID returned by the command processing */
  resourceId?: number;
  /** Amount withdrawn from savings (if autoWithdrawFromSavings was true) */
  withdrawalAmount?: number;
  /** Error code if disbursement failed */
  errorCode?: string;
  /** Error message if disbursement failed */
  errorMessage?: string;
  /** Loan account number */
  loanAccountNo?: string;
  /** Invoice number (for LOC drawdowns) */
  invoiceNo?: string;
}
