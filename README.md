# irs-cost-segregation-macrs-form3115-cli

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Node.js >= 18](https://img.shields.io/badge/Node.js-%3E%3D18-339933.svg)](https://nodejs.org/)
[![Zero Dependencies](https://img.shields.io/badge/Dependencies-0-brightgreen.svg)](package.json)
[![Tests: 52 Passing](https://img.shields.io/badge/Tests-52%20passing-brightgreen.svg)](test/engine.test.mjs)

> **Try it Free in Your Browser (100% Local, Zero Upload):** Model IRS Pub. 5653 Cost Segregation, MACRS depreciation tables, 100%–0% bonus depreciation sensitivity, STR/REPS §469 PAL carryforwards, Form 3115 (`DCN 7`) §481(a) catch-up deductions, and Form 4562 Excel/PDF workpapers with **zero property or tax data uploaded** — an instant, browser-local alternative to KBKG & Madison SPECS. Launch **[CostSegSheet (`https://costseg.hanzilla.co`)](https://costseg.hanzilla.co)** · Explore all offline finance tools at **[tools.hanzilla.co](https://tools.hanzilla.co)**

> **Need Excel/PDF workpapers for your team?** This CLI is **100% free & MIT-licensed forever**.
> For teammates wanting browser-local Excel/PDF exports (0 bytes uploaded): **[CostSegSheet Free Demo](https://costseg.hanzilla.co)** · **[Free 7-Day Firm Trial (No Card)](https://costseg.hanzilla.co/?trial=1)** · **[One-Time Pack ($29, 25 exports, No Subscription)](https://buy.stripe.com/7sY5kFgmBeaN2aUd4LgQE0e)** · **[Firm Annual Unlimited ($299/yr, Stripe PDF Invoice)](https://buy.stripe.com/eVq3cx9Yd9Ux4j22q7gQE0f)** · Use code **`FIRM20`** at checkout for **20% off**.

A zero-dependency, 100% offline Node.js CLI & ESM library (`cost-seg`) for real estate CPAs, tax engineers, commercial property owners, STR operators, and financial software teams modeling **IRS Cost Segregation (Pub. 5653 ATG)**, **IRS Pub. 946 MACRS Tables A-1, A-6 & A-7a**, **6-scenario IRC §168(k) Bonus Depreciation sensitivity (`100%`–`0%`)**, **REPS / STR 7-Day / IRC §469 Passive Activity Loss (PAL) carryforward**, **Form 3115 (`DCN 7`) IRC §481(a) look-back catch-up deductions**, **Year-N Exit Recapture (§1245 ordinary vs. §1250 25% cap & §1031 exchange with post-TCJA §1245 boot)**, and **Form 4562 line tie-outs** — with **zero property appraisals, tax brackets, or investor workpapers ever leaving your machine**:

1. **Exact Integer-Cent USD Arithmetic (Zero Floating-Point Drift):** Every depreciation schedule, bonus allowance, PAL carryforward, Form 3115 adjustment, and recapture bucket runs in exact integer cents with parts-per-million (`1,000,000 = 100.0000%`) MACRS tables and exact **`$0.00` 40-year depreciable basis conservation**.
2. **8 IRS Cost Segregation ATG Property Presets:** Multifamily Apartment (`27.5-Yr`), Short-Term Rental / Airbnb (`39-Yr` transient lodging), Industrial Warehouse (`39-Yr`), Retail Strip / Restaurant (`39-Yr + 15-Yr QIP`), Suburban Office (`39-Yr`), Self-Storage (`39-Yr`), Boutique Hotel (`39-Yr`), and Medical / Dental Clinic (`39-Yr`).
3. **Official IRS Pub. 946 MACRS Tables (`A-1`, `A-6`, `A-7a`) + 6-Scenario Bonus Sensitivity:** Models `5-Yr` (`200% DB / HY`), `7-Yr` (`200% DB / HY`), `15-Yr` (`150% DB / HY` & `QIP`), `27.5-Yr` Residential Mid-Month (`Table A-6`, all 12 months), and `39-Yr` Nonresidential Mid-Month (`Table A-7a`, all 12 months) across **`100%` (OBBBA / 2018–2022), `80%`, `60%`, `40%`, `20%`, and `0%`** bonus depreciation — always applying regular MACRS solely to the remaining `(1 - b)` non-bonus basis.
4. **REPS, STR 7-Day Loophole & IRC §469 PAL Carryforward + NPV / Study ROI:** Computes Year-1 cash tax savings, 5-year cumulative tax shield, 40-year discounted PV/NPV net of study fee, Year-1 Study ROI multiple, and automatic suspended PAL absorption in crossover years or full release upon taxable exit (`§469(g)`).
5. **Form 3115 (`DCN 7`) Look-Back Catch-Up, Exit Recapture & Form 4562 Tie-Out:** Calculates single-year negative `IRC §481(a)` catch-up deductions (`Rev. Proc. 2024-23`, `DCN 7`) without amended returns, separates `§1245` ordinary recapture and `15-Yr` accelerated excess over straight-line (`§1250(a)/(b)`) from `25%`-capped unrecaptured `§1250` gain and LTCG, compares taxable sale vs. `§1031` deferral (full vs. conservative post-TCJA `§1245` boot), and ties out every deduction to exact **IRS Form 4562 / Form 3115** lines.

## Quick Start

Requires Node.js `>= 18.0.0` (zero runtime dependencies — no `npm install` needed).

```bash
# 1. Run built-in Oakridge 24-Unit Multifamily (27.5-Yr, 100% bonus, REPS) demo
node bin/cli.mjs --demo

# 2. Run any of the 8 IRS ATG property presets or override bonus rate (100/80/60/40/20/0)
node bin/cli.mjs report --preset str_airbnb_39 --bonus 60
node bin/cli.mjs sensitivity --preset industrial_warehouse
node bin/cli.mjs schedule --preset multifamily_275 --years 10
node bin/cli.mjs recapture --preset hotel_hospitality --hold-years 7

# 3. Run Form 3115 (DCN 7) IRC §481(a) prior-year look-back catch-up from JSON fixture
node bin/cli.mjs catchup3115 -i samples/commercial-lookback-3115.json

# 4. Export structured JSON or exact-cent 40-year MACRS schedule CSV to disk
node bin/cli.mjs --demo --json -o out/multifamily-report.json
node bin/cli.mjs schedule --preset multifamily_275 --csv -o out/macrs-40yr.csv

# 5. Generate synthetic JSON fixtures with `sample` and pipe directly into stdin (`-i -`)
node bin/cli.mjs sample retail_restaurant | node bin/cli.mjs report -i - --bonus 40 --json

# 6. List all 8 IRS ATG property presets, help, and version
node bin/cli.mjs presets
node bin/cli.mjs --help
node bin/cli.mjs --version
```

## Built-In IRS ATG Property Presets (`cost-seg presets`)

| Preset ID | Aliases | Structural Life | Purchase Price | Land % | Short-Life % | Default Tax Status |
| --- | --- | :---: | ---: | ---: | ---: | --- |
| `multifamily_275` | `multifamily`, `mf` | `27.5-Yr` (Table A-6) | `$2,400,000` | `18.0%` | `32.0%` | `reps_active` |
| `str_airbnb_39` | `str`, `airbnb` | `39-Yr` (Table A-7a) | `$950,000` | `20.0%` | `31.5%` | `str_loophole` |
| `industrial_warehouse` | `industrial`, `warehouse` | `39-Yr` (Table A-7a) | `$4,200,000` | `22.0%` | `28.0%` | `reps_active` |
| `retail_restaurant` | `retail`, `qip` | `39-Yr` (Table A-7a) | `$1,850,000` | `20.0%` | `35.0%` (incl. `6.5%` QIP) | `reps_active` |
| `office_building` | `office` | `39-Yr` (Table A-7a) | `$3,500,000` | `20.0%` | `29.0%` | `reps_active` |
| `self_storage` | `storage` | `39-Yr` (Table A-7a) | `$3,100,000` | `25.0%` | `37.0%` | `reps_active` |
| `hotel_hospitality` | `hotel`, `hospitality` | `39-Yr` (Table A-7a) | `$6,500,000` | `18.0%` | `39.0%` | `reps_active` |
| `medical_dental` | `medical`, `clinic` | `39-Yr` (Table A-7a) | `$2,750,000` | `18.0%` | `39.0%` | `reps_active` |

## Verified Example Output

### 1. Oakridge 24-Unit Multifamily Demo (`cost-seg --demo`)

```markdown
# IRS Real Estate Cost Segregation & Form 3115 Report — Oakridge 24-Unit Multifamily Apartments

- **Property Class:** `multifamily_275` | **Structural Life:** `27.5-Yr` Mid-Month (Pub. 946 Table A-6)
- **Placed in Service:** `2026-03` | **Current Filing Year:** `2026` | **Bonus Rate:** `100%` (IRC §168(k))
- **Tax Participation:** REPS (Active Real Estate Professional) | **Combined Marginal Rate:** `42.00%` (Fed `37.0%` + State `5.0%`)
- **40-Yr Basis Conservation:** `$0.00` variance (**RECONCILED**) | **Study ROI (Yr-1):** **40.5x** | **40-Yr Net NPV:** **+$129,569.78**

| Bonus Rate | Regime | Year-1 CostSeg Depr. | Year-1 Incremental | Year-1 Tax Savings | 5-Yr Tax Savings | 40-Yr Net NPV | Study ROI |
| :---: | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| **100%*** | 100% Bonus (OBBBA / 2018-2022) | $684,995.13 | +$626,919.94 | +$263,306.37 | +$223,870.47 | +$129,569.78 | 40.5x |
| 80% | 80% Bonus (TCJA 2023) | $575,807.32 | +$517,732.13 | +$217,447.49 | +$211,560.98 | +$120,547.97 | 33.5x |
| 60% | 60% Bonus (TCJA 2024) | $466,619.51 | +$408,544.32 | +$171,588.61 | +$199,251.50 | +$111,526.17 | 26.4x |
| 40% | 40% Bonus (TCJA 2025) | $357,431.70 | +$299,356.51 | +$125,729.73 | +$186,942.01 | +$102,504.34 | 19.3x |
| 20% | 20% Bonus (TCJA 2026) | $248,243.90 | +$190,168.71 | +$79,870.86 | +$174,632.53 | +$93,482.52 | 12.3x |
| 0% | 0% Bonus (MACRS Only) | $139,056.09 | +$80,980.90 | +$34,011.98 | +$162,323.05 | +$84,460.69 | 5.2x |
```

### 2. Form 3115 (`DCN 7`) Look-Back Catch-Up (`cost-seg catchup3115 -i samples/commercial-lookback-3115.json`)

```markdown
# IRS Form 3115 (DCN 7) IRC §481(a) Look-Back Analysis — Commerce Park Building A — 2024 Look-Back Study (Form 3115 DCN 7)

- **Automatic Change Code:** `DCN 7 (Rev. Proc. 2024-23)`
- **Placed in Service:** `2024-01` | **Current Tax Year:** `2026` | **Prior Years:** `2` | **Bonus Rate:** `60%`

| Form 3115 Summary Item | Amount (USD) |
| --- | ---: |
| Prior Allowed Baseline Depreciation (2024–2025) | $180,900.00 |
| Recomputed Allowable Cost Segregation Depreciation | $890,712.00 |
| **Net IRC §481(a) Adjustment (Part IV, Line 26)** | **-$709,812.00** |
| **Favorable Single-Year Catch-Up Deduction** | **$709,812.00** |
| Current-Year (2026) Ongoing Reclassified MACRS | $128,537.28 |
| **Total 2026 Combined Deduction (Form 3115 + Form 4562)** | **$838,349.28** |
| Estimated Cash Tax Savings on §481(a) Catch-Up | $262,630.44 |
| **Estimated Total 2026 Cash Tax Savings** | **$310,189.23** |
```

## Included Sample Fixtures (`samples/`)

| Sample File | Scenario & IRS Rules Exercised |
| --- | --- |
| [`samples/multifamily-275.json`](samples/multifamily-275.json) | 24-unit multifamily (`$2.4M` + `$60K` closing, `18%` land, `27.5-Yr` Table A-6 Month 3, `100%` bonus, REPS active) |
| [`samples/str-airbnb-39.json`](samples/str-airbnb-39.json) | Luxury short-term rental (`$950K`, `39-Yr` transient lodging Table A-7a, STR 7-day material participation) |
| [`samples/commercial-lookback-3115.json`](samples/commercial-lookback-3115.json) | `$4.5M` commercial building placed in service Jan 2024 (`60%` bonus) with 2026 **Form 3115 (`DCN 7`)** `-$709,812.00` `§481(a)` catch-up |
| [`samples/retail-qip-passive-469.json`](samples/retail-qip-passive-469.json) | Multi-tenant retail strip with `15-Yr` **Qualified Improvement Property (`QIP`)**, `3.8%` NIIT, and **IRC §469** passive income cap (`$50K/yr`) + PAL carryforward |

## Programmatic ESM Library API

```js
import {
  PROPERTY_PRESETS,
  getPresetById,
  runCostSegEngine,
  verifyBasisConservation,
} from "irs-cost-segregation-macrs-form3115-cli";

console.log(PROPERTY_PRESETS.length); // 8 IRS ATG property presets

const { config, components } = getPresetById("multifamily_275");
const result = runCostSegEngine(config, components);
const check = verifyBasisConservation(result);

console.log(result.basis.depreciableBasisCents); // 201720000 ($2,017,200.00)
console.log(result.year1CostSegDeprCents);       // 68499513  ($684,995.13)
console.log(result.year1TaxSavingsCents);        // 26330637  ($263,306.37)
console.log(result.studyRoiMultiple);            // 40.5
console.log(check.passed, check.costSegVarianceCents); // true, 0 ($0.00 exact)
```

## CI / Automated Study Guardrails (Exit Code `2`)

Guardrail flags exit with status code **`2`** when triggered (while runtime/argument errors exit **`1`** and clean passes exit **`0`**), while still writing the full report/JSON output so downstream CI jobs can inspect exact numbers:

- `--fail-on-low-roi [minMultiple]` (or `--min-roi <multiple>`) — Exits `2` if Year-1 Study ROI multiple falls below `minMultiple` (defaults to `5.0x`).
- `--fail-on-basis-mismatch` — Exits `2` if component allocations exceed `100%` of depreciable basis, 40-year cumulative baseline/CostSeg depreciation deviates from depreciable basis by even `$0.01`, or Form 4562 / Form 3115 line totals fail to tie out to `$0.00`.

## Testing

```bash
npm test
# Runs 52 zero-dependency unit & CLI integration tests across 5 suites via `node --test`
```

## Disclaimer & License

> **Non-CPA & Non-Engineering-Study Disclaimer:** This open-source CLI and library is an offline educational and preliminary financial modeling utility for IRS Pub. 946 MACRS depreciation schedules, `IRC §168(k)` bonus depreciation sensitivity, `Form 3115` (`DCN 7`) `IRC §481(a)` look-back estimates, `IRC §1245` / `§1250` recapture modeling, and `Form 4562` line tie-outs. It is **not** a Certified Public Accountant (CPA) firm, tax attorney, licensed engineer, or an **IRS Cost Segregation Audit Technique Guide (`Pub. 5653`) engineering cost segregation study**. Claiming reclassified short-life MACRS deductions or filing Form 3115 requires substantiation aligned with IRS `Pub. 5653` engineering standards, passive activity (`§469`), Excess Business Loss (`§461(l)`), state bonus-depreciation non-conformity add-backs, and `§1031` qualified intermediary compliance. Always review final tax positions with a qualified CPA and cost segregation engineering firm before filing with the IRS.

Licensed under the [MIT License](LICENSE). Built as the open-source CLI companion to **[CostSegSheet (`https://costseg.hanzilla.co`)](https://costseg.hanzilla.co)** and the offline B2B finance toolkit at **[tools.hanzilla.co (`https://tools.hanzilla.co`)](https://tools.hanzilla.co)**.
