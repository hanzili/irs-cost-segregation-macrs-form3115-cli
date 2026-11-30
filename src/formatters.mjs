import {
  SCHEDULE_YEARS,
  formatPctFromBps,
  formatUsdExactCents,
  verifyBasisConservation,
} from "./engine.mjs";

function csvCell(val) {
  const s = val === null || val === undefined ? "" : String(val);
  if (s.includes(",") || s.includes('"') || s.includes("\n")) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function centsToDecimal(cents) {
  return (Math.round(cents) / 100).toFixed(2);
}

function taxStatusLabel(status) {
  if (status === "reps_active") return "REPS (Active Real Estate Professional)";
  if (status === "str_loophole") return "STR 7-Day Material Participation";
  return "IRC §469 Passive (PAL Limited)";
}

export function formatFullReportMarkdown(config, result) {
  const { basis, form3115, exitRecapture, form4562Lines } = result;
  const check = verifyBasisConservation(result);
  const lastRow = result.schedule[SCHEDULE_YEARS - 1];

  const lines = [
    `# IRS Real Estate Cost Segregation & Form 3115 Report — ${config.propertyName}`,
    "",
    `- **Property Class:** \`${config.propertyType}\` | **Structural Life:** \`${config.structuralLife}-Yr\` Mid-Month (${config.structuralLife === 27.5 ? "Pub. 946 Table A-6" : "Pub. 946 Table A-7a"})`,
    `- **Placed in Service:** \`${config.placedInServiceYear}-${String(config.placedInServiceMonth).padStart(2, "0")}\` | **Current Filing Year:** \`${config.currentTaxYear}\` | **Bonus Rate:** \`${config.bonusRatePct}%\` (IRC §168(k))`,
    `- **Tax Participation:** ${taxStatusLabel(config.taxStatus)} | **Combined Marginal Rate:** \`${formatPctFromBps(result.combinedMarginalRateBps, 2)}\` (Fed \`${formatPctFromBps(config.federalRateBps, 1)}\` + State \`${formatPctFromBps(config.stateRateBps, 1)}\`${config.includeNiit ? " + 3.8% NIIT" : ""})`,
    `- **40-Yr Basis Conservation:** \`${formatUsdExactCents(check.costSegVarianceCents)}\` variance (**${check.passed ? "RECONCILED" : "MISMATCH"}**) | **Study ROI (Yr-1):** **${result.studyRoiMultiple.toFixed(1)}x** | **40-Yr Net NPV:** **${formatUsdExactCents(result.netNpvAfterStudyFeeCents, true)}**`,
  ];

  if (basis.landAuditAlert) {
    lines.push(`- **Land Allocation Alert:** ${basis.landAuditAlert}`);
  }
  if (basis.overAllocatedWarning) {
    lines.push(
      `- **WARNING:** Short-life component allocations exceed 100% of depreciable basis!`
    );
  }

  lines.push(
    "",
    "## 1. Depreciable Basis & MACRS Class Allocation",
    "",
    "| Basis Bucket | MACRS Recovery / Convention | Share | Allocated Basis (USD) | Year-1 Bonus |",
    "| --- | --- | ---: | ---: | ---: |",
    `| Total Acquisition Basis (Purchase + Closing) | Non-Depreciable + Depreciable | 100.0% | ${formatUsdExactCents(basis.totalBasisCents)} | — |`,
    `| Non-Depreciable Land Carve-Out | Non-Depreciable | ${formatPctFromBps(config.landPctBps)} | ${formatUsdExactCents(basis.landBasisCents)} | — |`,
    `| **Depreciable Building Basis** | **Reconciled Base** | **100.0%** | **${formatUsdExactCents(basis.depreciableBasisCents)}** | — |`,
    `| 5-Year Tangible Personal Property (§1245) | 200% DB / HY (Table A-1) | ${formatPctFromBps(basis.class5PctBps)} | ${formatUsdExactCents(basis.class5Cents)} | ${formatUsdExactCents(basis.class5BonusCents)} |`,
    `| 7-Year Specialty Fixtures & Equipment (§1245) | 200% DB / HY (Table A-1) | ${formatPctFromBps(basis.class7PctBps)} | ${formatUsdExactCents(basis.class7Cents)} | ${formatUsdExactCents(basis.class7BonusCents)} |`,
    `| 15-Year Land Improvements & QIP (§1250${basis.class15QipCents > 0 ? ` · QIP ${formatUsdExactCents(basis.class15QipCents)}` : ""}) | 150% DB / HY (Table A-1) | ${formatPctFromBps(basis.class15PctBps)} | ${formatUsdExactCents(basis.class15Cents)} | ${formatUsdExactCents(basis.class15BonusCents)} |`,
    `| ${config.structuralLife}-Year Structural Real Property (§1250) | SL / MM (${config.structuralLife === 27.5 ? "Table A-6" : "Table A-7a"}) | ${formatPctFromBps(basis.structuralPctBps)} | ${formatUsdExactCents(basis.structuralCents)} | $0.00 |`,
    `| **Total Short-Life Reclassified (Bonus-Eligible)** | **5 / 7 / 15-Yr Combined** | **${formatPctFromBps(basis.shortLifePctBps)}** | **${formatUsdExactCents(basis.shortLifeTotalCents)}** | **${formatUsdExactCents(basis.year1BonusCents)}** |`,
    "",
    "## 2. Executive Tax Shield & NPV Summary",
    "",
    "| Metric | Value |",
    "| --- | ---: |",
    `| Year-1 Baseline Depreciation (${config.structuralLife}-Yr SL) | ${formatUsdExactCents(result.year1BaselineDeprCents)} |`,
    `| **Year-1 Cost Segregation Depreciation (${config.bonusRatePct}% Bonus)** | **${formatUsdExactCents(result.year1CostSegDeprCents)}** |`,
    `| Year-1 Incremental Deduction | ${formatUsdExactCents(result.year1IncrementalDeprCents, true)} |`,
    `| **Year-1 Cash Tax Savings** | **${formatUsdExactCents(result.year1TaxSavingsCents, true)}** |`,
    `| Year-1 Ending Suspended PAL (§469) | ${formatUsdExactCents(result.year1SuspendedPalCents)} |`,
    `| 5-Year Cumulative Tax Savings | ${formatUsdExactCents(result.fiveYearCumulativeTaxSavingsCents, true)} |`,
    `| 40-Year Gross PV Tax Shield (@ ${formatPctFromBps(config.discountRateBps)} Discount) | ${formatUsdExactCents(result.grossPvTaxShieldCents, true)} |`,
    `| Less: Engineering Study Fee | -${formatUsdExactCents(config.studyFeeCents)} |`,
    `| **40-Year Net NPV After Study Fee** | **${formatUsdExactCents(result.netNpvAfterStudyFeeCents, true)}** |`,
    `| **Year-1 Study ROI Multiple** | **${result.studyRoiMultiple.toFixed(1)}x** |`,
    `| 40-Year Cumulative Depreciation (Baseline / CostSeg) | ${formatUsdExactCents(lastRow.baselineCumDeprCents)} / ${formatUsdExactCents(lastRow.costSegCumDeprCents)} |`,
    "",
    "## 3. 6-Scenario Bonus Depreciation Sensitivity (100% → 0%)",
    "",
    formatBonusSensitivityTable(result.bonusScenarios, config.bonusRatePct),
    "",
    "## 4. IRS Form 4562 / Form 3115 Filing Line Tie-Out",
    "",
    "| IRS Form | Line Reference | Description | Method / Convention | Basis (USD) | Deduction (USD) |",
    "| --- | --- | --- | --- | ---: | ---: |",
    ...form4562Lines.map(
      (r) =>
        `| ${r.form} | ${r.line} | ${r.description} | ${r.methodConvention} | ${formatUsdExactCents(r.basisCents)} | ${formatUsdExactCents(r.deductionCents)} |`
    ),
    `| **TOTAL** | **Tie-Out Check** | **${form3115.isLookBack ? "Form 3115 + Ongoing Current-Yr MACRS" : "Year-1 Cost Segregation Total"}** | **${check.form4562VarianceCents === 0 ? "EXACT TIE-OUT ($0.00)" : "VARIANCE"}** | — | **${formatUsdExactCents(result.form4562TotalDeductionCents)}** |`,
    "",
    "## 5. Form 3115 (DCN 7) IRC §481(a) Look-Back Summary",
    ""
  );

  if (!form3115.isLookBack) {
    lines.push(
      `No look-back catch-up required (\`placedInServiceYear ${form3115.placedInServiceYear} === currentTaxYear ${form3115.currentTaxYear}\`). File directly on **Form 4562**.`
    );
  } else {
    lines.push(
      `- **Automatic Method Change:** \`${form3115.dcnCode}\` (${form3115.priorYearsCount} prior years: ${form3115.placedInServiceYear}–${form3115.currentTaxYear - 1})`,
      `- **Prior Allowed Baseline:** ${formatUsdExactCents(form3115.priorAllowedCumCents)} | **Recomputed CostSeg:** ${formatUsdExactCents(form3115.recomputedCostSegCumCents)}`,
      `- **Net IRC §481(a) Adjustment:** **${formatUsdExactCents(form3115.sec481aAdjustmentCents)}** (Favorable Catch-Up Deduction: **${formatUsdExactCents(form3115.favorableCatchUpDeductionCents)}**)`,
      `- **Current Year (${form3115.currentTaxYear}) Total Deduction:** **${formatUsdExactCents(form3115.totalCurrentYearDeductionCents)}** (Est. Cash Tax Saved: **${formatUsdExactCents(form3115.estimatedTotalCurrentYearTaxSavingsCents)}**)`
    );
  }

  lines.push(
    "",
    `## 6. Year-${exitRecapture.exitHoldYears} Exit Recapture (§1245 / §1250) & §1031 Preview (${exitRecapture.exitCalendarYear})`,
    "",
    formatExitRecaptureSummaryTable(config, result)
  );

  return lines.join("\n");
}

function formatBonusSensitivityTable(bonusScenarios, activeRate) {
  const header = [
    "| Bonus Rate | Regime | Year-1 CostSeg Depr. | Year-1 Incremental | Year-1 Tax Savings | 5-Yr Tax Savings | 40-Yr Net NPV | Study ROI |",
    "| :---: | --- | ---: | ---: | ---: | ---: | ---: | ---: |",
  ];
  const rows = bonusScenarios.map((s) => {
    const mark = s.bonusRatePct === activeRate ? `**${s.bonusRatePct}%***` : `${s.bonusRatePct}%`;
    return `| ${mark} | ${s.label} | ${formatUsdExactCents(s.year1CostSegDeprCents)} | ${formatUsdExactCents(s.year1IncrementalDeprCents, true)} | ${formatUsdExactCents(s.year1TaxSavingsCents, true)} | ${formatUsdExactCents(s.fiveYearTaxSavingsCents, true)} | ${formatUsdExactCents(s.netNpvAfterFeeCents, true)} | ${s.studyRoiMultiple.toFixed(1)}x |`;
  });
  return [...header, ...rows].join("\n");
}

export function formatBonusSensitivityMarkdown(config, result) {
  return [
    `# 6-Scenario Bonus Depreciation Sensitivity (100% → 0%) — ${config.propertyName}`,
    "",
    `- **Depreciable Basis:** ${formatUsdExactCents(result.basis.depreciableBasisCents)} | **Short-Life Eligible:** ${formatUsdExactCents(result.basis.bonusEligibleCents)} (${formatPctFromBps(result.basis.shortLifePctBps)}) | **Active Scenario:** \`${config.bonusRatePct}%\` (marked with \`*\`)`,
    `- **Combined Marginal Rate:** \`${formatPctFromBps(result.combinedMarginalRateBps, 2)}\` | **Discount Rate:** \`${formatPctFromBps(config.discountRateBps)}\` | **Study Fee:** ${formatUsdExactCents(config.studyFeeCents)}`,
    "",
    formatBonusSensitivityTable(result.bonusScenarios, config.bonusRatePct),
  ].join("\n");
}

export function formatScheduleMarkdown(config, result, maxYears = SCHEDULE_YEARS) {
  const count = Math.max(1, Math.min(SCHEDULE_YEARS, maxYears));
  const rows = result.schedule.slice(0, count);
  const lastRow = result.schedule[SCHEDULE_YEARS - 1];
  const check = verifyBasisConservation(result);

  return [
    `# ${count}-Year MACRS Depreciation & NPV Tax Shield Schedule — ${config.propertyName}`,
    "",
    `- **Depreciable Basis:** ${formatUsdExactCents(result.basis.depreciableBasisCents)} | **Bonus:** \`${config.bonusRatePct}%\` | **40-Yr Conservation:** \`${formatUsdExactCents(check.costSegVarianceCents)}\` (**${check.passed ? "EXACT $0.00" : "MISMATCH"}**)`,
    `- **40-Yr Totals:** Baseline ${formatUsdExactCents(lastRow.baselineCumDeprCents)} | CostSeg ${formatUsdExactCents(lastRow.costSegCumDeprCents)} | Net NPV ${formatUsdExactCents(result.netNpvAfterStudyFeeCents, true)}`,
    "",
    "| Yr | Cal Yr | Baseline SL | 5-Yr | 7-Yr | 15-Yr | Structural | CostSeg Total | Delta Depr. | Annual Tax Shield | Cum. PV Shield | End PAL |",
    "| :---: | :---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |",
    ...rows.map(
      (r) =>
        `| ${r.yearIndex} | ${r.calendarYear} | ${formatUsdExactCents(r.baselineDeprCents)} | ${formatUsdExactCents(r.costSeg5YrCents)} | ${formatUsdExactCents(r.costSeg7YrCents)} | ${formatUsdExactCents(r.costSeg15YrCents)} | ${formatUsdExactCents(r.costSegStructuralCents)} | ${formatUsdExactCents(r.costSegTotalCents)} | ${formatUsdExactCents(r.incrementalDeprCents, true)} | ${formatUsdExactCents(r.annualTaxSavingsCents, true)} | ${formatUsdExactCents(r.cumulativePvTaxSavingsCents, true)} | ${formatUsdExactCents(r.suspendedPalEndingCents)} |`
    ),
  ].join("\n");
}

export function formatForm3115Markdown(config, result) {
  const f = result.form3115;
  const lines = [
    `# IRS Form 3115 (DCN 7) IRC §481(a) Look-Back Analysis — ${config.propertyName}`,
    "",
    `- **Automatic Change Code:** \`${f.dcnCode}\``,
    `- **Placed in Service:** \`${f.placedInServiceYear}-${String(config.placedInServiceMonth).padStart(2, "0")}\` | **Current Tax Year:** \`${f.currentTaxYear}\` | **Prior Years:** \`${f.priorYearsCount}\` | **Bonus Rate:** \`${config.bonusRatePct}%\``,
    "",
  ];

  if (!f.isLookBack) {
    lines.push(
      `> **Current-Year Acquisition (Not a Look-Back Study):** \`placedInServiceYear (${f.placedInServiceYear}) >= currentTaxYear (${f.currentTaxYear})\`. No Form 3115 §481(a) catch-up adjustment applies; claim deductions directly on **Form 4562** (Year-1 CostSeg Total: **${formatUsdExactCents(result.year1CostSegDeprCents)}**).`
    );
    return lines.join("\n");
  }

  lines.push(
    "| Form 3115 Summary Item | Amount (USD) |",
    "| --- | ---: |",
    `| Prior Allowed Baseline Depreciation (${f.placedInServiceYear}–${f.currentTaxYear - 1}) | ${formatUsdExactCents(f.priorAllowedCumCents)} |`,
    `| Recomputed Allowable Cost Segregation Depreciation | ${formatUsdExactCents(f.recomputedCostSegCumCents)} |`,
    `| **Net IRC §481(a) Adjustment (Part IV, Line 26)** | **${formatUsdExactCents(f.sec481aAdjustmentCents)}** |`,
    `| **Favorable Single-Year Catch-Up Deduction** | **${formatUsdExactCents(f.favorableCatchUpDeductionCents)}** |`,
    `| Current-Year (${f.currentTaxYear}) Ongoing Reclassified MACRS | ${formatUsdExactCents(f.currentYearOngoingCostSegCents)} |`,
    `| **Total ${f.currentTaxYear} Combined Deduction (Form 3115 + Form 4562)** | **${formatUsdExactCents(f.totalCurrentYearDeductionCents)}** |`,
    `| Estimated Cash Tax Savings on §481(a) Catch-Up | ${formatUsdExactCents(f.estimatedCatchUpTaxSavingsCents)} |`,
    `| **Estimated Total ${f.currentTaxYear} Cash Tax Savings** | **${formatUsdExactCents(f.estimatedTotalCurrentYearTaxSavingsCents)}** |`,
    "",
    "## Prior-Year Reconciliation Schedule",
    "",
    "| Year # | Calendar Year | Prior Allowed (Baseline) | Recomputed (CostSeg) | Yearly §481(a) Diff |",
    "| :---: | :---: | ---: | ---: | ---: |",
    ...f.priorYearRows.map(
      (r) =>
        `| ${r.yearIndex} | ${r.calendarYear} | ${formatUsdExactCents(r.priorAllowedBaselineCents)} | ${formatUsdExactCents(r.recomputedCostSegCents)} | ${formatUsdExactCents(r.yearlyDifferenceCents)} |`
    )
  );

  return lines.join("\n");
}

function formatExitRecaptureSummaryTable(config, result) {
  const ex = result.exitRecapture;
  return [
    "| Exit Metric / Tax Bucket | Baseline (No CostSeg) | Cost Segregation | Delta / Notes |",
    "| --- | ---: | ---: | --- |",
    `| Projected Gross Sale Price (Yr ${ex.exitHoldYears}, ${ex.exitCalendarYear}) | ${formatUsdExactCents(ex.projectedGrossSaleCents)} | ${formatUsdExactCents(ex.projectedGrossSaleCents)} | ${formatPctFromBps(config.annualAppreciationBps)}/yr appreciation |`,
    `| Net Sale Proceeds (after ${formatPctFromBps(config.sellingCostsBps)} selling costs) | ${formatUsdExactCents(ex.netSaleProceedsCents)} | ${formatUsdExactCents(ex.netSaleProceedsCents)} | Selling costs ${formatUsdExactCents(ex.sellingCostsCents)} |`,
    `| Accumulated Depreciation Through Exit | ${formatUsdExactCents(ex.baselineCumDeprCents)} | ${formatUsdExactCents(ex.costSegCumDeprCents)} | ${formatUsdExactCents(ex.costSegCumDeprCents - ex.baselineCumDeprCents, true)} |`,
    `| Adjusted Tax Basis at Exit | ${formatUsdExactCents(ex.baselineAdjustedBasisCents)} | ${formatUsdExactCents(ex.costSegAdjustedBasisCents)} | Lower basis by extra depr. |`,
    `| Total Realized Gain at Exit | ${formatUsdExactCents(ex.baselineTotalGainCents)} | ${formatUsdExactCents(ex.costSegTotalGainCents)} | Reconciles 100% across buckets |`,
    `| §1245 Ordinary Recapture (5/7-Yr @ ${formatPctFromBps(result.combinedMarginalRateBps, 2)}) | $0.00 | ${formatUsdExactCents(ex.sec1245OrdinaryRecaptureCents)} | ${formatPctFromBps(config.sec1245RecaptureShareBps, 0)} personal property allocation |`,
    `| §1250 Accelerated Excess Ordinary (15-Yr > SL) | $0.00 | ${formatUsdExactCents(ex.sec1250AcceleratedExcessOrdinaryCents)} | IRC §1250(a)/(b) ordinary rate |`,
    `| Unrecaptured §1250 Gain (25% Fed Cap → ${formatPctFromBps(result.effective1250RateBps, 2)}) | ${formatUsdExactCents(ex.baselineUnrecaptured1250Cents)} | ${formatUsdExactCents(ex.costSegUnrecaptured1250Cents)} | Structural + 15-Yr SL equiv. |`,
    `| Long-Term Capital Gain (@ ${formatPctFromBps(result.effectiveCapGainRateBps, 2)}) | ${formatUsdExactCents(ex.baselineLtcgCents)} | ${formatUsdExactCents(ex.costSegLtcgCents)} | Pure price appreciation |`,
    `| Suspended PAL Released at Exit (§469(g)) | $0.00 | ${formatUsdExactCents(ex.suspendedPalReleasedAtExitCents)} | Offsets exit tax if taxable sale |`,
    `| **Total Exit Tax (Taxable Sale)** | **${formatUsdExactCents(ex.baselineExitTaxCents)}** | **${formatUsdExactCents(ex.costSegExitTaxCents)}** | **${formatUsdExactCents(ex.incrementalExitTaxCents, true)}** nominal (${formatUsdExactCents(ex.pvIncrementalExitTaxCents, true)} PV) |`,
    `| **Net NPV (Taxable Sale After Study Fee)** | — | **${formatUsdExactCents(ex.netNpvTaxableSaleCents, true)}** | Shield PV ${formatUsdExactCents(ex.pvTaxShieldThroughExitCents)} − Fee − Exit Tax PV |`,
    `| **§1031 Full Deferral Net NPV** | — | **${formatUsdExactCents(ex.netNpvWith1031FullDeferralCents, true)}** | Defers ${formatUsdExactCents(ex.sec1031DeferredTaxCents)} exit tax |`,
    `| **§1031 Conservative (§1245 Boot) Net NPV** | — | **${formatUsdExactCents(ex.netNpvWith1031ConservativeBootCents, true)}** | Potential post-TCJA §1245 boot tax ${formatUsdExactCents(ex.sec1031PotentialBootTaxCents)} |`,
  ].join("\n");
}

export function formatExitRecaptureMarkdown(config, result) {
  const ex = result.exitRecapture;
  return [
    `# Year-${ex.exitHoldYears} Exit Recapture (§1245 / §1250) & §1031 Exchange — ${config.propertyName}`,
    "",
    `- **Hold Period:** \`${ex.exitHoldYears} Years\` (Exit \`${ex.exitCalendarYear}\`) | **Ordinary Rate:** \`${formatPctFromBps(result.combinedMarginalRateBps, 2)}\` | **Unrecaptured §1250 Rate:** \`${formatPctFromBps(result.effective1250RateBps, 2)}\` | **LTCG Rate:** \`${formatPctFromBps(result.effectiveCapGainRateBps, 2)}\``,
    "",
    formatExitRecaptureSummaryTable(config, result),
  ].join("\n");
}

export function formatPresetsMarkdown(presets) {
  return [
    "# Built-In IRS Cost Segregation ATG Property Presets (8)",
    "",
    "| Preset ID | Aliases | Structural Life | Purchase Price | Land % | Short-Life % | Tax Status | Description |",
    "| --- | --- | :---: | ---: | ---: | ---: | --- | --- |",
    ...presets.map((p) => {
      const shortBps = p.components.reduce((acc, c) => acc + c.pctBps, 0);
      return `| \`${p.id}\` | ${p.aliases.map((a) => `\`${a}\``).join(", ")} | ${p.config.structuralLife}-Yr | ${formatUsdExactCents(p.config.purchasePriceCents)} | ${formatPctFromBps(p.config.landPctBps)} | ${formatPctFromBps(shortBps)} | \`${p.config.taxStatus}\` | ${p.label} |`;
    }),
  ].join("\n");
}

