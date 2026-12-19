#!/usr/bin/env node
/**
 * Layer 2: KaTeX Strict Render Gate & Rust <-> bridge.ts IPC Contract Validator.
 *
 * 1. Invokes the live Rust exporter (`mathra-core --example katex_ipc_export`) to collect
 *    real serialized JSON across all solver domains and all 12 Sektor Latihan topics.
 * 2. Strictly validates every LaTeX string (`summary_latex`, `left_latex`, `right_latex`,
 *    `sub_steps`, inline `$...$` inside `description`, and visual trace LaTeX fields) using
 *    the real `katex` package with `throwOnError: true` and strict macro/syntax checks.
 * 3. Validates 100% structural alignment with `app/src/bridge.ts` IPC contracts.
 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { performance } from "node:perf_hooks";
import katex from "katex";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const appDir = path.resolve(__dirname, "..");
const repoDir = path.resolve(appDir, "..");

const tStart = performance.now();

// Methods whose `steps[0].left_latex` is an intentional structured pipe payload for interactive
// SVG Spotlights (consumed by `app/src/explainer.ts`, NOT rendered directly as LaTeX).
const SPOTLIGHT_PAYLOAD_METHODS = new Set([
  "frac_visual_op",
  "sqrt_simplify",
  "exp_laws",
  "rad_ops",
  "log_laws",
  "fact_comb",
  "series_expand",
  "dec_bersusun",
  "pct_visual",
  "dist_factor",
  "nt_sengkedan",
  "add_bersusun",
  "sub_bersusun",
  "div_fraction_gcd",
]);

function isSpotlightPayloadString(s) {
  return /^(?:frac|chain|powpow|addsub|mul|rat|combine|power|fact|series|dec|pct|dist|seng|addcol|subcol)\|/.test(s)
    || /^sqrt\(\d+\)$/.test(s);
}

// Allowed non-fatal KaTeX strict codes (e.g. Indonesian Unicode text inside `\text{...}` or `°`/`×`)
const ALLOWED_STRICT_CODES = new Set([
  "unicodeTextInMathMode",
  "mathVsTextUnits",
]);

const katexFailures = [];
let katexChecks = 0;

function checkLatexStrict(rawLatex, ctx, displayMode = true) {
  if (typeof rawLatex !== "string") return;
  const latex = rawLatex.trim();
  if (!latex) return;
  katexChecks += 1;
  try {
    const html = katex.renderToString(latex, {
      displayMode,
      throwOnError: true,
      strict(errorCode, errorMsg) {
        if (ALLOWED_STRICT_CODES.has(errorCode)) return "ignore";
        return "error";
      },
    });
    if (html.includes("katex-error")) {
      katexFailures.push(`${ctx}: rendered .katex-error for \`${latex}\``);
    }
  } catch (err) {
    katexFailures.push(`${ctx}: ${err.message} | latex=\`${latex}\``);
  }
}

/**
 * Extracts and strictly validates all inline `$...$` fragments inside a description string,
 * and rejects unbalanced unescaped `$` delimiters.
 */
function checkInlineDescription(desc, ctx) {
  if (typeof desc !== "string" || !desc.trim()) {
    katexFailures.push(`${ctx}: empty description`);
    return;
  }
  if (/\bNaN\b|\bInfinity\b/.test(desc)) {
    katexFailures.push(`${ctx}: poison token in description \`${desc}\``);
  }
  // Scan unescaped `$` pairs
  let i = 0;
  let openIdx = -1;
  while (i < desc.length) {
    if (desc[i] === "\\" && i + 1 < desc.length) {
      i += 2;
      continue;
    }
    if (desc[i] === "$") {
      if (openIdx === -1) {
        openIdx = i;
      } else {
        const inner = desc.slice(openIdx + 1, i);
        if (!inner.trim()) {
          katexFailures.push(`${ctx}: empty \`$$\` math span in description \`${desc}\``);
        } else {
          checkLatexStrict(inner, `${ctx}::inline`, false);
        }
        openIdx = -1;
      }
    }
    i += 1;
  }
  if (openIdx !== -1) {
    katexFailures.push(`${ctx}: unbalanced \`$\` delimiter in description \`${desc}\``);
  }
}

