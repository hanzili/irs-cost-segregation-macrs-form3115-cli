#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";
import {
  SCHEDULE_YEARS,
  VALID_BONUS_RATES,
  runCostSegEngine,
  verifyBasisConservation,
} from "../src/engine.mjs";
import {
  PROPERTY_PRESETS,
  clonePresetPayload,
  findPreset,
  getPresetById,
} from "../src/presets.mjs";
import {
  formatBonusSensitivityCsv,
  formatBonusSensitivityMarkdown,
  formatExitRecaptureCsv,
  formatExitRecaptureMarkdown,
  formatForm3115Csv,
  formatForm3115Markdown,
  formatFullReportMarkdown,
  formatPresetsCsv,
  formatPresetsMarkdown,
  formatScheduleCsv,
  formatScheduleMarkdown,
} from "../src/formatters.mjs";

const VERSION = "1.0.0";

function printHelp() {
  console.log(`cost-seg v${VERSION}
Zero-dependency, 100% offline Node.js CLI & ESM library for IRS real estate cost
segregation (Pub. 5653 ATG), IRS Pub. 946 MACRS Tables A-1 (5/7/15-Yr), A-6 (27.5-Yr),
and A-7a (39-Yr), 6-scenario IRC §168(k) bonus depreciation sensitivity (100%–0%),
exact $0.00 40-year depreciable basis conservation, REPS / STR 7-day / §469 PAL
carryforward + NPV + Study ROI, Form 3115 (DCN 7) IRC §481(a) look-back catch-up,
§1245/§1250 exit recapture & §1031 exchange, and Form 4562 line tie-out.

USAGE:
  cost-seg --demo [options]
  cost-seg [report|schedule|catchup3115|recapture|sensitivity] --preset <id> [options]
  cost-seg [report|schedule|catchup3115|recapture|sensitivity] -i <file.json|-> [options]
  cost-seg presets [--json|--csv]
  cost-seg sample [preset] [-o <path>]

SUBCOMMANDS:
  report                 Full CostSeg report, basis split, bonus matrix, Form 4562, 3115 & exit (default)
  schedule               Full 40-year MACRS depreciation & NPV tax shield schedule (--years N, --csv)
  catchup3115            Form 3115 (DCN 7) IRC §481(a) look-back catch-up deduction (aliases: form3115, 3115)
  recapture              Exit recapture (§1245 + 15-yr excess vs §1250 25% cap) & §1031 (aliases: exit, 1031)
  sensitivity            6-scenario bonus depreciation sensitivity 100% -> 0% (alias: bonus)
  presets                List all 8 built-in IRS ATG property presets
  sample [preset]        Emit synthetic study fixture JSON to stdout (or -o <path>)

INPUT & CALCULATION OPTIONS:
  --demo                             Run built-in Oakridge 24-Unit Multifamily (27.5-Yr) demo
  --preset <id|alias>                Select one of 8 IRS ATG property presets:
                                       multifamily_275 (multifamily), str_airbnb_39 (str),
                                       industrial_warehouse (industrial), retail_restaurant (retail),
                                       office_building (office), self_storage (storage),
                                       hotel_hospitality (hotel), medical_dental (medical)
  -i, --input <file.json|->          Load study config + components JSON file (or "-" for stdin)
  --stdin                            Read study JSON directly from standard input
  --sample [preset]                  Shorthand to emit synthetic JSON fixture without running engine
  --bonus <100|80|60|40|20|0>        Override IRC §168(k) bonus depreciation percentage
  --tax-status <status>              Override participation: reps_active (reps), str_loophole (str), passive_469 (passive)
  --placed-year <YYYY>               Override placed-in-service calendar year
  --placed-month <1-12>              Override placed-in-service month (1..12, Mid-Month Tables A-6/A-7a)
  --tax-year <YYYY>                  Override current filing tax year (triggers Form 3115 if > placed-year)
  --hold-years <1-39>                Override exit holding period in years
  --land-pct <pct>                   Override land allocation percentage (e.g. 20 for 20%)
  --federal-rate <pct>               Override federal ordinary marginal tax rate % (e.g. 37)
  --state-rate <pct>                 Override state marginal tax rate % (e.g. 5)
  --niit / --no-niit                 Include or exclude 3.8% Net Investment Income Tax
  --discount-rate <pct>              Override NPV discount rate % (e.g. 7)
  --study-fee <usd>                  Override engineering study fee in USD dollars (e.g. 6500)
  --passive-income <usd>             Override annual passive income cap in USD dollars (for passive_469)
  --sec1245-share <pct>              Override §1245 recapture share at exit (0..100, default 100)
  --years <1-40>                     Limit Markdown rows printed by schedule subcommand (default 40)

OUTPUT OPTIONS:
  --json                             Output complete structured JSON result
  --csv                              Output exact-cent CSV (40-yr schedule or subcommand table)
  -o, --output <path>                Write output to file instead of stdout

CI GUARDRAILS (exit code 2 on trigger):
  --fail-on-low-roi [minMultiple]    Exit 2 if Year-1 Study ROI multiple < minMultiple (default: 5.0x)
  --min-roi <multiple>               Explicit ROI threshold paired with --fail-on-low-roi
  --fail-on-basis-mismatch           Exit 2 if basis over-allocated or 40-yr conservation / Form 4562 != $0.00

GENERAL OPTIONS:
  -h, --help                         Show help
  -v, --version                      Show version

EXAMPLES:
  cost-seg --demo
  cost-seg report --preset str_airbnb_39 --bonus 60 --json
  cost-seg schedule --preset multifamily_275 --csv -o out/macrs-40yr.csv
  cost-seg catchup3115 -i samples/commercial-lookback-3115.json
  cost-seg recapture --preset hotel_hospitality --hold-years 7
  cost-seg sensitivity --preset industrial_warehouse
  cost-seg sample retail_restaurant | cost-seg report -i - --bonus 40 --fail-on-basis-mismatch
  cost-seg report --preset multifamily_275 --tax-status passive_469 --passive-income 0 --fail-on-low-roi 5

Companion Browser Workbench (100% local): https://costseg.hanzilla.co
Offline B2B Finance Toolkit:              https://tools.hanzilla.co`);
}

