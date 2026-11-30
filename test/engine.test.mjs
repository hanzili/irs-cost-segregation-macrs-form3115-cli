import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import {
  BONUS_SCENARIO_LIST,
  MACRS_15YR_PPM,
  MACRS_275_YR1_PPM,
  MACRS_39_YR1_PPM,
  MACRS_5YR_PPM,
  MACRS_7YR_PPM,
  PROPERTY_PRESETS,
  SCHEDULE_YEARS,
  VALID_BONUS_RATES,
  build15YrStraightLineSchedule,
  buildShortLifeMacrsSchedule,
  buildStructuralSchedule,
  clonePresetPayload,
  findPreset,
  formatBonusSensitivityCsv,
  formatExitRecaptureCsv,
  formatForm3115Csv,
  formatPctFromBps,
  formatPresetsCsv,
  formatScheduleCsv,
  formatUsdExactCents,
  formatUsdFromCents,
  getPresetById,
  getSuggestedBonusForYear,
  runCostSegEngine,
  verifyBasisConservation,
} from "../src/index.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const CLI_PATH = path.join(REPO_ROOT, "bin", "cli.mjs");
const SAMPLES_DIR = path.join(REPO_ROOT, "samples");

const sum = (arr) => arr.reduce((a, b) => a + b, 0);

function runCli(args, options = {}) {
  return spawnSync(process.execPath, [CLI_PATH, ...args], {
    cwd: REPO_ROOT,
    encoding: "utf8",
    ...options,
  });
}

