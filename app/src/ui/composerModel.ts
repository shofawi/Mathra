// Model data murni untuk Composer multi-baris, deteksi mode otomatis, kompilasi kanonis, dan tempel multi-baris.
import {
  convertCasesEnvToSystem,
  isJsonOrQuotedNonMathText,
  normalizeBoardExpressionInput,
  normalizePastedMathLatex,
} from "../io/clipboardAndExport";

export const COMPOSER_MAX_PREMISES = 8;
export const COMPOSER_MAX_TARGETS = 8;
export const COMPOSER_ZOOM_LEVELS = [1.0, 1.2, 1.4, 1.6] as const;
export type ComposerZoomLevel = (typeof COMPOSER_ZOOM_LEVELS)[number];
export const COMPOSER_ZOOM_STORAGE_KEY = "mathra.composer.zoom.v1";

export type ComposerIntentOverride =
  | "auto"
  | "single"
  | "system"
  | "conditional"
  | "proglin"
  | "proof";
export type ComposerDetectedIntent =
  | "normal"
  | "system_eq"
  | "system_ineq"
  | "conditional"
  | "proglin"
  | "proof"
  | "piecewise";
export type ProglinOptimizeGoal = "maks" | "min";

export interface ComposerDraft {
  premises: string[];
  targets: string[];
  intentOverride: ComposerIntentOverride;
  optimizeGoal?: ProglinOptimizeGoal;
  zoomScale: ComposerZoomLevel;
}

export interface ComposerIntentInfo {
  intent: ComposerDetectedIntent;
  label: string;
  shortLabel: string;
  hint: string;
  isOverridden: boolean;
  showPill: boolean;
}

export interface ComposerCompiledResult {
  intent: ComposerDetectedIntent;
  expressions: string[];
  isConditional: boolean;
  isProglin: boolean;
  isProof?: boolean;
  isPiecewise?: boolean;
  missingPremises: boolean;
}

export interface ComposerStorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
}

export interface ComposerPasteResult {
  kind: "json_or_note" | "single" | "draft" | "ignore";
  text: string;
  draft?: ComposerDraft;
}

export const PREMISE_CIRCLED_NUMS = ["①", "②", "③", "④", "⑤", "⑥", "⑦", "⑧"] as const;
export const TARGET_LETTERS = ["a.", "b.", "c.", "d.", "e.", "f.", "g.", "h."] as const;

export function sanitizeComposerZoom(
  raw: unknown,
  fallback: ComposerZoomLevel = 1.0,
): ComposerZoomLevel {
  const num =
    typeof raw === "number"
      ? raw
      : typeof raw === "string" && raw.trim() !== ""
        ? Number(raw.trim())
        : Number.NaN;
  if (!Number.isFinite(num) || num <= 0) return fallback;
  let closest: ComposerZoomLevel = COMPOSER_ZOOM_LEVELS[0];
  let bestDiff = Math.abs(num - closest);
  for (const level of COMPOSER_ZOOM_LEVELS) {
    const diff = Math.abs(num - level);
    if (diff < bestDiff) {
      bestDiff = diff;
      closest = level;
    }
  }
  return closest;
}

export function stepComposerZoom(current: number, direction: -1 | 1): ComposerZoomLevel {
  const snapped = sanitizeComposerZoom(current);
  const idx = COMPOSER_ZOOM_LEVELS.indexOf(snapped);
  const nextIdx = Math.max(0, Math.min(COMPOSER_ZOOM_LEVELS.length - 1, idx + direction));
  return COMPOSER_ZOOM_LEVELS[nextIdx];
}

export function loadComposerZoom(
  storage: ComposerStorageLike | null,
  fallback: ComposerZoomLevel = 1.0,
): ComposerZoomLevel {
  if (!storage) return fallback;
  try {
    const raw = storage.getItem(COMPOSER_ZOOM_STORAGE_KEY);
    if (raw === null) return fallback;
    return sanitizeComposerZoom(raw, fallback);
  } catch {
    return fallback;
  }
}

export function saveComposerZoom(
  scale: number,
  storage: ComposerStorageLike | null,
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(COMPOSER_ZOOM_STORAGE_KEY, String(sanitizeComposerZoom(scale)));
    return true;
  } catch {
    return false;
  }
}

export function createEmptyComposerDraft(
  zoomScale: ComposerZoomLevel = 1.0,
): ComposerDraft {
  return {
    premises: [""],
    targets: [],
    intentOverride: "auto",
    optimizeGoal: "maks",
    zoomScale: sanitizeComposerZoom(zoomScale),
  };
}