function parseFlags(argv) {
  const flags = {};
  const positionals = [];
  const booleanKeys = new Set([
    "help",
    "version",
    "demo",
    "stdin",
    "json",
    "csv",
    "niit",
    "no-niit",
    "fail-on-basis-mismatch",
  ]);
  const optionalValueKeys = new Set(["sample", "fail-on-low-roi"]);

  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === "-h" || token === "--help") {
      flags.help = true;
    } else if (token === "-v" || token === "--version") {
      flags.version = true;
    } else if (token === "-o" || token === "--output") {
      flags.output = argv[++i];
    } else if (token === "-i" || token === "--input") {
      flags.input = argv[++i];
    } else if (token === "-") {
      positionals.push("-");
    } else if (token.startsWith("--")) {
      const eqIdx = token.indexOf("=");
      if (eqIdx !== -1) {
        const key = token.slice(2, eqIdx);
        const rawVal = token.slice(eqIdx + 1);
        flags[key] = booleanKeys.has(key)
          ? ["true", "1", "yes"].includes(rawVal.toLowerCase())
          : rawVal;
      } else {
        const key = token.slice(2);
        const next = argv[i + 1];
        if (booleanKeys.has(key)) {
          if (
            next !== undefined &&
            ["true", "false", "1", "0", "yes", "no"].includes(next.toLowerCase())
          ) {
            flags[key] = ["true", "1", "yes"].includes(next.toLowerCase());
            i += 1;
          } else {
            flags[key] = true;
          }
        } else if (optionalValueKeys.has(key)) {
          if (next !== undefined && !next.startsWith("-")) {
            if (key === "fail-on-low-roi" && !/^\d+(\.\d+)?$/.test(next)) {
              flags[key] = true;
            } else {
              flags[key] = next;
              i += 1;
            }
          } else {
            flags[key] = true;
          }
        } else if (next === undefined || (next.startsWith("-") && next !== "-")) {
          flags[key] = true;
        } else {
          flags[key] = next;
          i += 1;
        }
      }
    } else {
      positionals.push(token);
    }
  }

  return { flags, positionals };
}

