import {
  allocateOldestInstallmentFirst,
  allocateRepaymentPreview,
  applyCrossEmiInstallmentCoverage,
  allocateSettlement,
  repaymentComponentOrder,
  buildDueInstallmentBuckets,
  installmentNumberForPenaltyCharge,
  includeLpiWaiveFootnote,
  includePenaltyDueOnLastDueBucket,
  buildBackdateLimitMessage,
  computeAuthoritativeSettlementCap,
  computePenaltyWaivedByBackdate,
  formatWaivedLpiMessage,
  alreadyWaivedOverdueLpiNote,
  backdatedLpiLeftOutOfAmountDue,
  buildEmptyAmountGuidance,
  formatLpiWaivedAfterDateMessage,
  isTransactionAmountEmpty,
  transferSettlementSubtitle,
  waivedOverdueLpiCharges,
  computeProjectedOverpayment,
  computeSavingsBalanceAsOf,
  computeScheduleCloseCap,
  computeLpiOnlyPeriodOutstanding,
  computeSettlementRequired,
  computeUnearnedInterest,
  isDummyGraceInstallmentDueOnDate,
  lastAllowedLocForeclosureDate,
  applyPreDateLpiFloor,
  reconcileAsOfDateAmounts,
  reconcilePenaltyWithLedger,
  applyEmiAmountCoverage,
  amountAttemptsEarlyFullSettlement,
  isBeforeLastInstallmentDueDate
} from './backdated-settlement.util';