describe("1. IRS Pub. 946 MACRS Tables & Exact Integer-Cent Conservation", () => {
  it("loads all 8 IRS ATG property presets and reconciles every preset to the exact cent across 40 years", () => {
    assert.equal(PROPERTY_PRESETS.length, 8);
    for (const preset of PROPERTY_PRESETS) {
      const res = runCostSegEngine(preset.config, preset.components);
      const check = verifyBasisConservation(res);
      assert.equal(res.basis.reconciledToCent, true, preset.id);
      assert.equal(res.basis.overAllocatedWarning, false, preset.id);
      assert.equal(check.passed, true, preset.id);
      assert.equal(check.baselineVarianceCents, 0, preset.id);
      assert.equal(check.costSegVarianceCents, 0, preset.id);
      assert.equal(check.form4562VarianceCents, 0, preset.id);
      assert.equal(
        res.basis.landBasisCents + res.basis.depreciableBasisCents,
        res.basis.totalBasisCents
      );
      assert.equal(
        res.basis.class5Cents +
          res.basis.class7Cents +
          res.basis.class15Cents +
          res.basis.structuralCents,
        res.basis.depreciableBasisCents
      );
      const last = res.schedule[SCHEDULE_YEARS - 1];
      assert.equal(last.baselineCumDeprCents, res.basis.depreciableBasisCents);
      assert.equal(last.costSegCumDeprCents, res.basis.depreciableBasisCents);
    }
  });

  it("IRS Pub. 946 Table A-1 5-yr, 7-yr, and 15-yr PPM tables each sum to 1,000,000 ppm", () => {
    assert.equal(sum([...MACRS_5YR_PPM]), 1_000_000);
    assert.equal(sum([...MACRS_7YR_PPM]), 1_000_000);
    assert.equal(sum([...MACRS_15YR_PPM]), 1_000_000);
    assert.equal(MACRS_5YR_PPM.length, 6);
    assert.equal(MACRS_7YR_PPM.length, 8);
    assert.equal(MACRS_15YR_PPM.length, 16);
  });

  it("IRS Pub. 946 Table A-6 & A-7a contain strictly decreasing Year-1 monthly rates for Months 1..12", () => {
    assert.equal(MACRS_275_YR1_PPM.length, 12);
    assert.equal(MACRS_39_YR1_PPM.length, 12);
    for (let i = 0; i < 11; i++) {
      assert.ok(MACRS_275_YR1_PPM[i] > MACRS_275_YR1_PPM[i + 1]);
      assert.ok(MACRS_39_YR1_PPM[i] > MACRS_39_YR1_PPM[i + 1]);
    }
    assert.equal(MACRS_39_YR1_PPM[0], 24610); // 2.461% Month 1
  });

  it("buildShortLifeMacrsSchedule reconciles odd-cent bases to the exact cent for 5-yr, 7-yr, and 15-yr", () => {
    const basis = 12_345_679; // $123,456.79
    const s5 = buildShortLifeMacrsSchedule(basis, MACRS_5YR_PPM);
    const s7 = buildShortLifeMacrsSchedule(basis, MACRS_7YR_PPM);
    const s15 = buildShortLifeMacrsSchedule(basis, MACRS_15YR_PPM);

    assert.equal(sum(s5), basis);
    assert.equal(s5[0], Math.round(basis * 0.2));
    assert.ok(s5[5] > 0);
    assert.equal(s5[6], 0);

    assert.equal(sum(s7), basis);
    assert.ok(s7[7] > 0);
    assert.equal(s7[8], 0);

    assert.equal(sum(s15), basis);
    assert.ok(s15[15] > 0);
    assert.equal(s15[16], 0);
  });

  it("build15YrStraightLineSchedule reconciles odd-cent basis exactly with half-year convention", () => {
    const basis = 98_765_431;
    const sl = build15YrStraightLineSchedule(basis);
    assert.equal(sum(sl), basis);
    assert.equal(sl[0], Math.round(basis / 30));
    assert.equal(sl[1], Math.round(basis / 15));
    assert.equal(sl[16], 0);
  });

  it("Table A-6 27.5-Yr Residential Mid-Month reconciles exactly for all 12 placed-in-service months", () => {
    const basis = 197_432_189;
    for (let m = 1; m <= 12; m++) {
      const sched = buildStructuralSchedule(basis, 27.5, m);
      assert.equal(sum(sched), basis, `Month ${m}`);
      assert.equal(
        sched[0],
        Math.round((basis * MACRS_275_YR1_PPM[m - 1]) / 1_000_000)
      );
      if (m <= 6) {
        assert.equal(sched[28], 0);
      } else {
        assert.ok(sched[28] > 0);
      }
      assert.equal(sched[29], 0);
    }
  });

  it("Table A-7a 39-Yr Nonresidential Mid-Month reconciles exactly for all 12 placed-in-service months", () => {
    const basis = 311_222_337;
    for (let m = 1; m <= 12; m++) {
      const sched = buildStructuralSchedule(basis, 39, m);
      assert.equal(sum(sched), basis, `Month ${m}`);
      assert.equal(
        sched[0],
        Math.round((basis * MACRS_39_YR1_PPM[m - 1]) / 1_000_000)
      );
      assert.ok(sched[39] > 0);
    }
  });

  it("handles zero basis cleanly without NaN or division by zero", () => {
    const preset = getPresetById("multifamily_275");
    const res = runCostSegEngine(
      { ...preset.config, purchasePriceCents: 0, closingCostsCents: 0 },
      preset.components
    );
    assert.equal(res.basis.totalBasisCents, 0);
    assert.equal(res.basis.depreciableBasisCents, 0);
    assert.equal(res.year1CostSegDeprCents, 0);
    assert.equal(res.year1TaxSavingsCents, 0);
    assert.equal(Number.isNaN(res.studyRoiMultiple), false);
    assert.equal(verifyBasisConservation(res).passed, true);
  });

  it("flags overAllocatedWarning and fails verifyBasisConservation when components exceed 100%", () => {
    const preset = getPresetById("multifamily_275");
    const bloated = [
      { ...preset.components[0], pctBps: 6000 },
      { ...preset.components[1], pctBps: 5000 },
    ];
    const res = runCostSegEngine(preset.config, bloated);
    assert.equal(res.basis.overAllocatedWarning, true);
    assert.equal(res.basis.reconciledToCent, false);
    assert.equal(res.basis.structuralCents, 0);
    assert.equal(verifyBasisConservation(res).passed, false);
  });

  it("triggers IRS land audit alerts when land < 10% or > 40% and clears between 10% and 40%", () => {
    const preset = getPresetById("multifamily_275");
    const low = runCostSegEngine({ ...preset.config, landPctBps: 800 }, preset.components);
    const normal = runCostSegEngine({ ...preset.config, landPctBps: 2000 }, preset.components);
    const high = runCostSegEngine({ ...preset.config, landPctBps: 4500 }, preset.components);

    assert.match(low.basis.landAuditAlert, /below 10%/);
    assert.equal(normal.basis.landAuditAlert, null);
    assert.match(high.basis.landAuditAlert, /above 40%/);
  });
});