function validateLinearStep(step, ctx, allowPayloadLeft, isSubStep = false) {
  assert.equal(typeof step.kind, "string", `${ctx}: step.kind must be string`);
  assert.equal(typeof step.description, "string", `${ctx}: step.description must be string`);
  assert.equal(typeof step.left_latex, "string", `${ctx}: step.left_latex must be string`);
  assert.equal(typeof step.right_latex, "string", `${ctx}: step.right_latex must be string`);

  checkInlineDescription(step.description, ctx);
  if (!(allowPayloadLeft && isSpotlightPayloadString(step.left_latex.trim()))) {
    checkLatexStrict(step.left_latex, `${ctx}::left`, true);
  }
  checkLatexStrict(step.right_latex, `${ctx}::right`, true);

  if (step.sub_steps !== undefined) {
    assert.ok(Array.isArray(step.sub_steps), `${ctx}: sub_steps must be array when present`);
    if (isSubStep) {
      assert.equal(step.sub_steps.length, 0, `${ctx}: nested sub_steps forbidden`);
    } else {
      assert.ok(step.sub_steps.length <= 8, `${ctx}: sub_steps count ${step.sub_steps.length} > 8`);
      step.sub_steps.forEach((sub, idx) =>
        validateLinearStep(sub, `${ctx}::sub[${idx}]`, false, true),
      );
    }
  }
}

const VALID_OUTPUT_KINDS = new Set([
  "steps_list",
  "porogapit",
  "column_mul",
  "trig_visual",
  "integral_visual",
  "algebra_visual",
  "matrix_visual",
  "inequality_visual",
  "radix_visual",
  "human_visual",
  "piecewise_visual",
]);

