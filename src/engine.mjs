/**
 * IRS Real Estate Cost Segregation, MACRS (Pub. 946 Tables A-1, A-6, A-7a),
 * IRC §168(k) Bonus Depreciation Sensitivity, Form 3115 (DCN 7) IRC §481(a) Look-Back,
 * IRC §1245 / §1250 Exit Recapture & §1031 Exchange, and Form 4562 Tie-Out Engine.
 *
 * Pure integer-cent USD arithmetic — zero runtime dependencies, zero floating-point drift.
 */

export const SCHEDULE_YEARS = 40;

/**
 * IRS Publication 946 Table A-1: MACRS Half-Year Convention
 * Stored as parts-per-million (1,000,000 = 100.0000%) for exact integer arithmetic.
 */
export const MACRS_5YR_PPM = Object.freeze([
  200000, 320000, 192000, 115200, 115200, 57600,
]);

export const MACRS_7YR_PPM = Object.freeze([
  142900, 244900, 174900, 124900, 89300, 89200, 89300, 44600,
]);

export const MACRS_15YR_PPM = Object.freeze([
  50000, 95000, 85500, 77000, 69300, 62300, 59000, 59000, 59100, 59000, 59100,
  59000, 59100, 59000, 59100, 29500,
]);

/**
 * IRS Publication 946 Table A-6: 27.5-Year Residential Rental Mid-Month Year-1 Rates (Months 1..12)
 */
export const MACRS_275_YR1_PPM = Object.freeze([
  34850, 31820, 28790, 25760, 22730, 19700, 16670, 13640, 10610, 7580, 4550,
  1520,
]);

/**
 * IRS Publication 946 Table A-7a: 39-Year Nonresidential Real Property Mid-Month Year-1 Rates (Months 1..12)
 */
export const MACRS_39_YR1_PPM = Object.freeze([
  24610, 22470, 20330, 18190, 16050, 13910, 11770, 9630, 7490, 5350, 3210, 1070,
]);

export const VALID_BONUS_RATES = Object.freeze([100, 80, 60, 40, 20, 0]);

export const BONUS_SCENARIO_LIST = Object.freeze([
  Object.freeze({ rate: 100, label: "100% Bonus (OBBBA / 2018-2022)" }),
  Object.freeze({ rate: 80, label: "80% Bonus (TCJA 2023)" }),
  Object.freeze({ rate: 60, label: "60% Bonus (TCJA 2024)" }),
  Object.freeze({ rate: 40, label: "40% Bonus (TCJA 2025)" }),
  Object.freeze({ rate: 20, label: "20% Bonus (TCJA 2026)" }),
  Object.freeze({ rate: 0, label: "0% Bonus (MACRS Only)" }),
]);

export function clampInt(n, min, max) {
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.min(max, Math.round(n)));
}

export function formatUsdFromCents(cents, showSign = false) {
  const safe = Number.isFinite(cents) ? Math.round(cents) : 0;
  const absDollars = Math.abs(safe) / 100;
  const formatted = absDollars.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  });
  if (safe < 0) return `-${formatted}`;
  if (showSign && safe > 0) return `+${formatted}`;
  return formatted;
}

export function formatUsdExactCents(cents, showSign = false) {
  const safe = Number.isFinite(cents) ? Math.round(cents) : 0;
  const absDollars = Math.abs(safe) / 100;
  const formatted = absDollars.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  if (safe < 0) return `-${formatted}`;
  if (showSign && safe > 0) return `+${formatted}`;
  return formatted;
}

export function formatPctFromBps(bps, decimals = 1) {
  const safe = Number.isFinite(bps) ? bps : 0;
  return `${(safe / 100).toFixed(decimals)}%`;
}

/**
 * Generates an exact integer-cent MACRS Half-Year schedule from a PPM rate table.
 * The final recovery year absorbs any rounding penny so cumulative sum === basisCents exactly.
 */
export function buildShortLifeMacrsSchedule(basisCents, ratesPpm) {
  const out = new Array(SCHEDULE_YEARS).fill(0);
  const cleanBasis = Math.max(0, Math.round(basisCents));
  if (cleanBasis === 0) return out;

  let allocated = 0;
  for (let i = 0; i < ratesPpm.length; i++) {
    if (i === ratesPpm.length - 1) {
      out[i] = Math.max(0, cleanBasis - allocated);
    } else {
      const yr = Math.round((cleanBasis * ratesPpm[i]) / 1_000_000);
      out[i] = yr;
      allocated += yr;
    }
  }
  return out;
}