function readTextSource(fileArg) {
  if (fileArg === "-") {
    return fs.readFileSync(0, "utf8");
  }
  const abs = path.resolve(process.cwd(), fileArg);
  if (!fs.existsSync(abs)) {
    throw new Error(`Input file not found: ${fileArg}`);
  }
  return fs.readFileSync(abs, "utf8");
}

function emitOutput(content, outputPath) {
  const normalized = content.endsWith("\n") ? content : `${content}\n`;
  if (outputPath) {
    const abs = path.resolve(process.cwd(), outputPath);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, normalized, "utf8");
    console.error(`Wrote output to ${abs}`);
    return abs;
  }
  process.stdout.write(normalized);
  return null;
}

function parseNumberArg(raw, name) {
  const num = Number(raw);
  if (!Number.isFinite(num)) {
    throw new Error(`Invalid numeric value for --${name}: "${raw}"`);
  }
  return num;
}

function normalizeTaxStatus(raw) {
  const s = String(raw).trim().toLowerCase();
  if (s === "reps_active" || s === "reps" || s === "active") return "reps_active";
  if (s === "str_loophole" || s === "str") return "str_loophole";
  if (s === "passive_469" || s === "passive" || s === "469") return "passive_469";
  throw new Error(
    `Invalid --tax-status "${raw}". Expected reps_active, str_loophole, or passive_469.`
  );
}

function loadStudyInput(flags) {
  let preset = PROPERTY_PRESETS[0];
  if (flags.preset !== undefined) {
    const found = findPreset(flags.preset);
    if (!found) {
      const validIds = PROPERTY_PRESETS.map((p) => p.id).join(", ");
      throw new Error(
        `Unknown preset "${flags.preset}". Valid presets: ${validIds}.`
      );
    }
    preset = found;
  }

  let { config, components } = clonePresetPayload(preset);

  const inputSource = flags.stdin ? "-" : flags.input;
  if (inputSource) {
    const rawText = readTextSource(inputSource).trim();
    if (!rawText) {
      throw new Error("Input JSON payload is empty.");
    }
    const parsed = JSON.parse(rawText);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new Error(
        "Input JSON must be an object with `config` and `components`."
      );
    }
    if (parsed.preset) {
      const basePreset = findPreset(parsed.preset);
      if (basePreset) {
        const cloned = clonePresetPayload(basePreset);
        config = cloned.config;
        components = cloned.components;
      }
    }
    if (parsed.config && typeof parsed.config === "object") {
      config = { ...config, ...parsed.config };
    }
    if (Array.isArray(parsed.components)) {
      components = parsed.components.map((c, idx) => ({
        id: c.id ?? `comp-${idx + 1}`,
        name: c.name ?? `Component ${idx + 1}`,
        csiDivision: c.csiDivision ?? "Custom",
        assetClass: c.assetClass,
        pctBps: Number(c.pctBps),
        isQip: Boolean(c.isQip),
        atgCitation: c.atgCitation ?? "",
      }));
    } else if (!parsed.preset) {
      throw new Error("Input JSON must contain a `components` array.");
    }
  }

  // CLI calculation overrides
  if (flags.bonus !== undefined) {
    const b = parseNumberArg(flags.bonus, "bonus");
    if (!VALID_BONUS_RATES.includes(b)) {
      throw new Error(
        `Invalid --bonus "${flags.bonus}". Valid statutory rates: ${VALID_BONUS_RATES.join(", ")}.`
      );
    }
    config.bonusRatePct = b;
  }
  if (flags["tax-status"] !== undefined) {
    config.taxStatus = normalizeTaxStatus(flags["tax-status"]);
  }
  if (flags["placed-year"] !== undefined) {
    config.placedInServiceYear = Math.round(
      parseNumberArg(flags["placed-year"], "placed-year")
    );
  }
  if (flags["placed-month"] !== undefined) {
    const m = Math.round(parseNumberArg(flags["placed-month"], "placed-month"));
    if (m < 1 || m > 12) {
      throw new Error(`--placed-month must be between 1 and 12 (received ${m}).`);
    }
    config.placedInServiceMonth = m;
  }
  if (flags["tax-year"] !== undefined) {
    config.currentTaxYear = Math.round(
      parseNumberArg(flags["tax-year"], "tax-year")
    );
  }
  if (flags["hold-years"] !== undefined) {
    config.exitHoldYears = Math.round(
      parseNumberArg(flags["hold-years"], "hold-years")
    );
  }
  if (flags["land-pct"] !== undefined) {
    config.landPctBps = Math.round(
      parseNumberArg(flags["land-pct"], "land-pct") * 100
    );
  }
  if (flags["federal-rate"] !== undefined) {
    config.federalRateBps = Math.round(
      parseNumberArg(flags["federal-rate"], "federal-rate") * 100
    );
  }
  if (flags["state-rate"] !== undefined) {
    config.stateRateBps = Math.round(
      parseNumberArg(flags["state-rate"], "state-rate") * 100
    );
  }
  if (flags.niit) config.includeNiit = true;
  if (flags["no-niit"]) config.includeNiit = false;
  if (flags["discount-rate"] !== undefined) {
    config.discountRateBps = Math.round(
      parseNumberArg(flags["discount-rate"], "discount-rate") * 100
    );
  }
  if (flags["study-fee"] !== undefined) {
    config.studyFeeCents = Math.round(
      parseNumberArg(flags["study-fee"], "study-fee") * 100
    );
  }
  if (flags["passive-income"] !== undefined) {
    config.annualPassiveIncomeCents = Math.round(
      parseNumberArg(flags["passive-income"], "passive-income") * 100
    );
  }
  if (flags["sec1245-share"] !== undefined) {
    config.sec1245RecaptureShareBps = Math.round(
      parseNumberArg(flags["sec1245-share"], "sec1245-share") * 100
    );
  }

  return { config, components };
}