describe("2. Bonus Depreciation Sensitivity, Tax Rates, REPS/STR/§469 PAL & NPV", () => {
  it("100% bonus writes off 100% of 5/7/15-Yr basis in Year 1 leaving only structural in Year 2+", () => {
    const preset = getPresetById("multifamily_275");
    const res = runCostSegEngine({ ...preset.config, bonusRatePct: 100 }, preset.components);
    assert.equal(res.basis.year1BonusCents, res.basis.shortLifeTotalCents);
    assert.equal(res.schedule[0].costSegBonusCents, res.basis.shortLifeTotalCents);
    assert.equal(res.schedule[1].costSeg5YrCents, 0);
    assert.equal(res.schedule[1].costSeg7YrCents, 0);
    assert.equal(res.schedule[1].costSeg15YrCents, 0);
    assert.equal(res.schedule[1].costSegTotalCents, res.schedule[1].costSegStructuralCents);
  });

  it("0% bonus applies pure MACRS Table A-1 Year-1 rates with zero bonus allowance", () => {
    const preset = getPresetById("multifamily_275");
    const res = runCostSegEngine({ ...preset.config, bonusRatePct: 0 }, preset.components);
    assert.equal(res.basis.year1BonusCents, 0);
    assert.equal(res.schedule[0].costSegBonusCents, 0);
    assert.equal(
      res.schedule[0].costSeg5YrCents,
      Math.round((res.basis.class5Cents * MACRS_5YR_PPM[0]) / 1_000_000)
    );
    assert.equal(
      res.schedule[0].costSeg7YrCents,
      Math.round((res.basis.class7Cents * MACRS_7YR_PPM[0]) / 1_000_000)
    );
    assert.equal(
      res.schedule[0].costSeg15YrCents,
      Math.round((res.basis.class15Cents * MACRS_15YR_PPM[0]) / 1_000_000)
    );
  });

  it("60% partial bonus applies Year-1 MACRS solely to the remaining 40% non-bonus basis", () => {
    const preset = getPresetById("industrial_warehouse");
    const res = runCostSegEngine({ ...preset.config, bonusRatePct: 60 }, preset.components);
    const rem5 = res.basis.class5Cents - res.basis.class5BonusCents;
    const expectedYr1_5 =
      res.basis.class5BonusCents + Math.round((rem5 * MACRS_5YR_PPM[0]) / 1_000_000);
    assert.equal(res.schedule[0].costSeg5YrCents, expectedYr1_5);
    assert.equal(verifyBasisConservation(res).passed, true);
  });

  it("generates all 6 bonus sensitivity scenarios (100% -> 0%) with strictly decreasing Year-1 deductions", () => {
    const preset = getPresetById("industrial_warehouse");
    const res = runCostSegEngine(preset.config, preset.components);
    assert.equal(res.bonusScenarios.length, 6);
    assert.deepEqual(
      res.bonusScenarios.map((s) => s.bonusRatePct),
      [...VALID_BONUS_RATES]
    );
    assert.equal(BONUS_SCENARIO_LIST.length, 6);
    for (let i = 0; i < res.bonusScenarios.length - 1; i++) {
      assert.ok(
        res.bonusScenarios[i].year1CostSegDeprCents >
          res.bonusScenarios[i + 1].year1CostSegDeprCents
      );
      assert.ok(
        res.bonusScenarios[i].year1TaxSavingsCents >
          res.bonusScenarios[i + 1].year1TaxSavingsCents
      );
    }
  });

  it("computes combined marginal rate accurately with and without 3.8% NIIT", () => {
    const preset = getPresetById("multifamily_275");
    const noNiit = runCostSegEngine(
      { ...preset.config, federalRateBps: 3700, stateRateBps: 500, includeNiit: false },
      preset.components
    );
    const withNiit = runCostSegEngine(
      { ...preset.config, federalRateBps: 3700, stateRateBps: 500, includeNiit: true },
      preset.components
    );
    assert.equal(noNiit.combinedMarginalRateBps, 4200);
    assert.equal(withNiit.combinedMarginalRateBps, 4580);
    assert.ok(withNiit.year1TaxSavingsCents > noNiit.year1TaxSavingsCents);
  });

  it("caps Federal Unrecaptured §1250 rate at 25% for 37% bracket and preserves 22% bracket", () => {
    const preset = getPresetById("multifamily_275");
    const high = runCostSegEngine(
      { ...preset.config, federalRateBps: 3700, stateRateBps: 500, includeNiit: false },
      preset.components
    );
    const low = runCostSegEngine(
      { ...preset.config, federalRateBps: 2200, stateRateBps: 500, includeNiit: false },
      preset.components
    );
    assert.equal(high.effective1250RateBps, 3000);
    assert.equal(low.effective1250RateBps, 2700);
  });

  it("REPS and STR 7-Day Loophole allow full Year-1 deduction with zero suspended PAL", () => {
    const preset = getPresetById("str_airbnb_39");
    const strRes = runCostSegEngine(
      { ...preset.config, taxStatus: "str_loophole", annualPassiveIncomeCents: 0 },
      preset.components
    );
    const repsRes = runCostSegEngine(
      { ...preset.config, taxStatus: "reps_active", annualPassiveIncomeCents: 0 },
      preset.components
    );
    assert.equal(strRes.year1SuspendedPalCents, 0);
    assert.equal(repsRes.year1SuspendedPalCents, 0);
    assert.equal(strRes.year1TaxSavingsCents, repsRes.year1TaxSavingsCents);
  });

  it("IRC §469 passive mode caps Year-1 deduction at passive income and carries forward suspended PAL", () => {
    const preset = getPresetById("multifamily_275");
    const passiveCap = 5_000_000;
    const res = runCostSegEngine(
      { ...preset.config, taxStatus: "passive_469", annualPassiveIncomeCents: passiveCap },
      preset.components
    );
    assert.equal(res.schedule[0].usableIncrementalDeductionCents, passiveCap);
    assert.equal(res.year1SuspendedPalCents, res.year1IncrementalDeprCents - passiveCap);
    assert.ok(res.schedule[1].suspendedPalEndingCents < res.schedule[0].suspendedPalEndingCents);
  });

  it("IRC §469 passive mode with $0 passive income suspends 100% of Year-1 incremental deduction and absorbs it in crossover years", () => {
    const preset = getPresetById("multifamily_275");
    const res = runCostSegEngine(
      { ...preset.config, bonusRatePct: 100, taxStatus: "passive_469", annualPassiveIncomeCents: 0 },
      preset.components
    );
    assert.equal(res.year1TaxSavingsCents, 0);
    assert.equal(res.year1SuspendedPalCents, res.year1IncrementalDeprCents);
    assert.equal(res.schedule[29].suspendedPalEndingCents, 0);
  });

  it("computes positive NPV and Study ROI multiple for active investors when discount rate > 0", () => {
    const preset = getPresetById("multifamily_275");
    const res = runCostSegEngine(preset.config, preset.components);
    assert.ok(res.grossPvTaxShieldCents > 0);
    assert.equal(
      res.netNpvAfterStudyFeeCents,
      res.grossPvTaxShieldCents - preset.config.studyFeeCents
    );
    assert.ok(res.netNpvAfterStudyFeeCents > 0);
    assert.ok(res.studyRoiMultiple > 10);
  });

  it("with 0% discount rate, cumulative 40-year tax savings net to ~0 (pure timing benefit)", () => {
    const preset = getPresetById("multifamily_275");
    const res = runCostSegEngine({ ...preset.config, discountRateBps: 0 }, preset.components);
    const finalRow = res.schedule[SCHEDULE_YEARS - 1];
    assert.ok(Math.abs(finalRow.cumulativeTaxSavingsCents) < 500);
    assert.ok(Math.abs(res.grossPvTaxShieldCents) < 500);
  });

  it("tracks QIP basis separately inside 15-Year class for retail_restaurant preset", () => {
    const retail = getPresetById("retail_restaurant");
    const res = runCostSegEngine(retail.config, retail.components);
    assert.ok(res.basis.class15QipCents > 0);
    assert.ok(res.basis.class15QipCents <= res.basis.class15Cents);
  });
});