/**
 * Generates an exact integer-cent 15-Year Straight-Line Half-Year schedule (used to separate
 * §1250 accelerated excess over straight-line from unrecaptured §1250 25% gain).
 */
export function build15YrStraightLineSchedule(basisCents) {
  const out = new Array(SCHEDULE_YEARS).fill(0);
  const cleanBasis = Math.max(0, Math.round(basisCents));
  if (cleanBasis === 0) return out;

  let allocated = 0;
  const halfYear = Math.round(cleanBasis / 30);
  const fullYear = Math.round(cleanBasis / 15);
  out[0] = halfYear;
  allocated += halfYear;
  for (let i = 1; i <= 14; i++) {
    out[i] = fullYear;
    allocated += fullYear;
  }
  out[15] = Math.max(0, cleanBasis - allocated);
  return out;
}

/**
 * Generates an exact integer-cent Mid-Month Straight-Line schedule for 27.5-Year Residential
 * (Pub. 946 Table A-6) or 39-Year Nonresidential (Pub. 946 Table A-7a).
 * Cumulative sum across recovery years equals basisCents to the exact penny.
 */
export function buildStructuralSchedule(
  basisCents,
  lifeYears,
  placedInServiceMonth
) {
  const out = new Array(SCHEDULE_YEARS).fill(0);
  const cleanBasis = Math.max(0, Math.round(basisCents));
  if (cleanBasis === 0) return out;

  const monthIdx = clampInt(placedInServiceMonth, 1, 12) - 1;
  let allocated = 0;

  if (lifeYears === 27.5) {
    // Year 1 (index 0)
    const yr1 = Math.round((cleanBasis * MACRS_275_YR1_PPM[monthIdx]) / 1_000_000);
    out[0] = yr1;
    allocated += yr1;

    // Years 2..27 (indices 1..26): Table A-6 alternates 3.636% (even yrs) and 3.637% (odd yrs)
    for (let i = 1; i <= 26; i++) {
      const yearNum = i + 1;
      const ratePpm = yearNum % 2 === 0 ? 36360 : 36370;
      const yr = Math.round((cleanBasis * ratePpm) / 1_000_000);
      out[i] = yr;
      allocated += yr;
    }

    // Year 28 (index 27) and Year 29 (index 28)
    const remainingAfter27 = Math.max(0, cleanBasis - allocated);
    const fullYr28 = Math.round((cleanBasis * 36360) / 1_000_000);
    if (remainingAfter27 > fullYr28) {
      out[27] = fullYr28;
      allocated += fullYr28;
      out[28] = Math.max(0, cleanBasis - allocated);
    } else {
      out[27] = remainingAfter27;
    }
    return out;
  }

  // 39-Year Nonresidential Real Property (Table A-7a)
  const yr1 = Math.round((cleanBasis * MACRS_39_YR1_PPM[monthIdx]) / 1_000_000);
  out[0] = yr1;
  allocated += yr1;

  // Years 2..39 (indices 1..38): 2.564% per year
  for (let i = 1; i <= 38; i++) {
    const yr = Math.round((cleanBasis * 25640) / 1_000_000);
    out[i] = yr;
    allocated += yr;
  }

  // Year 40 (index 39): exact remaining cents
  out[39] = Math.max(0, cleanBasis - allocated);
  return out;
}

export function getSuggestedBonusForYear(year) {
  if (year <= 2022) return 100;
  if (year === 2023) return 80;
  if (year === 2024) return 60;
  if (year === 2025) return 100; // OBBBA post-Jan 2025 100% option (user can switch to 40% TCJA)
  return 100;
}