describe('backdated-settlement.util', () => {
  it('takes LPI accrued before the selected date before the due EMI interest', () => {
    const dueEmi = [{ period: 1, penalty: 5.75, fee: 0, tax: 0, interest: 1350, principal: 6901.2 }];
    const on2Sep = allocateSettlement(
      200,
      { penalty: 11.5, fee: 0, tax: 0, interest: 1350, principal: 90000 },
      includePenaltyDueOnLastDueBucket(dueEmi, 11.5)
    );
    expect(on2Sep.penalty).toBe(11.5);
    expect(on2Sep.interest).toBe(188.5);

    const on3Sep = allocateSettlement(
      200,
      { penalty: 17.25, fee: 0, tax: 0, interest: 1350, principal: 90000 },
      includePenaltyDueOnLastDueBucket(dueEmi, 17.25)
    );
    expect(on3Sep.penalty).toBe(17.25);
    expect(on3Sep.interest).toBe(182.75);
  });

  const toComparableDate = (value: any): Date | null => {
    if (!value) {
      return null;
    }
    if (value instanceof Date) {
      return new Date(value.getFullYear(), value.getMonth(), value.getDate());
    }
    if (Array.isArray(value)) {
      return new Date(value[0], value[1] - 1, value[2]);
    }
    return null;
  };

  it('collects schedule LPI and unmapped LPI before interest and principal', () => {
    const allocation = allocateSettlement(
      15000,
      { penalty: 821.9, fee: 0, tax: 0, interest: 3287.67, principal: 100000 },
      [{ penalty: 82.19, fee: 0, tax: 0, interest: 3287.67, principal: 100000, period: 1 }]
    );

    expect(allocation.penalty).toBe(821.9);
    expect(allocation.interest).toBe(3287.67);
    expect(allocation.principal).toBe(10890.43);
    expect(allocation.unallocated).toBe(0);
  });

  it('applies a small partial entirely to LPI when LPI is due first', () => {
    const allocation = allocateSettlement(100, { penalty: 328.76, fee: 0, tax: 0, interest: 200, principal: 85000 }, [
      { penalty: 0, fee: 0, tax: 0, interest: 200, principal: 85000, period: 1 }]);

    expect(allocation.penalty).toBe(100);
    expect(allocation.interest).toBe(0);
    expect(allocation.principal).toBe(0);
  });

  it('LMS-146 / LMS-147: Fero partial of 81,000.820 on 11 Sep keeps both overdue days in the allocation', () => {
    const allocation = allocateSettlement(
      81000.82,
      { penalty: 356.8, fee: 0, tax: 0, interest: 0, principal: 217054.01 },
      [{ penalty: 178.4, fee: 0, tax: 0, interest: 0, principal: 217054.01, period: 1 }]
    );

    expect(allocation.penalty).toBe(356.8);
    expect(allocation.principal).toBe(80644.02);
    expect(includeLpiWaiveFootnote(false)).toBe(false);
    expect(formatLpiWaivedAfterDateMessage('AED', '2140.80', '11-Sep')).toBe(
      'AED 2140.80 of late-payment interest accrued after 11-Sep will be waived and is not charged.'
    );
  });

  it('LMS-150: partial 10,000 on 5 Aug still shows the 328.76 LPI row', () => {
    const allocation = allocateSettlement(
      10000,
      { penalty: 328.76, fee: 0, tax: 0, interest: 0, principal: 85082.19 },
      [{ penalty: 82.19, fee: 0, tax: 0, interest: 0, principal: 85082.19, period: 1 }]
    );

    expect(allocation.penalty).toBe(328.76);
    expect(allocation.principal).toBe(9671.24);
    expect(includeLpiWaiveFootnote(false)).toBe(false);
  });

  it('loan 000014627: a 10,000 partial uses EMI 1 LPI and interest, not every overdue installment', () => {
    const on18Oct = new Date(2026, 9, 18);
    const periods = [
      {
        period: 1,
        dueDate: [
          2026,
          8,
          20
        ],
        principalDue: 15598.79,
        principalOutstanding: 15598.79,
        interestDue: 2643.33,
        interestOutstanding: 2643.33,
        penaltyChargesOutstanding: 12.82
      },
      {
        period: 2,
        dueDate: [
          2026,
          9,
          21
        ],
        principalDue: 16011.11,
        principalOutstanding: 16011.11,
        interestDue: 2231.01,
        interestOutstanding: 2231.01,
        penaltyChargesOutstanding: 423.4
      },
      {
        period: 3,
        dueDate: [
          2026,
          10,
          20
        ],
        principalDue: 16434.34,
        principalOutstanding: 16434.34,
        interestDue: 1807.78,
        interestOutstanding: 1807.78,
        penaltyChargesOutstanding: 675.48
      }
    ];
    const charges = [
      {
        penalty: true,
        amountOutstanding: 756.38,
        amountPercentageAppliedTo: 15598.79,
        dueDate: [
          2026,
          10,
          17
        ]
      },
      {
        penalty: true,
        amountOutstanding: 355.32,
        amountPercentageAppliedTo: 16011.11,
        dueDate: [
          2026,
          10,
          17
        ]
      }
    ];
    const buckets = buildDueInstallmentBuckets({ periods, charges, transactionDate: on18Oct });
    const allocation = allocateOldestInstallmentFirst(
      10000,
      { penalty: 1111.7, fee: 0, tax: 0, interest: 4874.34, principal: 100000 },
      buckets
    );

    expect(allocation.penalty).toBe(756.38);
    expect(allocation.interest).toBe(2643.33);
    expect(allocation.principal).toBe(6600.29);
    expect(allocation.penalty).not.toBe(1111.7);
    expect(allocation.interest).not.toBe(4874.34);
  });

  it('loan 000014629: LPI on the reduced principal of EMI 1 is taken before more principal', () => {
    const on6Oct = new Date(2026, 9, 6);
    const periods = [
      {
        period: 1,
        dueDate: [
          2026,
          8,
          20
        ],
        principalDue: 15598.79,
        principalOutstanding: 8780.56,
        interestDue: 2643.33,
        interestOutstanding: 0
      },
      {
        period: 2,
        dueDate: [
          2026,
          9,
          21
        ],
        principalDue: 16011.11,
        principalOutstanding: 16011.11,
        interestDue: 2231.01,
        interestOutstanding: 2231.01
      }
    ];
    const charges = [
      {
        penalty: true,
        amountOutstanding: 36.1,
        amountPercentageAppliedTo: 8780.56,
        dueDate: [
          2026,
          10,
          5
        ]
      },
      {
        penalty: true,
        amountOutstanding: 355.32,
        amountPercentageAppliedTo: 16011.11,
        dueDate: [
          2026,
          10,
          5
        ]
      }
    ];
    const buckets = buildDueInstallmentBuckets({ periods, charges, transactionDate: on6Oct });
    const allocation = allocateOldestInstallmentFirst(
      1000,
      { penalty: 391.42, fee: 0, tax: 0, interest: 2231.01, principal: 93181.77 },
      buckets
    );

    expect(buckets[0].penalty).toBe(36.1);
    expect(allocation.penalty).toBe(36.1);
    expect(allocation.interest).toBe(0);
    expect(allocation.principal).toBe(963.9);
    expect(installmentNumberForPenaltyCharge(charges[0], periods)).toBe(1);
    expect(installmentNumberForPenaltyCharge(charges[1], periods)).toBe(2);
    expect(
      installmentNumberForPenaltyCharge({ penalty: false, amountPercentageAppliedTo: 8780.56 }, periods)
    ).toBeNull();
  });

  it('loan 000014629: a finished installment still owns LPI calculated on its reduced principal', () => {
    const periods = [
      {
        period: 1,
        dueDate: [
          2026,
          8,
          20
        ],
        principalDue: 15598.79,
        principalOutstanding: 0,
        principalPaid: 15598.79,
        interestDue: 2643.33
      },
      {
        period: 2,
        dueDate: [
          2026,
          9,
          21
        ],
        principalDue: 16011.11,
        principalOutstanding: 16011.11,
        interestDue: 2231.01
      }
    ];
    expect(installmentNumberForPenaltyCharge({ penalty: true, amountPercentageAppliedTo: 15598.79 }, periods)).toBe(1);
    expect(installmentNumberForPenaltyCharge({ penalty: true, amountPercentageAppliedTo: 8780.56 }, periods)).toBe(1);
    expect(installmentNumberForPenaltyCharge({ penalty: true, amountPercentageAppliedTo: 7816.66 }, periods)).toBe(1);
    expect(installmentNumberForPenaltyCharge({ penalty: true, amountPercentageAppliedTo: 6842.34 }, periods)).toBe(1);
    expect(installmentNumberForPenaltyCharge({ penalty: true, amountPercentageAppliedTo: 16011.11 }, periods)).toBe(2);
  });

  it('several overdue EMIs: a partial clears the oldest EMI before the next EMI LPI', () => {
    const on18Oct = new Date(2026, 9, 18);
    const periods = [
      {
        period: 1,
        dueDate: [
          2026,
          8,
          20
        ],
        principalDue: 15598.79,
        interestDue: 2643.33,
        penaltyChargesDue: 12.82,
        penaltyChargesPaid: 0
      },
      {
        period: 2,
        dueDate: [
          2026,
          9,
          21
        ],
        principalDue: 16011.11,
        interestDue: 2231.01,
        penaltyChargesDue: 765.56,
        penaltyChargesPaid: 0
      },
      {
        period: 3,
        dueDate: [
          2026,
          10,
          20
        ],
        principalDue: 16434.34,
        interestDue: 1807.78,
        penaltyChargesDue: 333.32,
        penaltyChargesPaid: 0
      }
    ];
    const charges = [
      {
        penalty: true,
        amountOutstanding: 756.38,
        amountPercentageAppliedTo: 15598.79,
        dueDate: [
          2026,
          10,
          17
        ]
      },
      {
        penalty: true,
        amountOutstanding: 355.32,
        amountPercentageAppliedTo: 16011.11,
        dueDate: [
          2026,
          10,
          17
        ]
      },
      {
        penalty: true,
        amountOutstanding: 13.16,
        amountPercentageAppliedTo: 16011.11,
        dueDate: [
          2026,
          10,
          18
        ]
      }
    ];
    const buckets = buildDueInstallmentBuckets({ periods, charges, transactionDate: on18Oct });

    expect(buckets.map((bucket) => bucket.period)).toEqual([
      1,
      2
    ]);
    expect(buckets[0].penalty).toBe(756.38);
    expect(buckets[1].penalty).toBe(355.32);

    const partial = allocateOldestInstallmentFirst(
      10000,
      { penalty: 1111.7, fee: 0, tax: 0, interest: 4874.34, principal: 100000 },
      buckets
    );
    expect(partial.penalty).toBe(756.38);
    expect(partial.interest).toBe(2643.33);
    expect(partial.principal).toBe(6600.29);
    expect(partial.unallocated).toBe(0);

    const clearsBoth = allocateOldestInstallmentFirst(
      37595.94,
      { penalty: 1111.7, fee: 0, tax: 0, interest: 4874.34, principal: 100000 },
      buckets
    );
    expect(clearsBoth.penalty).toBe(1111.7);
    expect(clearsBoth.interest).toBe(4874.34);
    expect(clearsBoth.principal).toBe(31609.9);
  });

  it('principal-interest-penalties-fees pays the oldest installment principal before interest and LPI', () => {
    const order = repaymentComponentOrder('principal-interest-penalties-fees-order-strategy');
    const components = { penalty: 230.76, fee: 0, tax: 0, interest: 269.24, principal: 109683.49 };
    const buckets = [
      { period: 1, penalty: 230.76, fee: 0, tax: 0, interest: 269.24, principal: 18000 }];

    const partial = allocateOldestInstallmentFirst(500, components, buckets, order);
    expect(partial.principal).toBe(500);
    expect(partial.interest).toBe(0);
    expect(partial.penalty).toBe(0);

    const clearsInstallment = allocateOldestInstallmentFirst(18500, components, buckets, order);
    expect(clearsInstallment.principal).toBe(18000);
    expect(clearsInstallment.interest).toBe(269.24);
    expect(clearsInstallment.penalty).toBe(230.76);
    expect(clearsInstallment.unallocated).toBe(0);
  });

  it('cross-emi strategy pays every EMI principal before any interest', () => {
    const buckets = [
      { period: 1, penalty: 0, fee: 100, tax: 0, interest: 1000, principal: 10000 },
      { period: 2, penalty: 20, fee: 50, tax: 0, interest: 800, principal: 10000 }
    ];
    const components = { penalty: 20, fee: 150, tax: 0, interest: 1800, principal: 20000 };

    const partial = allocateRepaymentPreview('cross-emi-principal-interest-fees-strategy', 15000, components, buckets);
    expect(partial.principal).toBe(15000);
    expect(partial.interest).toBe(0);
    expect(partial.fee).toBe(0);
    expect(partial.penalty).toBe(0);

    const intoInterest = allocateRepaymentPreview(
      'cross-emi-principal-interest-fees-strategy',
      21000,
      components,
      buckets
    );
    expect(intoInterest.principal).toBe(20000);
    expect(intoInterest.interest).toBe(1000);
    expect(intoInterest.fee).toBe(0);
  });

  it('cross-emi preview pays overdue principal before overdue interest and leaves the rest unallocated', () => {
    const overdueOnly = [
      { period: 1, penalty: 1134.57, fee: 0, tax: 0, interest: 3965, principal: 0 },
      { period: 2, penalty: 552.72, fee: 0, tax: 0, interest: 3346.51, principal: 22414.85 }
    ];
    const components = { penalty: 1687.29, fee: 0, tax: 0, interest: 7311.51, principal: 125000 };

    const allocation = allocateRepaymentPreview(
      'cross-emi-principal-interest-fees-strategy',
      25000,
      components,
      overdueOnly
    );

    expect(allocation.principal).toBe(22414.85);
    expect(allocation.interest).toBe(2585.15);
    expect(allocation.penalty).toBe(0);
    expect(allocation.unallocated).toBe(0);

    const aboveOverdue = allocateRepaymentPreview(
      'cross-emi-principal-interest-fees-strategy',
      125000,
      components,
      overdueOnly
    );
    expect(aboveOverdue.principal).toBe(22414.85);
    expect(aboveOverdue.interest).toBe(7311.51);
    expect(aboveOverdue.penalty).toBe(1687.29);
    expect(aboveOverdue.unallocated).toBe(93586.35);
  });

  it('cross-emi installment coverage pays overdue interest before overdue LPI', () => {
    const covered = applyCrossEmiInstallmentCoverage(
      [
        { period: 2, principal: 0, interest: 669.3, fee: 0, tax: 0, penalty: 404.16 },
        { period: 3, principal: 0, interest: 1807.78, fee: 0, tax: 0, penalty: 0 }
      ],
      2881.24
    );

    expect(covered[0].coverage).toBe('covered');
    expect(covered[0].applied).toBe(1073.46);
    expect(covered[1].coverage).toBe('covered');
    expect(covered[1].applied).toBe(1807.78);
  });

  it('after principal is paid, interest-first still clears EMI1 interest before later principal', () => {
    const order = repaymentComponentOrder('interest-principal-penalties-fees-order-strategy');
    const allocation = allocateOldestInstallmentFirst(
      1150,
      { penalty: 90, fee: 190, tax: 0, interest: 2500, principal: 10000 },
      [
        { period: 1, penalty: 50, fee: 100, tax: 0, interest: 1000, principal: 0 },
        { period: 2, penalty: 40, fee: 50, tax: 0, interest: 800, principal: 0 },
        { period: 3, penalty: 0, fee: 40, tax: 0, interest: 700, principal: 10000 }
      ],
      order
    );
    expect(allocation.interest).toBe(1000);
    expect(allocation.penalty).toBe(50);
    expect(allocation.fee).toBe(100);
    expect(allocation.principal).toBe(0);
  });

  it('interest-principal-penalties-fees pays interest before principal', () => {
    const order = repaymentComponentOrder('Interest, Principal, Penalties, Fees Order');
    const allocation = allocateOldestInstallmentFirst(
      500,
      { penalty: 230.76, fee: 0, tax: 0, interest: 269.24, principal: 18000 },
      [{ period: 1, penalty: 230.76, fee: 0, tax: 0, interest: 269.24, principal: 18000 }],
      order
    );
    expect(allocation.interest).toBe(269.24);
    expect(allocation.principal).toBe(230.76);
    expect(allocation.penalty).toBe(0);
  });

  it('advanced payment allocation follows the loan DEFAULT rule order', () => {
    const order = repaymentComponentOrder('advanced-payment-allocation-strategy', [
      {
        transactionType: 'DEFAULT',
        paymentAllocationOrder: [
          { paymentAllocationRule: 'DUE_PRINCIPAL', order: 1 },
          { paymentAllocationRule: 'DUE_INTEREST', order: 2 },
          { paymentAllocationRule: 'DUE_PENALTY', order: 3 },
          { paymentAllocationRule: 'DUE_FEE', order: 4 }
        ]
      }
    ]);
    expect(order).toEqual([
      'principal',
      'interest',
      'penalty',
      'fee',
      'tax'
    ]);
  });

  it('LMS-150: Make Repayment prefill on 10 Aug includes all 10 pre-date LPI days, not the one day on the EMI', () => {
    const reconciled = applyPreDateLpiFloor(
      reconcileAsOfDateAmounts({
        isBackdated: true,
        penaltyTemplate: {
          principalOutstanding: 100000,
          remainingPrincipalOutstanding: 100000,
          interestOutstanding: 3287.67,
          penaltyAmountDue: 821.9
        },
        repaymentTemplate: {
          amount: 103369.86,
          principalPortion: 100000,
          interestPortion: 3287.67,
          penaltyChargesPortion: 82.19,
          feeChargesPortion: 0,
          taxChargesPortion: 0
        }
      }),
      821.9,
      false
    );

    expect(reconciled.penalty).toBe(821.9);
    expect(reconciled.defaultTransactionAmount).toBe(104109.57);

    const partial = allocateSettlement(15000, {
      penalty: reconciled.penalty,
      fee: reconciled.fee,
      tax: reconciled.tax,
      interest: reconciled.interest,
      principal: reconciled.remainingPrincipal
    });
    expect(partial.penalty).toBe(821.9);
    expect(partial.interest).toBe(3287.67);
    expect(partial.principal).toBe(10890.43);
    const closesLoan = (amount: number) => amount + 0.01 >= reconciled.defaultTransactionAmount;
    expect(includeLpiWaiveFootnote(closesLoan(15000))).toBe(false);
    expect(includeLpiWaiveFootnote(closesLoan(reconciled.defaultTransactionAmount))).toBe(true);
  });

  it('LMS-146: Make Repayment prefill on 11 Sep includes 9 Sep and 10 Sep', () => {
    const reconciled = applyPreDateLpiFloor(
      reconcileAsOfDateAmounts({
        isBackdated: true,
        penaltyTemplate: {
          principalOutstanding: 217054.01,
          remainingPrincipalOutstanding: 217054.01,
          interestOutstanding: 0,
          penaltyAmountDue: 356.8
        },
        repaymentTemplate: {
          amount: 217232.41,
          principalPortion: 217054.01,
          interestPortion: 0,
          penaltyChargesPortion: 178.4,
          feeChargesPortion: 0,
          taxChargesPortion: 0
        }
      }),
      356.8,
      false
    );

    expect(reconciled.penalty).toBe(356.8);
    expect(reconciled.defaultTransactionAmount).toBe(217410.81);
    const partial = allocateSettlement(81000.82, {
      penalty: reconciled.penalty,
      fee: 0,
      tax: 0,
      interest: reconciled.interest,
      principal: reconciled.remainingPrincipal
    });
    expect(partial.penalty).toBe(356.8);
    expect(partial.principal).toBe(80644.02);
    expect(includeLpiWaiveFootnote(false)).toBe(false);
  });

  it('LMS-132: a due-date partial prefill does not add same-day LPI and does not claim a waive', () => {
    const reconciled = applyPreDateLpiFloor(
      reconcileAsOfDateAmounts({
        isBackdated: true,
        penaltyTemplate: {
          principalOutstanding: 546036.05,
          remainingPrincipalOutstanding: 546036.05,
          interestOutstanding: 170602.8,
          penaltyAmountDue: 0
        },
        repaymentTemplate: {
          amount: 717087.64,
          principalPortion: 546036.05,
          interestPortion: 170602.8,
          penaltyChargesPortion: 448.79,
          feeChargesPortion: 0,
          taxChargesPortion: 0
        }
      }),
      0,
      true
    );

    expect(reconciled.penalty).toBe(0);
    expect(reconciled.defaultTransactionAmount).toBe(716638.85);
    expect(includeLpiWaiveFootnote(293987.85 + 0.01 >= reconciled.defaultTransactionAmount)).toBe(false);
  });

  it('shows the LPI waive note only when the amount on screen closes the loan', () => {
    expect(includeLpiWaiveFootnote(false)).toBe(false);
    expect(includeLpiWaiveFootnote(true)).toBe(true);
  });

  it('takes LPI on a later overdue EMI before the earlier EMI principal', () => {
    const allocation = allocateSettlement(400, { penalty: 500, fee: 0, tax: 0, interest: 0, principal: 1000 }, [
      { penalty: 200, fee: 0, tax: 0, interest: 0, principal: 500, period: 1 },
      { penalty: 200, fee: 0, tax: 0, interest: 0, principal: 500, period: 2 }
    ]);

    expect(allocation.penalty).toBe(400);
    expect(allocation.principal).toBe(0);
  });

  it('allocates as-of-date LPI before principal when the installment bucket omits it', () => {
    const allocation = allocateSettlement(
      10000,
      { penalty: 328.76, fee: 0, tax: 0, interest: 0, principal: 85082.19 },
      [{ penalty: 0, fee: 0, tax: 0, interest: 0, principal: 85082.19, period: 1 }]
    );

    expect(allocation.penalty).toBe(328.76);
    expect(allocation.principal).toBe(9671.24);
    expect(allocation.unallocated).toBe(0);
  });

  it('does not allocate waived LPI when penalty as of the selected date is 0', () => {
    const allocation = allocateSettlement(
      81984.11,
      { penalty: 0, fee: 0, tax: 0, interest: 3484.11, principal: 78500 },
      [{ penalty: 196.26, fee: 0, tax: 0, interest: 3484.11, principal: 78500, period: 1 }]
    );

    expect(allocation.penalty).toBe(0);
    expect(allocation.interest).toBe(3484.11);
    expect(allocation.principal).toBe(78500);
    expect(allocation.unallocated).toBe(0);
  });

  it('treats paying principal+interest on the due date as a full settlement after LPI waiver', () => {
    expect(
      computeSettlementRequired({
        principal: 78500,
        interest: 3484.11,
        fee: 0,
        tax: 0,
        penalty: 0
      })
    ).toBe(81984.11);
    expect(computePenaltyWaivedByBackdate(197.89, 0)).toBe(197.89);
  });

  it('formats waived LPI copy with dynamic amount and from-date', () => {
    expect(formatWaivedLpiMessage('AED', '213.970', '25-Aug')).toBe(
      'Waived LPI amount of AED 213.970 from 25-Aug till today'
    );
  });

  it('formats Make Repayment waived LPI copy with the selected date', () => {
    expect(formatLpiWaivedAfterDateMessage('AED', '22.82', '18-Aug')).toBe(
      'AED 22.82 of late-payment interest accrued after 18-Aug will be waived and is not charged.'
    );
  });

  it('close amount is remaining principal plus as-of-date interest, not today summary minus waived LPI', () => {
    // Today's summary 82182 minus waived 259.88 would be 81922.12 — below the due total.
    expect(
      computeSettlementRequired({
        principal: 78500,
        interest: 3484.11,
        fee: 0,
        tax: 0,
        penalty: 0
      })
    ).toBe(81984.11);
  });

  it('full settlement required is remaining principal plus interest as of date, not schedule outstanding', () => {
    expect(
      computeSettlementRequired({
        principal: 150000,
        interest: 3965,
        fee: 0,
        tax: 0,
        penalty: 0
      })
    ).toBe(153965);
  });

  it('allocates remaining principal of later EMIs instead of treating it as a refund', () => {
    const allocation = allocateSettlement(165000, {
      penalty: 0,
      fee: 0,
      tax: 0,
      interest: 3965,
      principal: 150000
    });

    expect(allocation.principal).toBe(150000);
    expect(allocation.interest).toBe(3965);
    expect(allocation.penalty).toBe(0);
    expect(allocation.unallocated).toBe(11035);
  });

  it('full settlement includes unpaid LPI that repayment will collect', () => {
    expect(
      computeSettlementRequired({
        principal: 110000,
        interest: 3390.41,
        fee: 0,
        tax: 0,
        penalty: 2021.33
      })
    ).toBe(115411.74);
  });

  it('includes projected future LPI exactly once in the suggested repayment amount', () => {
    const reconciled = reconcileAsOfDateAmounts({
      isBackdated: false,
      penaltyTemplate: {
        principalOutstanding: 1000,
        remainingPrincipalOutstanding: 1000,
        interestOutstanding: 50,
        penaltyAmountDue: 20
      },
      repaymentTemplate: {
        feeChargesPortion: 0,
        taxChargesPortion: 0
      },
      additionalPenalty: 12.18
    });

    expect(reconciled.penalty).toBe(32.18);
    expect(reconciled.defaultTransactionAmount).toBe(1082.18);
  });

  it('allocates 0 LPI when settling on the installment due date', () => {
    const closeAmount = computeSettlementRequired({
      penalty: 0,
      fee: 0,
      tax: 0,
      interest: 3965,
      principal: 150000
    });
    const allocation = allocateSettlement(closeAmount, {
      penalty: 0,
      fee: 0,
      tax: 0,
      interest: 3965,
      principal: 150000
    });

    expect(allocation.penalty).toBe(0);
    expect(allocation.principal).toBe(150000);
    expect(allocation.interest).toBe(3965);
    expect(allocation.unallocated).toBe(0);
  });

  it('computes unearned interest as ledger interest minus as-of-date interest', () => {
    expect(computeUnearnedInterest(2663.01, 2367.12)).toBe(295.89);
  });

  it('returns the savings running balance as of the selected backdate', () => {
    const balance = computeSavingsBalanceAsOf(
      [
        { id: 1, date: [
            2026,
            8,
            9
          ], runningBalance: 82000, reversed: false },
        { id: 2, date: [
            2026,
            8,
            12
          ], runningBalance: 5000, reversed: false }
      ],
      new Date(2026, 7, 9),
      toComparableDate,
      5000
    );

    expect(balance).toBe(82000);
  });

  it('adds ledger penalty gap back when dummy grace row caused template to underquote LPI', () => {
    const periods = [{ period: 2, dueDate: [
          2026,
          8,
          18
        ], principalDue: 0, interestDue: 0, isAdditional: true }];
    expect(
      isDummyGraceInstallmentDueOnDate(periods, new Date(2026, 7, 18), (value) => {
        if (Array.isArray(value)) {
          return new Date(value[0], value[1] - 1, value[2]);
        }
        return null;
      })
    ).toBe(true);
    expect(
      reconcilePenaltyWithLedger({
        penaltyFromTemplate: 1271.55,
        penaltyInSummary: 1356.32,
        fullLoanOutstanding: 104489.88,
        dueWithoutPenaltyReconcile: 103133.56,
        isBusinessDate: true,
        onInstallmentDueDate: true,
        hasRealEmiDueOnDate: false
      })
    ).toBe(1356.32);
  });

  it('does not add penalty gap on a genuine on-time EMI due date', () => {
    expect(
      reconcilePenaltyWithLedger({
        penaltyFromTemplate: 0,
        penaltyInSummary: 73.97,
        fullLoanOutstanding: 81984.11,
        dueWithoutPenaltyReconcile: 81984.11,
        isBusinessDate: true,
        onInstallmentDueDate: true,
        hasRealEmiDueOnDate: true
      })
    ).toBe(0);
  });

  it('prefers repayment template penalty on business date instead of inflated ledger penalty', () => {
    const reconciled = reconcileAsOfDateAmounts({
      isBackdated: false,
      isBusinessDate: true,
      penaltyTemplate: {
        principalOutstanding: 100000,
        remainingPrincipalOutstanding: 100000,
        interestOutstanding: 2580.82,
        penaltyAmountDue: 739.71
      },
      repaymentTemplate: {
        amount: 103238.34,
        principalPortion: 100000,
        interestPortion: 2580.82,
        penaltyChargesPortion: 657.52,
        feeChargesPortion: 0,
        taxChargesPortion: 0
      },
      loanSummary: { penaltyChargesOutstanding: 739.71, totalOutstanding: 103320.53 }
    });

    expect(reconciled.penalty).toBe(657.52);
    expect(reconciled.defaultTransactionAmount).toBe(103238.34);
    expect(reconciled.principal).toBe(100000);
    expect(reconciled.interest).toBe(2580.82);
  });

  it('uses as-of-date interest from penalties template, not full remaining repayment interest', () => {
    const reconciled = reconcileAsOfDateAmounts({
      isBackdated: false,
      isBusinessDate: true,
      penaltyTemplate: {
        principalOutstanding: 73000,
        remainingPrincipalOutstanding: 73000,
        interestOutstanding: 1941.1,
        penaltyAmountDue: 0
      },
      repaymentTemplate: {
        amount: 76312,
        principalPortion: 73000,
        interestPortion: 3312,
        penaltyChargesPortion: 0,
        feeChargesPortion: 0,
        taxChargesPortion: 0
      }
    });

    expect(reconciled.interest).toBe(1941.1);
    expect(reconciled.principal).toBe(73000);
    expect(reconciled.defaultTransactionAmount).toBe(74941.1);
  });

  it('does not inflate LPI via ledger reconcile when penalties template matches repayment template on business date', () => {
    expect(
      reconcilePenaltyWithLedger({
        penaltyFromTemplate: 657.52,
        penaltyInSummary: 739.71,
        fullLoanOutstanding: 103320.53,
        dueWithoutPenaltyReconcile: 102580.82,
        isBusinessDate: true,
        onInstallmentDueDate: false,
        hasRealEmiDueOnDate: false
      })
    ).toBe(739.71);
  });

  it('prefers repayment template when backdating before a later partial repayment', () => {
    const reconciled = reconcileAsOfDateAmounts({
      isBackdated: true,
      penaltyTemplate: {
        principalOutstanding: 95000,
        remainingPrincipalOutstanding: 95000,
        interestOutstanding: 4216.44,
        penaltyAmountDue: 0
      },
      repaymentTemplate: {
        amount: 20879.01,
        principalPortion: 20879.01,
        interestPortion: 0,
        penaltyChargesPortion: 0,
        feeChargesPortion: 0,
        taxChargesPortion: 0
      },
      loanSummary: { totalOutstanding: 20879.01, principalOutstanding: 20879.01 }
    });

    expect(reconciled.defaultTransactionAmount).toBe(20879.01);
    expect(reconciled.principal).toBe(20879.01);
    expect(reconciled.interest).toBe(0);
    expect(reconciled.remainingPrincipal).toBe(20879.01);
  });

  it('schedule close cap is lower than template for bullet PF before maturity (accrual overpay risk)', () => {
    const periods = [
      {
        period: 1,
        complete: false,
        dueDate: [
          2026,
          7,
          31
        ],
        totalDueForPeriod: 103846.58,
        totalPaidForPeriod: 0,
        principalOriginalDue: 100000,
        interestOriginalDue: 3846.58
      }
    ];
    expect(computeScheduleCloseCap(periods)).toBe(103846.58);

    const cap = computeAuthoritativeSettlementCap({
      outstandingAfterWaiver: 104438.36,
      fullLoanOutstanding: 104438.36,
      scheduleCloseCap: 103846.58,
      datedRepaymentTemplateAmount: 104438.36
    });
    expect(cap).toBe(103846.58);
    expect(computeProjectedOverpayment(104438.36, cap)).toBe(591.78);
  });

  it('paying today includes post-due additional LPI omitted by the repayment template', () => {
    const periods = [
      {
        period: 1,
        complete: false,
        principalOriginalDue: 77000,
        interestOriginalDue: 3417.53,
        totalOutstandingForPeriod: 80480.82
      },
      {
        period: 2,
        complete: false,
        isAdditional: true,
        principalOriginalDue: 0,
        interestOriginalDue: 0,
        totalOutstandingForPeriod: 506.32
      }
    ];
    expect(computeLpiOnlyPeriodOutstanding(periods)).toBe(506.32);
    expect(computeScheduleCloseCap(periods)).toBe(80987.14);

    const reconciled = reconcileAsOfDateAmounts({
      isBackdated: false,
      isBusinessDate: true,
      penaltyTemplate: {
        principalOutstanding: 77000,
        remainingPrincipalOutstanding: 77000,
        interestOutstanding: 3417.53,
        penaltyAmountDue: 63.29
      },
      repaymentTemplate: {
        amount: 80480.82,
        principalPortion: 77000,
        interestPortion: 3417.53,
        penaltyChargesPortion: 63.29,
        feeChargesPortion: 0,
        taxChargesPortion: 0
      },
      lpiOnlyScheduleOutstanding: 506.32
    });
    expect(reconciled.penalty).toBe(569.61);
    expect(reconciled.defaultTransactionAmount).toBe(80987.14);
  });

  it('authoritative cap ignores zero schedule and uses UI figures', () => {
    expect(
      computeAuthoritativeSettlementCap({
        outstandingAfterWaiver: 81984.11,
        fullLoanOutstanding: 82182,
        scheduleCloseCap: 0
      })
    ).toBe(81984.11);
  });

  it('closing the loan marks every remaining EMI as covered', () => {
    const chips = applyEmiAmountCoverage(
      [
        { period: 2, amount: 27363.33 },
        { period: 3, amount: 27363.33 }
      ],
      76201.6,
      true
    );
    expect(chips.map((chip) => chip.coverage)).toEqual([
      'covered',
      'covered'
    ]);
  });

  it('partial amount covers the first EMI and leaves later EMIs uncovered', () => {
    const chips = applyEmiAmountCoverage(
      [
        { period: 2, amount: 27363.33 },
        { period: 3, amount: 27363.33 }
      ],
      27363.33,
      false
    );
    expect(chips.map((chip) => chip.coverage)).toEqual([
      'covered',
      'uncovered'
    ]);
  });

  it('amount between two EMIs marks the second as partial', () => {
    const chips = applyEmiAmountCoverage(
      [
        { period: 2, amount: 100 },
        { period: 3, amount: 100 }
      ],
      150,
      false
    );
    expect(chips.map((chip) => chip.coverage)).toEqual([
      'covered',
      'partial'
    ]);
  });

  it('does not treat overdue LPI as a partial payment on the next EMI', () => {
    const chips = applyEmiAmountCoverage(
      [
        { period: 1, amount: 15688.22 },
        { period: 2, amount: 15688.22 }
      ],
      15787.49,
      false,
      99.27
    );
    expect(chips.map((chip) => chip.coverage)).toEqual([
      'covered',
      'uncovered'
    ]);
  });

  it('overpay cap is as-of-date full outstanding, not a single EMI template amount', () => {
    const cap = computeAuthoritativeSettlementCap({
      outstandingAfterWaiver: 60500.99,
      fullLoanOutstanding: 60650,
      scheduleCloseCap: 62000
    });
    expect(cap).toBe(60500.99);
    expect(computeProjectedOverpayment(6050.88, cap)).toBe(0);
    expect(computeProjectedOverpayment(60501, cap)).toBe(0.01);
  });

  it('backdated close cap is LPI through the selected date, not outstanding as of today', () => {
    const cap = computeAuthoritativeSettlementCap({
      outstandingAfterWaiver: 15100.5,
      fullLoanOutstanding: 15250.75,
      scheduleCloseCap: 16000
    });
    expect(cap).toBe(15100.5);
    expect(computeProjectedOverpayment(15250.75, cap)).toBe(150.25);
  });

  it('partial EMI payment is below schedule close cap so no projected overpayment', () => {
    const periods = [
      { period: 1, complete: false, totalOutstandingForPeriod: 27363.33 },
      { period: 2, complete: false, totalOutstandingForPeriod: 27363.33 },
      { period: 3, complete: false, totalOutstandingForPeriod: 27363.33 }
    ];
    const cap = computeAuthoritativeSettlementCap({
      outstandingAfterWaiver: 164179,
      fullLoanOutstanding: 164179,
      scheduleCloseCap: computeScheduleCloseCap(periods)
    });
    expect(computeProjectedOverpayment(27363.33, cap)).toBe(0);
  });

  it('last allowed LOC foreclosure date is the day before the earliest unpaid EMI', () => {
    const suggested = lastAllowedLocForeclosureDate(
      [
        {
          period: 1,
          complete: false,
          dueDate: [
            2026,
            8,
            29
          ],
          principalDue: 1110000,
          interestDue: 65687.67,
          totalOutstandingForPeriod: 1176599.98
        }
      ],
      toComparableDate,
      new Date(2026, 7, 3),
      new Date(2026, 8, 2)
    );
    expect(suggested).toEqual(new Date(2026, 7, 28));
  });

  it('returns null when the last allowed LOC foreclosure date is before the 30-day window', () => {
    expect(
      lastAllowedLocForeclosureDate(
        [
          {
            period: 1,
            complete: false,
            dueDate: [
              2026,
              6,
              1
            ],
            principalDue: 100,
            interestDue: 10,
            totalOutstandingForPeriod: 110
          }
        ],
        toComparableDate,
        new Date(2026, 7, 3),
        new Date(2026, 8, 2)
      )
    ).toBeNull();
  });

  it('states the backend earliest allowed date instead of a fixed number of days', () => {
    expect(buildBackdateLimitMessage('05 August 2026')).toBe(
      'You cannot backdate this payment before 05 August 2026 — the earliest date allowed for this loan.'
    );
  });

  it('tracks the widened non-production window without mentioning 30 days', () => {
    const message = buildBackdateLimitMessage('01 January 2026');
    expect(message).toContain('01 January 2026');
    expect(message).not.toContain('30 days');
  });

  const money = (value: number) => value.toFixed(2);

  it('treats a blank amount as empty and keeps a typed 0.01', () => {
    expect(isTransactionAmountEmpty('')).toBe(true);
    expect(isTransactionAmountEmpty(null)).toBe(true);
    expect(isTransactionAmountEmpty(undefined)).toBe(true);
    expect(isTransactionAmountEmpty(0)).toBe(true);
    expect(isTransactionAmountEmpty('0.01')).toBe(false);
    expect(isTransactionAmountEmpty(0.01)).toBe(false);
  });

  it('names the selected date while the amount due is still loading', () => {
    expect(
      transferSettlementSubtitle({
        templateLoading: true,
        dateLabel: '01 December 2026',
        amountEmpty: true,
        emptyGuidance: 'stale amount due',
        enteredAmountPreview: false,
        enteredAmountExceedsCap: false,
        closesLoan: true,
        closureNotice: 'Closes loan'
      })
    ).toBe('Loading amount due for 01 December 2026…');
  });

  it('uses the empty-box guidance, a plain partial subtitle, or the close notice', () => {
    expect(
      transferSettlementSubtitle({
        templateLoading: false,
        dateLabel: '01 December 2026',
        amountEmpty: true,
        emptyGuidance: 'Amount due on 01 December 2026 is AED 41330.12.',
        enteredAmountPreview: false,
        enteredAmountExceedsCap: false,
        closesLoan: false,
        closureNotice: null
      })
    ).toBe('Amount due on 01 December 2026 is AED 41330.12.');

    expect(
      transferSettlementSubtitle({
        templateLoading: false,
        dateLabel: '01 December 2026',
        amountEmpty: false,
        emptyGuidance: '',
        enteredAmountPreview: true,
        enteredAmountExceedsCap: false,
        closesLoan: false,
        closureNotice: null
      })
    ).toBe('Partial payment — loan stays active');

    expect(
      transferSettlementSubtitle({
        templateLoading: false,
        dateLabel: '01 December 2026',
        amountEmpty: false,
        emptyGuidance: '',
        enteredAmountPreview: true,
        enteredAmountExceedsCap: false,
        closesLoan: true,
        closureNotice: 'Closes loan at AED 41330.12'
      })
    ).toBe('Closes loan at AED 41330.12');
  });

  it('measures a zero savings balance against the amount that closes the loan', () => {
    const guidance = buildEmptyAmountGuidance({
      currencySymbol: 'AED',
      dueLabel: 'AED 41397.28',
      dateLabel: '04 December 2026',
      hasLinkedSavings: true,
      available: 0,
      closeAmount: 41330.12,
      formatAmount: money
    });
    expect(guidance).toContain('Amount due on 04 December 2026 is AED 41397.28.');
    expect(guidance).toContain('The box above is empty, so nothing will be transferred.');
    expect(guidance).toContain('AED 0.00, which is AED 41330.12 short of the AED 41330.12 needed to close the loan');
    expect(guidance).not.toContain('LPI after this date');
  });

  it('states the LPI left out of a backdated amount due', () => {
    expect(backdatedLpiLeftOutOfAmountDue('AED', '67.16', '30-Nov')).toBe(
      'AED 67.16 of late-payment interest after 30-Nov is left out of the amount due.'
    );
  });

  it('lists waived overdue LPI and ignores other penalties', () => {
    const charges = waivedOverdueLpiCharges([
      {
        chargeTimeType: { code: 'chargeTimeType.overdueInstallment' },
        penalty: true,
        waived: true,
        amount: 33.58,
        amountWaived: 33.58,
        dueDate: [
          2026,
          11,
          29
        ]
      },
      {
        chargeTimeType: { code: 'chargeTimeType.overdueInstallment' },
        penalty: true,
        waived: false,
        amount: 33.58,
        amountWaived: 0,
        dueDate: [
          2026,
          11,
          28
        ]
      },
      {
        chargeTimeType: { code: 'chargeTimeType.specifiedDueDate' },
        penalty: true,
        penaltyCharge: true,
        waived: true,
        amount: 10,
        amountWaived: 10,
        dueDate: [
          2026,
          11,
          1
        ]
      }
    ]);

    expect(charges).toEqual([{ dueDate: [
          2026,
          11,
          29
        ], amount: 33.58 }]);
    expect(alreadyWaivedOverdueLpiNote('AED', [{ amountLabel: '33.58', dueLabel: '29 November 2026' }])).toBe(
      'Already waived LPI is not included in the amount due: AED 33.58 due 29 November 2026.'
    );
  });

  it('treats a payoff before the last unpaid due date as early settlement only when the amount closes the loan', () => {
    const periods = [
      {
        period: 1,
        dueDate: [
          2027,
          3,
          21
        ],
        complete: false,
        principalDue: 12000,
        interestDue: 180,
        principalOutstanding: 12000,
        interestOutstanding: 180
      }
    ];
    const toDate = (value: any) => new Date(value[0], value[1] - 1, value[2]);
    expect(isBeforeLastInstallmentDueDate(periods as any, new Date(2026, 11, 22), toDate)).toBe(true);
    expect(isBeforeLastInstallmentDueDate(periods as any, new Date(2027, 2, 21), toDate)).toBe(false);
    expect(amountAttemptsEarlyFullSettlement(100, 12000, 12120)).toBe(false);
    expect(amountAttemptsEarlyFullSettlement(4120.6, 12000, 12120)).toBe(false);
    expect(amountAttemptsEarlyFullSettlement(12180, 12000, 12120)).toBe(true);
    expect(amountAttemptsEarlyFullSettlement(12120, 12000, 12120)).toBe(true);
  });
});