export function normalizeComposerDraft(draft: ComposerDraft): ComposerDraft {
  const premises = draft.premises.slice(0, COMPOSER_MAX_PREMISES);
  if (premises.length === 0) premises.push("");
  const targets = draft.targets.slice(0, COMPOSER_MAX_TARGETS);
  const intentOverride: ComposerIntentOverride =
    draft.intentOverride === "single" ||
    draft.intentOverride === "system" ||
    draft.intentOverride === "conditional" ||
    draft.intentOverride === "proglin" ||
    draft.intentOverride === "proof"
      ? draft.intentOverride
      : "auto";
  const optimizeGoal: ProglinOptimizeGoal = draft.optimizeGoal === "min" ? "min" : "maks";
  return {
    premises,
    targets,
    intentOverride,
    optimizeGoal,
    zoomScale: sanitizeComposerZoom(draft.zoomScale),
  };
}

export function splitTopLevelByChar(input: string, sep: string): string[] {
  const parts: string[] = [];
  let start = 0;
  let parenDepth = 0;
  let braceDepth = 0;
  let bracketDepth = 0;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (ch === "\\" && i + 1 < input.length) {
      i += 1;
      continue;
    }
    if (ch === "(") parenDepth += 1;
    else if (ch === ")") parenDepth = Math.max(0, parenDepth - 1);
    else if (ch === "{") braceDepth += 1;
    else if (ch === "}") braceDepth = Math.max(0, braceDepth - 1);
    else if (ch === "[") bracketDepth += 1;
    else if (ch === "]") bracketDepth = Math.max(0, bracketDepth - 1);
    else if (ch === sep && parenDepth === 0 && braceDepth === 0 && bracketDepth === 0) {
      parts.push(input.slice(start, i).trim());
      start = i + 1;
    }
  }
  parts.push(input.slice(start).trim());
  return parts;
}

/**
 * Checks top-level mathematical relation operator in an expression without matching arrows
 * (`->`, `\to`, `=>`) or commands inside nested delimiters.
 */
export function detectTopLevelRelation(raw: string): "eq" | "ineq" | null {
  const s = raw.trim();
  if (!s) return null;

  let parenDepth = 0;
  let braceDepth = 0;
  let bracketDepth = 0;
  let sawEq = false;

  for (let i = 0; i < s.length; i += 1) {
    const ch = s[i];
    if (ch === "(") {
      parenDepth += 1;
      continue;
    }
    if (ch === ")") {
      parenDepth = Math.max(0, parenDepth - 1);
      continue;
    }
    if (ch === "{") {
      braceDepth += 1;
      continue;
    }
    if (ch === "}") {
      braceDepth = Math.max(0, braceDepth - 1);
      continue;
    }
    if (ch === "[") {
      bracketDepth += 1;
      continue;
    }
    if (ch === "]") {
      bracketDepth = Math.max(0, bracketDepth - 1);
      continue;
    }
    if (parenDepth !== 0 || braceDepth !== 0 || bracketDepth !== 0) continue;

    if (ch === "\\") {
      const rest = s.slice(i);
      const ineqCmd = /^\\(?:leq|geq|le|ge)(?![A-Za-z])/.exec(rest);
      if (ineqCmd) return "ineq";
      const cmd = /^\\[A-Za-z]+/.exec(rest);
      if (cmd) i += cmd[0].length - 1;
      continue;
    }

    if (ch === "≤" || ch === "≥") return "ineq";
    if (ch === "<") return "ineq";
    if (ch === ">") {
      const prev = i > 0 ? s[i - 1] : "";
      if (prev === "-" || prev === "=") continue; // ignore `->` and `=>`
      return "ineq";
    }
    if (ch === "=") {
      const next = i + 1 < s.length ? s[i + 1] : "";
      const prev = i > 0 ? s[i - 1] : "";
      if (next === ">" || prev === "<" || prev === ">" || prev === "!") continue;
      sawEq = true;
    }
  }

  return sawEq ? "eq" : null;
}

export function cycleIntentOverride(
  current: ComposerIntentOverride,
): ComposerIntentOverride {
  switch (current) {
    case "auto":
      return "system";
    case "system":
      return "conditional";
    case "conditional":
      return "proglin";
    case "proglin":
      return "proof";
    case "proof":
      return "single";
    case "single":
      return "auto";
  }
}

export function looksLikePiecewiseBranch(raw: string): boolean {
  const s = raw.trim();
  if (!s.includes("|")) return false;
  const parts = splitTopLevelByChar(s, "|");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return false;
  const cond = parts[1].trim();
  if (/^(?:lainnya|else|otherwise|selainnya)$/i.test(cond)) return true;
  return /(?:<=|>=|!=|≤|≥|≠|\\leq|\\geq|\\le|\\ge|\\neq|\\ne|[<>=])/.test(cond);
}