function validateMethodOutput(sample) {
  const out = sample.output;
  const ctx = `${sample.expr} [${sample.method_id}]`;
  assert.ok(out && typeof out === "object", `${ctx}: output must be object`);
  assert.ok(VALID_OUTPUT_KINDS.has(out.kind), `${ctx}: unknown MethodStepsOutput.kind=${out.kind}`);
  assert.equal(typeof out.method_title, "string", `${ctx}: method_title required`);

  if (typeof out.summary_latex === "string") {
    checkLatexStrict(out.summary_latex, `${ctx}::summary`, true);
  }
  if (Array.isArray(out.steps)) {
    out.steps.forEach((st, idx) => {
      const allowPayload = idx === 0 && SPOTLIGHT_PAYLOAD_METHODS.has(sample.method_id);
      validateLinearStep(st, `${ctx}::step[${idx}]`, allowPayload, false);
    });
  }

  // Validate key variant contracts matching `app/src/bridge.ts`
  switch (out.kind) {
    case "porogapit":
      assert.ok(out.trace && Array.isArray(out.trace.steps), `${ctx}: porogapit.trace.steps required`);
      break;
    case "column_mul":
      assert.ok(out.trace && Array.isArray(out.trace.partial_products), `${ctx}: column_mul.trace.partial_products required`);
      break;
    case "integral_visual":
      assert.ok(out.visual && typeof out.visual.technique === "string", `${ctx}: integral_visual.visual.technique required`);
      if (typeof out.visual.rule_text === "string" && out.visual.rule_text.includes("$")) {
        checkInlineDescription(out.visual.rule_text, `${ctx}::visual.rule_text`);
      }
      if (typeof out.visual.final_latex === "string") {
        checkLatexStrict(out.visual.final_latex, `${ctx}::visual.final_latex`, true);
      }
      break;
    case "algebra_visual":
      assert.ok(out.visual && typeof out.visual.mode === "string", `${ctx}: algebra_visual.visual.mode required`);
      break;
    case "matrix_visual":
      assert.ok(out.visual && typeof out.visual.mode === "string", `${ctx}: matrix_visual.visual.mode required`);
      break;
    case "inequality_visual":
      assert.ok(out.visual && Array.isArray(out.visual.regions), `${ctx}: inequality_visual.visual.regions required`);
      checkLatexStrict(out.visual.solution_latex, `${ctx}::visual.solution_latex`, true);
      break;
    case "human_visual":
      assert.ok(out.visual && typeof out.visual.kind === "string", `${ctx}: human_visual.visual.kind required`);
      break;
    case "piecewise_visual":
      assert.ok(out.visual && Array.isArray(out.visual.branches), `${ctx}: piecewise_visual.visual.branches required`);
      checkLatexStrict(out.visual.cases_latex, `${ctx}::visual.cases_latex`, true);
      for (const b of out.visual.branches) {
        checkLatexStrict(b.expr_latex, `${ctx}::branch.expr_latex`, false);
        checkLatexStrict(b.cond_latex, `${ctx}::branch.cond_latex`, false);
      }
      for (const c of out.visual.continuities || []) {
        checkLatexStrict(c.left_limit_latex, `${ctx}::cont.left`, false);
        checkLatexStrict(c.right_limit_latex, `${ctx}::cont.right`, false);
        checkLatexStrict(c.value_latex, `${ctx}::cont.val`, false);
      }
      break;
    case "radix_visual":
      assert.ok(out.visual && typeof out.visual.dec_str === "string", `${ctx}: radix_visual.visual.dec_str required`);
      break;
    case "trig_visual":
      assert.equal(typeof out.func_name, "string", `${ctx}: trig_visual.func_name required`);
      checkLatexStrict(out.sin_latex, `${ctx}::sin_latex`, false);
      checkLatexStrict(out.cos_latex, `${ctx}::cos_latex`, false);
      checkLatexStrict(out.tan_latex, `${ctx}::tan_latex`, false);
      checkLatexStrict(out.result_latex, `${ctx}::result_latex`, false);
      break;
    default:
      break;
  }
}

function validatePracticeContracts(payload) {
  assert.ok(Array.isArray(payload.topics) && payload.topics.length === 20, "Expected 20 GeneratorTopicInfo items");
  for (const t of payload.topics) {
    assert.equal(typeof t.topic_id, "string");
    assert.equal(typeof t.title, "string");
    assert.equal(typeof t.level, "string");
  }

  assert.ok(Array.isArray(payload.practice_questions) && payload.practice_questions.length >= 120);
  for (const q of payload.practice_questions) {
    const qctx = `practice[${q.topic_id}:${q.difficulty}:${q.resolved_seed}]`;
    assert.equal(typeof q.question_id, "string", `${qctx}: question_id`);
    assert.ok(
      Number.isSafeInteger(q.seed) && q.seed > 0 && Number.isSafeInteger(q.resolved_seed) && q.resolved_seed > 0,
      `${qctx}: seed and resolved_seed must be safe positive JS integers`,
    );
    assert.equal(typeof q.prompt_text, "string", `${qctx}: prompt_text`);
    assert.equal(typeof q.prompt_latex, "string", `${qctx}: prompt_latex`);
    assert.equal(typeof q.correct_latex, "string", `${qctx}: correct_latex`);
    assert.equal(typeof q.board_expression, "string", `${qctx}: board_expression`);
    assert.ok(Array.isArray(q.options) && q.options.length === 4, `${qctx}: 4 options required`);
    assert.ok(
      Number.isInteger(q.correct_index) && q.correct_index >= 0 && q.correct_index < 4,
      `${qctx}: valid correct_index required`,
    );
    checkLatexStrict(q.prompt_latex, `${qctx}::prompt_latex`, true);
    checkLatexStrict(q.correct_latex, `${qctx}::correct_latex`, false);
    q.options.forEach((opt, idx) => {
      assert.equal(typeof opt.label, "string", `${qctx}: option[${idx}].label`);
      assert.equal(typeof opt.display_latex, "string", `${qctx}: option[${idx}].display_latex`);
      assert.ok(
        opt.diagnostic_hint === null || typeof opt.diagnostic_hint === "string",
        `${qctx}: option[${idx}].diagnostic_hint must be string|null`,
      );
      checkLatexStrict(opt.display_latex, `${qctx}::opt[${idx}]`, false);
      if (typeof opt.diagnostic_hint === "string" && opt.diagnostic_hint.includes("$")) {
        checkInlineDescription(opt.diagnostic_hint, `${qctx}::opt[${idx}].hint`);
      }
    });
  }

  const validStatuses = new Set(["correct", "misconception", "incorrect", "invalid_input"]);
  const seenStatuses = new Set();
  for (const ev of payload.practice_evaluations) {
    assert.ok(validStatuses.has(ev.status), `Invalid AnswerStatus: ${ev.status}`);
    seenStatuses.add(ev.status);
    assert.ok(ev.diagnostic_hint === null || typeof ev.diagnostic_hint === "string");
    assert.equal(typeof ev.expected_latex, "string");
    checkLatexStrict(ev.expected_latex, `eval[${ev.status}]::expected_latex`, false);
  }
  assert.ok(seenStatuses.has("correct"), "Expected 'correct' status sample");
  assert.ok(seenStatuses.has("invalid_input"), "Expected 'invalid_input' status sample");
}