function normalizeCommand(raw) {
  if (!raw) return "report";
  const c = String(raw).toLowerCase();
  if (c === "report") return "report";
  if (c === "schedule") return "schedule";
  if (c === "catchup3115" || c === "form3115" || c === "3115") return "catchup3115";
  if (c === "recapture" || c === "exit" || c === "1031") return "recapture";
  if (c === "sensitivity" || c === "bonus") return "sensitivity";
  if (c === "presets") return "presets";
  if (c === "sample") return "sample";
  throw new Error(
    `Unknown subcommand "${raw}". Run "cost-seg --help" for usage.`
  );
}

function main() {
  try {
    const argv = process.argv.slice(2);
    const { flags, positionals } = parseFlags(argv);

    if (flags.version) {
      console.log(`cost-seg v${VERSION}`);
      process.exit(0);
    }

    if (
      flags.help ||
      (argv.length === 0 && !flags.demo && !flags.input && !flags.stdin)
    ) {
      printHelp();
      process.exit(0);
    }

    // Handle --sample shorthand flag
    if (flags.sample !== undefined) {
      const target =
        typeof flags.sample === "string"
          ? flags.sample
          : flags.preset || positionals[0] || "multifamily_275";
      const preset = findPreset(target);
      if (!preset) {
        throw new Error(`Unknown preset "${target}" for --sample.`);
      }
      const payload = clonePresetPayload(preset);
      emitOutput(JSON.stringify(payload, null, 2), flags.output);
      process.exit(0);
    }

    const command = normalizeCommand(positionals[0]);

    if (command === "presets") {
      if (flags.json) {
        const list = PROPERTY_PRESETS.map((p) => ({
          id: p.id,
          aliases: p.aliases,
          label: p.label,
          badge: p.badge,
          description: p.description,
          structuralLife: p.config.structuralLife,
          purchasePriceCents: p.config.purchasePriceCents,
          landPctBps: p.config.landPctBps,
          shortLifePctBps: p.components.reduce((acc, c) => acc + c.pctBps, 0),
          taxStatus: p.config.taxStatus,
        }));
        emitOutput(JSON.stringify(list, null, 2), flags.output);
      } else if (flags.csv) {
        emitOutput(formatPresetsCsv(PROPERTY_PRESETS), flags.output);
      } else {
        emitOutput(formatPresetsMarkdown(PROPERTY_PRESETS), flags.output);
      }
      process.exit(0);
    }

    if (command === "sample") {
      const target = positionals[1] || flags.preset || "multifamily_275";
      const preset = findPreset(target);
      if (!preset) {
        throw new Error(`Unknown preset "${target}" for sample subcommand.`);
      }
      const payload = clonePresetPayload(preset);
      emitOutput(JSON.stringify(payload, null, 2), flags.output);
      process.exit(0);
    }

    // All calculation subcommands
    const { config, components } = loadStudyInput(flags);
    const result = runCostSegEngine(config, components);
    const conservation = verifyBasisConservation(result);

    let output = "";
    if (flags.json) {
      let jsonPayload;
      if (command === "schedule") {
        jsonPayload = {
          propertyName: config.propertyName,
          bonusRatePct: config.bonusRatePct,
          conservation,
          schedule: result.schedule,
        };
      } else if (command === "catchup3115") {
        jsonPayload = {
          propertyName: config.propertyName,
          bonusRatePct: config.bonusRatePct,
          form3115: result.form3115,
          form4562Lines: result.form4562Lines,
          form4562TotalDeductionCents: result.form4562TotalDeductionCents,
        };
      } else if (command === "recapture") {
        jsonPayload = {
          propertyName: config.propertyName,
          combinedMarginalRateBps: result.combinedMarginalRateBps,
          effective1250RateBps: result.effective1250RateBps,
          effectiveCapGainRateBps: result.effectiveCapGainRateBps,
          exitRecapture: result.exitRecapture,
        };
      } else if (command === "sensitivity") {
        jsonPayload = {
          propertyName: config.propertyName,
          activeBonusRatePct: config.bonusRatePct,
          bonusScenarios: result.bonusScenarios,
        };
      } else {
        jsonPayload = {
          config,
          conservation,
          ...result,
        };
      }
      output = JSON.stringify(jsonPayload, null, 2);
    } else if (flags.csv) {
      if (command === "sensitivity") {
        output = formatBonusSensitivityCsv(result);
      } else if (command === "catchup3115") {
        output = formatForm3115Csv(result);
      } else if (command === "recapture") {
        output = formatExitRecaptureCsv(result);
      } else {
        output = formatScheduleCsv(result);
      }
    } else {
      if (command === "schedule") {
        const years =
          flags.years !== undefined
            ? Math.round(parseNumberArg(flags.years, "years"))
            : SCHEDULE_YEARS;
        output = formatScheduleMarkdown(config, result, years);
      } else if (command === "catchup3115") {
        output = formatForm3115Markdown(config, result);
      } else if (command === "recapture") {
        output = formatExitRecaptureMarkdown(config, result);
      } else if (command === "sensitivity") {
        output = formatBonusSensitivityMarkdown(config, result);
      } else {
        output = formatFullReportMarkdown(config, result);
      }
    }

    emitOutput(output, flags.output);

    // CI Guardrails (exit code 2 on trigger)
    const guardrailFailures = [];

    if (flags["fail-on-basis-mismatch"] && !conservation.passed) {
      guardrailFailures.push(
        `Basis conservation/tie-out mismatch: reconciledToCent=${conservation.reconciledToCent}, overAllocated=${conservation.overAllocatedWarning}, baselineVar=${conservation.baselineVarianceCents}c, costSegVar=${conservation.costSegVarianceCents}c, form4562Var=${conservation.form4562VarianceCents}c`
      );
    }

    if (flags["fail-on-low-roi"] !== undefined) {
      const minRoi =
        flags["min-roi"] !== undefined
          ? parseNumberArg(flags["min-roi"], "min-roi")
          : typeof flags["fail-on-low-roi"] === "string"
          ? parseNumberArg(flags["fail-on-low-roi"], "fail-on-low-roi")
          : 5.0;
      if (result.studyRoiMultiple < minRoi) {
        guardrailFailures.push(
          `Low Study ROI: Year-1 Study ROI ${result.studyRoiMultiple.toFixed(1)}x is below guardrail threshold ${minRoi.toFixed(1)}x`
        );
      }
    }

    if (guardrailFailures.length > 0) {
      for (const msg of guardrailFailures) {
        console.error(`[GUARDRAIL EXIT 2] ${msg}`);
      }
      process.exit(2);
    }

    process.exit(0);
  } catch (err) {
    console.error(`Error: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }
}

main();