describe("3. Form 3115 (DCN 7) IRC §481(a), Form 4562 Tie-Out & Exit Recapture / §1031", () => {
  it("Form 3115 reports isLookBack = false when currentTaxYear === placedInServiceYear", () => {
    const preset = getPresetById("multifamily_275");
    const res = runCostSegEngine(
      { ...preset.config, placedInServiceYear: 2026, currentTaxYear: 2026 },
      preset.components
    );
    assert.equal(res.form3115.isLookBack, false);
    assert.equal(res.form3115.priorYearsCount, 0);
    assert.equal(res.form3115.sec481aAdjustmentCents, 0);
    assert.equal(res.form3115.favorableCatchUpDeductionCents, 0);
    assert.equal(res.form3115.priorYearRows.length, 0);
  });

  it("Form 3115 (DCN 7) computes exact negative §481(a) catch-up for 2022 acquisition filed in 2026", () => {
    const preset = getPresetById("multifamily_275");
    const res = runCostSegEngine(
      { ...preset.config, placedInServiceYear: 2022, currentTaxYear: 2026, bonusRatePct: 100 },
      preset.components
    );
    assert.equal(res.form3115.isLookBack, true);
    assert.equal(res.form3115.priorYearsCount, 4);
    assert.equal(res.form3115.priorYearRows.length, 4);
    assert.match(res.form3115.dcnCode, /DCN 7/);
    assert.ok(res.form3115.sec481aAdjustmentCents < 0);
    assert.equal(
      res.form3115.favorableCatchUpDeductionCents,
      -res.form3115.sec481aAdjustmentCents
    );
    assert.equal(
      res.form3115.totalCurrentYearDeductionCents,
      res.form3115.favorableCatchUpDeductionCents +
        res.form3115.currentYearOngoingCostSegCents
    );
  });

  it("reproduces the exact $4.5M 2024->2026 Form 3115 DCN 7 catch-up (-$709,812.00) from sample fixture", () => {
    const fixture = JSON.parse(
      fs.readFileSync(path.join(SAMPLES_DIR, "commercial-lookback-3115.json"), "utf8")
    );
    const res = runCostSegEngine(fixture.config, fixture.components);
    assert.equal(res.basis.depreciableBasisCents, 360_000_000);
    assert.equal(res.form3115.priorAllowedCumCents, 18_090_000); // $180,900.00
    assert.equal(res.form3115.recomputedCostSegCumCents, 89_071_200); // $890,712.00
    assert.equal(res.form3115.sec481aAdjustmentCents, -70_981_200); // -$709,812.00
    assert.equal(res.form3115.currentYearOngoingCostSegCents, 12_853_728); // $128,537.28
    assert.equal(res.form3115.totalCurrentYearDeductionCents, 83_834_928); // $838,349.28
    assert.equal(res.form4562TotalDeductionCents, 83_834_928);
    assert.equal(verifyBasisConservation(res).passed, true);
  });

  it("Form 4562 lines tie out to exact Year-1 CostSeg total for current-year acquisition", () => {
    const preset = getPresetById("retail_restaurant");
    const res = runCostSegEngine(
      { ...preset.config, placedInServiceYear: 2026, currentTaxYear: 2026, bonusRatePct: 60 },
      preset.components
    );
    assert.equal(res.form4562TotalDeductionCents, res.year1CostSegDeprCents);
    assert.ok(res.form4562Lines.some((l) => l.line.includes("Line 14")));
    assert.ok(res.form4562Lines.some((l) => l.line.includes("Line 19b")));
    assert.ok(res.form4562Lines.some((l) => l.line.includes("Line 19f")));
    assert.ok(res.form4562Lines.some((l) => l.line.includes("Line 19i")));
  });

  it("Form 4562 uses Part III Line 19h for 27.5-Yr residential property", () => {
    const preset = getPresetById("multifamily_275");
    const res = runCostSegEngine(preset.config, preset.components);
    assert.ok(res.form4562Lines.some((l) => l.line.includes("Line 19h")));
    assert.equal(res.form4562TotalDeductionCents, res.year1CostSegDeprCents);
  });

  it("Form 4562 lines tie out to exact Form 3115 totalCurrentYearDeductionCents in look-back mode", () => {
    const preset = getPresetById("office_building");
    const res = runCostSegEngine(
      { ...preset.config, placedInServiceYear: 2023, currentTaxYear: 2026, bonusRatePct: 80 },
      preset.components
    );
    assert.equal(
      res.form4562TotalDeductionCents,
      res.form3115.totalCurrentYearDeductionCents
    );
    assert.match(res.form4562Lines[0].form, /Form 3115/);
    assert.equal(
      res.form4562Lines[0].deductionCents,
      res.form3115.favorableCatchUpDeductionCents
    );
  });

  it("Exit Recapture splits CostSeg gain into §1245 Ordinary, 15-Yr Excess, Unrecaptured §1250 & LTCG summing exactly to total gain", () => {
    const preset = getPresetById("multifamily_275");
    const res = runCostSegEngine(preset.config, preset.components);
    const ex = res.exitRecapture;

    assert.equal(
      ex.sec1245OrdinaryRecaptureCents +
        ex.sec1250AcceleratedExcessOrdinaryCents +
        ex.costSegUnrecaptured1250Cents +
        ex.costSegLtcgCents,
      ex.costSegTotalGainCents
    );
    assert.equal(
      ex.baselineUnrecaptured1250Cents + ex.baselineLtcgCents,
      ex.baselineTotalGainCents
    );
    assert.ok(ex.sec1245OrdinaryRecaptureCents > 0);
    assert.ok(ex.sec1250AcceleratedExcessOrdinaryCents > 0);
    assert.ok(ex.costSegExitTaxCents > ex.baselineExitTaxCents);
    assert.equal(ex.incrementalExitTaxCents, ex.costSegExitTaxCents - ex.baselineExitTaxCents);
  });

  it("Exit Recapture respects 0% §1245 allocation share (allocating $0 to §1245 ordinary recapture)", () => {
    const preset = getPresetById("multifamily_275");
    const conservative = runCostSegEngine(
      { ...preset.config, sec1245RecaptureShareBps: 10000 },
      preset.components
    );
    const zero1245 = runCostSegEngine(
      { ...preset.config, sec1245RecaptureShareBps: 0 },
      preset.components
    );
    assert.equal(zero1245.exitRecapture.sec1245OrdinaryRecaptureCents, 0);
    assert.ok(
      zero1245.exitRecapture.costSegExitTaxCents <
        conservative.exitRecapture.costSegExitTaxCents
    );
  });

  it("§1031 Like-Kind Exchange full deferral NPV >= conservative §1245 boot NPV >= taxable sale NPV", () => {
    const preset = getPresetById("hotel_hospitality");
    const res = runCostSegEngine(preset.config, preset.components);
    const ex = res.exitRecapture;

    assert.ok(ex.netNpvWith1031FullDeferralCents >= ex.netNpvWith1031ConservativeBootCents);
    assert.ok(ex.netNpvWith1031FullDeferralCents > ex.netNpvTaxableSaleCents);
    assert.equal(ex.sec1031DeferredTaxCents, ex.costSegExitTaxCents);
  });

  it("§469(g) releases suspended PAL at fully taxable disposition to offset exit tax", () => {
    const preset = getPresetById("multifamily_275");
    const passive = runCostSegEngine(
      {
        ...preset.config,
        taxStatus: "passive_469",
        annualPassiveIncomeCents: 0,
        exitHoldYears: 5,
      },
      preset.components
    );
    assert.ok(passive.exitRecapture.suspendedPalReleasedAtExitCents > 0);
  });

  it("handles negative appreciation (loss sale) with zero exit recapture tax", () => {
    const preset = getPresetById("multifamily_275");
    const res = runCostSegEngine(
      { ...preset.config, annualAppreciationBps: -500, sellingCostsBps: 1500, exitHoldYears: 1 },
      preset.components
    );
    assert.equal(res.exitRecapture.baselineTotalGainCents, 0);
    assert.equal(res.exitRecapture.baselineExitTaxCents, 0);
  });
});