function loadRustExport() {
  const prebuiltBin = path.join(repoDir, "target", "debug", "examples", "katex_ipc_export");
  const srcFile = path.join(repoDir, "crates", "mathra-core", "examples", "katex_ipc_export.rs");
  const coreLib = path.join(repoDir, "crates", "mathra-core", "src", "lib.rs");
  let rawJson = "";
  const canUsePrebuilt =
    process.env.MATHRA_REUSE_EXPORT_BIN === "1"
    && fs.existsSync(prebuiltBin)
    && fs.statSync(prebuiltBin).mtimeMs >= fs.statSync(srcFile).mtimeMs
    && fs.statSync(prebuiltBin).mtimeMs >= fs.statSync(coreLib).mtimeMs;

  if (canUsePrebuilt) {
    rawJson = execFileSync(prebuiltBin, [], { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
  } else {
    rawJson = execFileSync(
      "cargo",
      [
        "run",
        "--quiet",
        "--offline",
        "--manifest-path",
        path.join(repoDir, "Cargo.toml"),
        "-p",
        "mathra-core",
        "--example",
        "katex_ipc_export",
      ],
      { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 },
    );
  }
  return JSON.parse(rawJson);
}

const payload = loadRustExport();
assert.ok(
  Array.isArray(payload.solver_samples) && payload.solver_samples.length >= 60,
  `Expected >= 60 live Rust solver samples, got ${payload.solver_samples?.length}`,
);

for (const sample of payload.solver_samples) {
  validateMethodOutput(sample);
}
validatePracticeContracts(payload);

if (katexFailures.length > 0) {
  console.error(`\n[KaTeX Strict Gate] FAILED with ${katexFailures.length} error(s):`);
  for (const f of katexFailures.slice(0, 30)) {
    console.error(`  - ${f}`);
  }
  if (katexFailures.length > 30) {
    console.error(`  ... and ${katexFailures.length - 30} more`);
  }
  process.exit(1);
}

const elapsedMs = (performance.now() - tStart).toFixed(0);
console.log(
  `[Layer 2] KaTeX Strict Render & IPC Contract Gate: PASS (${payload.solver_samples.length} solver outputs, ${payload.practice_questions.length} practice questions, ${katexChecks} strict KaTeX checks, 0 errors in ${elapsedMs} ms)`,
);