function runCoreSchedule(config, components, bonusOverride) {
  const bonusRatePct = bonusOverride ?? config.bonusRatePct;
  const purchasePriceCents = Math.max(0, Math.round(config.purchasePriceCents));
  const closingCostsCents = Math.max(0, Math.round(config.closingCostsCents));
  const totalBasisCents = purchasePriceCents + closingCostsCents;
  const landPctBps = clampInt(config.landPctBps, 0, 9500);
  const landBasisCents = Math.round((totalBasisCents * landPctBps) / 10_000);
  const depreciableBasisCents = Math.max(0, totalBasisCents - landBasisCents);

  let class5Cents = 0;
  let class7Cents = 0;
  let class15Cents = 0;
  let class15QipCents = 0;

  const computedComponents = components.map((comp) => {
    const cleanBps = clampInt(comp.pctBps, 0, 10_000);
    const allocatedBasisCents = Math.round(
      (depreciableBasisCents * cleanBps) / 10_000
    );
    const bonusAllowanceCents = Math.round(
      (allocatedBasisCents * bonusRatePct) / 100
    );
    const remainingMacrsBasisCents = allocatedBasisCents - bonusAllowanceCents;
    const yr1RatePpm =
      comp.assetClass === "5yr"
        ? MACRS_5YR_PPM[0]
        : comp.assetClass === "7yr"
        ? MACRS_7YR_PPM[0]
        : MACRS_15YR_PPM[0];
    const year1RegularMacrsCents = Math.round(
      (remainingMacrsBasisCents * yr1RatePpm) / 1_000_000
    );

    if (comp.assetClass === "5yr") class5Cents += allocatedBasisCents;
    else if (comp.assetClass === "7yr") class7Cents += allocatedBasisCents;
    else {
      class15Cents += allocatedBasisCents;
      if (comp.isQip) class15QipCents += allocatedBasisCents;
    }

    return {
      ...comp,
      pctBps: cleanBps,
      allocatedBasisCents,
      bonusAllowanceCents,
      remainingMacrsBasisCents,
      year1RegularMacrsCents,
      year1TotalDeductionCents: bonusAllowanceCents + year1RegularMacrsCents,
    };
  });

  const rawShortLifeTotal = class5Cents + class7Cents + class15Cents;
  const overAllocatedWarning = rawShortLifeTotal > depreciableBasisCents;
  const shortLifeTotalCents = Math.min(rawShortLifeTotal, depreciableBasisCents);
  const structuralCents = Math.max(0, depreciableBasisCents - rawShortLifeTotal);

  const class5BonusCents = Math.round((class5Cents * bonusRatePct) / 100);
  const class7BonusCents = Math.round((class7Cents * bonusRatePct) / 100);
  const class15BonusCents = Math.round((class15Cents * bonusRatePct) / 100);
  const year1BonusCents = class5BonusCents + class7BonusCents + class15BonusCents;

  const class5Macrs = buildShortLifeMacrsSchedule(
    class5Cents - class5BonusCents,
    MACRS_5YR_PPM
  );
  const class7Macrs = buildShortLifeMacrsSchedule(
    class7Cents - class7BonusCents,
    MACRS_7YR_PPM
  );
  const class15Macrs = buildShortLifeMacrsSchedule(
    class15Cents - class15BonusCents,
    MACRS_15YR_PPM
  );
  const structuralMacrs = buildStructuralSchedule(
    structuralCents,
    config.structuralLife,
    config.placedInServiceMonth
  );
  const baselineMacrs = buildStructuralSchedule(
    depreciableBasisCents,
    config.structuralLife,
    config.placedInServiceMonth
  );

  let landAuditAlert = null;
  if (landPctBps < 1000) {
    landAuditAlert =
      "Land allocation below 10% may trigger IRS audit scrutiny unless backed by a contemporaneous appraisal or county land ratio.";
  } else if (landPctBps > 4000) {
    landAuditAlert =
      "Land allocation above 40% significantly reduces depreciable basis; verify county assessor vs. third-party land appraisal.";
  }

  const basis = {
    totalBasisCents,
    landBasisCents,
    depreciableBasisCents,
    class5Cents,
    class7Cents,
    class15Cents,
    class15QipCents,
    structuralCents,
    shortLifeTotalCents,
    shortLifePctBps:
      depreciableBasisCents > 0
        ? Math.round((shortLifeTotalCents * 10_000) / depreciableBasisCents)
        : 0,
    class5PctBps:
      depreciableBasisCents > 0
        ? Math.round((class5Cents * 10_000) / depreciableBasisCents)
        : 0,
    class7PctBps:
      depreciableBasisCents > 0
        ? Math.round((class7Cents * 10_000) / depreciableBasisCents)
        : 0,
    class15PctBps:
      depreciableBasisCents > 0
        ? Math.round((class15Cents * 10_000) / depreciableBasisCents)
        : 0,
    structuralPctBps:
      depreciableBasisCents > 0
        ? Math.round((structuralCents * 10_000) / depreciableBasisCents)
        : 0,
    bonusEligibleCents: shortLifeTotalCents,
    year1BonusCents,
    class5BonusCents,
    class7BonusCents,
    class15BonusCents,
    reconciledToCent:
      !overAllocatedWarning &&
      class5Cents + class7Cents + class15Cents + structuralCents ===
        depreciableBasisCents &&
      landBasisCents + depreciableBasisCents === totalBasisCents,
    overAllocatedWarning,
    landAuditAlert,
  };

  const federalRateBps = clampInt(config.federalRateBps, 0, 5000);
  const stateRateBps = clampInt(config.stateRateBps, 0, 2000);
  const niitBps = config.includeNiit ? 380 : 0;
  const combinedMarginalRateBps = federalRateBps + stateRateBps + niitBps;
  const discountRate = clampInt(config.discountRateBps, 0, 3000) / 10_000;
  const annualPassiveCap = Math.max(0, Math.round(config.annualPassiveIncomeCents));

  const schedule = [];
  let suspendedPalCents = 0;
  let cumulativeTaxSavingsCents = 0;
  let cumulativePvTaxSavingsCents = 0;
  let baselineCumDeprCents = 0;
  let costSegCumDeprCents = 0;

  for (let i = 0; i < SCHEDULE_YEARS; i++) {
    const yearIndex = i + 1;
    const calendarYear = config.placedInServiceYear + i;
    const baselineDeprCents = baselineMacrs[i];
    const bonusYr = i === 0 ? year1BonusCents : 0;
    const c5 = class5Macrs[i];
    const c7 = class7Macrs[i];
    const c15 = class15Macrs[i];
    const cStruct = structuralMacrs[i];
    const costSegTotalCents = bonusYr + c5 + c7 + c15 + cStruct;
    const incrementalDeprCents = costSegTotalCents - baselineDeprCents;

    let usableIncrementalDeductionCents = incrementalDeprCents;
    if (config.taxStatus === "passive_469") {
      if (incrementalDeprCents >= 0) {
        const totalNeed = incrementalDeprCents + suspendedPalCents;
        usableIncrementalDeductionCents = Math.min(totalNeed, annualPassiveCap);
        suspendedPalCents = Math.max(0, totalNeed - usableIncrementalDeductionCents);
      } else {
        // Later years when costSeg < baseline create additional passive taxable income,
        // which absorbs carried-forward suspended PAL dollar-for-dollar before adding tax.
        const extraPassiveIncome = -incrementalDeprCents;
        const absorbedPal = Math.min(suspendedPalCents, extraPassiveIncome);
        suspendedPalCents -= absorbedPal;
        usableIncrementalDeductionCents = -(extraPassiveIncome - absorbedPal);
      }
    }

    const annualTaxSavingsCents = Math.round(
      (usableIncrementalDeductionCents * combinedMarginalRateBps) / 10_000
    );
    cumulativeTaxSavingsCents += annualTaxSavingsCents;

    const discountFactor =
      discountRate > 0 ? Math.pow(1 + discountRate, yearIndex) : 1;
    const pvTaxSavingsCents = Math.round(annualTaxSavingsCents / discountFactor);
    cumulativePvTaxSavingsCents += pvTaxSavingsCents;

    baselineCumDeprCents += baselineDeprCents;
    costSegCumDeprCents += costSegTotalCents;

    schedule.push({
      yearIndex,
      calendarYear,
      baselineDeprCents,
      costSeg5YrCents: c5 + (i === 0 ? class5BonusCents : 0),
      costSeg7YrCents: c7 + (i === 0 ? class7BonusCents : 0),
      costSeg15YrCents: c15 + (i === 0 ? class15BonusCents : 0),
      costSegStructuralCents: cStruct,
      costSegBonusCents: bonusYr,
      costSegTotalCents,
      incrementalDeprCents,
      usableIncrementalDeductionCents,
      suspendedPalEndingCents: suspendedPalCents,
      annualTaxSavingsCents,
      cumulativeTaxSavingsCents,
      pvTaxSavingsCents,
      cumulativePvTaxSavingsCents,
      baselineCumDeprCents,
      costSegCumDeprCents,
    });
  }

  const studyFeeCents = Math.max(0, Math.round(config.studyFeeCents));
  const yr1 = schedule[0];
  const fiveYearCumulativeTaxSavingsCents =
    schedule[4]?.cumulativeTaxSavingsCents ?? 0;
  const grossPvTaxShieldCents = cumulativePvTaxSavingsCents;
  const netNpvAfterStudyFeeCents = grossPvTaxShieldCents - studyFeeCents;
  const studyRoiMultiple =
    studyFeeCents > 0
      ? Number((yr1.annualTaxSavingsCents / studyFeeCents).toFixed(1))
      : 0;

  return {
    basis,
    components: computedComponents,
    combinedMarginalRateBps,
    schedule,
    year1BaselineDeprCents: yr1.baselineDeprCents,
    year1CostSegDeprCents: yr1.costSegTotalCents,
    year1IncrementalDeprCents: yr1.incrementalDeprCents,
    year1TaxSavingsCents: yr1.annualTaxSavingsCents,
    year1SuspendedPalCents: yr1.suspendedPalEndingCents,
    fiveYearCumulativeTaxSavingsCents,
    grossPvTaxShieldCents,
    netNpvAfterStudyFeeCents,
    studyRoiMultiple,
    class5Macrs,
    class7Macrs,
    class15Macrs,
    structuralMacrs,
  };
}