export function formatScheduleCsv(result) {
  const header = [
    "year_index",
    "calendar_year",
    "baseline_depr_usd",
    "costseg_5yr_usd",
    "costseg_7yr_usd",
    "costseg_15yr_usd",
    "costseg_structural_usd",
    "costseg_bonus_usd",
    "costseg_total_usd",
    "incremental_depr_usd",
    "usable_incremental_deduction_usd",
    "suspended_pal_ending_usd",
    "annual_tax_savings_usd",
    "cumulative_tax_savings_usd",
    "pv_tax_savings_usd",
    "cumulative_pv_tax_savings_usd",
    "baseline_cum_depr_usd",
    "costseg_cum_depr_usd",
  ];
  const rows = result.schedule.map((r) => [
    r.yearIndex,
    r.calendarYear,
    centsToDecimal(r.baselineDeprCents),
    centsToDecimal(r.costSeg5YrCents),
    centsToDecimal(r.costSeg7YrCents),
    centsToDecimal(r.costSeg15YrCents),
    centsToDecimal(r.costSegStructuralCents),
    centsToDecimal(r.costSegBonusCents),
    centsToDecimal(r.costSegTotalCents),
    centsToDecimal(r.incrementalDeprCents),
    centsToDecimal(r.usableIncrementalDeductionCents),
    centsToDecimal(r.suspendedPalEndingCents),
    centsToDecimal(r.annualTaxSavingsCents),
    centsToDecimal(r.cumulativeTaxSavingsCents),
    centsToDecimal(r.pvTaxSavingsCents),
    centsToDecimal(r.cumulativePvTaxSavingsCents),
    centsToDecimal(r.baselineCumDeprCents),
    centsToDecimal(r.costSegCumDeprCents),
  ]);
  return [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\n");
}

export function formatBonusSensitivityCsv(result) {
  const header = [
    "bonus_rate_pct",
    "label",
    "year1_costseg_depr_usd",
    "year1_incremental_depr_usd",
    "year1_tax_savings_usd",
    "five_year_tax_savings_usd",
    "net_npv_after_fee_usd",
    "study_roi_multiple",
  ];
  const rows = result.bonusScenarios.map((s) => [
    s.bonusRatePct,
    s.label,
    centsToDecimal(s.year1CostSegDeprCents),
    centsToDecimal(s.year1IncrementalDeprCents),
    centsToDecimal(s.year1TaxSavingsCents),
    centsToDecimal(s.fiveYearTaxSavingsCents),
    centsToDecimal(s.netNpvAfterFeeCents),
    s.studyRoiMultiple.toFixed(1),
  ]);
  return [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\n");
}

export function formatForm3115Csv(result) {
  const header = [
    "year_index",
    "calendar_year",
    "prior_allowed_baseline_usd",
    "recomputed_costseg_usd",
    "yearly_sec481a_diff_usd",
  ];
  const rows = result.form3115.priorYearRows.map((r) => [
    r.yearIndex,
    r.calendarYear,
    centsToDecimal(r.priorAllowedBaselineCents),
    centsToDecimal(r.recomputedCostSegCents),
    centsToDecimal(r.yearlyDifferenceCents),
  ]);
  return [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\n");
}

export function formatExitRecaptureCsv(result) {
  const ex = result.exitRecapture;
  const header = ["metric", "amount_usd"];
  const rows = [
    ["exit_hold_years", ex.exitHoldYears],
    ["exit_calendar_year", ex.exitCalendarYear],
    ["projected_gross_sale_usd", centsToDecimal(ex.projectedGrossSaleCents)],
    ["selling_costs_usd", centsToDecimal(ex.sellingCostsCents)],
    ["net_sale_proceeds_usd", centsToDecimal(ex.netSaleProceedsCents)],
    ["baseline_cum_depr_usd", centsToDecimal(ex.baselineCumDeprCents)],
    ["baseline_exit_tax_usd", centsToDecimal(ex.baselineExitTaxCents)],
    ["costseg_cum_depr_usd", centsToDecimal(ex.costSegCumDeprCents)],
    ["sec1245_ordinary_recapture_usd", centsToDecimal(ex.sec1245OrdinaryRecaptureCents)],
    ["sec1250_accelerated_excess_ordinary_usd", centsToDecimal(ex.sec1250AcceleratedExcessOrdinaryCents)],
    ["costseg_unrecaptured_1250_usd", centsToDecimal(ex.costSegUnrecaptured1250Cents)],
    ["costseg_ltcg_usd", centsToDecimal(ex.costSegLtcgCents)],
    ["suspended_pal_released_at_exit_usd", centsToDecimal(ex.suspendedPalReleasedAtExitCents)],
    ["costseg_exit_tax_usd", centsToDecimal(ex.costSegExitTaxCents)],
    ["incremental_exit_tax_usd", centsToDecimal(ex.incrementalExitTaxCents)],
    ["pv_incremental_exit_tax_usd", centsToDecimal(ex.pvIncrementalExitTaxCents)],
    ["pv_tax_shield_through_exit_usd", centsToDecimal(ex.pvTaxShieldThroughExitCents)],
    ["net_npv_taxable_sale_usd", centsToDecimal(ex.netNpvTaxableSaleCents)],
    ["sec1031_deferred_tax_usd", centsToDecimal(ex.sec1031DeferredTaxCents)],
    ["sec1031_potential_1245_boot_usd", centsToDecimal(ex.sec1031Potential1245BootCents)],
    ["sec1031_potential_boot_tax_usd", centsToDecimal(ex.sec1031PotentialBootTaxCents)],
    ["net_npv_with_1031_full_deferral_usd", centsToDecimal(ex.netNpvWith1031FullDeferralCents)],
    ["net_npv_with_1031_conservative_boot_usd", centsToDecimal(ex.netNpvWith1031ConservativeBootCents)],
  ];
  return [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\n");
}

export function formatPresetsCsv(presets) {
  const header = [
    "id",
    "aliases",
    "label",
    "structural_life_years",
    "purchase_price_usd",
    "land_pct",
    "short_life_pct",
    "tax_status",
  ];
  const rows = presets.map((p) => {
    const shortBps = p.components.reduce((acc, c) => acc + c.pctBps, 0);
    return [
      p.id,
      p.aliases.join("|"),
      p.label,
      p.config.structuralLife,
      centsToDecimal(p.config.purchasePriceCents),
      (p.config.landPctBps / 100).toFixed(2),
      (shortBps / 100).toFixed(2),
      p.config.taxStatus,
    ];
  });
  return [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\n");
}