describe("4. Helpers, Presets & CSV Formatters", () => {
  it("getSuggestedBonusForYear maps statutory TCJA and OBBBA bonus years accurately", () => {
    assert.equal(getSuggestedBonusForYear(2020), 100);
    assert.equal(getSuggestedBonusForYear(2022), 100);
    assert.equal(getSuggestedBonusForYear(2023), 80);
    assert.equal(getSuggestedBonusForYear(2024), 60);
    assert.equal(getSuggestedBonusForYear(2025), 100);
    assert.equal(getSuggestedBonusForYear(2026), 100);
  });

  it("formats USD cents and basis point percentages deterministically", () => {
    assert.equal(formatUsdFromCents(240_000_000), "$2,400,000");
    assert.equal(formatUsdFromCents(-125_000), "-$1,250");
    assert.equal(formatUsdFromCents(50_000, true), "+$500");
    assert.equal(formatUsdExactCents(123_456), "$1,234.56");
    assert.equal(formatUsdExactCents(-99), "-$0.99");
    assert.equal(formatUsdExactCents(50_000, true), "+$500.00");
    assert.equal(formatPctFromBps(3700, 1), "37.0%");
    assert.equal(formatPctFromBps(380, 2), "3.80%");
  });

  it("resolves all 8 presets by exact ID and short aliases, and clones safely", () => {
    assert.equal(findPreset("multifamily")?.id, "multifamily_275");
    assert.equal(findPreset("str")?.id, "str_airbnb_39");
    assert.equal(findPreset("warehouse")?.id, "industrial_warehouse");
    assert.equal(findPreset("qip")?.id, "retail_restaurant");
    assert.equal(findPreset("office")?.id, "office_building");
    assert.equal(findPreset("storage")?.id, "self_storage");
    assert.equal(findPreset("hotel")?.id, "hotel_hospitality");
    assert.equal(findPreset("clinic")?.id, "medical_dental");
    assert.equal(findPreset("nonexistent"), null);

    const cloned = clonePresetPayload(PROPERTY_PRESETS[0]);
    cloned.config.bonusRatePct = 0;
    assert.equal(PROPERTY_PRESETS[0].config.bonusRatePct, 100);
  });

  it("CSV formatters emit exact 40-year schedule rows, 6 sensitivity rows, and 8 preset rows", () => {
    const preset = getPresetById("multifamily_275");
    const res = runCostSegEngine(
      { ...preset.config, placedInServiceYear: 2023, currentTaxYear: 2026, bonusRatePct: 80 },
      preset.components
    );
    const schedLines = formatScheduleCsv(res).trim().split("\n");
    assert.equal(schedLines.length, 41); // header + 40 years
    const sensLines = formatBonusSensitivityCsv(res).trim().split("\n");
    assert.equal(sensLines.length, 7); // header + 6 bonus scenarios
    const f3115Lines = formatForm3115Csv(res).trim().split("\n");
    assert.equal(f3115Lines.length, 4); // header + 3 prior years
    const recapLines = formatExitRecaptureCsv(res).trim().split("\n");
    assert.ok(recapLines.length > 20);
    const presetLines = formatPresetsCsv(PROPERTY_PRESETS).trim().split("\n");
    assert.equal(presetLines.length, 9); // header + 8 presets
  });

  it("all included samples/*.json fixtures load and pass exact $0.00 conservation", () => {
    const files = fs.readdirSync(SAMPLES_DIR).filter((f) => f.endsWith(".json"));
    assert.ok(files.length >= 4);
    for (const file of files) {
      const payload = JSON.parse(fs.readFileSync(path.join(SAMPLES_DIR, file), "utf8"));
      const res = runCostSegEngine(payload.config, payload.components);
      assert.equal(verifyBasisConservation(res).passed, true, file);
    }
  });
});