export function runCostSegEngine(config, components) {
  const core = runCoreSchedule(config, components);
  const { basis, schedule, combinedMarginalRateBps } = core;

  const federalRateBps = clampInt(config.federalRateBps, 0, 5000);
  const stateRateBps = clampInt(config.stateRateBps, 0, 2000);
  const niitBps = config.includeNiit ? 380 : 0;
  const ltcgFederalRateBps = clampInt(config.ltcgFederalRateBps, 0, 3000);
  const effectiveCapGainRateBps = ltcgFederalRateBps + stateRateBps + niitBps;
  const effective1250RateBps =
    Math.min(federalRateBps, 2500) + stateRateBps + niitBps;

  // 1. 6-Scenario Bonus Sensitivity Comparison
  const bonusScenarios = BONUS_SCENARIO_LIST.map((s) => {
    const sim = runCoreSchedule(config, components, s.rate);
    return {
      bonusRatePct: s.rate,
      label: s.label,
      year1CostSegDeprCents: sim.year1CostSegDeprCents,
      year1IncrementalDeprCents: sim.year1IncrementalDeprCents,
      year1TaxSavingsCents: sim.year1TaxSavingsCents,
      fiveYearTaxSavingsCents: sim.fiveYearCumulativeTaxSavingsCents,
      netNpvAfterFeeCents: sim.netNpvAfterStudyFeeCents,
      studyRoiMultiple: sim.studyRoiMultiple,
    };
  });

  // 2. Form 3115 (DCN 7) IRC §481(a) Look-Back Catch-Up Calculator
  const rawPriorYears = config.currentTaxYear - config.placedInServiceYear;
  const priorYearsCount = clampInt(rawPriorYears, 0, SCHEDULE_YEARS - 1);
  const isLookBack = priorYearsCount > 0;
  const priorYearRows = [];
  let priorAllowedCumCents = 0;
  let recomputedCostSegCumCents = 0;

  for (let i = 0; i < priorYearsCount; i++) {
    const row = schedule[i];
    priorAllowedCumCents += row.baselineDeprCents;
    recomputedCostSegCumCents += row.costSegTotalCents;
    priorYearRows.push({
      yearIndex: row.yearIndex,
      calendarYear: row.calendarYear,
      priorAllowedBaselineCents: row.baselineDeprCents,
      recomputedCostSegCents: row.costSegTotalCents,
      yearlyDifferenceCents: row.baselineDeprCents - row.costSegTotalCents,
    });
  }

  const sec481aAdjustmentCents = priorAllowedCumCents - recomputedCostSegCumCents;
  const favorableCatchUpDeductionCents = Math.max(0, -sec481aAdjustmentCents);
  const currentYearOngoingCostSegCents =
    schedule[priorYearsCount]?.costSegTotalCents ?? 0;
  const totalCurrentYearDeductionCents =
    favorableCatchUpDeductionCents + currentYearOngoingCostSegCents;
  const estimatedCatchUpTaxSavingsCents = Math.round(
    (favorableCatchUpDeductionCents * combinedMarginalRateBps) / 10_000
  );
  const estimatedTotalCurrentYearTaxSavingsCents = Math.round(
    (totalCurrentYearDeductionCents * combinedMarginalRateBps) / 10_000
  );

  const form3115 = {
    isLookBack,
    priorYearsCount,
    placedInServiceYear: config.placedInServiceYear,
    currentTaxYear: config.currentTaxYear,
    dcnCode: "DCN 7 (Rev. Proc. 2024-23)",
    priorAllowedCumCents,
    recomputedCostSegCumCents,
    sec481aAdjustmentCents,
    favorableCatchUpDeductionCents,
    currentYearOngoingCostSegCents,
    totalCurrentYearDeductionCents,
    estimatedCatchUpTaxSavingsCents,
    estimatedTotalCurrentYearTaxSavingsCents,
    priorYearRows,
  };

  // 3. Exit Recapture Preview (§1245 Ordinary vs §1250 25% Unrecaptured & §1031 Deferral)
  const exitHoldYears = clampInt(config.exitHoldYears, 1, 39);
  const exitRow = schedule[exitHoldYears - 1];
  const exitCalendarYear = config.placedInServiceYear + exitHoldYears;
  const appreciationRate =
    clampInt(config.annualAppreciationBps, -500, 2000) / 10_000;
  const projectedGrossSaleCents = Math.round(
    config.purchasePriceCents * Math.pow(1 + appreciationRate, exitHoldYears)
  );
  const sellingCostsBps = clampInt(config.sellingCostsBps, 0, 1500);
  const sellingCostsCents = Math.round(
    (projectedGrossSaleCents * sellingCostsBps) / 10_000
  );
  const netSaleProceedsCents = Math.max(
    0,
    projectedGrossSaleCents - sellingCostsCents
  );

  // Baseline exit
  const baselineCumDeprAtExit = exitRow.baselineCumDeprCents;
  const baselineAdjustedBasisCents = Math.max(
    0,
    basis.totalBasisCents - baselineCumDeprAtExit
  );
  const baselineTotalGainCents = Math.max(
    0,
    netSaleProceedsCents - baselineAdjustedBasisCents
  );
  const baselineUnrecaptured1250Cents = Math.min(
    baselineTotalGainCents,
    baselineCumDeprAtExit
  );
  const baselineLtcgCents = Math.max(
    0,
    baselineTotalGainCents - baselineUnrecaptured1250Cents
  );
  const baselineExitTaxCents =
    Math.round((baselineUnrecaptured1250Cents * effective1250RateBps) / 10_000) +
    Math.round((baselineLtcgCents * effectiveCapGainRateBps) / 10_000);

  // CostSeg exit: compute accumulated depreciation by asset class through exitHoldYears
  let cum5and7Cents = 0;
  let cum15Cents = 0;
  let cumStructCents = 0;
  for (let i = 0; i < exitHoldYears; i++) {
    cum5and7Cents += schedule[i].costSeg5YrCents + schedule[i].costSeg7YrCents;
    cum15Cents += schedule[i].costSeg15YrCents;
    cumStructCents += schedule[i].costSegStructuralCents;
  }

  const sl15Schedule = build15YrStraightLineSchedule(basis.class15Cents);
  let cum15SlCents = 0;
  for (let i = 0; i < exitHoldYears; i++) {
    cum15SlCents += sl15Schedule[i];
  }

  const costSegCumDeprAtExit = exitRow.costSegCumDeprCents;
  const costSegAdjustedBasisCents = Math.max(
    0,
    basis.totalBasisCents - costSegCumDeprAtExit
  );
  const costSegTotalGainCents = Math.max(
    0,
    netSaleProceedsCents - costSegAdjustedBasisCents
  );

  // §1245 Ordinary Recapture on 5-yr & 7-yr personal property
  const sec1245ShareBps = clampInt(config.sec1245RecaptureShareBps, 0, 10_000);
  const raw1245Recapture = Math.round((cum5and7Cents * sec1245ShareBps) / 10_000);
  const sec1245OrdinaryRecaptureCents = Math.min(
    costSegTotalGainCents,
    raw1245Recapture
  );

  // §1250 Accelerated Excess over Straight-Line on 15-yr Land Improvements / QIP (IRC §1250(a))
  const remainingAfter1245 = Math.max(
    0,
    costSegTotalGainCents - sec1245OrdinaryRecaptureCents
  );
  const raw1250Excess = Math.max(0, cum15Cents - cum15SlCents);
  const sec1250AcceleratedExcessOrdinaryCents = Math.min(
    remainingAfter1245,
    raw1250Excess
  );

  // Unrecaptured §1250 Gain (25% Federal cap + State + NIIT): remaining accumulated depreciation
  const remainingAfterOrdinary = Math.max(
    0,
    remainingAfter1245 - sec1250AcceleratedExcessOrdinaryCents
  );
  const remainingAccumulatedDepr = Math.max(
    0,
    costSegCumDeprAtExit -
      sec1245OrdinaryRecaptureCents -
      sec1250AcceleratedExcessOrdinaryCents
  );
  const costSegUnrecaptured1250Cents = Math.min(
    remainingAfterOrdinary,
    remainingAccumulatedDepr
  );
  const costSegLtcgCents = Math.max(
    0,
    remainingAfterOrdinary - costSegUnrecaptured1250Cents
  );

  // Suspended PAL released at fully taxable disposition (§469(g))
  const suspendedPalReleasedAtExitCents = exitRow.suspendedPalEndingCents;
  const palReleaseTaxCreditCents = Math.round(
    (suspendedPalReleasedAtExitCents * combinedMarginalRateBps) / 10_000
  );

  const grossCostSegExitTaxCents =
    Math.round(
      ((sec1245OrdinaryRecaptureCents + sec1250AcceleratedExcessOrdinaryCents) *
        combinedMarginalRateBps) /
        10_000
    ) +
    Math.round((costSegUnrecaptured1250Cents * effective1250RateBps) / 10_000) +
    Math.round((costSegLtcgCents * effectiveCapGainRateBps) / 10_000);

  const costSegExitTaxCents = Math.max(
    0,
    grossCostSegExitTaxCents - palReleaseTaxCreditCents
  );

  const incrementalExitTaxCents = costSegExitTaxCents - baselineExitTaxCents;
  const discountRate = clampInt(config.discountRateBps, 0, 3000) / 10_000;
  const exitDiscountFactor =
    discountRate > 0 ? Math.pow(1 + discountRate, exitHoldYears) : 1;
  const pvIncrementalExitTaxCents = Math.round(
    incrementalExitTaxCents / exitDiscountFactor
  );
  const pvTaxShieldThroughExitCents = exitRow.cumulativePvTaxSavingsCents;
  const studyFeeCents = Math.max(0, Math.round(config.studyFeeCents));
  const netNpvTaxableSaleCents =
    pvTaxShieldThroughExitCents - studyFeeCents - pvIncrementalExitTaxCents;

  // §1031 Like-Kind Exchange comparison
  const sec1031DeferredTaxCents = costSegExitTaxCents;
  const sec1031Potential1245BootCents = sec1245OrdinaryRecaptureCents;
  const sec1031PotentialBootTaxCents = Math.round(
    (sec1031Potential1245BootCents * combinedMarginalRateBps) / 10_000
  );
  const pv1031BootTaxCents = Math.round(
    sec1031PotentialBootTaxCents / exitDiscountFactor
  );
  const netNpvWith1031FullDeferralCents =
    pvTaxShieldThroughExitCents - studyFeeCents;
  const netNpvWith1031ConservativeBootCents =
    pvTaxShieldThroughExitCents - studyFeeCents - pv1031BootTaxCents;

  const exitRecapture = {
    exitHoldYears,
    exitCalendarYear,
    projectedGrossSaleCents,
    sellingCostsCents,
    netSaleProceedsCents,
    baselineCumDeprCents: baselineCumDeprAtExit,
    baselineAdjustedBasisCents,
    baselineTotalGainCents,
    baselineUnrecaptured1250Cents,
    baselineLtcgCents,
    baselineExitTaxCents,
    costSegCumDeprCents: costSegCumDeprAtExit,
    costSegAdjustedBasisCents,
    costSegTotalGainCents,
    sec1245OrdinaryRecaptureCents,
    sec1250AcceleratedExcessOrdinaryCents,
    costSegUnrecaptured1250Cents,
    costSegLtcgCents,
    costSegExitTaxCents,
    incrementalExitTaxCents,
    pvIncrementalExitTaxCents,
    pvTaxShieldThroughExitCents,
    netNpvTaxableSaleCents,
    sec1031DeferredTaxCents,
    sec1031Potential1245BootCents,
    sec1031PotentialBootTaxCents,
    netNpvWith1031FullDeferralCents,
    netNpvWith1031ConservativeBootCents,
    suspendedPalReleasedAtExitCents,
  };

  // 4. IRS Form 4562 Line-by-Line Tie-Out (Year 1 Placement OR Look-Back Current Year)
  const activeYearIdx = isLookBack ? priorYearsCount : 0;
  const form4562Lines = [];

  if (!isLookBack) {
    form4562Lines.push({
      form: "Form 4562",
      line: "Part II, Line 14",
      description: `Special Depreciation Allowance (${config.bonusRatePct}% Bonus on 5/7/15-Yr & QIP)`,
      methodConvention: `IRC §168(k) ${config.bonusRatePct}%`,
      basisCents: basis.bonusEligibleCents,
      deductionCents: basis.year1BonusCents,
    });
    if (basis.class5Cents > 0) {
      form4562Lines.push({
        form: "Form 4562",
        line: "Part III, Line 19b",
        description: "5-Year Personal Property (Post-Bonus MACRS Basis)",
        methodConvention: "200% DB / HY (Table A-1)",
        basisCents: basis.class5Cents - basis.class5BonusCents,
        deductionCents: core.class5Macrs[0],
      });
    }
    if (basis.class7Cents > 0) {
      form4562Lines.push({
        form: "Form 4562",
        line: "Part III, Line 19c",
        description: "7-Year Specialty Fixtures & Equipment (Post-Bonus Basis)",
        methodConvention: "200% DB / HY (Table A-1)",
        basisCents: basis.class7Cents - basis.class7BonusCents,
        deductionCents: core.class7Macrs[0],
      });
    }
    if (basis.class15Cents > 0) {
      form4562Lines.push({
        form: "Form 4562",
        line: "Part III, Line 19f",
        description: "15-Year Land Improvements & QIP (Post-Bonus Basis)",
        methodConvention: "150% DB / HY (Table A-1)",
        basisCents: basis.class15Cents - basis.class15BonusCents,
        deductionCents: core.class15Macrs[0],
      });
    }
    form4562Lines.push({
      form: "Form 4562",
      line:
        config.structuralLife === 27.5
          ? "Part III, Line 19h"
          : "Part III, Line 19i",
      description:
        config.structuralLife === 27.5
          ? "Residential Rental Real Property (27.5-Yr Structural Shell)"
          : "Nonresidential Real Property (39-Yr Structural Shell)",
      methodConvention:
        config.structuralLife === 27.5
          ? "SL / MM (Table A-6)"
          : "SL / MM (Table A-7a)",
      basisCents: basis.structuralCents,
      deductionCents: core.structuralMacrs[0],
    });
  } else {
    // Look-back current year filing: ongoing MACRS on Part III Line 17 + Form 3115 Part IV Line 26
    const ongoingYr = schedule[activeYearIdx];
    form4562Lines.push({
      form: "Form 3115",
      line: "Part IV, Line 26",
      description: `Net IRC §481(a) Catch-Up Adjustment (DCN 7, ${priorYearsCount} Prior Yrs)`,
      methodConvention: "Single-Year Negative §481(a)",
      basisCents: basis.depreciableBasisCents,
      deductionCents: favorableCatchUpDeductionCents,
    });
    form4562Lines.push({
      form: "Form 4562",
      line: "Part III, Line 17",
      description: `Ongoing ${config.currentTaxYear} MACRS Deductions (5/7/15-Yr & ${config.structuralLife}-Yr Reclassified Assets)`,
      methodConvention: "GDS / HY & MM",
      basisCents: basis.depreciableBasisCents,
      deductionCents: ongoingYr?.costSegTotalCents ?? 0,
    });
  }

  const form4562TotalDeductionCents = form4562Lines.reduce(
    (acc, r) => acc + r.deductionCents,
    0
  );

  return {
    basis,
    components: core.components,
    combinedMarginalRateBps,
    effectiveCapGainRateBps,
    effective1250RateBps,
    schedule,
    year1BaselineDeprCents: core.year1BaselineDeprCents,
    year1CostSegDeprCents: core.year1CostSegDeprCents,
    year1IncrementalDeprCents: core.year1IncrementalDeprCents,
    year1TaxSavingsCents: core.year1TaxSavingsCents,
    year1SuspendedPalCents: core.year1SuspendedPalCents,
    fiveYearCumulativeTaxSavingsCents: core.fiveYearCumulativeTaxSavingsCents,
    grossPvTaxShieldCents: core.grossPvTaxShieldCents,
    netNpvAfterStudyFeeCents: core.netNpvAfterStudyFeeCents,
    studyRoiMultiple: core.studyRoiMultiple,
    bonusScenarios,
    form3115,
    exitRecapture,
    form4562Lines,
    form4562TotalDeductionCents,
  };
}

/**
 * Audit helper verifying exact $0.00 depreciable basis conservation across 40 years
 * and exact Form 4562 / Form 3115 tie-out.
 */
export function verifyBasisConservation(result) {
  const lastRow = result.schedule[SCHEDULE_YEARS - 1];
  const baselineVarianceCents =
    lastRow.baselineCumDeprCents - result.basis.depreciableBasisCents;
  const costSegVarianceCents =
    lastRow.costSegCumDeprCents - result.basis.depreciableBasisCents;
  const expectedForm4562Cents = result.form3115.isLookBack
    ? result.form3115.totalCurrentYearDeductionCents
    : result.year1CostSegDeprCents;
  const form4562VarianceCents =
    result.form4562TotalDeductionCents - expectedForm4562Cents;

  const passed =
    result.basis.reconciledToCent &&
    !result.basis.overAllocatedWarning &&
    baselineVarianceCents === 0 &&
    costSegVarianceCents === 0 &&
    form4562VarianceCents === 0;

  return {
    passed,
    reconciledToCent: result.basis.reconciledToCent,
    overAllocatedWarning: result.basis.overAllocatedWarning,
    baselineVarianceCents,
    costSegVarianceCents,
    form4562VarianceCents,
  };
}