export function detectComposerIntent(draft: ComposerDraft): ComposerIntentInfo {
  const safe = normalizeComposerDraft(draft);
  const nonEmptyPremises = safe.premises.map((p) => p.trim()).filter(Boolean);
  const hasExplicitTargets = safe.targets.length > 0;
  const nonEmptyTargets = safe.targets.map((t) => t.trim()).filter(Boolean);
  const relations = nonEmptyPremises.map((p) => detectTopLevelRelation(p));
  const ineqCount = relations.filter((r) => r === "ineq").length;
  const firstTargetRel =
    nonEmptyTargets.length === 1 ? detectTopLevelRelation(nonEmptyTargets[0]) : null;
  const targetIsObjective =
    safe.targets.length === 1 && (nonEmptyTargets.length === 0 || firstTargetRel === null);
  const allBranchesPiecewise =
    nonEmptyPremises.length >= 2 && nonEmptyPremises.every((p) => looksLikePiecewiseBranch(p));
  const singleLooksProof =
    nonEmptyPremises.length === 1 &&
    /^(?:buktikan|prove)\s*(?:\(|:|\s+)/i.test(nonEmptyPremises[0]);
  const singleIsEq =
    nonEmptyPremises.length === 1 && !hasExplicitTargets && relations[0] === "eq";

  const isOverridden = safe.intentOverride !== "auto";
  let intent: ComposerDetectedIntent = "normal";

  if (safe.intentOverride === "single") {
    intent = "normal";
  } else if (safe.intentOverride === "proof") {
    intent = "proof";
  } else if (safe.intentOverride === "proglin") {
    intent = "proglin";
  } else if (safe.intentOverride === "conditional") {
    intent = "conditional";
  } else if (safe.intentOverride === "system") {
    intent = relations.some((r) => r === "ineq") ? "system_ineq" : "system_eq";
  } else {
    if (allBranchesPiecewise) {
      intent = "piecewise";
    } else if (singleLooksProof) {
      intent = "proof";
    } else if (hasExplicitTargets) {
      if (ineqCount >= 2 && targetIsObjective) {
        intent = "proglin";
      } else {
        intent = "conditional";
      }
    } else if (nonEmptyPremises.length >= 2) {
      const upperRels = relations.slice(0, -1);
      const lastRel = relations[relations.length - 1];
      if (upperRels.some((r) => r === "eq") && lastRel === null) {
        intent = "conditional";
      } else if (relations.some((r) => r === "ineq")) {
        intent = "system_ineq";
      } else if (relations.some((r) => r === "eq")) {
        intent = "system_eq";
      } else {
        intent = "normal";
      }
    } else {
      intent = "normal";
    }
  }

  const showPill = isOverridden || intent !== "normal" || singleIsEq;

  switch (intent) {
    case "proof":
      return {
        intent,
        label: isOverridden ? "Buktikan (manual)" : "Buktikan",
        shortLabel: "Buktikan",
        hint: "Uji penyangkal dan buktikan kesamaan ruas kiri dan ruas kanan secara eksak.",
        isOverridden,
        showPill,
      };
    case "piecewise":
      return {
        intent,
        label: "Fungsi Sebagian",
        shortLabel: "Piecewise",
        hint: "Setiap baris memakai pola rumus | syarat untuk analisis batas dan grafik 2D.",
        isOverridden,
        showPill,
      };
    case "proglin":
      return {
        intent,
        label: isOverridden ? "Program Linear (manual)" : "Program Linear",
        shortLabel: "Proglin",
        hint: "Kendala pertidaksamaan di atas dipakai untuk mencari nilai maksimum atau minimum fungsi tujuan.",
        isOverridden,
        showPill,
      };
    case "system_eq":
      return {
        intent,
        label: isOverridden ? "Sistem Persamaan (manual)" : "Sistem Persamaan",
        shortLabel: "Sistem",
        hint: "Semua baris digabung otomatis sebagai sistem persamaan.",
        isOverridden,
        showPill,
      };
    case "system_ineq":
      return {
        intent,
        label: isOverridden ? "Sistem Pertidaksamaan (manual)" : "Sistem Pertidaksamaan",
        shortLabel: "Pertidaksamaan",
        hint: "Semua baris digabung sebagai sistem pertidaksamaan.",
        isOverridden,
        showPill,
      };
    case "conditional":
      return {
        intent,
        label: isOverridden ? "Diketahui → Cari nilai (manual)" : "Diketahui → Cari nilai",
        shortLabel: "Cari nilai",
        hint: "Baris atas dipakai sebagai syarat untuk menghitung nilai di bawah.",
        isOverridden,
        showPill,
      };
    case "normal":
    default:
      return {
        intent: "normal",
        label: isOverridden
          ? "Mode Tunggal (manual)"
          : singleIsEq
            ? "Persamaan"
            : "",
        shortLabel: isOverridden ? "Tunggal" : singleIsEq ? "Persamaan" : "",
        hint: singleIsEq
          ? "Diselesaikan sebagai persamaan. Ketuk untuk pindah ke mode Buktikan identitas."
          : "Soal dibaca sebagai satu ekspresi biasa.",
        isOverridden,
        showPill,
      };
  }
}

export function compileComposerToCanonical(
  draft: ComposerDraft,
  normalizeExpr: (raw: string) => string = normalizeBoardExpressionInput,
): ComposerCompiledResult {
  const safe = normalizeComposerDraft(draft);
  const info = detectComposerIntent(safe);
  const premises = safe.premises
    .map((p) => normalizeExpr(p.trim()).trim())
    .filter(Boolean);
  const targets = safe.targets
    .map((t) => normalizeExpr(t.trim()).trim())
    .filter(Boolean);

  if (info.intent === "proof") {
    if (premises.length === 0) {
      return {
        intent: "proof",
        expressions: [],
        isConditional: false,
        isProglin: false,
        isProof: true,
        missingPremises: true,
      };
    }
    const first = premises[0];
    if (/^(?:buktikan|prove)\s*\(/i.test(first)) {
      return {
        intent: "proof",
        expressions: [first],
        isConditional: false,
        isProglin: false,
        isProof: true,
        missingPremises: false,
      };
    }
    const stripped = first.replace(/^(?:buktikan|prove)\s*:?\s+/i, "").trim();
    const eqParts = splitTopLevelByChar(stripped, "=").filter(Boolean);
    if (eqParts.length === 2) {
      return {
        intent: "proof",
        expressions: [`buktikan(${eqParts[0]}, ${eqParts[1]})`],
        isConditional: false,
        isProglin: false,
        isProof: true,
        missingPremises: false,
      };
    }
    if (premises.length >= 2) {
      return {
        intent: "proof",
        expressions: [`buktikan(${premises[0]}, ${premises[1]})`],
        isConditional: false,
        isProglin: false,
        isProof: true,
        missingPremises: false,
      };
    }
    return {
      intent: "proof",
      expressions: [first],
      isConditional: false,
      isProglin: false,
      isProof: true,
      missingPremises: false,
    };
  }

  if (info.intent === "piecewise") {
    if (premises.length < 2) {
      return {
        intent: "piecewise",
        expressions: [],
        isConditional: false,
        isProglin: false,
        isPiecewise: true,
        missingPremises: true,
      };
    }
    const joined = premises.join(" ; ");
    if (targets.length > 0) {
      return {
        intent: "piecewise",
        expressions: targets.map((t) => `piecewise(${joined}, ${t})`),
        isConditional: false,
        isProglin: false,
        isPiecewise: true,
        missingPremises: false,
      };
    }
    return {
      intent: "piecewise",
      expressions: [`piecewise(${joined})`],
      isConditional: false,
      isProglin: false,
      isPiecewise: true,
      missingPremises: false,
    };
  }

  if (info.intent === "proglin") {
    const goal: ProglinOptimizeGoal = safe.optimizeGoal === "min" ? "min" : "maks";
    if (premises.length === 0) {
      return {
        intent: "proglin",
        expressions: [],
        isConditional: false,
        isProglin: true,
        missingPremises: true,
      };
    }
    if (targets.length === 0) {
      return {
        intent: "proglin",
        expressions: [],
        isConditional: false,
        isProglin: true,
        missingPremises: false,
      };
    }
    const cond = premises.join(" ; ");
    return {
      intent: "proglin",
      expressions: targets.map((t) => `proglin(${goal}, ${t}, ${cond})`),
      isConditional: false,
      isProglin: true,
      missingPremises: false,
    };
  }

  if (info.intent === "conditional") {
    if (targets.length > 0) {
      if (premises.length === 0) {
        return {
          intent: "conditional",
          expressions: [],
          isConditional: true,
          isProglin: false,
          missingPremises: true,
        };
      }
      const cond = premises.join(" ; ");
      return {
        intent: "conditional",
        expressions: targets.map((t) => `jika(${cond}, ${t})`),
        isConditional: true,
        isProglin: false,
        missingPremises: false,
      };
    }

    if (premises.length >= 2) {
      const cond = premises.slice(0, -1).join(" ; ");
      const target = premises[premises.length - 1];
      return {
        intent: "conditional",
        expressions: [`jika(${cond}, ${target})`],
        isConditional: true,
        isProglin: false,
        missingPremises: false,
      };
    }

    return {
      intent: "conditional",
      expressions: [],
      isConditional: true,
      isProglin: false,
      missingPremises: premises.length === 0,
    };
  }

  if (premises.length === 0) {
    return {
      intent: info.intent,
      expressions: [],
      isConditional: false,
      isProglin: false,
      missingPremises: false,
    };
  }

  return {
    intent: info.intent,
    expressions: [premises.join(" ; ")],
    isConditional: false,
    isProglin: false,
    missingPremises: false,
  };
}

/**
 * Extracts structured `(goal, objective, constraints)` from canonical or legacy `proglin(...)`.
 */
export function parseProglinForCard(
  rawExpr: string,
): { goal: ProglinOptimizeGoal; objective: string; constraints: string[] } | null {
  const trimmed = rawExpr.trim();
  const m = /^(?:proglin|linearprog)\s*\(([\s\S]+)\)$/i.exec(trimmed);
  if (!m) return null;
  const inner = m[1].trim();
  const commaParts = splitTopLevelByChar(inner, ",").filter(Boolean);
  if (commaParts.length < 2) return null;

  const firstLower = commaParts[0].trim().toLowerCase();
  let goal: ProglinOptimizeGoal = "maks";
  let objective = "";
  let rawConstraintParts: string[] = [];

  if (/^(?:maks|max|maksimum|maksimalkan|maximize)$/.test(firstLower)) {
    if (commaParts.length < 3) return null;
    goal = "maks";
    objective = commaParts[1].trim();
    rawConstraintParts = commaParts.slice(2);
  } else if (/^(?:min|minimum|minimalkan|minimize)$/.test(firstLower)) {
    if (commaParts.length < 3) return null;
    goal = "min";
    objective = commaParts[1].trim();
    rawConstraintParts = commaParts.slice(2);
  } else {
    const head = commaParts[0].trim();
    const prefMatch = /^(max|maks|min)\s*:\s*([\s\S]+)$/i.exec(head);
    if (prefMatch) {
      goal = prefMatch[1].toLowerCase() === "min" ? "min" : "maks";
      objective = prefMatch[2].trim();
    } else {
      goal = "maks";
      objective = head;
    }
    rawConstraintParts = commaParts.slice(1);
  }

  objective = objective.replace(/^(?:Z|f\s*\([^)]*\))\s*=\s*/i, "").trim();
  const constraints: string[] = [];
  for (const part of rawConstraintParts) {
    for (const seg of splitTopLevelByChar(part, ";")) {
      const clean = seg.trim();
      if (clean) constraints.push(clean);
    }
  }
  if (!objective || constraints.length === 0) return null;
  return { goal, objective, constraints };
}

/**
 * Unpacks a canonical expression (`eq1 ; eq2`, `jika(...)`, or `proglin(...)`) back into
 * stacked Composer rows so users never have to edit raw `;`, `jika(...)`, or `proglin(...)` syntax.
 */
export function parseCanonicalToComposer(
  rawExpr: string,
  zoomScale: ComposerZoomLevel = 1.0,
): ComposerDraft {
  const trimmed = rawExpr.trim();
  const safeZoom = sanitizeComposerZoom(zoomScale);
  if (!trimmed) return createEmptyComposerDraft(safeZoom);

  // Match `buktikan(lhs, rhs)` or `Buktikan lhs = rhs`
  const proofCall = /^(?:buktikan|prove)\s*\(([\s\S]+)\)$/i.exec(trimmed);
  if (proofCall) {
    const inner = proofCall[1].trim();
    const byComma = splitTopLevelByChar(inner, ",").filter(Boolean);
    const pair =
      byComma.length === 2 ? byComma : splitTopLevelByChar(inner, "=").filter(Boolean);
    if (pair.length === 2) {
      return normalizeComposerDraft({
        premises: [`${pair[0]} = ${pair[1]}`],
        targets: [],
        optimizeGoal: "maks",
        intentOverride: "proof",
        zoomScale: safeZoom,
      });
    }
  }
  const proofPlain = /^(?:buktikan|prove)\s*:?\s+([\s\S]+)$/i.exec(trimmed);
  if (proofPlain) {
    const eqParts = splitTopLevelByChar(proofPlain[1].trim(), "=").filter(Boolean);
    if (eqParts.length === 2) {
      return normalizeComposerDraft({
        premises: [`${eqParts[0]} = ${eqParts[1]}`],
        targets: [],
        optimizeGoal: "maks",
        intentOverride: "proof",
        zoomScale: safeZoom,
      });
    }
  }

  // Match `piecewise(e1 | c1 ; e2 | c2[, eval])`
  const pwCall = /^piecewise\s*\(([\s\S]+)\)$/i.exec(trimmed);
  if (pwCall) {
    const commaParts = splitTopLevelByChar(pwCall[1].trim(), ",");
    const branchPart = commaParts[0]?.trim() ?? "";
    const evalPart = commaParts.length === 2 ? commaParts[1].trim() : "";
    const branches = splitTopLevelByChar(branchPart, ";")
      .filter(Boolean)
      .slice(0, COMPOSER_MAX_PREMISES);
    if (branches.length >= 2) {
      return normalizeComposerDraft({
        premises: branches,
        targets: evalPart ? [evalPart] : [],
        optimizeGoal: "maks",
        intentOverride: "auto",
        zoomScale: safeZoom,
      });
    }
  }

  // Match `proglin(...)` / `linearprog(...)` (canonical or legacy)
  const proglin = parseProglinForCard(trimmed);
  if (proglin) {
    return normalizeComposerDraft({
      premises: proglin.constraints.slice(0, COMPOSER_MAX_PREMISES),
      targets: [proglin.objective],
      optimizeGoal: proglin.goal,
      intentOverride: "auto",
      zoomScale: safeZoom,
    });
  }

  // Match `jika(<premises>, <target>)`
  const jikaMatch = /^jika\s*\(([\s\S]+)\)$/i.exec(trimmed);
  if (jikaMatch) {
    const inner = jikaMatch[1].trim();
    const commaParts = splitTopLevelByChar(inner, ",");
    if (commaParts.length >= 2) {
      const target = commaParts[commaParts.length - 1].trim();
      const condRaw = commaParts.slice(0, -1).join(", ").trim();
      const premises = splitTopLevelByChar(condRaw, ";")
        .filter(Boolean)
        .slice(0, COMPOSER_MAX_PREMISES);
      return normalizeComposerDraft({
        premises: premises.length > 0 ? premises : [""],
        targets: target ? [target] : [],
        optimizeGoal: "maks",
        intentOverride: "auto",
        zoomScale: safeZoom,
      });
    }
  }

  const semiParts = splitTopLevelByChar(trimmed, ";").filter(Boolean);
  if (semiParts.length >= 2) {
    return normalizeComposerDraft({
      premises: semiParts.slice(0, COMPOSER_MAX_PREMISES),
      targets: [],
      optimizeGoal: "maks",
      intentOverride: "auto",
      zoomScale: safeZoom,
    });
  }

  return normalizeComposerDraft({
    premises: [trimmed],
    targets: [],
    optimizeGoal: "maks",
    intentOverride: "auto",
    zoomScale: safeZoom,
  });
}

function stripLeadingMarker(line: string): string {
  return line
    .trim()
    .replace(/^(?:[①②③④⑤⑥⑦⑧]|[-•*]|\(?\d+[.)]|\(?[a-hA-H][.)])\s+/, "")
    .trim();
}

function looksLikeMathSegment(s: string): boolean {
  const clean = s.trim();
  if (!clean) return false;
  // Long natural-language sentences with many words and no math symbols belong in a note card.
  const longWords = clean.split(/\s+/).filter((w) => /^[A-Za-z]{4,}$/.test(w));
  const hasMathHint = /[0-9=<>+\-*/^\\|()]/.test(clean);
  if (!hasMathHint) return false;
  if (longWords.length >= 5 && !/[=<>\\^]/.test(clean)) return false;
  return true;
}

/**
 * Extracts structured `(premises, target)` for rendering a `jika(...)` card on the Main Board
 * with clean `Jika` / `Cari` labels instead of raw `jika(...)` text.
 */
export function parseConditionalForCard(
  rawExpr: string,
): { premises: string[]; target: string } | null {
  const trimmed = rawExpr.trim();
  if (!/^jika\s*\(/i.test(trimmed)) return null;
  const draft = parseCanonicalToComposer(trimmed);
  const premises = draft.premises.map((p) => p.trim()).filter(Boolean);
  const target = (draft.targets[0] ?? "").trim();
  if (premises.length === 0 || !target) return null;
  return { premises, target };
}

/**
 * Formats a plain math condition or target fragment for KaTeX display on a `Jika` / `Cari` card.
 */
export function formatCardFragmentLatex(raw: string): string {
  const s = raw.trim();
  if (!s) return "";
  return s
    .replace(/\s*!=\s*/g, " \\ne ")
    .replace(/\s*>=\s*/g, " \\ge ")
    .replace(/\s*<=\s*/g, " \\le ")
    .replace(/\s*\*\s*/g, " \\cdot ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Splits multi-line or natural Indonesian conditional math text ("Jika ... tentukan ...",
 * "Diketahui ... cari ...", or newline-separated equations) into Composer rows while
 * strictly preserving the JSON / prose paste guard.
 */
export function parsePastedMultiLineInput(
  raw: string,
  zoomScale: ComposerZoomLevel = 1.0,
): ComposerPasteResult {
  const trimmed = raw.trim();
  const safeZoom = sanitizeComposerZoom(zoomScale);
  if (!trimmed) return { kind: "ignore", text: "" };

  // Strict JSON & quoted-string guard: never split JSON payloads into math rows.
  if (isJsonOrQuotedNonMathText(trimmed)) {
    return { kind: "json_or_note", text: trimmed };
  }

  // Standalone LaTeX `\begin{cases}...\end{cases}` -> stacked premise rows.
  if (/^\\begin\{cases\}[\s\S]*\\end\{cases\}$/.test(trimmed)) {
    const converted = convertCasesEnvToSystem(trimmed);
    const parts = splitTopLevelByChar(converted, ";")
      .map((p) => normalizePastedMathLatex(p))
      .filter(Boolean);
    if (parts.length >= 2) {
      return {
        kind: "draft",
        text: converted,
        draft: normalizeComposerDraft({
          premises: parts.slice(0, COMPOSER_MAX_PREMISES),
          targets: [],
          intentOverride: "auto",
          zoomScale: safeZoom,
        }),
      };
    }
  }

  // Natural single-line identity proof: "Buktikan A = B" or "buktikan: A = B"
  const pasteProof = /^(?:buktikan|prove)\s*:?\s+([\s\S]+)$/i.exec(trimmed);
  if (pasteProof && !/\r?\n/.test(trimmed)) {
    const body = normalizePastedMathLatex(pasteProof[1].trim());
    const eqParts = splitTopLevelByChar(body, "=").filter(Boolean);
    if (eqParts.length === 2) {
      return {
        kind: "draft",
        text: trimmed,
        draft: normalizeComposerDraft({
          premises: [`${eqParts[0]} = ${eqParts[1]}`],
          targets: [],
          intentOverride: "proof",
          zoomScale: safeZoom,
        }),
      };
    }
  }

  // Natural single-line or multi-line conditional: "Jika ... tentukan/cari/hitung ..."
  const condMatch = /^(?:jika|diketahui|misal(?:kan)?)\s*:?\s*([\s\S]+?)(?:,?\s*(?:maka\s+)?(?:tentukan|cari(?:\s+nilai)?|hitung(?:\s+nilai)?|nilai\s+dari)\s*:?\s*)([\s\S]+)$/i.exec(
    trimmed,
  );
  if (condMatch) {
    const rawPremisesPart = condMatch[1].trim();
    const rawTargetsPart = condMatch[2].trim();

    const premises = rawPremisesPart
      .split(/\r?\n|\s+dan\s+|;|,(?=\s*[^,]*[=<>])/i)
      .map((s) => normalizePastedMathLatex(stripLeadingMarker(s)))
      .filter((s) => looksLikeMathSegment(s))
      .slice(0, COMPOSER_MAX_PREMISES);

    const targets = rawTargetsPart
      .split(/\r?\n|\s+dan\s+|;|,(?=\s*(?:[a-hA-H][.)]\s*)?[^,]+)/i)
      .map((s) => normalizePastedMathLatex(stripLeadingMarker(s).replace(/\?+$/, "").trim()))
      .filter((s) => looksLikeMathSegment(s))
      .slice(0, COMPOSER_MAX_TARGETS);

    if (premises.length >= 1 && targets.length >= 1) {
      return {
        kind: "draft",
        text: trimmed,
        draft: normalizeComposerDraft({
          premises,
          targets,
          intentOverride: "auto",
          zoomScale: safeZoom,
        }),
      };
    }
  }

  // Multi-line equations / labeled `Diketahui:` + `Cari nilai:` / `Tentukan:` blocks.
  if (/\r?\n/.test(trimmed)) {
    const rawLines = trimmed
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);

    const premises: string[] = [];
    const targets: string[] = [];
    let section: "premises" | "targets" = "premises";
    let rejectedNonMath = 0;
    let detectedProglinGoal: ProglinOptimizeGoal | null = null;

    for (const line of rawLines) {
      if (/^(?:diketahui|syarat|jika|kendala)\s*:?$/i.test(line)) {
        section = "premises";
        continue;
      }
      if (/^(?:tentukan|cari(?:\s+nilai)?|ditanya(?:kan)?|hitung(?:\s+nilai)?)\s*:?$/i.test(line)) {
        section = "targets";
        continue;
      }
      const optHeaderOnly = /^(maksimalkan|maksimumkan|maksimum|minimalkan|minimumkan|minimum)\s*:?$/i.exec(line);
      if (optHeaderOnly) {
        detectedProglinGoal = /^min/i.test(optHeaderOnly[1]) ? "min" : "maks";
        section = "targets";
        continue;
      }
      const optInline =
        /^(maksimalkan|maksimumkan|maksimum|minimalkan|minimumkan|minimum)(?:\s+nilai)?(?:\s*[:=]\s*|\s+)(.+)$/i.exec(
          line,
        );
      if (optInline) {
        detectedProglinGoal = /^min/i.test(optInline[1]) ? "min" : "maks";
        const objClean = normalizePastedMathLatex(
          stripLeadingMarker(optInline[2])
            .replace(/^(?:Z|f\s*\([^)]*\))\s*=\s*/i, "")
            .replace(/\?+$/, "")
            .trim(),
        );
        if (looksLikeMathSegment(objClean)) {
          targets.push(objClean);
          // Lines following `Maksimalkan 3x + 4y` are constraints!
          section = "premises";
        } else {
          rejectedNonMath += 1;
        }
        continue;
      }
      const prefixedPremise = /^(?:diketahui|syarat|jika|kendala)\s*:\s*(.+)$/i.exec(line);
      if (prefixedPremise) {
        section = "premises";
        const cleaned = normalizePastedMathLatex(stripLeadingMarker(prefixedPremise[1]));
        if (looksLikeMathSegment(cleaned)) premises.push(cleaned);
        else rejectedNonMath += 1;
        continue;
      }
      const prefixedTarget = /^(?:tentukan|cari(?:\s+nilai)?|ditanya(?:kan)?|hitung(?:\s+nilai)?)\s*:\s*(.+)$/i.exec(line);
      if (prefixedTarget) {
        section = "targets";
        const cleaned = normalizePastedMathLatex(stripLeadingMarker(prefixedTarget[1]).replace(/\?+$/, "").trim());
        if (looksLikeMathSegment(cleaned)) targets.push(cleaned);
        else rejectedNonMath += 1;
        continue;
      }

      const cleaned = normalizePastedMathLatex(stripLeadingMarker(line).replace(/\?+$/, "").trim());
      if (!looksLikeMathSegment(cleaned)) {
        rejectedNonMath += 1;
        continue;
      }
      if (section === "targets") targets.push(cleaned);
      else premises.push(cleaned);
    }

    const totalMath = premises.length + targets.length;
    if (rejectedNonMath > 0 && rejectedNonMath >= totalMath) {
      return { kind: "json_or_note", text: trimmed };
    }
    if (premises.length >= 2 || (premises.length >= 1 && targets.length >= 1)) {
      return {
        kind: "draft",
        text: trimmed,
        draft: normalizeComposerDraft({
          premises: premises.slice(0, COMPOSER_MAX_PREMISES),
          targets: targets.slice(0, COMPOSER_MAX_TARGETS),
          optimizeGoal: detectedProglinGoal ?? "maks",
          intentOverride: "auto",
          zoomScale: safeZoom,
        }),
      };
    }
    if (premises.length === 1 && targets.length === 0 && rejectedNonMath === 0) {
      return { kind: "single", text: premises[0] };
    }
    return { kind: "json_or_note", text: trimmed };
  }

  // Single-line semicolon system `eq1 ; eq2` -> stacked draft
  const singleNormalized = normalizePastedMathLatex(trimmed);
  if (!singleNormalized) return { kind: "ignore", text: "" };
  const semiParts = splitTopLevelByChar(singleNormalized, ";").filter(Boolean);
  if (semiParts.length >= 2) {
    return {
      kind: "draft",
      text: singleNormalized,
      draft: normalizeComposerDraft({
        premises: semiParts.slice(0, COMPOSER_MAX_PREMISES),
        targets: [],
        intentOverride: "auto",
        zoomScale: safeZoom,
      }),
    };
  }

  return { kind: "single", text: singleNormalized };
}