describe("5. CLI Integration Tests (Subcommands, Flags, Stdin, Output & CI Exit-Code-2 Guardrails)", () => {
  it("--version prints v1.0.0 and exits 0", () => {
    const proc = runCli(["--version"]);
    assert.equal(proc.status, 0);
    assert.match(proc.stdout, /cost-seg v1\.0\.0/);
  });

  it("--help prints usage and subcommands and exits 0", () => {
    const proc = runCli(["--help"]);
    assert.equal(proc.status, 0);
    assert.match(proc.stdout, /catchup3115/);
    assert.match(proc.stdout, /--fail-on-low-roi/);
    assert.match(proc.stdout, /--fail-on-basis-mismatch/);
  });

  it("--demo produces full Markdown report with exact $0.00 conservation", () => {
    const proc = runCli(["--demo"]);
    assert.equal(proc.status, 0);
    assert.match(proc.stdout, /Oakridge 24-Unit Multifamily Apartments/);
    assert.match(proc.stdout, /RECONCILED/);
    assert.match(proc.stdout, /Form 4562/);
  });

  it("--demo --json emits valid JSON with basis, schedule[40], bonusScenarios[6], form3115, exitRecapture, form4562Lines", () => {
    const proc = runCli(["--demo", "--json"]);
    assert.equal(proc.status, 0);
    const data = JSON.parse(proc.stdout);
    assert.equal(data.conservation.passed, true);
    assert.equal(data.schedule.length, 40);
    assert.equal(data.bonusScenarios.length, 6);
    assert.ok(data.form4562Lines.length >= 4);
    assert.equal(data.form4562TotalDeductionCents, data.year1CostSegDeprCents);
  });

  it("presets subcommand lists all 8 presets in Markdown, JSON, and CSV", () => {
    const md = runCli(["presets"]);
    assert.equal(md.status, 0);
    assert.match(md.stdout, /multifamily_275/);
    assert.match(md.stdout, /medical_dental/);

    const js = runCli(["presets", "--json"]);
    assert.equal(js.status, 0);
    assert.equal(JSON.parse(js.stdout).length, 8);

    const csv = runCli(["presets", "--csv"]);
    assert.equal(csv.status, 0);
    assert.equal(csv.stdout.trim().split("\n").length, 9);
  });

  it("schedule subcommand supports --years truncation and --csv 40-year export", () => {
    const md = runCli(["schedule", "--preset", "str", "--years", "5"]);
    assert.equal(md.status, 0);
    assert.match(md.stdout, /5-Year MACRS Depreciation/);

    const csv = runCli(["schedule", "--preset", "str", "--csv"]);
    assert.equal(csv.status, 0);
    assert.equal(csv.stdout.trim().split("\n").length, 41);
  });

  it("catchup3115 subcommand reads samples/commercial-lookback-3115.json and reports -$709,812.00 §481(a)", () => {
    const proc = runCli([
      "catchup3115",
      "-i",
      "samples/commercial-lookback-3115.json",
      "--json",
    ]);
    assert.equal(proc.status, 0);
    const data = JSON.parse(proc.stdout);
    assert.equal(data.form3115.isLookBack, true);
    assert.equal(data.form3115.sec481aAdjustmentCents, -70_981_200);
    assert.equal(data.form4562TotalDeductionCents, 83_834_928);
  });

  it("recapture subcommand outputs §1245 / §1250 / §1031 analysis in Markdown and JSON", () => {
    const proc = runCli([
      "recapture",
      "--preset",
      "hotel_hospitality",
      "--hold-years",
      "10",
      "--json",
    ]);
    assert.equal(proc.status, 0);
    const data = JSON.parse(proc.stdout);
    assert.equal(data.exitRecapture.exitHoldYears, 10);
    assert.ok(data.exitRecapture.sec1245OrdinaryRecaptureCents > 0);
    assert.ok(data.exitRecapture.sec1031DeferredTaxCents > 0);
  });

  it("sensitivity subcommand respects --bonus override and outputs all 6 scenarios", () => {
    const proc = runCli([
      "sensitivity",
      "--preset",
      "industrial_warehouse",
      "--bonus",
      "40",
      "--json",
    ]);
    assert.equal(proc.status, 0);
    const data = JSON.parse(proc.stdout);
    assert.equal(data.activeBonusRatePct, 40);
    assert.equal(data.bonusScenarios.length, 6);
  });

  it("sample subcommand pipes cleanly into -i - (stdin) with overrides", () => {
    const sampleProc = runCli(["sample", "retail_restaurant"]);
    assert.equal(sampleProc.status, 0);
    const pipeProc = runCli(
      ["report", "-i", "-", "--bonus", "60", "--json"],
      { input: sampleProc.stdout }
    );
    assert.equal(pipeProc.status, 0);
    const data = JSON.parse(pipeProc.stdout);
    assert.equal(data.config.bonusRatePct, 60);
    assert.equal(data.conservation.passed, true);
  });

  it("-o / --output writes file to disk cleanly", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "costseg-cli-"));
    const outPath = path.join(tmpDir, "schedule.csv");
    try {
      const proc = runCli([
        "schedule",
        "--preset",
        "office_building",
        "--csv",
        "-o",
        outPath,
      ]);
      assert.equal(proc.status, 0);
      assert.equal(fs.existsSync(outPath), true);
      const lines = fs.readFileSync(outPath, "utf8").trim().split("\n");
      assert.equal(lines.length, 41);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it("--fail-on-low-roi passes (exit 0) for high-ROI active study and triggers exit 2 for low-ROI passive study", () => {
    const pass = runCli(["report", "--demo", "--fail-on-low-roi", "10", "--json"]);
    assert.equal(pass.status, 0);

    const fail = runCli([
      "report",
      "--preset",
      "multifamily_275",
      "--tax-status",
      "passive_469",
      "--passive-income",
      "0",
      "--fail-on-low-roi",
      "5",
      "--json",
    ]);
    assert.equal(fail.status, 2);
    assert.match(fail.stderr, /GUARDRAIL EXIT 2/);
    assert.equal(JSON.parse(fail.stdout).studyRoiMultiple, 0);
  });

  it("--fail-on-basis-mismatch passes (exit 0) for clean preset and triggers exit 2 for over-allocated basis (>100%)", () => {
    const pass = runCli(["report", "--demo", "--fail-on-basis-mismatch", "--json"]);
    assert.equal(pass.status, 0);

    const badPayload = clonePresetPayload(PROPERTY_PRESETS[0]);
    badPayload.components = [
      { ...badPayload.components[0], pctBps: 7000 },
      { ...badPayload.components[1], pctBps: 5000 },
    ];
    const fail = runCli(
      ["report", "-i", "-", "--fail-on-basis-mismatch", "--json"],
      { input: JSON.stringify(badPayload) }
    );
    assert.equal(fail.status, 2);
    assert.match(fail.stderr, /GUARDRAIL EXIT 2/);
    assert.equal(JSON.parse(fail.stdout).conservation.passed, false);
  });

  it("exits with code 1 on invalid --bonus rate or missing input file", () => {
    const badBonus = runCli(["--demo", "--bonus", "55"]);
    assert.equal(badBonus.status, 1);
    assert.match(badBonus.stderr, /Invalid --bonus/);

    const missingFile = runCli(["report", "-i", "does-not-exist.json"]);
    assert.equal(missingFile.status, 1);
    assert.match(missingFile.stderr, /Input file not found/);
  });
});
