/**
 * Unit & Property-Based Test Suite for Mathra Frontend Math & Visual Modules:
 *   - solid3d.ts (7 3D solids, scaling laws, Liter conversions, net SVGs)
 *   - plane2d.ts (5 2D shapes, Pythagoras exact radicals, Vector/Segment SVG roundtrips)
 *   - units.ts (metric converter roundtrips & cross-dimension rejection)
 *   - svgRenderers.ts (Tangga Satuan, Compound Units, Eigen/LU/SVD/Gram-Schmidt, Student-t)
 */

import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const appDir = path.resolve(__dirname, "..");
const esbuildBin = path.join(appDir, "node_modules", ".bin", "esbuild");
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "mathra-fe-tests-"));

function bundleModule(relSrc, outName) {
  const entry = path.join(appDir, relSrc);
  const outfile = path.join(tmpDir, outName);
  execFileSync(esbuildBin, [
    entry,
    "--bundle",
    "--format=esm",
    "--platform=node",
    `--outfile=${outfile}`,
  ]);
  return import(pathToFileURL(outfile).href);
}

const solid3d = await bundleModule("src/solid3d.ts", "solid3d.mjs");
const plane2d = await bundleModule("src/plane2d.ts", "plane2d.mjs");
const units = await bundleModule("src/units.ts", "units.mjs");
const svgRenderers = await bundleModule("src/svgRenderers.ts", "svgRenderers.mjs");
const explainer = await bundleModule("src/explainer.ts", "explainer.mjs");
const boardLayout = await bundleModule("src/boardLayout.ts", "boardLayout.mjs");
const boardTheme = await bundleModule("src/boardTheme.ts", "boardTheme.mjs");
const formulasMod = await bundleModule("src/formulas.ts", "formulas.mjs");
const skinsMod = await bundleModule("src/skins/index.ts", "skins.mjs");
const practiceMod = await bundleModule("src/ui/practiceSector.ts", "practiceSector.mjs");
const practiceBiomesMod = await bundleModule("src/ui/practiceBiomes.ts", "practiceBiomes.mjs");
const practiceMasteryMod = await bundleModule("src/ui/practiceMastery.ts", "practiceMastery.mjs");
const cosmicMod = await bundleModule("src/ui/cosmicBackdrop.ts", "cosmicBackdrop.mjs");
const cosmicTileCacheMod = await bundleModule("src/ui/cosmicTileCache.ts", "cosmicTileCache.mjs");
const domUtilsMod = await bundleModule("src/ui/domUtils.ts", "domUtils.mjs");
const stepPlayerMod = await bundleModule("src/ui/stepPlayer.ts", "stepPlayer.mjs");
const clipboardMod = await bundleModule("src/io/clipboardAndExport.ts", "clipboardAndExport.mjs");
const keypadTplMod = await bundleModule("src/ui/keypadTemplates.ts", "keypadTemplates.mjs");
const appTplMod = await bundleModule("src/ui/appTemplate.ts", "appTemplate.mjs");
const implicitPlotMod = await bundleModule("src/graph/implicitPlot.ts", "implicitPlot.mjs");
const bridgeMod = await bundleModule("src/bridge.ts", "bridge.mjs");
const composerModelMod = await bundleModule("src/ui/composerModel.ts", "composerModel.mjs");
const boardCameraMod = await bundleModule("src/ui/boardCamera.ts", "boardCamera.mjs");
const specialCardMod = await bundleModule("src/ui/specialCardRenderers.ts", "specialCardRenderers.mjs");
const stepCopyMod = await bundleModule("src/ui/stepCopyUtils.ts", "stepCopyUtils.mjs");
const cameraPerfMod = await bundleModule("src/ui/boardCameraPerf.ts", "boardCameraPerf.mjs");
const inkRendererMod = await bundleModule("src/ui/boardInkRenderer.ts", "boardInkRenderer.mjs");

function assertCleanSvg(svg, label) {
  assert.ok(typeof svg === "string" && svg.includes("<svg") && svg.includes("</svg>"), `${label}: missing <svg>...</svg>`);
  assert.ok(!svg.includes("NaN"), `${label}: contains NaN`);
  assert.ok(!svg.includes("Infinity"), `${label}: contains Infinity`);
  assert.ok(!svg.includes("undefined"), `${label}: contains undefined`);
  assert.ok(!/font-family=""/.test(svg), `${label}: broken nested double quotes in font-family (breaks PNG export)`);
  assert.ok(!/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/.test(svg), `${label}: unescaped bare & breaks strict XML SVG parsing`);
}

// ============================================================================
// 1. Bangun Ruang 3D (`solid3d.ts`)
// ============================================================================

test("solid3d: all 7 solids satisfy k^3 volume and k^2 surface-area scaling laws", () => {
  const kinds = Object.keys(solid3d.SOLID_SPECS);
  assert.equal(kinds.length, 7);

  for (const kind of kinds) {
    const base = solid3d.defaultSolidParams(kind);
    const m1 = solid3d.computeSolidMetrics(kind, base, "cm");
    assert.ok(Number.isFinite(m1.volume) && m1.volume > 0, `${kind} volume`);
    assert.ok(Number.isFinite(m1.surfaceArea) && m1.surfaceArea > 0, `${kind} area`);

    for (const k of [2, 3.5, 0.5]) {
      const scaled = {};
      for (const [key, val] of Object.entries(base)) {
        scaled[key] = val * k;
      }
      const mk = solid3d.computeSolidMetrics(kind, scaled, "cm");
      assert.ok(
        Math.abs(mk.volume / m1.volume - k ** 3) < 1e-8,
        `${kind} volume scaling k=${k} failed`,
      );
      assert.ok(
        Math.abs(mk.surfaceArea / m1.surfaceArea - k ** 2) < 1e-8,
        `${kind} area scaling k=${k} failed`,
      );
    }

    const netSvg = solid3d.renderSolidNetSvg(kind, base);
    assertCleanSvg(netSvg, `solid3d net ${kind}`);
  }
});

test("solid3d: exact volume-to-Liter conversions across mm, cm, dm, m", () => {
  // 10 cm cube = 1000 cm^3 = 1 Liter
  const c10 = solid3d.computeSolidMetrics("cube", { s: 10 }, "cm");
  assert.ok(Math.abs(c10.volumeLiters - 1) < 1e-9);

  // 1 m cube = 1 m^3 = 1000 Liters
  const m1 = solid3d.computeSolidMetrics("cube", { s: 1 }, "m");
  assert.ok(Math.abs(m1.volumeLiters - 1000) < 1e-9);

  // 100 mm cube = 10 cm cube = 1 Liter
  const mm100 = solid3d.computeSolidMetrics("cube", { s: 100 }, "mm");
  assert.ok(Math.abs(mm100.volumeLiters - 1) < 1e-9);

  // Bathtub 100 cm x 60 cm x 70 cm = 420 Liters
  const tub = solid3d.computeSolidMetrics("box", { p: 100, l: 60, t: 70 }, "cm");
  assert.ok(Math.abs(tub.volumeLiters - 420) < 1e-9);
});

// ============================================================================
// 2. Bangun Datar 2D & Pythagoras (`plane2d.ts`)
// ============================================================================

test("plane2d: Pythagoras exact radicals, a^2+b^2=c^2 invariant, and SVG visual", () => {
  const triples = [
    [3, 4, "5"],
    [5, 12, "13"],
    [6, 8, "10"],
    [1, 1, "\\sqrt{2}"],
    [2, 4, "2\\sqrt{5}"],
  ];
  for (const [a, b, expectedLatex] of triples) {
    const m = plane2d.computePlane2DMetrics("pythagoras", { a, b }, "cm");
    assert.ok(
      m.cards[0].latex.startsWith(expectedLatex),
      `Pythagoras (${a},${b}): expected ${expectedLatex}, got ${m.cards[0].latex}`,
    );
    assert.ok(Math.abs(m.area - 0.5 * a * b) < 1e-9);
    const c = m.perimeter - a - b;
    assert.ok(Math.abs(c * c - (a * a + b * b)) < 1e-8);
    const sqSvg = plane2d.renderPlane2DSvg("pythagoras", { a, b }, "cm", { showSquares: true });
    assertCleanSvg(sqSvg, `pyth ${a},${b}`);
    assert.ok(sqSvg.includes('xmlns="http://www.w3.org/2000/svg"'), "Pythagoras SVG must include xmlns for PNG export");
    // Ensure `b = ...` and `b² = ...` never share the same Y coordinate inside the orange square
    const bLabelY = sqSvg.match(/y="([0-9.]+)"[^>]*>b = /)?.[1];
    const bSqY = sqSvg.match(/y="([0-9.]+)"[^>]*>b² = /)?.[1];
    assert.ok(bLabelY && bSqY && Math.abs(Number(bSqY) - Number(bLabelY)) >= 12, `Pythagoras b & b^2 overlap: y=${bLabelY} vs ${bSqY}`);
    assertCleanSvg(plane2d.renderPlane2DSvg("pythagoras", { a, b }, "cm", { showSquares: false }), `pyth nosq ${a},${b}`);
  }
});

test("plane2d: Circle, Trapezoid, Parallelogram, Kite invariants and clean SVGs", () => {
  // Circle 360° == full circle, 90° == 1/4 circle
  const c360 = plane2d.computePlane2DMetrics("circle", { r: 7, deg: 360 }, "cm");
  const c90 = plane2d.computePlane2DMetrics("circle", { r: 7, deg: 90 }, "cm");
  assert.ok(Math.abs(c360.area - Math.PI * 49) < 1e-9);
  assert.ok(Math.abs(c90.area - c360.area / 4) < 1e-9);

  // Trapezoid with a == b reduces to rectangle a * t
  const trapRect = plane2d.computePlane2DMetrics("trapezoid", { a: 8, b: 8, t: 5 }, "m");
  assert.ok(Math.abs(trapRect.area - 40) < 1e-9);
  assert.ok(Math.abs(trapRect.perimeter - 26) < 1e-9);

  // Parallelogram area invariant under horizontal shear `shift`
  const p1 = plane2d.computePlane2DMetrics("parallelogram", { a: 9, t: 4, shift: 1 }, "cm");
  const p2 = plane2d.computePlane2DMetrics("parallelogram", { a: 9, t: 4, shift: 7 }, "cm");
  assert.ok(Math.abs(p1.area - 36) < 1e-9);
  assert.ok(Math.abs(p2.area - 36) < 1e-9);

  // Kite with split = 0.5 is a Rhombus (all 4 sides equal)
  const rhomb = plane2d.computePlane2DMetrics("kite", { d1: 6, d2: 8, split: 0.5 }, "cm");
  assert.ok(Math.abs(rhomb.area - 24) < 1e-9);
  assert.ok(Math.abs(rhomb.perimeter - 20) < 1e-9);

  for (const kind of Object.keys(plane2d.PLANE2D_SPECS)) {
    const svg = plane2d.renderPlane2DSvg(kind, plane2d.defaultPlane2DParams(kind), "cm");
    assertCleanSvg(svg, `plane2d ${kind}`);
  }
});

test("plane2d: 2D Vector/Segment SVG coordinate roundtrip across all zoom ranges", () => {
  for (const range of [8, 12, 16, 24]) {
    for (let x = -range; x <= range; x += 2) {
      for (let y = -range; y <= range; y += 2) {
        const { sx, sy } = plane2d.geoWorldToSvg(x, y, range);
        const back = plane2d.geoSvgToWorld(sx, sy, range, 0.5);
        assert.equal(back.x, x, `x roundtrip range=${range}`);
        assert.equal(back.y, y, `y roundtrip range=${range}`);
      }
    }
  }
  const vecSvg = plane2d.renderGeo2DSvg({
    mode: "vector",
    vecOp: "add",
    showProj: true,
    ax: 4,
    ay: 2,
    bx: 1,
    by: 4,
    projX: 0.7,
    projY: 2.8,
    vecAngleDeg: 49.4,
  });
  assertCleanSvg(vecSvg, "geo2d vector");
  const segSvg = plane2d.renderGeo2DSvg({
    mode: "segment",
    vecOp: "add",
    showProj: false,
    ax: -3,
    ay: -2,
    bx: 4,
    by: 5,
    projX: null,
    projY: null,
    vecAngleDeg: null,
  });
  assertCleanSvg(segSvg, "geo2d segment");
});

// ============================================================================
// 3. Standalone Metric Converter (`units.ts`)
// ============================================================================

test("units.ts: mixed evaluation & cross-dimension collision protection", () => {
  const ok = units.evaluateMixedUnitExpression("1 km + 250 m", "m");
  assert.equal(ok.ok, true);
  assert.ok(Math.abs(ok.result - 1250) < 1e-9);

  const bad = units.evaluateMixedUnitExpression("5 m + 2 L", "m");
  assert.equal(bad.ok, false);
});

// ============================================================================
// 4. SVG Renderers: Tangga Satuan, Compound Units, Linalg 4 Methods, Student-t
// ============================================================================

test("svgRenderers: Tangga Satuan has clickable rungs across all 4 dimensions", () => {
  const expectedCounts = { length: 7, area: 7, volume: 6, mass: 9 };
  for (const [dim, count] of Object.entries(expectedCounts)) {
    const svg = svgRenderers.renderUnitStaircaseSvg(dim, [], dim === "mass" ? "kg" : dim === "volume" ? "L" : dim === "area" ? "m2" : "m");
    assertCleanSvg(svg, `staircase ${dim}`);
    const rungs = svg.match(/data-stair-unit="/g) ?? [];
    assert.equal(rungs.length, count, `${dim} rung count`);
  }
});

test("svgRenderers: Compound Unit Diagram & 4 Advanced Linear Algebra visuals", () => {
  const compHtml = svgRenderers.renderCompoundUnitDiagramHtml({
    display: "0.001 kg·m²",
    latex: "0.001\\,\\text{kg}\\cdot\\text{m}^2",
    approx_f64: 0.001,
    alt_note: "Satuan gabungan SI (kg·m²)",
    dim_kind: "scalar",
    output_unit_key: "kg·m²",
    output_unit_symbol: "kg·m²",
    source_units: ["dg", "dm", "m"],
    available_units: [],
    term_factors: [
      { op: "", raw_val: "10", unit_symbol: "dg", dim_label: "Massa", si_val: "0.001", si_unit: "kg", factor_label: "÷ 10.000" },
      { op: "×", raw_val: "10", unit_symbol: "dm", dim_label: "Panjang", si_val: "1", si_unit: "m", factor_label: "÷ 10" },
      { op: "×", raw_val: "1", unit_symbol: "m", dim_label: "Panjang", si_val: "1", si_unit: "m", factor_label: "× 1" },
    ],
    quantity_label: "Momen inersia (I)",
    steps: [],
  });
  assert.ok(compHtml.includes("Momen inersia (I)"));
  assert.ok(compHtml.includes("Jalur angka") && compHtml.includes("Jalur satuan"));

  // Eigen (real + complex rotation), LU (2x2 & 3x3), SVD, Gram-Schmidt
  const matReal = "\\begin{pmatrix}4 & 1 \\\\ 2 & 3\\end{pmatrix}";
  const matRot = "\\begin{pmatrix}0 & -1 \\\\ 1 & 0\\end{pmatrix}";
  const mat3 = "[[2, 1, 1], [4, 3, 3], [8, 7, 9]]";

  assertCleanSvg(svgRenderers.renderAdvancedLinalgVisual("mat_eigen", matReal), "eigen real");
  assertCleanSvg(svgRenderers.renderAdvancedLinalgVisual("mat_eigen", matRot), "eigen complex");
  const lu3 = svgRenderers.renderAdvancedLinalgVisual("mat_lu", mat3);
  assert.ok(lu3.includes("L (bawah)") && lu3.includes("U (atas)") && !lu3.includes("NaN"));
  assertCleanSvg(svgRenderers.renderAdvancedLinalgVisual("mat_svd", matReal), "svd 2x2");
  assertCleanSvg(svgRenderers.renderAdvancedLinalgVisual("mat_gram_schmidt", matReal), "gram-schmidt 2x2");
});

test("svgRenderers: studentTCrit matches exact textbook t-table and renderTDistSvg is clean", () => {
  // Exact textbook two-tailed critical values [df, alpha, expected]
  const table = [
    [1, 0.05, 12.706],
    [2, 0.05, 4.303],
    [5, 0.05, 2.571],
    [10, 0.05, 2.228],
    [30, 0.05, 2.042],
    [100, 0.05, 1.984],
    [10, 0.01, 3.169],
    [30, 0.01, 2.750],
    [10, 0.10, 1.812],
    [30, 0.10, 1.697],
  ];
  for (const [df, alpha, expected] of table) {
    const got = svgRenderers.studentTCrit(df, alpha);
    assert.ok(
      Math.abs(got - expected) < 0.015,
      `studentTCrit(df=${df}, alpha=${alpha}): expected ${expected}, got ${got}`,
    );
  }

  const svg = svgRenderers.renderTDistSvg(
    {
      count: 10,
      mean: 84,
      sample_std_dev: 4.2,
      mu0: 80,
      t_stat: 3.01,
      df: 9,
      p_value_two_tailed: 0.0147,
      ci95_low: 80.99,
      ci95_high: 87.01,
      significant_005: true,
    },
    0.05,
  );
  assertCleanSvg(svg, "t-dist svg");
  assert.ok(svg.includes("Tolak H₀"));
});

// ============================================================================
// 5. Concept Knowledge Graph (`?` + Mode B Branching) & Digit Carry Engine
// ============================================================================

test("explainer: CONCEPT_GRAPH is a strict acyclic DAG with zero dangling branches", () => {
  const graph = explainer.CONCEPT_GRAPH;
  const ids = Object.keys(graph);
  assert.ok(ids.length >= 25, `expected >= 25 concepts, got ${ids.length}`);

  const visiting = new Set();
  const visited = new Set();
  const dfs = (id) => {
    assert.ok(graph[id], `dangling branch target: ${id}`);
    assert.ok(graph[id].what.length > 10 && graph[id].why.length > 10, `empty prose on ${id}`);
    assert.ok(!visiting.has(id), `cycle detected involving concept ${id}`);
    if (visited.has(id)) return;
    visiting.add(id);
    for (const next of graph[id].branches) {
      dfs(next);
    }
    visiting.delete(id);
    visited.add(id);
  };
  for (const id of ids) dfs(id);

  assert.equal(explainer.detectConceptId("", "Hitung luas dalam are", "Konversi & hitung satuan = 1 are"), "unit_are");
  assert.equal(explainer.detectConceptId("FlipInequality", "Bagi -2", "Pertidaksamaan"), "ineq_flip");
  assert.equal(explainer.detectConceptId("", "", "Porogapit Bulat & Sisa"), "porogapit");
  // Regression guard: Indonesian words like `penjumlahan` (contains `ml`) and `karena` (contains `are`) MUST NOT trigger unit concepts!
  assert.equal(
    explainer.detectConceptId("CombineLikeTerms", "Hitung penjumlahan: 32000 + 36 = 32036", "Urutan Operasi (KABATAKU)"),
    "kabataku",
  );
  assert.equal(
    explainer.detectConceptId("", "Sederhanakan karena tanda sama", "Urutan Operasi (KABATAKU)"),
    "kabataku",
  );
  assert.deepEqual(explainer.extractStepMulPair("Hitung perkalian: 56 * 96 = 5376"), { a: "56", b: "96" });
  assert.equal(explainer.extractStepMulPair("Hitung penjumlahan: 32000 + 36 = 32036"), null);
  assert.equal(explainer.extractStepMulPair("Kali dengan 1 * 5 = 5"), null);

  // Full cross-topic false-positive matrix across real Indonesian step captions
  const matrix = [
    ["CombineLikeTerms", "Hitung penjumlahan: 32000 + 36 = 32036", "Urutan Operasi (KABATAKU)", "kabataku"],
    ["Initial", "Bagi 895 dengan 99 sisa 4", "Porogapit Bulat & Sisa", "porogapit"],
    ["FlipInequality", "Kalikan kedua ruas dengan -1 (balik tanda)", "Pertidaksamaan Linear", "ineq_flip"],
    ["Transpose", "Pindah ruas +6 menjadi -6", "Metode Pindah Ruas", "linear_transpose"],
    ["Balance", "Kurangi kedua ruas dengan 6 (konsep neraca)", "Metode Neraca", "balance_rule"],
    ["CombineLikeTerms", "Hitung diskriminan D = b^2 - 4ac", "Rumus ABC (Kuadratik)", "quad_discriminant"],
    ["Initial", "Eliminasi variabel y dari kedua persamaan", "SPLDV Eliminasi", "spldv"],
    ["Initial", "Susun persamaan karakteristik det(A - λI) = 0", "Nilai Eigen (Karakteristik 2×2)", "mat_eigen"],
    ["Initial", "Faktorisasi matriks PA = LU", "Dekomposisi LU", "mat_lu"],
    ["Initial", "Hitung nilai singular σ₁ dan σ₂", "Dekomposisi Nilai Singular (SVD)", "mat_svd"],
    ["Initial", "Kurangkan proyeksi ortogonal untuk basis ortonormal", "Ortonormalisasi Gram-Schmidt", "mat_gram_schmidt"],
    ["Initial", "Tentukan antiturunan lalu substitusi batas", "Integral Tentu", "calc_int"],
    ["Initial", "Hitung turunan pertama f'(x)", "Turunan Orde 1", "calc_deriv"],
    ["Initial", "Evaluasi limit x menuju 2 dengan L'Hôpital", "Limit Fungsi", "calc_limit"],
    ["Initial", "Hitung statistik uji-t dan p-value dua arah", "Uji Hipotesis t-Test", "stat_ttest"],
    ["Initial", "Hasil akhir dalam are", "Konversi & hitung satuan = 1 are", "unit_are"],
    ["Initial", "Hasil akhir dalam mL", "Konversi & hitung satuan = 500 mL", "unit_liter"],
    ["Initial", "Hasil eksak dalam satuan gabungan SI", "Konversi & hitung satuan = 10000 kg²", "unit_compound"],
    ["Initial", "Satuan: pinjam ke kiri (jadi 12), lalu 12 − 8 = 4", "Pengurangan Bersusun (SVG) = 334", "borrow_rule"],
    ["Initial", "Satuan: 8 + 5 = 13 → tulis 3, simpan +1", "Penjumlahan Bersusun (SVG) = 1043", "carry_rule"],
    ["Initial", "Bagi 36 dengan prima terkecil 2", "Pohon Faktor Prima = 2² × 3²", "prime_factor"],
    ["Initial", "Samakan penyebut dengan KPK(3, 4) = 12", "Operasi Pecahan = 11/12", "frac_ops"],
    ["Initial", "Sederhanakan pangkat basis sama", "Sifat Pangkat = 128", "exp_laws"],
  ];
  for (const [kind, desc, title, expected] of matrix) {
    const got = explainer.detectConceptId(kind, desc, title);
    assert.equal(got, expected, `detectConceptId(${kind}, "${desc}", "${title}") -> ${got} != ${expected}`);
    if (!title.toLowerCase().includes("satuan")) {
      assert.ok(!got.startsWith("unit_"), `Non-unit topic "${title}" falsely matched unit concept "${got}"!`);
    }
  }
});

test("explainer: Spotlight step progression for 56x93 switches carries (+1 -> +5), dims completed rows, and hides carries in Semua", () => {
  const steps = explainer.buildColumnMulSpotlightSteps("56", "93");
  assert.equal(steps.length, 5); // 2 digits for x3 + 2 digits for x9 + 1 sum step

  // Step 0 (6 x 3 = 18): shows +1 carry, does NOT show +5, does NOT show final 5208
  const s0 = explainer.renderColumnMulSpotlightHtml("56", "93", 0, false);
  assertCleanSvg(s0, "spotlight 56x93 step 0");
  assert.ok(s0.includes("+1"), "Step 0 should show +1 carry");
  assert.ok(!s0.includes("+5"), "Step 0 must NOT show +5 carry yet");
  assert.ok(!s0.includes("5208"), "Step 0 must NOT show final sum yet");

  // Step 2 (6 x 9 = 54): replaces carry with +5, dims previous row (`svg-dimmed`), no +1 left!
  const s2 = explainer.renderColumnMulSpotlightHtml("56", "93", 2, false);
  assertCleanSvg(s2, "spotlight 56x93 step 2");
  assert.ok(s2.includes("+5"), "Step 2 should show +5 carry");
  assert.ok(!s2.includes("+1"), "Step 2 must replace +1 carry, never stack");
  assert.ok(s2.includes("svg-dimmed"), "Step 2 should dim completed row 1");

  // Step 4 (Sum): dims top factors, reveals 5208, no floating carry badge
  const s4 = explainer.renderColumnMulSpotlightHtml("56", "93", 4, false);
  assertCleanSvg(s4, "spotlight 56x93 step 4");
  assert.ok(s4.includes("+") && !s4.includes("+1") && !s4.includes("+5"));

  // Semua (showAll = true): hides top floating carry badges (no overlap), shows micro breakdown list below, zero dimmed rows!
  const all = explainer.renderColumnMulSpotlightHtml("56", "93", 4, true);
  assertCleanSvg(all, "spotlight 56x93 showAll");
  assert.ok(!all.includes("svg-dimmed"), "showAll must NOT dim any rows");
  assert.ok(all.includes("carry-micro-list"), "showAll must display full micro breakdown list");
});

test("explainer: digit-by-digit carry multiplication 99x9 and 50 random pairs match exact BigInt", () => {
  const c99 = explainer.computeDigitCarryMul("99", "9");
  assert.equal(c99.finalProduct, "891");
  assert.equal(c99.rows.length, 1);
  assert.deepEqual(c99.rows[0].carriesAbove, [8, null]);
  assert.equal(c99.rows[0].steps.length, 2);
  assert.equal(c99.rows[0].steps[0].rawProd, 81);
  assert.equal(c99.rows[0].steps[0].writeDigit, 1);
  assert.equal(c99.rows[0].steps[0].carryOut, 8);
  assert.equal(c99.rows[0].steps[1].total, 89);

  assertCleanSvg(explainer.renderDigitCarryMulSvg("99", "9"), "carry svg 99x9");
  assertCleanSvg(explainer.renderDigitCarryMulSvg("99", "29"), "carry svg 99x29");

  // Property check over 50 multi-digit pairs: sum of shifted partial rows == exact BigInt product!
  let seed = 0x1234567;
  const nextInt = (max) => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return 1 + (seed % max);
  };
  for (let i = 0; i < 50; i++) {
    const a = String(nextInt(9999));
    const b = String(nextInt(999));
    const res = explainer.computeDigitCarryMul(a, b);
    assert.equal(res.finalProduct, (BigInt(a) * BigInt(b)).toString());
    let sumRows = 0n;
    for (const r of res.rows) {
      sumRows += BigInt(r.rowResult) * 10n ** BigInt(r.shift);
    }
    assert.equal(sumRows.toString(), res.finalProduct);
  }
});

test("explainer: column add/sub Spotlight handles chain-borrowing across zeros, negative swap, and 100 random BigInt pairs", () => {
  // Chain-borrowing across zero: 502 - 168 = 334
  const sub502 = explainer.computeDigitAddSub("502", "168", "sub");
  assert.equal(sub502.finalResult, "334");
  assert.equal(sub502.swappedForNegative, false);
  assert.deepEqual(sub502.steps[0].topSnapshot, [12, 9, 4]);
  assert.deepEqual(sub502.steps[0].crossedSnapshot, [true, true, true]);

  // Triple-zero chain borrow: 1000 - 437 = 563
  const sub1000 = explainer.computeDigitAddSub("1000", "437", "sub");
  assert.equal(sub1000.finalResult, "563");
  assert.deepEqual(sub1000.steps[0].topSnapshot, [10, 9, 9, 0]);

  // Negative swap: 56 - 93 = -37
  const subNeg = explainer.computeDigitAddSub("56", "93", "sub");
  assert.equal(subNeg.finalResult, "-37");
  assert.equal(subNeg.swappedForNegative, true);
  assert.equal(subNeg.topStr, "93");
  assert.equal(subNeg.botStr, "56");

  // Carry addition: 568 + 475 = 1043
  const add568 = explainer.computeDigitAddSub("568", "475", "add");
  assert.equal(add568.finalResult, "1043");
  assert.equal(add568.steps[0].carryOut, 1);
  assert.equal(add568.steps[1].carryIn, 1);
  assert.equal(add568.steps[1].carryOut, 1);

  // Spotlight HTML renders cleanly across every step + showAll
  for (let i = 0; i < sub502.steps.length; i++) {
    assertCleanSvg(explainer.renderAddSubSpotlightHtml("502", "168", "sub", i, false), `sub 502-168 step ${i}`);
  }
  assertCleanSvg(explainer.renderAddSubSpotlightHtml("502", "168", "sub", 0, true), "sub 502-168 showAll");
  assertCleanSvg(explainer.renderAddSubSpotlightHtml("56", "93", "sub", 1, false), "sub 56-93 neg");
  assertCleanSvg(explainer.renderAddSubSpotlightHtml("568", "475", "add", 1, false), "add 568+475 step 1");
  assertCleanSvg(explainer.renderAddSubSpotlightHtml("568", "475", "add", 2, true), "add 568+475 showAll");

  // Property check: 50 random add + 50 random sub pairs match BigInt exact arithmetic
  let seed = 0x51a7f3;
  const nextInt = (max) => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed % max;
  };
  for (let i = 0; i < 50; i++) {
    const a = String(nextInt(100000));
    const b = String(nextInt(100000));
    const rAdd = explainer.computeDigitAddSub(a, b, "add");
    assert.equal(rAdd.finalResult, (BigInt(a) + BigInt(b)).toString());
    const rSub = explainer.computeDigitAddSub(a, b, "sub");
    assert.equal(rSub.finalResult, (BigInt(a) - BigInt(b)).toString());
  }
});

test("explainer: Prime Factor Tree Spotlight builds exact prime factorizations across 50 random integers", () => {
  const isPrime = (k) => {
    if (k < 2) return false;
    for (let d = 2; d * d <= k; d++) if (k % d === 0) return false;
    return true;
  };

  const t36 = explainer.buildPrimeFactorTree(36);
  assert.equal(t36.isAlreadyPrime, false);
  assert.deepEqual(t36.primes, [2, 2, 3, 3]);
  assert.equal(t36.formattedPow, "2² × 3²");
  assert.equal(t36.splits.length, 3);
  assert.equal(t36.captions.length, 4);

  const t120 = explainer.buildPrimeFactorTree(120);
  assert.equal(t120.formattedPow, "2³ × 3 × 5");

  const t97 = explainer.buildPrimeFactorTree(97);
  assert.equal(t97.isAlreadyPrime, true);
  assert.deepEqual(t97.primes, [97]);
  assert.equal(t97.captions.length, 1);

  for (let i = 0; i < t36.captions.length; i++) {
    assertCleanSvg(explainer.renderPrimeTreeSpotlightHtml(36, i, false), `prime tree 36 step ${i}`);
  }
  const all36 = explainer.renderPrimeTreeSpotlightHtml(36, 0, true);
  assertCleanSvg(all36, "prime tree 36 showAll");
  assert.ok(all36.includes("2² × 3²"));
  assertCleanSvg(explainer.renderPrimeTreeSpotlightHtml(97, 0, false), "prime tree 97");

  let seed = 0x998877;
  const nextInt = (max) => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return 2 + (seed % max);
  };
  for (let i = 0; i < 50; i++) {
    const n = nextInt(4998);
    const tree = explainer.buildPrimeFactorTree(n);
    const prod = tree.primes.reduce((acc, p) => acc * p, 1);
    assert.equal(prod, n, `prime product mismatch for ${n}`);
    for (const p of tree.primes) {
      assert.ok(isPrime(p), `factor ${p} of ${n} is not prime!`);
    }
  }
});

test("explainer: Fraction Operations Spotlight (LCM bars, Area Grid, Flip-Multiply) matches exact BigInt across 80 random cases", () => {
  const fAdd = explainer.computeFractionOp(2, 3, "add", 1, 4);
  assert.equal(fAdd.finalDisplay, "11/12");
  assert.equal(fAdd.lcmDen, 12);
  assert.equal(fAdd.steps.length, 3); // init -> lcm -> combine

  const fSub = explainer.computeFractionOp(5, 6, "sub", 1, 3);
  assert.equal(fSub.finalDisplay, "1/2");
  assert.equal(fSub.gcdReduce, 3);
  assert.equal(fSub.steps.length, 4); // init -> lcm -> combine -> reduce

  const fMul = explainer.computeFractionOp(2, 3, "mul", 3, 4);
  assert.equal(fMul.finalDisplay, "1/2");
  assert.equal(fMul.rawNum, 6);
  assert.equal(fMul.rawDen, 12);

  const fDiv = explainer.computeFractionOp(3, 4, "div", 2, 5);
  assert.equal(fDiv.finalDisplay, "15/8");
  assert.equal(fDiv.mixedDisplay, "1 7/8");
  assert.equal(fDiv.steps.some((s) => s.kind === "flip"), true);

  // Verify clean SVG across every step & showAll for all 4 operations
  for (const [a, b, op, c, d] of [
    [2, 3, "add", 1, 4],
    [5, 6, "sub", 1, 3],
    [2, 3, "mul", 3, 4],
    [3, 4, "div", 2, 5],
    [1, 2, "sub", 3, 4],
  ]) {
    const r = explainer.computeFractionOp(a, b, op, c, d);
    for (let i = 0; i < r.steps.length; i++) {
      assertCleanSvg(
        explainer.renderFractionSpotlightHtml(a, b, op, c, d, i, false),
        `frac ${a}/${b} ${op} ${c}/${d} step ${i}`,
      );
    }
    assertCleanSvg(
      explainer.renderFractionSpotlightHtml(a, b, op, c, d, 0, true),
      `frac ${a}/${b} ${op} ${c}/${d} showAll`,
    );
  }

  // Property check: 80 random fraction pairs across +, -, *, / match exact BigInt rational math
  const gcdBig = (x, y) => {
    let a = x < 0n ? -x : x;
    let b = y < 0n ? -y : y;
    while (b !== 0n) [a, b] = [b, a % b];
    return a || 1n;
  };
  let seed = 0xabcdef;
  const nextInt = (lo, hi) => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return lo + (seed % (hi - lo + 1));
  };
  const ops = ["add", "sub", "mul", "div"];
  for (let i = 0; i < 80; i++) {
    const n1 = nextInt(-12, 15);
    const d1 = nextInt(1, 12);
    let n2 = nextInt(-12, 15);
    const d2 = nextInt(1, 12);
    const op = ops[i % 4];
    if (op === "div" && n2 === 0) n2 = 3;

    const got = explainer.computeFractionOp(n1, d1, op, n2, d2);
    const bn1 = BigInt(n1);
    const bd1 = BigInt(d1);
    const bn2 = BigInt(n2);
    const bd2 = BigInt(d2);
    let en = 0n;
    let ed = 1n;
    if (op === "add") {
      en = bn1 * bd2 + bn2 * bd1;
      ed = bd1 * bd2;
    } else if (op === "sub") {
      en = bn1 * bd2 - bn2 * bd1;
      ed = bd1 * bd2;
    } else if (op === "mul") {
      en = bn1 * bn2;
      ed = bd1 * bd2;
    } else {
      en = bn1 * bd2;
      ed = bd1 * bn2;
    }
    if (ed < 0n) {
      en = -en;
      ed = -ed;
    }
    const g = en === 0n ? ed : gcdBig(en, ed);
    const expNum = en === 0n ? 0n : en / g;
    const expDen = en === 0n ? 1n : ed / g;
    const expDisp = expDen === 1n ? expNum.toString() : `${expNum}/${expDen}`;
    assert.equal(got.finalDisplay, expDisp, `mismatch for ${n1}/${d1} ${op} ${n2}/${d2}`);
  }

  // Regression guard for large-denominator improper sum (1/2 + 59/79 = 197/158):
  // must show dual-bar `1 utuh` + KaTeX remainder `\frac{39}{158}`, percentage `50%`, and KaTeX stage grid!
  const bigHtml = explainer.renderFractionSpotlightHtml(1, 2, "add", 59, 79, 2, true);
  assertCleanSvg(bigHtml, "frac 1/2 + 59/79");
  assert.ok(bigHtml.includes("1 utuh"), "improper result > 1 must show `1 utuh` dual bar");
  assert.ok(bigHtml.includes("frac-rem-katex") && bigHtml.includes("158"), "improper result > 1 must render remainder bar in KaTeX");
  assert.ok(bigHtml.includes("50%"), "large-denominator bar must show clean percentage");
  assert.ok(bigHtml.includes("frac-katex-stage"), "add/sub spotlight must use structured KaTeX stage without text overlap");
});

test("explainer: Square Root Spotlight (`sqrt_simplify`) satisfies outside^2 * inside == n across 60 random cases", () => {
  const s72 = explainer.computeSqrtSimplify(72);
  assert.equal(s72.display, "6√2");
  assert.deepEqual(s72.pairs, [2, 3]);
  assert.deepEqual(s72.leftovers, [2]);
  assert.equal(s72.outside, 6);
  assert.equal(s72.inside, 2);

  const s144 = explainer.computeSqrtSimplify(144);
  assert.equal(s144.display, "12");
  assert.equal(s144.isPerfectSquare, true);

  const s30 = explainer.computeSqrtSimplify(30);
  assert.equal(s30.display, "√30");
  assert.equal(s30.isSquareFree, true);

  for (const n of [72, 144, 30, 180, 97]) {
    const r = explainer.computeSqrtSimplify(n);
    for (let i = 0; i < r.steps.length; i++) {
      assertCleanSvg(explainer.renderSqrtSpotlightHtml(n, i, false), `sqrt(${n}) step ${i}`);
    }
    assertCleanSvg(explainer.renderSqrtSpotlightHtml(n, 0, true), `sqrt(${n}) showAll`);
  }

  let seed = 0x771122;
  const nextInt = (max) => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return 2 + (seed % max);
  };
  for (let i = 0; i < 60; i++) {
    const n = nextInt(4998);
    const r = explainer.computeSqrtSimplify(n);
    assert.equal(r.outside * r.outside * r.inside, n, `sqrt invariant failed for ${n}`);
    // Verify `inside` is square-free (no d^2 divides inside for d >= 2)
    for (let d = 2; d * d <= r.inside; d++) {
      assert.notEqual(r.inside % (d * d), 0, `inside=${r.inside} is not square-free for n=${n}`);
    }
  }
});

test("extreme-scale SVG budget gate: bounded DOM primitives and readable viewBox width on mobile", () => {
  const countPrimitives = (html) => (html.match(/<(?:line|text|rect|circle|path)\b/g) || []).length;
  const parseViewBoxWidth = (html) => {
    const m = html.match(/viewBox="0 0 (\d+(?:\.\d+)?) \d+(?:\.\d+)?"/);
    return m ? Number(m[1]) : 0;
  };

  // 1. Vektor 2D at extreme coordinates (-5411,-5287) & (-7348,7043) and ±100,000 must NEVER flood grid lines!
  for (const [ax, ay, bx, by] of [
    [-5411, -5287, -7348, 7043],
    [100000, -85000, -60000, 95000],
  ]) {
    const svg = plane2d.renderGeo2DSvg({
      mode: "vector",
      vecOp: "add",
      showProj: true,
      ax,
      ay,
      bx,
      by,
      projX: 0,
      projY: 0,
      vecAngleDeg: 82.3,
    });
    assertCleanSvg(svg, `geo2d extreme (${ax},${ay})`);
    const prims = countPrimitives(svg);
    assert.ok(prims <= 120, `Vektor 2D DOM flood detected: ${prims} primitives for (${ax},${ay})`);
  }

  // 2. Prime Factor Tree on deep number 12000000 (15 splits) must switch to vertical ladder with readable width <= 420px!
  const tree12M = explainer.renderPrimeTreeSpotlightHtml(12000000, 0, true);
  assertCleanSvg(tree12M, "prime tree 12000000");
  assert.ok(tree12M.includes("prime-tree-ladder-svg"), "12000000 must use vertical ladder layout");
  const w12M = parseViewBoxWidth(tree12M);
  assert.ok(w12M > 0 && w12M <= 420, `Prime tree 12000000 viewBox too wide (${w12M}px) -> ant text on mobile`);
  assert.ok(countPrimitives(tree12M) <= 220, "Prime tree 12000000 exceeded SVG primitive budget");

  // 3. Large fractions (9999/9998 + 9997/9996) & large sqrt (sqrt(12000000)) stay bounded & clean!
  const fracBig = explainer.renderFractionSpotlightHtml(9999, 9998, "add", 9997, 9996, 2, true);
  assertCleanSvg(fracBig, "frac 9999/9998 + 9997/9996");
  assert.ok(countPrimitives(fracBig) <= 120, "Large fraction exceeded SVG primitive budget");

  // Regression guard: every Spotlight SVG MUST declare explicit numeric width & height (anti-WebKitGTK flex 0px collapse!)
  const mul859 = explainer.renderColumnMulSpotlightHtml("859", "9", 0, false);
  assert.ok(/<svg[^>]*\bwidth="\d+"[^>]*\bheight="\d+"/.test(mul859), "column mul SVG must have explicit width & height");
  const divFlip = explainer.renderFractionSpotlightHtml(3, 4, "div", 2, 5, 2, false);
  assert.ok(divFlip.includes('x="306" y="74" text-anchor="start"'), "balik! label must sit cleanly right of flip curve");
  assert.ok(/<svg[^>]*\bwidth="\d+"[^>]*\bheight="\d+"/.test(divFlip), "div SVG must have explicit width & height");

  const sqrt12M = explainer.renderSqrtSpotlightHtml(12000000, 0, true);
  assertCleanSvg(sqrt12M, "sqrt 12000000");
  assert.ok(countPrimitives(sqrt12M) <= 120, "Large sqrt exceeded SVG primitive budget");

  // 4. Exponent laws on huge powers (`2^100 * 2^50 / 2^145 = 32`), division cancellation (`3^2 / 3^5`),
  //    base rewrite (`4^2 * 2^3`), and power-of-power (`(2^3)^2`) all stay cleanly within SVG budget!
  for (const payload of [
    "chain|2|1:2:2:1,1:2:2:1|16",
    "chain|3|1:3:2:1,-1:3:5:1|1/27",
    "chain|2|1:4:2:2,1:2:3:1|128",
    "powpow|2|3|2|64",
    "chain|2|1:2:100:1,1:2:50:1,-1:2:145:1|32",
  ]) {
    const spec = explainer.parseExpLawPayload(payload);
    assert.ok(spec, `failed to parse exp_laws payload: ${payload}`);
    const res = explainer.computeExpLaws(spec);
    for (let i = 0; i < res.steps.length; i++) {
      const h = explainer.renderExpLawsSpotlightHtml(spec, i, false);
      assertCleanSvg(h, `exp_laws ${payload} step ${i}`);
      assert.ok(parseViewBoxWidth(h) <= 420, `exp_laws viewBox too wide for ${payload}`);
      assert.ok(countPrimitives(h) <= 120, `exp_laws DOM budget exceeded for ${payload}`);
    }
    const all = explainer.renderExpLawsSpotlightHtml(spec, 0, true);
    assertCleanSvg(all, `exp_laws ${payload} showAll`);
    assert.ok(all.includes(spec.exactDisplay));
  }

  // 5. KABATAKU shortcut Spotlight renderers (rad_ops, log_laws, dec_bersusun, dist_factor,
  //    fact_comb, nt_sengkedan, pct_visual) all satisfy explicit width/height + mobile viewBox <= 460px + bounded primitives!
  const kabatakuChecks = [
    [explainer.parseRadOpPayload("addsub|+|1|12|1|27|5√3"), explainer.renderRadOpSpotlightHtml, "rad addsub"],
    [explainer.parseRadOpPayload("mul|1|8|1|2|4"), explainer.renderRadOpSpotlightHtml, "rad mul"],
    [explainer.parseRadOpPayload("rat|6|1|3|2√3"), explainer.renderRadOpSpotlightHtml, "rad rationalize"],
    [explainer.parseLogLawPayload("combine|log|+|4|25|2"), explainer.renderLogLawSpotlightHtml, "log combine"],
    [explainer.parseLogLawPayload("power|ln|e|5|5"), explainer.renderLogLawSpotlightHtml, "log power"],
    [explainer.parseDecOpPayload("dec|+|12.5|3.75|16.25"), explainer.renderDecOpSpotlightHtml, "dec add"],
    [explainer.parseDecOpPayload("dec|*|2.4|1.5|3.6"), explainer.renderDecOpSpotlightHtml, "dec mul"],
    [explainer.parseDistFactorPayload("dist|+|7|18|12|210"), explainer.renderDistFactorSpotlightHtml, "dist factor"],
    [explainer.parseFactCombPayload("fact|ratio|7|5|42"), explainer.renderFactCombSpotlightHtml, "fact ratio 7!/5!"],
    [explainer.parseFactCombPayload("fact|ratio|500|490|883789304000000000000000000"), explainer.renderFactCombSpotlightHtml, "fact extreme 500!/490!"],
    [explainer.parseFactCombPayload("fact|ncr|10|3|120"), explainer.renderFactCombSpotlightHtml, "fact ncr(10,3)"],
    [explainer.parseFactCombPayload("fact|npr|5|3|60"), explainer.renderFactCombSpotlightHtml, "fact npr(5,3)"],
    [explainer.parseFactCombPayload("fact|single|5|120"), explainer.renderFactCombSpotlightHtml, "fact single 5!"],
    [
      explainer.parseSengkedanPayload("sengkedan|fpb|24|36|12|72|2,24,36,1;2,12,18,1;2,6,9,0;3,3,9,1;3,1,3,0"),
      explainer.renderSengkedanSpotlightHtml,
      "sengkedan gcd(24,36)",
    ],
    [
      explainer.parseSengkedanPayload("sengkedan|kpk|12000000|9000000|3000000|36000000|2^6,12000000,9000000,1;2^2,187500,140625,0;3,46875,140625,1;3,15625,46875,0;5^6,15625,15625,1"),
      explainer.renderSengkedanSpotlightHtml,
      "sengkedan extreme 12M/9M",
    ],
    [explainer.parsePercentPayload("pct|of|25|800|200|200"), explainer.renderPercentSpotlightHtml, "pct of 25%*800"],
    [explainer.parsePercentPayload("pct|discount|15|200|30|170"), explainer.renderPercentSpotlightHtml, "pct discount"],
    [explainer.parsePercentPayload("pct|markup|10|150|15|165"), explainer.renderPercentSpotlightHtml, "pct markup"],
    [explainer.parsePercentPayload("pct|of|150|800|1200|1200"), explainer.renderPercentSpotlightHtml, "pct over 100%"],
    [
      explainer.parseSeriesPayload("series|sum|i|1|5|5|i^2|55|1,1,1;2,4,5;3,9,14;4,16,30;5,25,55"),
      explainer.renderSeriesSpotlightHtml,
      "series sum 1..5",
    ],
    [
      explainer.parseSeriesPayload("series|prod|k|1|5|5|k|120|1,1,1;2,2,2;3,6,6;4,24,24;5,120,120"),
      explainer.renderSeriesSpotlightHtml,
      "series prod 1..5",
    ],
    [
      explainer.parseSeriesPayload("series|sum|i|1|100|100|i|5050|1,1,1;2,2,3;3,3,6;4,4,10;...;99,99,4950;100,100,5050"),
      explainer.renderSeriesSpotlightHtml,
      "series extreme 1..100",
    ],
  ];
  for (const [spec, renderFn, label] of kabatakuChecks) {
    assert.ok(spec, `failed to parse payload for ${label}`);
    const h0 = renderFn(spec, 0, false);
    const hAll = renderFn(spec, 0, true);
    for (const h of [h0, hAll]) {
      assertCleanSvg(h, label);
      assert.ok(/<svg[^>]*\bxmlns="http:\/\/www\.w3\.org\/2000\/svg"/.test(h), `${label} missing xmlns`);
      assert.ok(/<svg[^>]*\bwidth="\d+"[^>]*\bheight="\d+"/.test(h), `${label} missing explicit width/height`);
      assert.ok(parseViewBoxWidth(h) <= 460, `${label} viewBox too wide (${parseViewBoxWidth(h)})`);
      assert.ok(countPrimitives(h) <= 120, `${label} exceeded SVG primitive budget (${countPrimitives(h)})`);
    }
  }

  // 5b. Calculus & Numerical visual stages (stationary_curve, limit_approach, newton_bounce, ode_rk4_field)
  //     must carry xmlns + explicit width/height + bounded primitives + new visual polish elements!
  const fakeKatex = (s) => `<span>${s}</span>`;
  const stHtml = svgRenderers.renderIntegralVisualStage(
    {
      technique: "stationary_curve",
      var: "x",
      d1_latex: "3x^2 - 6x",
      d2_latex: "6x - 6",
      summary_latex: "x = 0, x = 2",
      x_min: -1.5,
      x_max: 3.5,
      y_min: -3,
      y_max: 4,
      x_ticks: [-1, 0, 1, 2, 3],
      y_ticks: [-2, 0, 2, 4],
      curve_points: [
        [-1, -2], [-0.5, 1.125], [0, 2], [0.5, 1.375], [1, 0], [1.5, -1.375], [2, -2], [2.5, -1.125], [3, 2],
      ],
      markers: [
        { x: 0, y: 2, x_latex: "0", y_latex: "2", kind: "max", label: "Puncak (0, 2)", step_idx: 4 },
        { x: 2, y: -2, x_latex: "2", y_latex: "-2", kind: "min", label: "Lembah (2, -2)", step_idx: 5 },
      ],
      conclude_step: 5,
    },
    fakeKatex,
  );
  assert.ok(stHtml.includes("↗ +") && stHtml.includes("↘ −"), "stationary_curve missing rising/falling interval badges");

  const limHtml = svgRenderers.renderIntegralVisualStage(
    {
      technique: "limit_approach",
      var: "x",
      target_latex: "0",
      body_latex: "\\frac{\\sin x}{x}",
      result_latex: "1",
      result_f64: 1,
      target_f64: 0,
      infinity_dir: 0,
      is_hole: true,
      x_min: -3,
      x_max: 3,
      y_min: -0.5,
      y_max: 1.5,
      x_ticks: [-2, 0, 2],
      y_ticks: [0, 0.5, 1],
      left_curve: [[-2, 0.45], [-1, 0.84], [-0.1, 0.998]],
      right_curve: [[0.1, 0.998], [1, 0.84], [2, 0.45]],
      left_probe_label: "x = -0.01 → 0.9999",
      right_probe_label: "x = 0.01 → 0.9999",
      conclude_step: 3,
    },
    fakeKatex,
  );
  assert.ok(limHtml.includes("<polygon") && limHtml.includes("L = 1"), "limit_approach missing arrowheads or L badge");

  const nrHtml = svgRenderers.renderIntegralVisualStage(
    {
      technique: "newton_bounce",
      var: "x",
      f_latex: "\\cos(x) - x",
      df_latex: "-\\sin(x) - 1",
      x0: 0.5,
      root_x: 0.739085,
      summary_latex: "x \\approx 0.739085",
      x_min: 0,
      x_max: 1.2,
      y_min: -0.6,
      y_max: 1.0,
      x_ticks: [0, 0.5, 1],
      y_ticks: [-0.5, 0, 0.5, 1],
      curve_points: [[0, 1], [0.5, 0.377], [0.739, 0], [1, -0.46]],
      iterations: [
        { iter: 1, step_idx: 2, x: 0.5, fx: 0.37758, x_next: 0.75522 },
        { iter: 2, step_idx: 3, x: 0.75522, fx: -0.0271, x_next: 0.73914 },
      ],
      conclude_step: 4,
    },
    fakeKatex,
  );
  assert.ok(nrHtml.includes("nr-conv-row") && nrHtml.includes("<polygon"), "newton_bounce missing convergence strip or tangent arrows");

  const odeHtml = svgRenderers.renderIntegralVisualStage(
    {
      technique: "ode_rk4_field",
      rhs_latex: "-y",
      x0: 0,
      y0: 1,
      x_end: 2,
      y_end: 0.1353,
      h: 0.5,
      summary_latex: "y(2) \\approx 0.1353",
      x_min: -0.2,
      x_max: 2.2,
      y_min: -0.2,
      y_max: 1.2,
      x_ticks: [0, 1, 2],
      y_ticks: [0, 0.5, 1],
      slope_field: [{ x: 0.5, y: 0.5, slope: -0.5 }, { x: 1.5, y: 0.5, slope: -0.5 }],
      trajectory: [
        { step_idx: 0, x: 0, y: 1 },
        { step_idx: 1, x: 1, y: 0.3679 },
        { step_idx: 2, x: 2, y: 0.1353 },
      ],
      conclude_step: 3,
    },
    fakeKatex,
  );
  assert.ok(odeHtml.includes("<polygon") && odeHtml.includes("y(2)"), "ode_rk4_field missing midpoint arrow or end badge");

  for (const [h, name] of [
    [stHtml, "stationary_curve"],
    [limHtml, "limit_approach"],
    [nrHtml, "newton_bounce"],
    [odeHtml, "ode_rk4_field"],
  ]) {
    assertCleanSvg(h, name);
    assert.ok(/<svg[^>]*\bxmlns="http:\/\/www\.w3\.org\/2000\/svg"/.test(h), `${name} missing xmlns for PNG export`);
    assert.ok(/<svg[^>]*\bwidth="\d+"[^>]*\bheight="\d+"/.test(h), `${name} missing explicit width/height`);
    assert.ok(parseViewBoxWidth(h) <= 460, `${name} viewBox too wide`);
    assert.ok(countPrimitives(h) <= 200, `${name} exceeded SVG primitive budget`);
  }

  // 6. Legacy svgRenderers charts must ALSO declare explicit width & height (anti-WebKitGTK 0px collapse!)
  const normSvg = svgRenderers.renderNormalDistSvg({
    mean: 0,
    std_dev: 1,
    mode: "between",
    x1: -1,
    x2: 1,
    z1: -1,
    z2: 1,
    probability: 0.6827,
    percent: 68.27,
    pdf_x1: 0.242,
  });
  const pieSvg = svgRenderers.renderPieChartSvg([
    { label: "A", value: 30, color: "#0284c7" },
    { label: "B", value: 70, color: "#f59e0b" },
  ]);
  for (const [s, name] of [
    [normSvg, "normal dist"],
    [pieSvg, "pie chart"],
  ]) {
    assertCleanSvg(s, name);
    assert.ok(/<svg[^>]*\bwidth="\d+"[^>]*\bheight="\d+"/.test(s), `${name} missing explicit width/height`);
  }
});

test("boardLayout: computeAutoTidyPositions eliminates all overlaps across 1, 2, and 3 columns and computeBoardBounds covers every rect", () => {
  const blocks = Array.from({ length: 12 }, (_, i) => ({
    id: `b${i}`,
    x: (i % 3) * 0.4, // intentionally overlapping stack!
    y: -(i % 4) * 0.3,
    w: 2.4 + (i % 3) * 0.6,
    h: 1.1 + (i % 2) * 0.5,
  }));
  const steps = [
    { id: "s0", sourceBlockId: "b0", w: 6.2, h: 4.5 },
    { id: "s1", sourceBlockId: "b1", w: 5.8, h: 3.9 },
  ];
  const widgets = [
    { id: "w0", w: 6.0, h: 4.8 },
    { id: "w1", w: 5.5, h: 4.2 },
  ];

  for (const cols of [1, 2, 3]) {
    const res = boardLayout.computeAutoTidyPositions(blocks, steps, widgets, cols);
    const rects = [
      ...blocks.map((b) => ({ id: b.id, x: res.blocks[b.id].x, y: res.blocks[b.id].y, w: b.w, h: b.h })),
      ...steps.map((s) => ({ id: s.id, x: res.steps[s.id].x, y: res.steps[s.id].y, w: s.w, h: s.h })),
      ...widgets.map((w) => ({ id: w.id, x: res.widgets[w.id].x, y: res.widgets[w.id].y, w: w.w, h: w.h })),
    ];

    // Pairwise non-overlap invariant across ALL items!
    for (let i = 0; i < rects.length; i++) {
      for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i];
        const b = rects[j];
        const sepX = a.x + a.w <= b.x + 1e-6 || b.x + b.w <= a.x + 1e-6;
        const sepY = a.y - a.h >= b.y - 1e-6 || b.y - b.h >= a.y - 1e-6;
        assert.ok(sepX || sepY, `Overlap detected in ${cols}-col layout between ${a.id} and ${b.id}`);
      }
    }

    // Tight bounding box encloses every single item
    const bounds = boardLayout.computeBoardBounds(rects);
    assert.ok(bounds, `bounds must exist for ${cols}-col layout`);
    for (const r of rects) {
      assert.ok(r.x >= bounds.minX - 1e-6 && r.x + r.w <= bounds.maxX + 1e-6);
      assert.ok(r.y - r.h >= bounds.minY - 1e-6 && r.y <= bounds.maxY + 1e-6);
    }
  }

  // Regression guard: 2 short formula blocks + 1 tall step card + 2 wide widgets on desktop (3 cols)
  // MUST place widgets strictly below the tall step card with zero overlap!
  const tallStepRes = boardLayout.computeAutoTidyPositions(
    [
      { id: "op", x: 0, y: 0, w: 3.0, h: 1.9 },
      { id: "ans", x: 0, y: -2.8, w: 3.1, h: 1.9 },
    ],
    [{ id: "step_frac", sourceBlockId: "op", w: 6.5, h: 5.4 }],
    [
      { id: "pie", w: 6.8, h: 7.0 },
      { id: "ttest", w: 6.8, h: 7.0 },
    ],
    3,
  );
  const stepBottom = tallStepRes.steps["step_frac"].y - 5.4;
  assert.ok(
    tallStepRes.widgets["pie"].y <= stepBottom + 1e-6 && tallStepRes.widgets["ttest"].y <= stepBottom + 1e-6,
    `Widgets overlapped tall step card: stepBottom=${stepBottom}, widgetY=${tallStepRes.widgets["ttest"].y}`,
  );
  assert.equal(boardLayout.computeBoardBounds([]), null);
});

test("boardTheme: all presets and extreme neon custom hexes guarantee high-contrast readable Light & Dark surfaces", () => {
  const presets = ["neutral", "sakura", "sky", "sage", "lavender", "warm"];
  const extremeHexes = ["#ff00aa", "#ffff00", "#00ff00", "#ff0000", "#000000", "#ffffff", "#f472b6"];

  for (const mode of ["light", "dark"]) {
    const inkHex = mode === "dark" ? "#f1f5f9" : "#0f172a";
    for (const preset of presets) {
      const pal = boardTheme.computeBoardPalette(preset, "#f472b6", mode, true);
      const cr = boardTheme.wcagContrastRatio(pal.canvasBg, inkHex);
      assert.ok(cr >= 10, `Preset ${preset} (${mode}) contrast too low: ${cr.toFixed(2)} (${pal.canvasBg})`);
      assert.notEqual(pal.glowPrimary, "transparent");

      const flat = boardTheme.computeBoardPalette(preset, "#f472b6", mode, false);
      assert.equal(flat.glowPrimary, "transparent");
    }

    for (const hex of extremeHexes) {
      const pal = boardTheme.computeBoardPalette("custom", hex, mode, true);
      const cr = boardTheme.wcagContrastRatio(pal.canvasBg, inkHex);
      assert.ok(cr >= 10, `Custom hex ${hex} (${mode}) contrast too low: ${cr.toFixed(2)} (${pal.canvasBg})`);

      // Per-card smooth surface colors MUST ALSO maintain >= 9:1 contrast against card text!
      const cardCol = boardTheme.computeCardColorStyle(hex, mode, true);
      assert.ok(cardCol, `computeCardColorStyle failed for ${hex}`);
      const cardCr = boardTheme.wcagContrastRatio(cardCol.baseHex, inkHex);
      assert.ok(cardCr >= 9, `Card custom hex ${hex} (${mode}) contrast too low: ${cardCr.toFixed(2)} (${cardCol.baseHex})`);
    }

    for (const tag of ["cyan", "emerald", "amber", "rose", "violet"]) {
      const cardCol = boardTheme.computeCardColorStyle(tag, mode, true);
      assert.ok(cardCol && cardCol.background.includes("radial-gradient"), `Card preset ${tag} missing smooth lighting`);
      const cardCr = boardTheme.wcagContrastRatio(cardCol.baseHex, inkHex);
      assert.ok(cardCr >= 9, `Card preset ${tag} (${mode}) contrast too low: ${cardCr.toFixed(2)}`);
    }
  }

  // Card evolution shape classification (atom -> op -> equation -> system -> function -> matrix -> answer -> note)
  assert.equal(boardTheme.classifyCardShape({ expression: "360" }), "atom");
  assert.equal(boardTheme.classifyCardShape({ expression: "360 + 2 * 5" }), "op");
  assert.equal(boardTheme.classifyCardShape({ expression: "2x + 5 = 15" }), "equation");
  assert.equal(boardTheme.classifyCardShape({ expression: "x + y = 5 ; x - y = 1" }, { is_system: true }), "system");
  assert.equal(boardTheme.classifyCardShape({ expression: "x^3 - 3x^2 + 2" }, { status: "function_x" }), "function");
  assert.equal(boardTheme.classifyCardShape({ expression: "\\begin{pmatrix}1 & 2 \\\\ 3 & 4\\end{pmatrix}" }, { is_matrix: true }), "matrix");
  assert.equal(boardTheme.classifyCardShape({ expression: "42", is_answer: true }), "answer");
  assert.equal(boardTheme.classifyCardShape({ expression: "Soal Budi", is_note: true }), "note");
});

test("methodCardAccent & branchCurve: inherits source color safely and computes clean Bezier ports", () => {
  for (const mode of ["light", "dark"]) {
    const surfaceBg = mode === "dark" ? "#141936" : "#ffffff";
    for (const tag of [null, "rose", "emerald", "amber", "violet", "cyan", "#ff00aa", "#00ff88"]) {
      const acc = boardTheme.computeMethodCardAccent(tag, mode);
      assert.equal(acc.isCustom, tag !== null);
      assert.ok(acc.headerTint.includes("linear-gradient"), "headerTint must be subtle gradient");
      assert.ok(/^#[0-9a-f]{6}$/i.test(acc.beamColor), `beamColor must be hex: ${acc.beamColor}`);
      const titleCr = boardTheme.wcagContrastRatio(acc.titleColor, surfaceBg);
      assert.ok(titleCr >= 4.5, `Method card title contrast too low (${tag}, ${mode}): ${titleCr.toFixed(2)}`);
    }
  }

  // Vertical layout (method card below source card)
  const vCurve = boardLayout.computeBranchCurve(
    { x: 100, y: 80, w: 200, h: 90 },
    { x: 140, y: 260, w: 320, h: 200 },
  );
  assert.equal(vCurve.orientation, "vertical");
  assert.equal(vCurve.y1, 170);
  assert.equal(vCurve.y2, 260);
  assert.ok(vCurve.midY > 170 && vCurve.midY < 260, "vertical midpoint must lie between cards");

  // Horizontal layout (method card to the right of source card)
  const hCurve = boardLayout.computeBranchCurve(
    { x: 50, y: 120, w: 180, h: 90 },
    { x: 360, y: 110, w: 300, h: 210 },
  );
  assert.equal(hCurve.orientation, "horizontal");
  assert.equal(hCurve.x1, 230);
  assert.equal(hCurve.x2, 360);
  assert.ok(hCurve.midX > 230 && hCurve.midX < 360, "horizontal midpoint must lie between cards");
});

test("boardTheme: exhaustive 360-degree hue sweep (36 hues x Light/Dark) passes WCAG contrast", () => {
  const hslToHexLocal = (h, s, l) => {
    const c = (1 - Math.abs(2 * l - 1)) * s;
    const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    const m = l - c / 2;
    let r = 0, g = 0, b = 0;
    if (h < 60) [r, g, b] = [c, x, 0];
    else if (h < 120) [r, g, b] = [x, c, 0];
    else if (h < 180) [r, g, b] = [0, c, x];
    else if (h < 240) [r, g, b] = [0, x, c];
    else if (h < 300) [r, g, b] = [x, 0, c];
    else [r, g, b] = [c, 0, x];
    const f = (v) => Math.round((v + m) * 255).toString(16).padStart(2, "0");
    return `#${f(r)}${f(g)}${f(b)}`;
  };

  for (let hue = 0; hue < 360; hue += 10) {
    const hex = hslToHexLocal(hue, 0.92, 0.52);
    for (const mode of ["light", "dark"]) {
      const inkHex = mode === "dark" ? "#f1f5f9" : "#0f172a";
      const surfaceBg = mode === "dark" ? "#141936" : "#ffffff";

      const pal = boardTheme.computeBoardPalette("custom", hex, mode, true);
      const bgCr = boardTheme.wcagContrastRatio(pal.canvasBg, inkHex);
      assert.ok(bgCr >= 10, `Hue ${hue}° (${mode}) canvas contrast ${bgCr.toFixed(2)} < 10`);

      const card = boardTheme.computeCardColorStyle(hex, mode, true);
      const cardCr = boardTheme.wcagContrastRatio(card.baseHex, inkHex);
      assert.ok(cardCr >= 9, `Hue ${hue}° (${mode}) card contrast ${cardCr.toFixed(2)} < 9`);

      const acc = boardTheme.computeMethodCardAccent(hex, mode);
      const titleCr = boardTheme.wcagContrastRatio(acc.titleColor, surfaceBg);
      assert.ok(titleCr >= 4.5, `Hue ${hue}° (${mode}) method title contrast ${titleCr.toFixed(2)} < 4.5`);
    }
  }
});

test("boardTheme: classifyCardShape exhaustive regression matrix (24 expressions)", () => {
  const cases = [
    [{ expression: "0" }, null, "atom"],
    [{ expression: "360" }, null, "atom"],
    [{ expression: "-42.75" }, null, "atom"],
    [{ expression: "12 + 3 * 4" }, null, "op"],
    [{ expression: "\\frac{3}{4} \\div \\frac{2}{5}" }, null, "op"],
    [{ expression: "\\sum_{i=1}^{10} i" }, null, "op"],
    [{ expression: "\\prod_{k=1}^{5} k" }, null, "op"],
    [{ expression: "2x + 5 = 15" }, null, "equation"],
    [{ expression: "x^2 - 5x + 6 = 0" }, null, "equation"],
    [{ expression: "-2x < 6" }, null, "equation"],
    [{ expression: "3x \\ge 9" }, null, "equation"],
    [{ expression: "x \\leq 4" }, null, "equation"],
    [{ expression: "x + y = 5 ; x - y = 1" }, null, "system"],
    [{ expression: "x + y + z = 6 ; 2x - y = 3" }, { is_system: true }, "system"],
    [{ expression: "x^3 - 3x^2 + 2" }, { status: "function_x" }, "function"],
    [{ expression: "\\int 3x^2 dx" }, null, "function"],
    [{ expression: "\\lim_{x \\to 0} \\frac{\\sin(x)}{x}" }, null, "function"],
    [{ expression: "\\frac{d}{dx}(x^3)" }, null, "function"],
    [{ expression: "y' = 2x + 1" }, null, "function"],
    [{ expression: "\\begin{pmatrix}1 & 2 \\\\ 3 & 4\\end{pmatrix}" }, null, "matrix"],
    [{ expression: "A" }, { is_matrix: true }, "matrix"],
    [{ expression: "42", is_answer: true }, null, "answer"],
    [{ expression: "2x + 5 = 15", is_answer: true }, null, "answer"],
    [{ expression: "Soal No. 1 (Budi)", is_note: true }, null, "note"],
  ];
  for (const [blk, ev, expected] of cases) {
    assert.equal(
      boardTheme.classifyCardShape(blk, ev),
      expected,
      `classifyCardShape(${JSON.stringify(blk)}) expected ${expected}`,
    );
  }
});

test("plane2d: Pythagoras 3-mode (Cari c, Cari a, Cari b) roundtrip, invalid c<=leg guard, and clean XML SVG", () => {
  // Cari Alas a: c=5, b=4 -> a=3
  const ma = plane2d.computePlane2DMetrics("pythagoras", { c: 5, b: 4 }, "cm", { pythMode: "a" });
  assert.equal(ma.valid, true);
  assert.ok(ma.cards[0].latex.startsWith("3"), `expected a=3, got ${ma.cards[0].latex}`);
  assert.ok(Math.abs(ma.area - 6) < 1e-9);
  assert.ok(Math.abs(ma.perimeter - 12) < 1e-9);
  assertCleanSvg(plane2d.renderPlane2DSvg("pythagoras", { c: 5, b: 4 }, "cm", { pythMode: "a" }), "pyth mode a");

  // Cari Tinggi b: c=13, a=5 -> b=12; and irrational c=4, a=2 -> b=2√3
  const mb = plane2d.computePlane2DMetrics("pythagoras", { c: 13, a: 5 }, "m", { pythMode: "b" });
  assert.equal(mb.valid, true);
  assert.ok(mb.cards[0].latex.startsWith("12"), `expected b=12, got ${mb.cards[0].latex}`);
  const mbIrr = plane2d.computePlane2DMetrics("pythagoras", { c: 4, a: 2 }, "cm", { pythMode: "b" });
  assert.ok(mbIrr.cards[0].latex.startsWith("2\\sqrt{3}"), `expected 2sqrt(3), got ${mbIrr.cards[0].latex}`);
  assertCleanSvg(plane2d.renderPlane2DSvg("pythagoras", { c: 4, a: 2 }, "cm", { pythMode: "b" }), "pyth mode b");

  // Invalid c <= b MUST return valid=false cleanly with zero NaN!
  const invA = plane2d.computePlane2DMetrics("pythagoras", { c: 4, b: 5 }, "cm", { pythMode: "a" });
  assert.equal(invA.valid, false);
  assert.equal(invA.area, 0);
  assertCleanSvg(plane2d.renderPlane2DSvg("pythagoras", { c: 4, b: 5 }, "cm", { pythMode: "a" }), "pyth invalid a");

  // Roundtrip across 20 (a, b) pairs: compute c -> solve back a & b
  for (let a = 1; a <= 5; a++) {
    for (let b = 1; b <= 4; b++) {
      const c = Math.hypot(a, b);
      const backA = plane2d.computePlane2DMetrics("pythagoras", { c, b }, "cm", { pythMode: "a" });
      const backB = plane2d.computePlane2DMetrics("pythagoras", { c, a }, "cm", { pythMode: "b" });
      assert.ok(Math.abs(backA.area - 0.5 * a * b) < 1e-6);
      assert.ok(Math.abs(backB.area - 0.5 * a * b) < 1e-6);
    }
  }
});

test("svgRenderers: renderRadixVisualStage renders 4 bases, division rows, bit table, and nibbles safely", () => {
  const html = svgRenderers.renderRadixVisualStage({
    kind: "convert",
    bit_width: 8,
    dec_str: "42",
    bin_grouped: "0010 1010",
    oct_str: "0o52",
    hex_str: "0x2A",
    division_rows: [
      { dividend: "42", divisor: 2, quotient: "21", remainder: 0, remainder_digit: "0" },
      { dividend: "21", divisor: 2, quotient: "10", remainder: 1, remainder_digit: "1" },
    ],
    power_weights: [
      { weight: 128, bit: 0 },
      { weight: 64, bit: 0 },
      { weight: 32, bit: 1 },
      { weight: 16, bit: 0 },
      { weight: 8, bit: 1 },
      { weight: 4, bit: 0 },
      { weight: 2, bit: 1 },
      { weight: 1, bit: 0 },
    ],
    nibbles: [
      { bits: "0010", hex_digit: "2" },
      { bits: "1010", hex_digit: "A" },
    ],
    bit_rows: [
      { label: "A (42)", bits: "00101010", is_carry: false, is_result: false },
      { label: "Hasil", bits: "00111000", is_carry: false, is_result: true },
    ],
    summary_note: "32 + 8 + 2 = 42",
  });
  assert.ok(html.includes("0x2A") && html.includes("0o52") && html.includes("0010 1010"));
  assert.ok(html.includes("Tabel Pembagian Bersusun") && html.includes("Pengelompokan 4-Bit"));
  assert.ok(!html.includes("NaN") && !html.includes("undefined"));
});

test("svgRenderers: renderHumanVisualStage renders all 5 human visualizers with strict XML SVG safety", () => {
  // 1. Horner
  const hHtml = svgRenderers.renderHumanVisualStage({
    kind: "horner",
    var: "x",
    k_str: "2",
    dividend_latex: "x^3 - 4x^2 + x + 6",
    divisor_latex: "x - 2",
    coeffs: ["1", "-4", "1", "6"],
    products: ["—", "2", "-4", "-6"],
    results: ["1", "-2", "-3", "0"],
    quotient_latex: "x^2 - 2x - 3",
    remainder_str: "0",
  });
  assert.ok(hHtml.includes("k = 2") && hHtml.includes("Sisa R = 0"));

  // 2. Pascal Pyramid SVG
  const pHtml = svgRenderers.renderHumanVisualStage({
    kind: "pascal",
    n: 3,
    u_latex: "x",
    v_latex: "2",
    is_minus: false,
    rows: [["1"], ["1", "1"], ["1", "2", "1"], ["1", "3", "3", "1"]],
    terms: [
      { coeff: "1", u_pow: 3, v_pow: 0, term_latex: "x^3" },
      { coeff: "3", u_pow: 2, v_pow: 1, term_latex: "6x^2" },
    ],
    expanded_latex: "x^3 + 6x^2 + 12x + 8",
  });
  assertCleanSvg(pHtml.match(/<svg[\s\S]*<\/svg>/)?.[0] ?? "", "pascal pyramid");

  // 3. Abs Distance Number-Line SVG
  const aHtml = svgRenderers.renderHumanVisualStage({
    kind: "abs_distance",
    var: "x",
    op: "<",
    center_str: "3",
    center_f64: 3,
    radius_str: "5",
    radius_f64: 5,
    left_str: "-2",
    left_f64: -2,
    right_str: "8",
    right_f64: 8,
    region_mode: "inside",
    closed: false,
    solution_latex: "-2 < x < 8",
    solution_display: "-2 < x < 8",
  });
  assertCleanSvg(aHtml.match(/<svg[\s\S]*<\/svg>/)?.[0] ?? "", "abs distance");

  // 4. Gauss Pairing Rainbow SVG
  const gHtml = svgRenderers.renderHumanVisualStage({
    kind: "sequence_gauss",
    seq_kind: "arithmetic",
    first_str: "3",
    step_str: "4",
    n: 10,
    terms: ["3", "7", "11", "...", "35", "39"],
    un_str: "39",
    sn_str: "210",
    pair_sum_str: "42",
    gauss_pairs: [["3", "39"], ["7", "35"]],
    inf_sum_str: null,
  });
  assertCleanSvg(gHtml.match(/<svg[\s\S]*<\/svg>/)?.[0] ?? "", "gauss pairing");

  // 5. Truth Table
  const tHtml = svgRenderers.renderHumanVisualStage({
    kind: "truth_table",
    vars: ["p", "q"],
    headers: ["p", "q", "p ∧ q"],
    rows: [[true, true, true], [true, false, false], [false, true, false], [false, false, false]],
    classification: "Kontingensi",
    true_count: 1,
    total_rows: 4,
  });
  assert.ok(tHtml.includes("Kontingensi") && tHtml.includes("B (1)") && tHtml.includes("S (0)"));
});

test("svgRenderers: 4 elementary SD complete visualizers produce strict XML-safe SVG and HTML", () => {
  // 1. Ratio & Scale (senilai, berbalik, skala)
  for (const mode of ["senilai", "berbalik", "skala_jarak_sebenarnya"]) {
    const rHtml = svgRenderers.renderHumanVisualStage({
      kind: "ratio_scale",
      mode,
      label_a1: "A1",
      label_b1: "B1",
      label_a2: "A2",
      label_b2: "B2",
      val_a1: "3",
      val_b1: "12000",
      val_a2: "5",
      val_b2: "20000",
      result_value: "20000",
      result_unit: "",
      formula_latex: "x = 20000",
      ratio_check_str: "12000/3 = 20000/5",
    });
    assertCleanSvg(rHtml.match(/<svg[\s\S]*<\/svg>/)?.[0] ?? "", `ratio_scale ${mode}`);
  }

  // 2. Clock Angle SVG
  const cHtml = svgRenderers.renderHumanVisualStage({
    kind: "clock_angle",
    hour_24: 3,
    hour_12: 3,
    minute: 30,
    time_label: "03:30",
    hour_angle_str: "105",
    hour_angle_f64: 105,
    minute_angle_str: "180",
    minute_angle_f64: 180,
    raw_diff_str: "75",
    smallest_angle_str: "75",
    smallest_angle_f64: 75,
    reflex_angle_str: "285",
    reflex_angle_f64: 285,
  });
  assertCleanSvg(cHtml.match(/<svg[\s\S]*<\/svg>/)?.[0] ?? "", "clock_angle 03:30");
  assert.ok(cHtml.includes("75°") && cHtml.includes("285°"));

  // 3. Lattice Multiplication SVG
  const lHtml = svgRenderers.renderHumanVisualStage({
    kind: "lattice_mul",
    negative: false,
    top_digits: [2, 3],
    right_digits: [1, 4],
    grid: [
      [{ tens: 0, ones: 2 }, { tens: 0, ones: 3 }],
      [{ tens: 0, ones: 8 }, { tens: 1, ones: 2 }],
    ],
    diag_raw_sums: [2, 12, 2, 0],
    diag_carries_in: [0, 0, 1, 0],
    diag_digits_out: [2, 2, 3, 0],
    final_product: "322",
  });
  assertCleanSvg(lHtml.match(/<svg[\s\S]*<\/svg>/)?.[0] ?? "", "lattice_mul 23x14");
  assert.ok(lHtml.includes("322"));

  // 4. Pie Chart SD SVG
  const pHtml = svgRenderers.renderHumanVisualStage({
    kind: "pie_chart",
    total_str: "36",
    total_f64: 36,
    slices: [
      { label: "Matematika", value_str: "12", value_f64: 12, fraction_str: "1/3", percent_str: "100/3%", percent_f64: 33.333, angle_deg_str: "120°", angle_deg_f64: 120, start_deg: 0, end_deg: 120 },
      { label: "IPA", value_str: "9", value_f64: 9, fraction_str: "1/4", percent_str: "25%", percent_f64: 25, angle_deg_str: "90°", angle_deg_f64: 90, start_deg: 120, end_deg: 210 },
      { label: "Bahasa", value_str: "15", value_f64: 15, fraction_str: "5/12", percent_str: "125/3%", percent_f64: 41.667, angle_deg_str: "150°", angle_deg_f64: 150, start_deg: 210, end_deg: 360 },
    ],
  });
  assertCleanSvg(pHtml.match(/<svg[\s\S]*<\/svg>/)?.[0] ?? "", "pie_chart SD");
  assert.ok(pHtml.includes("360°") && pHtml.includes("Matematika") && pHtml.includes("120°"));
});

test("svgRenderers: 3 junior-high SMP visualizers produce strict XML-safe SVG and HTML", () => {
  // 1. Venn Diagram (2-circle and 3-circle)
  for (const sc of [2, 3]) {
    const vHtml = svgRenderers.renderHumanVisualStage({
      kind: "venn_diagram",
      set_count: sc,
      label_a: "A",
      label_b: "B",
      label_c: sc === 3 ? "C" : null,
      has_universe: true,
      elements_a: ["1", "2", "3"],
      elements_b: ["3", "4", "5"],
      elements_c: sc === 3 ? ["2", "3", "6"] : [],
      only_a: ["1"],
      only_b: ["4", "5"],
      only_c: sc === 3 ? ["6"] : [],
      ab_only: ["3"],
      ac_only: sc === 3 ? ["2"] : [],
      bc_only: [],
      abc_all: sc === 3 ? ["3"] : [],
      outside: ["7", "8"],
      union_all: ["1", "2", "3", "4", "5"],
      inter_ab: ["3"],
      diff_ab: ["1", "2"],
      diff_ba: ["4", "5"],
      sym_diff_ab: ["1", "2", "4", "5"],
      inclusion_exclusion_note: "|A u B| = 3 + 3 - 1 = 5",
    });
    assertCleanSvg(vHtml.match(/<svg[\s\S]*<\/svg>/)?.[0] ?? "", `venn ${sc}-circle`);
  }

  // 2. 2D Geometric Transformations (all 4 kinds)
  for (const tk of ["translasi", "refleksi", "rotasi", "dilatasi"]) {
    const tHtml = svgRenderers.renderHumanVisualStage({
      kind: "geo_transform",
      transform_kind: tk,
      rule_label: "(x, y) -> (x', y')",
      ax_str: "3",
      ay_str: "4",
      ax_f64: 3,
      ay_f64: 4,
      bx_str: "4",
      by_str: "3",
      bx_f64: 4,
      by_f64: 3,
      center_x: 0,
      center_y: 0,
      param_label: tk,
      mirror_axis: tk === "refleksi" ? "y=x" : null,
      mirror_const: null,
      angle_deg: tk === "rotasi" ? 90 : null,
      scale_k: tk === "dilatasi" ? 2 : null,
    });
    assertCleanSvg(tHtml.match(/<svg[\s\S]*<\/svg>/)?.[0] ?? "", `geo_transform ${tk}`);
  }

  // 3. Circle Angle & Triangle Similarity
  const caHtml = svgRenderers.renderHumanVisualStage({
    kind: "circle_similarity",
    mode: "circle_angle",
    primary_label: "Sudut Pusat",
    primary_value: "80°",
    secondary_label: "Sudut Keliling",
    secondary_value: "40°",
    extra_label: "Berhadapan",
    extra_value: "140°",
    central_deg: 80,
    inscribed_deg: 40,
    opposite_deg: 140,
    side_a1: null,
    side_a2: null,
    side_b1: null,
    side_b2: null,
    scale_str: null,
    area_ratio_str: null,
  });
  assertCleanSvg(caHtml.match(/<svg[\s\S]*<\/svg>/)?.[0] ?? "", "circle_angle 80");

  const simHtml = svgRenderers.renderHumanVisualStage({
    kind: "circle_similarity",
    mode: "similarity",
    primary_label: "Sisi x",
    primary_value: "6",
    secondary_label: "Skala k",
    secondary_value: "1.5",
    extra_label: "Rasio Luas",
    extra_value: "2.25",
    central_deg: null,
    inscribed_deg: null,
    opposite_deg: null,
    side_a1: 6,
    side_a2: 9,
    side_b1: 4,
    side_b2: 6,
    scale_str: "1.5",
    area_ratio_str: "2.25",
  });
  assertCleanSvg(simHtml.match(/<svg[\s\S]*<\/svg>/)?.[0] ?? "", "similarity 6->9");
});

test("svgRenderers: 4 senior-high SMA/college visualizers produce strict XML-safe SVG and HTML", () => {
  // 1. Linear Programming DHP polygon SVG
  const lpHtml = svgRenderers.renderHumanVisualStage({
    kind: "linear_prog",
    maximize: true,
    objective_label: "Maksimum Z = 5x + 4y",
    lines: [
      { label: "x + y <= 6", a: 1, b: 1, c: 6, is_le: true },
      { label: "2x + y <= 8", a: 2, b: 1, c: 8, is_le: true },
    ],
    polygon: [[0, 0], [4, 0], [2, 4], [0, 6]],
    corners: [
      { x_str: "0", y_str: "0", x_f64: 0, y_f64: 0, z_str: "0", z_f64: 0, is_optimal: false },
      { x_str: "4", y_str: "0", x_f64: 4, y_f64: 0, z_str: "20", z_f64: 20, is_optimal: false },
      { x_str: "2", y_str: "4", x_f64: 2, y_f64: 4, z_str: "26", z_f64: 26, is_optimal: true },
      { x_str: "0", y_str: "6", x_f64: 0, y_f64: 6, z_str: "24", z_f64: 24, is_optimal: false },
    ],
    opt_x_str: "2",
    opt_y_str: "4",
    opt_z_str: "26",
  });
  assertCleanSvg(lpHtml.match(/<svg[\s\S]*<\/svg>/)?.[0] ?? "", "linear_prog");

  // 2. Function Composition & Inverse
  const compHtml = svgRenderers.renderHumanVisualStage({
    kind: "func_comp_inv",
    mode: "komposisi",
    f_latex: "2x + 3",
    g_latex: "x^2 - 1",
    primary_title: "(f ∘ g)(x)",
    primary_latex: "2x^2 + 1",
    secondary_title: "(g ∘ f)(x)",
    secondary_latex: "(2x + 3)^2 - 1",
    sample_x: 2,
    sample_mid: 3,
    sample_out: 9,
    f_samples: [],
    inv_samples: [],
  });
  assertCleanSvg(compHtml.match(/<svg[\s\S]*<\/svg>/)?.[0] ?? "", "func_comp");

  const invHtml = svgRenderers.renderHumanVisualStage({
    kind: "func_comp_inv",
    mode: "invers",
    f_latex: "2x + 5",
    g_latex: "Semua R",
    primary_title: "f⁻¹(x)",
    primary_latex: "(x - 5)/2",
    secondary_title: "Domain",
    secondary_latex: "Semua R",
    sample_x: 2,
    sample_mid: 9,
    sample_out: 2,
    f_samples: [[-2, 1], [0, 5], [2, 9]],
    inv_samples: [[1, -2], [5, 0], [9, 2]],
  });
  assertCleanSvg(invHtml.match(/<svg[\s\S]*<\/svg>/)?.[0] ?? "", "func_inv");

  // 3. Complex Argand Plane
  const cxHtml = svgRenderers.renderHumanVisualStage({
    kind: "complex_argand",
    expr_label: "3 + 4i",
    re_str: "3",
    im_str: "4",
    re_f64: 3,
    im_f64: 4,
    rect_str: "3 + 4i",
    conj_str: "3 - 4i",
    mod_sq_str: "25",
    modulus_str: "5",
    modulus_f64: 5,
    arg_deg_str: "53.13°",
    arg_deg_f64: 53.13,
    polar_str: "5(cos 53.13° + i sin 53.13°)",
    euler_str: "5 · e^(i·53.13°)",
  });
  assertCleanSvg(cxHtml.match(/<svg[\s\S]*<\/svg>/)?.[0] ?? "", "complex_argand");

  // 4. Binomial Bar Chart & Bayes Probability Tree
  const binHtml = svgRenderers.renderHumanVisualStage({
    kind: "prob_bayes_binom",
    mode: "binomial",
    main_label: "P(X = 2)",
    main_value: "0.3456",
    secondary_label: "P(X ≤ 2)",
    secondary_value: "0.6826",
    extra_label: "μ / σ²",
    extra_value: "2 / 1.2",
    bars: [
      { k: 0, prob_f64: 0.07776, prob_str: "0.0778", is_target: false },
      { k: 1, prob_f64: 0.2592, prob_str: "0.2592", is_target: false },
      { k: 2, prob_f64: 0.3456, prob_str: "0.3456", is_target: true },
    ],
    bayes_probs: [],
    bayes_labels: [],
  });
  assertCleanSvg(binHtml.match(/<svg[\s\S]*<\/svg>/)?.[0] ?? "", "binomial");

  const bayHtml = svgRenderers.renderHumanVisualStage({
    kind: "prob_bayes_binom",
    mode: "bayes",
    main_label: "P(A|B)",
    main_value: "0.2794",
    secondary_label: "P(B)",
    secondary_value: "0.0680",
    extra_label: "Pecahan",
    extra_value: "19/68",
    bars: [],
    bayes_probs: [0.02, 0.98, 0.95, 0.05, 0.019, 0.049, 0.068, 0.2794],
    bayes_labels: ["0.02", "0.98", "0.95", "0.05", "0.0190", "0.0490", "0.0680", "27.94%"],
  });
  assertCleanSvg(bayHtml.match(/<svg[\s\S]*<\/svg>/)?.[0] ?? "", "bayes");
});

function readCssWithImports(entryPath, seen = new Set()) {
  const abs = path.resolve(entryPath);
  if (seen.has(abs)) return "";
  seen.add(abs);
  const raw = fs.readFileSync(abs, "utf8");
  const dir = path.dirname(abs);
  return raw.replace(/@import\s+["']([^"']+)["']\s*;/g, (_m, rel) =>
    readCssWithImports(path.resolve(dir, rel), seen),
  );
}

test("theme-contrast-gate: every CSS var in SVG renderers is defined in BOTH Light & Dark modes and passes WCAG >= 4.5:1", () => {
  const css = readCssWithImports(path.join(appDir, "src/styles.css"));
  const extractVars = (block) => {
    const map = new Map();
    for (const m of block.matchAll(/(--[a-zA-Z0-9_-]+)\s*:\s*([^;]+);/g)) {
      map.set(m[1], m[2].trim());
    }
    return map;
  };
  const rootMatch = css.match(/:root\s*\{([^}]+)\}/);
  const darkMatch = css.match(/\[data-theme="dark"\]\s*\{([^}]+)\}/);
  assert.ok(rootMatch && darkMatch, "styles.css must define :root and [data-theme=\"dark\"]");
  const lightVars = extractVars(rootMatch[1]);
  const darkVars = extractVars(darkMatch[1]);

  // 1. Every var(--...) (including fallback syntax) used in all SVG renderers must exist in both themes
  assert.ok(
    /svg\s+text\s*\{[^}]*fill\s*:\s*var\(--ink-text\)/.test(css),
    "styles.css must define global svg text { fill: var(--ink-text); } fallback for Dark Mode safety",
  );
  const svgSubFiles = fs
    .readdirSync(path.join(appDir, "src/svg"))
    .filter((f) => f.endsWith(".ts"))
    .map((f) => `src/svg/${f}`);
  const svgFiles = ["src/svgRenderers.ts", ...svgSubFiles, "src/explainer.ts", "src/plane2d.ts"];
  const inheritedAllowed = new Set(["--font-mono", "--font-sans"]);
  for (const rel of svgFiles) {
    const src = fs.readFileSync(path.join(appDir, rel), "utf8");
    const used = new Set([...src.matchAll(/var\((--[a-zA-Z0-9_-]+)/g)].map((m) => m[1]));
    for (const token of used) {
      assert.ok(lightVars.has(token), `${rel} uses undefined Light CSS var ${token}`);
      if (!inheritedAllowed.has(token)) {
        assert.ok(darkVars.has(token), `${rel} uses undefined Dark CSS var ${token} (causes black text on dark bg!)`);
      }
    }
    // Also ban raw black text fills in SVG markup that would vanish on dark background
    assert.ok(
      !/fill="(?:#000(?:000)?|black|#111(?:111)?|#0f172a)"/i.test(src),
      `${rel} has hardcoded dark fill that disappears in Dark Mode`,
    );
  }

  // 2. WCAG contrast >= 4.5:1 for all text tokens against both --paper and --surface in Light and Dark modes
  const hexToRgb = (hex) => {
    const h = hex.replace("#", "");
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  };
  const relLum = ([r, g, b]) => {
    const toLin = (c) => {
      const s = c / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * toLin(r) + 0.7152 * toLin(g) + 0.0722 * toLin(b);
  };
  const contrastRatio = (c1, c2) => {
    const l1 = relLum(hexToRgb(c1));
    const l2 = relLum(hexToRgb(c2));
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  };

  const textTokens = ["--ink", "--ink-text", "--ink-muted", "--muted", "--muted-text", "--ink-indigo", "--svg-axis"];
  const bgTokens = ["--paper", "--surface"];
  for (const [modeName, vars] of [["light", lightVars], ["dark", darkVars]]) {
    for (const fg of textTokens) {
      const fgHex = vars.get(fg);
      assert.ok(fgHex && /^#[0-9a-f]{6}$/i.test(fgHex), `Missing hex for ${fg} in ${modeName}`);
      for (const bg of bgTokens) {
        const bgHex = vars.get(bg);
        const ratio = contrastRatio(fgHex, bgHex);
        assert.ok(
          ratio >= 4.5,
          `WCAG contrast fail in ${modeName}: ${fg}(${fgHex}) on ${bg}(${bgHex}) = ${ratio.toFixed(2)}:1 (< 4.5:1)`,
        );
      }
    }
  }
});

test("formula-catalog-levels: all 70 built-in formulas have valid SD..Kuliah levels and deterministic sorting", () => {
  const all = formulasMod.BUILTIN_FORMULAS;
  assert.equal(all.length, 70);
  const counts = formulasMod.countFormulasByLevel(all);
  assert.equal(counts.all, 70);
  assert.ok(counts.sd >= 10 && counts.smp >= 10 && counts.sma >= 10 && counts.kuliah >= 10, `Unbalanced level counts: ${JSON.stringify(counts)}`);
  assert.equal(counts.sd + counts.smp + counts.sma + counts.kuliah, 70);

  for (const lvl of ["sd", "smp", "sma", "kuliah"]) {
    const filtered = formulasMod.filterAndSortFormulas(all, {
      level: lvl,
      category: "all",
      query: "",
      sortMode: "level_asc",
    });
    assert.equal(filtered.length, counts[lvl]);
    assert.ok(filtered.every((item) => item.level === lvl));
  }

  const asc = formulasMod.filterAndSortFormulas(all, {
    level: "all",
    category: "all",
    query: "",
    sortMode: "level_asc",
  });
  for (let i = 1; i < asc.length; i++) {
    assert.ok(
      formulasMod.EDUCATION_LEVEL_RANK[asc[i - 1].level] <= formulasMod.EDUCATION_LEVEL_RANK[asc[i].level],
      "level_asc must sort monotonically from SD to Kuliah",
    );
  }

  const desc = formulasMod.filterAndSortFormulas(all, {
    level: "all",
    category: "all",
    query: "",
    sortMode: "level_desc",
  });
  for (let i = 1; i < desc.length; i++) {
    assert.ok(
      formulasMod.EDUCATION_LEVEL_RANK[desc[i - 1].level] >= formulasMod.EDUCATION_LEVEL_RANK[desc[i].level],
      "level_desc must sort monotonically from Kuliah to SD",
    );
  }
});

test("skins-pack-and-sanitizer: 10 widgets + 18 spaceship cards + 16 solver factories pass strict SVG check, 2-layer fallback & block XSS", () => {
  const pack = skinsMod.ORBITAL_SKIN_PACK;
  assert.equal(pack.schema_version, 1);
  assert.equal(skinsMod.CARD_BASE_KEYS.length, 8);
  assert.equal(skinsMod.CARD_TOPIC_KEYS.length, 10);
  assert.equal(skinsMod.CARD_SKIN_KEYS.length, 18);
  assert.equal(skinsMod.SOLVER_BASE_KEYS.length, 6);
  assert.equal(skinsMod.SOLVER_TOPIC_KEYS.length, 10);
  assert.equal(skinsMod.SOLVER_SKIN_KEYS.length, 16);

  // Verify all 10 widgets x 4 slots = 40 SVGs
  for (const kind of skinsMod.WIDGET_KIND_ORDER) {
    const slotSet = pack.widgets[kind];
    assert.ok(slotSet, `Missing widget skin for ${kind}`);
    for (const pos of ["top", "right", "bottom", "left"]) {
      const asset = slotSet[pos];
      assert.ok(asset && asset.type === "svg", `Missing SVG slot ${kind}.${pos}`);
      const clean = skinsMod.sanitizeSlotSvg(asset.content);
      assert.equal(clean.ok, true, `Sanitizer rejected ${kind}.${pos}: ${clean.error}`);
      assert.equal(clean.blocked.length, 0, `Built-in ${kind}.${pos} had blocked items: ${clean.blocked.join(",")}`);
      assertCleanSvg(clean.clean, `skin widget ${kind}.${pos}`);
    }
  }

  // Verify all 18 spaceship card classes (8 base + 10 topic) have valid floating craft SVGs and badges
  for (const key of skinsMod.CARD_SKIN_KEYS) {
    const cardSkin = pack.cards[key];
    assert.ok(cardSkin && cardSkin.craft && cardSkin.craft.type === "svg", `Missing floating craft SVG for card.${key}`);
    assert.ok(typeof cardSkin.badge === "string" && cardSkin.badge.length > 0, `Missing badge for card.${key}`);
    const clean = skinsMod.sanitizeSlotSvg(cardSkin.craft.content);
    assert.equal(clean.ok, true, `Sanitizer rejected card.${key}: ${clean.error}`);
    assert.equal(clean.blocked.length, 0, `Built-in card.${key} had blocked items: ${clean.blocked.join(",")}`);
    assertCleanSvg(clean.clean, `skin card ${key}`);
  }

  // Verify all 16 solver factories x 4 slots = 64 SVGs
  for (const key of skinsMod.SOLVER_SKIN_KEYS) {
    const slotSet = pack.solvers[key];
    assert.ok(slotSet, `Missing solver factory skin for ${key}`);
    for (const pos of ["top", "right", "bottom", "left"]) {
      const asset = slotSet[pos];
      assert.ok(asset && asset.type === "svg", `Missing SVG slot solver.${key}.${pos}`);
      const clean = skinsMod.sanitizeSlotSvg(asset.content);
      assert.equal(clean.ok, true, `Sanitizer rejected solver.${key}.${pos}: ${clean.error}`);
      assert.equal(clean.blocked.length, 0, `Built-in solver.${key}.${pos} had blocked items: ${clean.blocked.join(",")}`);
      assertCleanSvg(clean.clean, `skin solver ${key}.${pos}`);
    }
  }

  // Verify solver classifier routes representative methods to all 16 factories accurately
  const solverCases = [
    ["Porogapit Pembagian Bersusun", "assembly"],
    ["Metode Pindah Ruas", "balance"],
    ["Metode Eliminasi SPLDV", "gridcore"],
    ["Limit & Aturan L'Hôpital", "turbine"],
    ["Konversi Biner & Heksa", "server"],
    ["Sudut Lingkaran & Kesebangunan (SMP)", "radar"],
    ["Perkalian Kotak / Metode Kisi (Lattice SVG)", "foundry"],
    ["Pohon Faktor Prima & Sengkedan FPB/KPK", "quarry"],
    ["Rumus ABC (Kuadratik)", "forge"],
    ["Dekomposisi Eigen & SVD Matriks", "reactor"],
    ["Teorema Dasar Kalkulus (eksak) Integral", "hydro"],
    ["Barisan & Deret Sigma", "conveyor"],
    ["Peluang Binomial & Pohon Teorema Bayes", "probability"],
    ["Himpunan & Diagram Venn (SMP)", "vennlab"],
    ["Bilangan Kompleks & Bidang Argand (SMA/Kuliah)", "optics"],
    ["Sudut Jam Analog (SVG Interaktif)", "chronometer"],
  ];
  for (const [title, expected] of solverCases) {
    const got = skinsMod.classifySolverSkinKey(title);
    assert.equal(got.key, expected, `Expected solver factory ${expected} for "${title}", got ${got.key}`);
  }

  // Verify classifier routes representative expressions to all 18 classes accurately
  const cases = [
    [{ expression: "360" }, null, "atom"],
    [{ expression: "23 * 14 + 5^2" }, null, "op"],
    [{ expression: "2x + 5 = 15" }, null, "equation"],
    [{ expression: "2x + y = 10 ; x - y = 2" }, { is_system: true }, "system"],
    [{ expression: "komposisi(2*x + 3, x^2 - 1)" }, { status: "function_x" }, "function"],
    [{ expression: "\\begin{pmatrix}1 & 2 \\\\ 3 & 4\\end{pmatrix}" }, { is_matrix: true }, "matrix"],
    [{ expression: "125", is_answer: true }, null, "answer"],
    [{ expression: "Catatan langkah", is_note: true }, null, "note"],
    [{ expression: "\\frac{3}{4} \\div \\frac{2}{5}" }, null, "fraction"],
    [{ expression: "skala(1:500000, 4cm)" }, null, "ratio"],
    [{ expression: "x^2 - 5x + 6 = 0" }, null, "quadratic"],
    [{ expression: "rotasi((3, 2), 90)" }, null, "geometry"],
    [{ expression: "venn(S={1,2}, A={1}, B={2})" }, null, "venn"],
    [{ expression: "proglin(max: 5*x + 4*y, x + y <= 6)" }, null, "proglin"],
    [{ expression: "sin(30)" }, null, "trig"],
    [{ expression: "\\int_{0}^{2} (3x^2 + 2x) dx" }, null, "calculus"],
    [{ expression: "bayes(0.02, 0.95, 0.05)" }, null, "probability"],
    [{ expression: "0b1010 XOR 0x0F" }, null, "radix"],
  ];
  for (const [blk, ev, expected] of cases) {
    const got = skinsMod.classifyCardSkinKey(blk, ev);
    assert.equal(got.key, expected, `Expected ${expected} for ${blk.expression}, got ${got.key}`);
  }

  // Sanitizer must strip <script>, onload, and javascript: payloads
  const evil = `<svg viewBox="0 0 20 20" onload="alert(1)"><script>alert(1)</script><circle cx="10" cy="10" r="5" onclick="evil()"/></svg>`;
  const san = skinsMod.sanitizeSlotSvg(evil);
  assert.equal(san.ok, true);
  assert.ok(!san.clean.includes("<script"), "script tag must be stripped");
  assert.ok(!san.clean.includes("onload"), "onload must be stripped");
  assert.ok(!san.clean.includes("onclick"), "onclick must be stripped");
  assert.ok(san.blocked.length >= 3, "blocked list must record stripped items");

  // True 2-layer fallback: a custom skin defining ONLY Layer-1 parent "function" must govern "trig" & "calculus"
  const customBaseOnlyJson = JSON.stringify({
    schema_version: 1,
    name: "Skin 8 Induk Kustom",
    defaultCardPlacement: "left",
    cards: {
      function: {
        badge: "CUSTOM FN",
        craft: { type: "svg", content: `<svg viewBox="0 0 32 32" width="30" height="30"><ellipse cx="16" cy="16" rx="10" ry="6"/></svg>` },
      },
    },
  });
  const parsed = skinsMod.parseSkinPackJson(customBaseOnlyJson);
  assert.equal(parsed.ok, true, parsed.error);
  const resTrig = skinsMod.resolveCardSkin(parsed.pack, "trig");
  assert.equal(resTrig.usedFallbackLayer, true, "trig must fall back to custom parent function");

  // True 2-layer fallback for solver factories: defining ONLY Layer-1 "server" must govern Layer-2 "probability"
  const customSolverBaseJson = JSON.stringify({
    schema_version: 1,
    name: "Skin 6 Pabrik Kustom",
    solvers: {
      server: {
        top: { type: "svg", content: `<svg viewBox="0 0 116 30" width="116" height="30"><rect x="10" y="6" width="96" height="18"/></svg>` },
      },
    },
  });
  const parsedSolver = skinsMod.parseSkinPackJson(customSolverBaseJson);
  assert.equal(parsedSolver.ok, true, parsedSolver.error);
  const resProb = skinsMod.resolveSolverSkin(parsedSolver.pack, "probability");
  assert.equal(resProb.usedFallbackLayer, true, "probability solver must fall back to custom parent server");
  assert.equal(resProb.resolvedKey, "server");
  assert.ok(resProb.slots.top.content.includes("width=\"96\""), "inherited custom server top slot");
  assert.equal(resTrig.resolvedKey, "function");
  assert.equal(resTrig.badge, "CUSTOM FN");
  assert.equal(resTrig.placement, "left");
  assert.ok(resTrig.craft.content.includes("<ellipse"), "trig must use custom parent SVG, not Orbital default");

  // Untouched class (e.g., atom) still cleanly inherits Orbital built-in
  const resAtom = skinsMod.resolveCardSkin(parsed.pack, "atom");
  assert.equal(resAtom.resolvedKey, "atom");
  assert.ok(resAtom.craft.content.includes("<polygon"), "untouched atom must inherit Orbital default");
});

// ============================================================================
// Practice Sector Procedural Generator & Cosmic Visuals (`practiceSector.ts`)
// ============================================================================

test("practiceSector: Jittered Grid keeps 4/6/8 nodes in Safe Zone with 0 collisions and 50-bit safe seeds", () => {
  for (const nodeCount of [4, 6, 8]) {
    for (let seed = 1; seed <= 60; seed++) {
      const nodes = practiceMod.generateSectorNodes(
        {
          topicIds: [],
          difficulty: "mixed",
          nodeCount,
          defaultMode: "multiple_choice",
        },
        seed * 7919,
      );
      assert.equal(nodes.length, nodeCount);

      for (const n of nodes) {
        assert.ok(
          n.x >= practiceMod.SAFE_X_MIN && n.x <= practiceMod.SAFE_X_MAX,
          `x out of safe zone: ${n.x}`,
        );
        assert.ok(
          n.y >= practiceMod.SAFE_Y_MIN && n.y <= practiceMod.SAFE_Y_MAX,
          `y out of safe zone: ${n.y}`,
        );
        assert.ok(n.scale >= 0.88 && n.scale <= 1.12, `scale out of bounds: ${n.scale}`);
        assert.ok(n.ringTiltDeg >= -25 && n.ringTiltDeg <= 25, `tilt out of bounds: ${n.ringTiltDeg}`);
        assert.ok(
          Number.isInteger(n.questionSeed) && n.questionSeed >= 1 && n.questionSeed <= 900_000_000_000_000,
          `questionSeed out of 50-bit safe JS range: ${n.questionSeed}`,
        );
        assert.equal(n.shields, 3);
        assert.equal(n.status, "idle");
      }

      // Pairwise non-overlap check: minimum Euclidean distance in percentage points
      for (let i = 0; i < nodes.length; i++) {
        for (let j = i + 1; j < nodes.length; j++) {
          const dx = nodes[i].x - nodes[j].x;
          const dy = nodes[i].y - nodes[j].y;
          const dist = Math.hypot(dx, dy);
          assert.ok(dist >= 11.5, `nodes ${i} and ${j} too close on count=${nodeCount}, seed=${seed}: ${dist}`);
        }
      }
    }
  }
});

test("practiceSector: all 8 Wave 1 topics map to 4 archetypes with valid SVG, placeholders, and responsive placement", () => {
  const expectedMapping = {
    kabataku: "rocky_planet",
    pecahan: "rocky_planet",
    linear: "gas_planet",
    kuadrat: "gas_planet",
    spldv: "gas_planet",
    eksponen_log: "black_hole",
    turunan_dasar: "black_hole",
    biner_bitwise: "ai_planet",
  };
  for (const [topicId, visualType] of Object.entries(expectedMapping)) {
    const arch = practiceMod.getTopicArchetype(topicId);
    assert.equal(arch.visualType, visualType, `archetype mismatch for ${topicId}`);
    const sampleNodes = practiceMod.generateSectorNodes(
      { topicIds: [topicId], difficulty: "medium", nodeCount: 4, defaultMode: "multiple_choice" },
      42,
    );
    assertCleanSvg(practiceMod.renderCosmicNodeSvg(sampleNodes[0]), `cosmic svg ${topicId}`);
  }
  assertCleanSvg(practiceMod.renderProbeSvg(), "practice probe svg");

  // Exact-input placeholders across all 5 CanonicalAnswer variants
  assert.ok(practiceMod.getExactInputPlaceholder({ kind: "scalar", value: 1 }).includes("3/4"));
  assert.ok(practiceMod.getExactInputPlaceholder({ kind: "sorted_set", value: [] }).includes("{2, 3}"));
  assert.ok(practiceMod.getExactInputPlaceholder({ kind: "tuple", value: [] }).includes("(2, 1)"));
  assert.ok(practiceMod.getExactInputPlaceholder({ kind: "symbolic", value: { variable: "x", probe_values: [] } }).includes("6x - 5"));
  assert.ok(practiceMod.getExactInputPlaceholder({ kind: "radix_text", value: { base: 2, normalized: "1010" } }).includes("0b"));
  assert.ok(practiceMod.getExactInputPlaceholder({ kind: "radix_text", value: { base: 16, normalized: "2A" } }).includes("0x"));

  // Desktop auto-flip vs narrow Android bottom-sheet
  const desktopLeft = practiceMod.computeBubblePlacement(22, 35, 1280, 800, 436, 340);
  assert.equal(desktopLeft.mode, "floating");
  assert.equal(desktopLeft.arrowSide, "left");
  const desktopRight = practiceMod.computeBubblePlacement(82, 35, 1280, 800, 436, 340);
  assert.equal(desktopRight.mode, "floating");
  assert.equal(desktopRight.arrowSide, "right");
  const mobileSheet = practiceMod.computeBubblePlacement(82, 72, 390, 844, 436, 340);
  assert.equal(mobileSheet.mode, "sheet");
});

// ============================================================================
// Cosmic Backdrop Procedural Engine & Safe Viewport Culling (`cosmicBackdrop.ts`)
// ============================================================================

test("cosmicBackdrop: chunk hash determinism, zoom clamping [0.85, 1.15], nebula radius bound, and viewport culling", () => {
  // Deterministic 2D chunk hash across positive and negative coordinates
  for (let cx = -5; cx <= 5; cx++) {
    for (let cy = -5; cy <= 5; cy++) {
      const a = cosmicMod.hashChunk2D(cx, cy, cosmicMod.COSMIC_DEFAULT_WORLD_SEED, 17);
      const b = cosmicMod.hashChunk2D(cx, cy, cosmicMod.COSMIC_DEFAULT_WORLD_SEED, 17);
      assert.equal(a, b, `hashChunk2D non-deterministic at (${cx},${cy})`);
      assert.ok(a >= 0 && a < 1, `hashChunk2D out of [0,1): ${a}`);
    }
  }
  assert.notEqual(
    cosmicMod.hashChunk2D(1, 2, 100, 17),
    cosmicMod.hashChunk2D(2, 1, 100, 17),
    "hashChunk2D must distinguish swapped coordinates",
  );

  // Zoom clamping strictly inside [0.85, 1.15] even under extreme zoom out/in
  for (const extremeScale of [0.01, 5, 18, 56, 120, 400, 2000]) {
    const z = cosmicMod.clampCosmicZoom(extremeScale);
    assert.ok(z >= 0.85 && z <= 1.15, `clampCosmicZoom(${extremeScale}) = ${z} out of [0.85, 1.15]`);
  }

  // Nebula radius ceiling prevents edge clipping with +1 chunk (512px) overscan
  assert.equal(cosmicMod.COSMIC_CHUNK_SIZE, 512);
  assert.ok(cosmicMod.COSMIC_MAX_NEBULA_RADIUS <= 240);

  // SVG overlay (Dark & Light) passes strict XML check and lights constellations near cleared nodes
  const svgDark = cosmicMod.buildCosmicSvgOverlay(4242, 1280, 720, true, []);
  const svgLight = cosmicMod.buildCosmicSvgOverlay(4242, 1280, 720, false, [{ xPct: 50, yPct: 50 }, { xPct: 25, yPct: 30 }, { xPct: 75, yPct: 65 }]);
  assertCleanSvg(svgDark, "cosmicBackdrop svg dark");
  assertCleanSvg(svgLight, "cosmicBackdrop svg light");
  assert.ok(svgDark.includes("cosmic-vstar"), "missing twinkling vector stars");
  assert.ok(svgLight.includes("is-lit"), "constellations near cleared nodes should light up");

  // Viewport culling helper with 350px overscan buffer
  assert.equal(cosmicMod.isRectOutsideViewport(100, 100, 240, 140, 1280, 720, 350), false);
  assert.equal(cosmicMod.isRectOutsideViewport(-300, 100, 240, 140, 1280, 720, 350), false);
  assert.equal(cosmicMod.isRectOutsideViewport(-700, 100, 240, 140, 1280, 720, 350), true);
  assert.equal(cosmicMod.isRectOutsideViewport(1700, 100, 240, 140, 1280, 720, 350), true);
  assert.equal(cosmicMod.isRectOutsideViewport(200, 1200, 240, 140, 1280, 720, 350), true);

  // Super-Cell Gating (2x2 chunks): at most 1 landmark per super-cell and radius <= 120px
  for (let sy = -4; sy <= 4; sy++) {
    for (let sx = -4; sx <= 4; sx++) {
      let countInSuperCell = 0;
      for (let dy = 0; dy < 2; dy++) {
        for (let dx = 0; dx < 2; dx++) {
          const cx = sx * 2 + dx;
          const cy = sy * 2 + dy;
          const lm1 = cosmicMod.pickSuperCellLandmark(cx, cy, cosmicMod.COSMIC_DEFAULT_WORLD_SEED);
          const lm2 = cosmicMod.pickSuperCellLandmark(cx, cy, cosmicMod.COSMIC_DEFAULT_WORLD_SEED);
          assert.deepEqual(lm1, lm2, `landmark non-deterministic at (${cx},${cy})`);
          if (lm1) {
            countInSuperCell++;
            assert.ok(lm1.radius <= cosmicMod.COSMIC_MAX_LANDMARK_RADIUS, `landmark radius > 120: ${lm1.radius}`);
            assert.ok(lm1.rx >= 0.25 && lm1.rx <= 0.75 && lm1.ry >= 0.25 && lm1.ry <= 0.75);
          }
        }
      }
      assert.ok(countInSuperCell <= 1, `super-cell (${sx},${sy}) spawned ${countInSuperCell} landmarks (> 1)`);
    }
  }
});

// ============================================================================
// Fase A: massRank Formations, Round-Robin Biomes, Composite Belt & 2-Layer Camera
// ============================================================================

test("practiceSector Fase A: massRank selector, Heavy Cap, round-robin biomes, unique SVG IDs, and <=2 path belt", () => {
  // 1. Formation selector rules
  assert.equal(practiceMod.selectSectorFormation([100, 30, 30, 10], 4), "orbital");
  assert.equal(practiceMod.selectSectorFormation([30, 10, 10, 10], 4), "orbital");
  assert.equal(practiceMod.selectSectorFormation([100, 100, 30, 10, 10, 10], 6), "circumbinary");
  assert.equal(practiceMod.selectSectorFormation([100, 100, 30, 30, 30, 10, 10, 10, 10, 10, 10, 10], 12), "dual_hub");
  assert.equal(practiceMod.selectSectorFormation([100, 100, 100, 30, 10, 10], 6), "grid");
  assert.equal(practiceMod.selectSectorFormation([10, 10, 10, 10], 4), "grid");

  // 2. Heavy Cap in mixed large sessions (12 & 16): caps Black Holes to 1 or 2 nodes so orbital/dual_hub forms organically
  let sawOrbital = false;
  let sawDualHub = false;
  for (let seed = 1; seed <= 40; seed++) {
    const layout = practiceMod.generateSectorLayout(
      { topicIds: [], difficulty: "mixed", nodeCount: 16, defaultMode: "multiple_choice" },
      seed * 101,
      1280,
      760,
    );
    const bhCount = layout.nodes.filter((n) => n.massRank >= 100).length;
    assert.ok(bhCount === 1 || bhCount === 2, `Heavy Cap failed on seed ${seed}: bhCount=${bhCount}`);
    if (layout.formation === "orbital") sawOrbital = true;
    if (layout.formation === "dual_hub") sawDualHub = true;

    // Composite asteroid belt strictly <= 2 <path> elements with stroke-linecap="round"
    const pathMatches = layout.orbitSvg.match(/<path\b/g) ?? [];
    assert.ok(pathMatches.length <= 2, `asteroid belt exceeded 2 <path> elements: ${pathMatches.length}`);
    if (pathMatches.length > 0) {
      assert.ok(layout.orbitSvg.includes('stroke-linecap="round"'));
      assert.ok(layout.orbitSvg.includes("h 0.01"));
    }

    // Unique <radialGradient> and <clipPath> IDs across all 16 nodes + zero heavy SVG filters
    const seenIds = new Set();
    for (const node of layout.nodes) {
      const svg = practiceMod.renderCosmicNodeSvg(node, true);
      assertCleanSvg(svg, `faseA node svg ${node.id}`);
      assert.ok(!/feTurbulence|feDisplacementMap|feGaussianBlur/.test(svg), "forbidden heavy SVG filter detected");
      for (const m of svg.matchAll(/id="([^"]+)"/g)) {
        assert.ok(!seenIds.has(m[1]), `duplicate SVG id across sector: ${m[1]}`);
        seenIds.add(m[1]);
      }
    }
  }
  assert.ok(sawOrbital && sawDualHub, "Heavy Cap should organically produce both orbital and dual_hub formations");

  // 3. Round-robin biome cycle on 16-node single-topic rocky filter (exhausts all 6 rocky biomes before repeating)
  const rockyLayout = practiceMod.generateSectorLayout(
    { topicIds: ["kabataku"], difficulty: "easy", nodeCount: 16, defaultMode: "multiple_choice" },
    777,
    1280,
    760,
  );
  const firstSixBiomes = new Set(rockyLayout.nodes.slice(0, 6).map((n) => n.traits.biomeId));
  assert.equal(firstSixBiomes.size, practiceBiomesMod.ROCKY_BIOMES.length, "round-robin must exhaust all rocky biomes before repeating");

  // 4. Camera bounded pan, asymmetric focus zoom, and nearest active node skipping cleared/collapsed
  const clamped = practiceMod.computeBoundedPan(500, 500, 1, 1600, 1000, 1280, 760);
  assert.ok(clamped.tx <= 48 && clamped.ty <= 48, "bounded pan failed upper clamp");
  const focusDesk = practiceMod.computeFocusCameraTransform(600, 400, 1280, 800);
  assert.equal(focusDesk.isPortrait, false);
  assert.ok(Math.abs(focusDesk.tx + 600 * focusDesk.scale - 1280 * 0.32) <= 2);
  const focusMob = practiceMod.computeFocusCameraTransform(300, 500, 390, 844);
  assert.equal(focusMob.isPortrait, true);
  assert.ok(Math.abs(focusMob.tx + 300 * focusMob.scale - 390 * 0.5) <= 2);

  const testNodes = rockyLayout.nodes.slice(0, 4).map((n, i) => ({
    ...n,
    wx: i * 100,
    wy: 200,
    status: i === 1 ? "cleared" : i === 2 ? "collapsed" : "idle",
  }));
  const nearest = practiceMod.findNearestActiveNode(testNodes[0], testNodes);
  assert.equal(nearest?.id, testNodes[3].id, "findNearestActiveNode must skip cleared and collapsed nodes");
});

// ============================================================================
// Fase B: Remnant SVGs, Orbit Failure State, Sleek Recon Probe Kinematics & Lite Mode
// ============================================================================

test("practiceSector Fase B: Remnant SVGs, orbit stability rules, shortest-angle probe rotation & rear-axis recoil", () => {
  // 1. Remnant SVGs for all 4 archetypes in Dark & Light themes (strict XML, zero heavy filters, distinct from intact)
  const types = ["rocky_planet", "gas_planet", "black_hole", "ai_planet"];
  const expectedBadges = {
    rocky_planet: "Puing",
    gas_planet: "Inti",
    black_hole: "Retakan",
    ai_planet: "Offline",
  };
  const allocator = practiceBiomesMod.createSectorBiomeAllocator(909);
  for (const vt of types) {
    const pal = allocator(vt);
    const traits = practiceBiomesMod.buildPlanetVisualTraits(vt, 12345, pal);
    const remDark = practiceBiomesMod.renderRemnantCosmicNodeSvg(`rem_${vt}_d`, vt, traits, true);
    const remLight = practiceBiomesMod.renderRemnantCosmicNodeSvg(`rem_${vt}_l`, vt, traits, false);
    assertCleanSvg(remDark, `remnant dark ${vt}`);
    assertCleanSvg(remLight, `remnant light ${vt}`);
    assert.ok(remDark.includes("is-remnant-svg"));
    assert.ok(!/feTurbulence|feDisplacementMap|feGaussianBlur/.test(remDark));
    assert.equal(practiceBiomesMod.getRemnantBadgeLabel(vt), expectedBadges[vt]);
  }

  // 2. Sleek Sci-Fi Recon Ship SVG (viewBox 0 0 64 40, facing +X, Dark & Light, zero feGaussianBlur)
  const probeDark = practiceMod.renderProbeSvg(true);
  const probeLight = practiceMod.renderProbeSvg(false);
  assertCleanSvg(probeDark, "sleek probe dark");
  assertCleanSvg(probeLight, "sleek probe light");
  assert.ok(probeDark.includes('viewBox="0 0 64 40"'));
  assert.ok(probeDark.includes("probe-ion-plume") && probeDark.includes("probe-scanner-cone"));
  assert.ok(!/feGaussianBlur|feTurbulence/.test(probeDark));

  // 3. Shortest-angle accumulation across +-180 deg wrap
  assert.equal(practiceMod.normalizeShortestAngle(170, -170), 190);
  assert.equal(practiceMod.normalizeShortestAngle(-170, 170), -190);
  assert.equal(practiceMod.normalizeShortestAngle(10, 350), -10);

  // 4. Probe dock always aims straight at planet center, and backward offset pushes strictly along rear axis
  const dock = practiceMod.computeProbeDockPosition(500, 400, 46, 1280, 760);
  const expectedFace = (Math.atan2(400 - dock.y, 500 - dock.x) * 180) / Math.PI;
  assert.ok(Math.abs(dock.faceAngleDeg - expectedFace) < 1e-6);

  const back0 = practiceMod.computeProbeBackwardOffset(0, 28);
  assert.ok(Math.abs(back0.dx - -28) < 1e-4 && Math.abs(back0.dy) < 1e-4);
  const back90 = practiceMod.computeProbeBackwardOffset(90, 8);
  assert.ok(Math.abs(back90.dx) < 1e-4 && Math.abs(back90.dy - -8) < 1e-4);

  // 5. Orbit failure rules for orbital, circumbinary, and dual_hub
  const orbFail = practiceMod.computeOrbitFailureState("orbital", [
    { ringIndex: 0, hubIndex: 0, status: "collapsed" },
    { ringIndex: 1, hubIndex: 0, status: "idle" },
  ]);
  assert.deepEqual(orbFail.brokenHubRings, [0]);

  const dualOneFail = practiceMod.computeOrbitFailureState("dual_hub", [
    { ringIndex: 0, hubIndex: 0, status: "collapsed" },
    { ringIndex: 0, hubIndex: 1, status: "idle" },
    { ringIndex: 1, hubIndex: 0, status: "idle" },
    { ringIndex: 1, hubIndex: 1, status: "idle" },
  ]);
  assert.deepEqual(dualOneFail.brokenHubRings, [0]);
  assert.equal(dualOneFail.brokenBridge, true);

  const circumOneFail = practiceMod.computeOrbitFailureState("circumbinary", [
    { ringIndex: 0, hubIndex: 0, status: "collapsed" },
    { ringIndex: 0, hubIndex: 1, status: "idle" },
    { ringIndex: 1, hubIndex: 0, status: "idle" },
  ]);
  assert.deepEqual(circumOneFail.brokenHubRings, [], "outer ring stays intact while 1 circumbinary hub is still alive");
  assert.equal(circumOneFail.brokenBinaryCoupler, true);

  const circumBothFail = practiceMod.computeOrbitFailureState("circumbinary", [
    { ringIndex: 0, hubIndex: 0, status: "collapsed" },
    { ringIndex: 0, hubIndex: 1, status: "collapsed" },
    { ringIndex: 1, hubIndex: 0, status: "idle" },
  ]);
  assert.deepEqual(circumBothFail.brokenHubRings, [0]);
});

// ============================================================================
// Fase C1 (Gelombang 2): Arketipe Bintang & Gugus Asteroid, Urutan 3 Cincin, Star Hub & Remnant
// ============================================================================

test("practiceSector Fase C1: Wave 2 topics, Star/Asteroid SVGs, Nebula/Tersebar remnants, 3-ring order & Star-as-center", () => {
  // 1. All 20 topics registered with proper Wave 2 + Wave 3 + Wave 4 + Wave 5 + Cosmos Trickster massRanks and archetypes
  assert.equal(practiceMod.DEFAULT_GENERATOR_TOPICS.length, 20);
  assert.equal(practiceMod.getTopicArchetype("integral_dasar").visualType, "blue_giant");
  assert.equal(practiceMod.getTopicMassRank("integral_dasar"), 80);
  assert.equal(practiceMod.getTopicArchetype("matriks_det").visualType, "yellow_pulsar");
  assert.equal(practiceMod.getTopicMassRank("matriks_det"), 65);
  assert.equal(practiceMod.getTopicArchetype("kombinatorika").visualType, "red_dwarf");
  assert.equal(practiceMod.getTopicMassRank("kombinatorika"), 50);
  assert.equal(practiceMod.getTopicArchetype("statistika_dasar").visualType, "asteroid_cluster");
  assert.equal(practiceMod.getTopicMassRank("statistika_dasar"), 10);
  assert.equal(practiceMod.getTopicArchetype("pertidaksamaan").visualType, "gas_planet");
  assert.equal(practiceMod.getTopicMassRank("pertidaksamaan"), 30);
  assert.equal(practiceMod.getTopicArchetype("limit_dasar").visualType, "blue_giant");
  assert.equal(practiceMod.getTopicMassRank("limit_dasar"), 80);
  assert.equal(practiceMod.getTopicArchetype("barisan_deret").visualType, "asteroid_cluster");
  assert.equal(practiceMod.getTopicMassRank("barisan_deret"), 10);
  assert.equal(practiceMod.getTopicArchetype("trigonometri_dasar").visualType, "red_dwarf");
  assert.equal(practiceMod.getTopicMassRank("trigonometri_dasar"), 50);
  assert.ok(
    practiceMod.getExactInputPlaceholder({ kind: "interval_text", value: "x <= 4" }).includes("<="),
    "interval_text placeholder must show inequality syntax example",
  );

  // 2. Wave 2 intact SVGs, remnants (Nebula / Tersebar), bursts (Supernova / Pecah Buyar), zero moons & zero heavy filters
  const wave2Types = ["blue_giant", "yellow_pulsar", "red_dwarf", "asteroid_cluster"];
  const expectedWave2Badges = {
    blue_giant: "Nebula",
    yellow_pulsar: "Nebula",
    red_dwarf: "Nebula",
    asteroid_cluster: "Tersebar",
  };
  const allocator = practiceBiomesMod.createSectorBiomeAllocator(4242);
  for (const vt of wave2Types) {
    const pal = allocator(vt);
    const traits = practiceBiomesMod.buildPlanetVisualTraits(vt, 54321, pal);
    assert.equal(traits.moonCount, 0, `${vt} must not spawn orbiting moons`);

    const intactDark = practiceBiomesMod.renderProceduralCosmicNodeSvg(`w2_${vt}_d`, vt, traits, true);
    const intactLight = practiceBiomesMod.renderProceduralCosmicNodeSvg(`w2_${vt}_l`, vt, traits, false);
    assertCleanSvg(intactDark, `wave2 intact dark ${vt}`);
    assertCleanSvg(intactLight, `wave2 intact light ${vt}`);
    assert.ok(!/feTurbulence|feDisplacementMap|feGaussianBlur/.test(intactDark));
    assert.ok(intactDark.includes(`planet-glow-w2_${vt}_d`), `unique radialGradient corona ID missing for ${vt}`);

    const remDark = practiceBiomesMod.renderRemnantCosmicNodeSvg(`w2rem_${vt}_d`, vt, traits, true);
    const remLight = practiceBiomesMod.renderRemnantCosmicNodeSvg(`w2rem_${vt}_l`, vt, traits, false);
    assertCleanSvg(remDark, `wave2 remnant dark ${vt}`);
    assertCleanSvg(remLight, `wave2 remnant light ${vt}`);
    assert.ok(remDark.includes("is-remnant-svg"));
    assert.ok(!/feTurbulence|feDisplacementMap|feGaussianBlur/.test(remDark));
    assert.equal(practiceBiomesMod.getRemnantBadgeLabel(vt), expectedWave2Badges[vt]);

    const burst = practiceBiomesMod.renderDestructionBurstMarkup(vt, pal.accent);
    if (vt === "asteroid_cluster") {
      assert.ok(burst.includes("is-scatter"), "asteroid_cluster burst must render scatter shards");
    } else {
      assert.ok(burst.includes("is-supernova") && burst.includes("practice-burst-ray"), `${vt} burst must render supernova`);
    }
  }

  // 3. Round-robin biome cycle exhausts all 4 blue_giant biomes before repeating
  const starLayout = practiceMod.generateSectorLayout(
    { topicIds: ["integral_dasar"], difficulty: "medium", nodeCount: 8, defaultMode: "multiple_choice" },
    888,
    1280,
    760,
  );
  const firstFourStarBiomes = new Set(starLayout.nodes.slice(0, 4).map((n) => n.traits.biomeId));
  assert.equal(firstFourStarBiomes.size, practiceBiomesMod.BLUE_GIANT_BIOMES.length);

  // 4. Formation selector supports Star-as-center Orbital when no Black Hole is present
  assert.equal(practiceMod.selectSectorFormation([100, 80, 65, 30, 10], 5), "orbital");
  assert.equal(practiceMod.selectSectorFormation([80, 65, 50, 30, 10], 5), "orbital");
  assert.equal(practiceMod.selectSectorFormation([65, 30, 30, 10], 4), "orbital");
  assert.equal(practiceMod.selectSectorFormation([50, 30, 30, 10], 4), "orbital");
  assert.equal(practiceMod.selectSectorFormation([80, 80, 30, 10], 4), "circumbinary");
  assert.equal(practiceMod.selectSectorFormation([80, 80, 50, 30, 30, 30, 10, 10, 10, 10, 10, 10], 12), "dual_hub");

  // 5. Strict 3-ring ordering (Inner Stars -> Middle Planets -> Outer Asteroid Clusters) in mixed Orbital sessions
  let verifiedThreeRing = false;
  for (let seed = 1; seed <= 50; seed++) {
    const layout = practiceMod.generateSectorLayout(
      { topicIds: [], difficulty: "mixed", nodeCount: 16, defaultMode: "multiple_choice" },
      seed * 73,
      1280,
      760,
    );
    if (layout.formation !== "orbital") continue;
    const center = layout.nodes.find((n) => n.ringIndex === 0);
    assert.ok(center && center.massRank === 100);
    const orbiters = layout.nodes.filter((n) => n.ringIndex > 0);
    const starRings = orbiters
      .filter((n) => practiceBiomesMod.isStarVisualType(n.visualType))
      .map((n) => n.ringIndex);
    const planetRings = orbiters
      .filter((n) => !practiceBiomesMod.isStarVisualType(n.visualType) && n.visualType !== "asteroid_cluster")
      .map((n) => n.ringIndex);
    const asteroidRings = orbiters
      .filter((n) => n.visualType === "asteroid_cluster")
      .map((n) => n.ringIndex);

    assert.ok(starRings.length > 0 && planetRings.length > 0 && asteroidRings.length > 0, "mixed 16-node orbital must include stars, planets, and asteroids");
    assert.ok(Math.max(...starRings) < Math.min(...planetRings), "Stars must sit strictly inside Planet ring");
    assert.ok(Math.max(...planetRings) < Math.min(...asteroidRings), "Planets must sit strictly inside Asteroid ring");
    verifiedThreeRing = true;
    break;
  }
  assert.ok(verifiedThreeRing, "expected at least one 3-ring Orbital sector across seeds");

  // 6. Star-as-center system (no Black Hole filter) puts Star at ringIndex 0 and breaks orbits when Star fails
  const starSystem = practiceMod.generateSectorLayout(
    {
      topicIds: ["integral_dasar", "kombinatorika", "linear", "kabataku", "statistika_dasar"],
      difficulty: "mixed",
      nodeCount: 12,
      defaultMode: "multiple_choice",
    },
    303,
    1280,
    760,
  );
  assert.ok(
    starSystem.formation === "orbital" || starSystem.formation === "dual_hub",
    `Star system without BH should form orbital or dual_hub, got ${starSystem.formation}`,
  );
  const starHubs = starSystem.nodes.filter((n) => n.ringIndex === 0);
  assert.ok(starHubs.length >= 1 && starHubs.every((h) => practiceBiomesMod.isStarVisualType(h.visualType)));

  const starHubFail = practiceMod.computeOrbitFailureState(
    starSystem.formation,
    starSystem.nodes.map((n) => (n.ringIndex === 0 ? { ...n, status: "collapsed" } : n)),
  );
  assert.ok(starHubFail.brokenHubRings.includes(0), "failing Star center must mark orbit rings broken");
});

// ============================================================================
// Fase C2: Dual-Hub Bridge Corridor Guard, Local Mastery Store & Remedial Mode
// ============================================================================

test("practiceMastery & Fase C2: weak-topic scoring, safe storage sanitization, remedial preset, and Dual-Hub corridor guard", () => {
  // 1. Storage persistence, corruption recovery, schema version guard & reset
  const backing = new Map();
  const mockStorage = {
    getItem: (k) => (backing.has(k) ? backing.get(k) : null),
    setItem: (k, v) => {
      backing.set(k, String(v));
    },
    removeItem: (k) => {
      backing.delete(k);
    },
  };

  // Corrupt JSON and wrong schema version recover cleanly to empty store
  mockStorage.setItem(practiceMasteryMod.PRACTICE_MASTERY_STORAGE_KEY, "{broken-json");
  assert.deepEqual(practiceMasteryMod.loadMasteryStore(mockStorage).topics, {});

  mockStorage.setItem(
    practiceMasteryMod.PRACTICE_MASTERY_STORAGE_KEY,
    JSON.stringify({ version: 99, updatedAt: 1, topics: { kabataku: { attempts: 3 } } }),
  );
  assert.deepEqual(practiceMasteryMod.loadMasteryStore(mockStorage).topics, {});

  // Sanitizes invalid fields and caps recentMistakes at 3 unique non-empty strings
  const sanitized = practiceMasteryMod.sanitizeMasteryStore({
    version: 1,
    updatedAt: 1000,
    topics: {
      "bad topic!": { attempts: 5, clearedCount: 2, collapsedCount: 3, totalShieldLost: 9 },
      pecahan: {
        attempts: 2,
        clearedCount: 1,
        collapsedCount: 1,
        totalShieldLost: 4,
        lastSeenAt: 999,
        recentMistakes: ["  Hint A  ", "", "Hint A", "Hint B", "Hint C", "Hint D"],
      },
    },
  });
  assert.equal(Object.keys(sanitized.topics).length, 1);
  assert.deepEqual(sanitized.topics.pecahan.recentMistakes, ["Hint A", "Hint B", "Hint C"]);

  // 2. Outcome recording & deterministic computeWeakTopics ranking
  let store = practiceMasteryMod.createEmptyMasteryStore(100);
  // Flawless topic (0 shield lost, 0 collapsed) must NOT appear in weak list
  store = practiceMasteryMod.recordTopicOutcome(store, {
    topicId: "kabataku",
    outcome: "cleared",
    shieldsLost: 0,
    nowMs: 1000,
  });
  // Mild weakness: cleared with 1 shield lost
  store = practiceMasteryMod.recordTopicOutcome(store, {
    topicId: "linear",
    outcome: "cleared",
    shieldsLost: 1,
    mistakeHints: ["Lupa membalik tanda saat pindah ruas."],
    nowMs: 2000,
  });
  // Heavy weakness: collapsed 2x with 3 shields lost each
  store = practiceMasteryMod.recordTopicOutcome(store, {
    topicId: "integral_dasar",
    outcome: "collapsed",
    shieldsLost: 3,
    mistakeHints: ["Lupa menaikkan pangkat sebelum membagi.", "Salah urutan batas atas dan bawah."],
    nowMs: 3000,
  });
  store = practiceMasteryMod.recordTopicOutcome(store, {
    topicId: "integral_dasar",
    outcome: "collapsed",
    shieldsLost: 3,
    mistakeHints: ["Lupa konstanta koefisien x.", "Salah substitusi batas bawah."],
    nowMs: 4000,
  });
  // Medium weakness: 1 collapsed + 1 cleared
  store = practiceMasteryMod.recordTopicOutcome(store, {
    topicId: "eksponen_log",
    outcome: "collapsed",
    shieldsLost: 3,
    mistakeHints: ["Pangkat penjumlahan bukan perkalian eksponen."],
    nowMs: 3500,
  });
  store = practiceMasteryMod.recordTopicOutcome(store, {
    topicId: "eksponen_log",
    outcome: "cleared",
    shieldsLost: 0,
    nowMs: 3600,
  });

  assert.equal(practiceMasteryMod.saveMasteryStore(store, mockStorage), true);
  const reloaded = practiceMasteryMod.loadMasteryStore(mockStorage);
  assert.equal(reloaded.topics.integral_dasar.recentMistakes.length, 3, "recentMistakes capped at 3");

  const weak = practiceMasteryMod.computeWeakTopics(reloaded);
  assert.deepEqual(
    weak.map((w) => w.topicId),
    ["integral_dasar", "eksponen_log", "linear"],
    "weak topics must rank strictly by collapsed ratio & shield loss, excluding flawless topics",
  );

  // 3. Remedial preset builder respects priority topics, empty state, and Heavy Cap on 12-node sectors
  const emptyPreset = practiceMod.buildRemedialSectorConfig(
    { topicIds: [], difficulty: "mixed", nodeCount: 12, defaultMode: "multiple_choice" },
    practiceMasteryMod.createEmptyMasteryStore(),
    practiceMod.DEFAULT_GENERATOR_TOPICS,
  );
  assert.equal(emptyPreset, null, "empty history must yield null remedial preset");

  const remedial = practiceMod.buildRemedialSectorConfig(
    { topicIds: [], difficulty: "mixed", nodeCount: 12, defaultMode: "multiple_choice" },
    reloaded,
    practiceMod.DEFAULT_GENERATOR_TOPICS,
    ["matriks_det"],
  );
  assert.ok(remedial !== null);
  assert.deepEqual(remedial.topicIds, ["matriks_det", "integral_dasar", "eksponen_log", "linear"]);

  // Remedial 12-node sector containing Black Hole + Stars + Planet must preserve Orbital/Dual-Hub via Heavy Cap
  const remLayout = practiceMod.generateSectorLayout(remedial.config, 515, 1280, 760);
  assert.ok(
    remLayout.formation === "orbital" || remLayout.formation === "dual_hub",
    `remedial 12-node layout should stay orbital/dual_hub, got ${remLayout.formation}`,
  );

  // Reset clears storage completely
  const afterReset = practiceMasteryMod.resetMasteryStore(mockStorage);
  assert.equal(practiceMasteryMod.hasRecordedMasteryHistory(afterReset), false);
  assert.equal(mockStorage.getItem(practiceMasteryMod.PRACTICE_MASTERY_STORAGE_KEY), null);

  // 4. Dual-Hub Middle Bridge Corridor Guard (Landscape & Portrait, 12 & 16 objects)
  let checkedLandscape = 0;
  let checkedPortrait = 0;
  for (const [viewW, viewH, portraitFlag] of [
    [1280, 760, false],
    [390, 844, true],
  ]) {
    for (const nodeCount of [12, 16]) {
      for (let seed = 1; seed <= 30; seed++) {
        const layout = practiceMod.generateSectorLayout(
          { topicIds: [], difficulty: "mixed", nodeCount, defaultMode: "multiple_choice" },
          seed * 131 + nodeCount,
          viewW,
          viewH,
        );
        if (layout.formation !== "dual_hub") continue;
        if (portraitFlag) checkedPortrait += 1;
        else checkedLandscape += 1;

        const hubA = layout.nodes.find((n) => n.ringIndex === 0 && n.hubIndex === 0);
        const hubB = layout.nodes.find((n) => n.ringIndex === 0 && n.hubIndex === 1);
        assert.ok(hubA && hubB, "dual_hub must have Hub A and Hub B");

        const orbA = layout.nodes.filter((n) => n.ringIndex > 0 && n.hubIndex === 0);
        const orbB = layout.nodes.filter((n) => n.ringIndex > 0 && n.hubIndex === 1);

        // Every orbiter must lie strictly outside +-25 deg facing-partner corridor
        for (const n of orbA) {
          const angle = Math.atan2(n.y - hubA.y, n.x - hubA.x);
          assert.equal(
            practiceMod.isInsideDualHubForbiddenCone(angle, 0, portraitFlag, 25),
            false,
            `Hub A orbiter invaded bridge corridor (portrait=${portraitFlag}, seed=${seed}, angle=${((angle * 180) / Math.PI).toFixed(1)}deg)`,
          );
        }
        for (const n of orbB) {
          const angle = Math.atan2(n.y - hubB.y, n.x - hubB.x);
          assert.equal(
            practiceMod.isInsideDualHubForbiddenCone(angle, 1, portraitFlag, 25),
            false,
            `Hub B orbiter invaded bridge corridor (portrait=${portraitFlag}, seed=${seed}, angle=${((angle * 180) / Math.PI).toFixed(1)}deg)`,
          );
        }

        // Cross-hub inter-node minimum pixel distance must keep bridge corridor wide open
        for (const a of orbA) {
          for (const b of orbB) {
            const distPx = Math.hypot(a.wx - b.wx, a.wy - b.wy);
            assert.ok(
              distPx >= 120,
              `Dual-Hub cross-corridor nodes too close (${distPx.toFixed(1)}px) on portrait=${portraitFlag}, count=${nodeCount}, seed=${seed}`,
            );
          }
        }
      }
    }
  }
  assert.ok(checkedLandscape >= 10 && checkedPortrait >= 10, "expected >=10 Dual-Hub layouts verified in both orientations");

  // 5. KaTeX Font-Scale Zoom bounds, cycle, storage persistence & Quick Inspect Esc priority
  assert.deepEqual([...practiceMod.PRACTICE_MATH_SCALE_STEPS], [1, 1.25, 1.45]);
  assert.equal(practiceMod.sanitizePracticeMathScale(undefined), 1);
  assert.equal(practiceMod.sanitizePracticeMathScale("invalid"), 1);
  assert.equal(practiceMod.sanitizePracticeMathScale(-2), 1);
  assert.equal(practiceMod.sanitizePracticeMathScale("1.25"), 1.25);
  assert.equal(practiceMod.sanitizePracticeMathScale(9), 1.45);
  assert.equal(practiceMod.sanitizePracticeMathScale(1.05), 1);

  // Step bounds clamping [1, 1.45]
  assert.equal(practiceMod.stepPracticeMathScale(1, -1), 1);
  assert.equal(practiceMod.stepPracticeMathScale(1, 1), 1.25);
  assert.equal(practiceMod.stepPracticeMathScale(1.25, 1), 1.45);
  assert.equal(practiceMod.stepPracticeMathScale(1.45, 1), 1.45);
  assert.equal(practiceMod.stepPracticeMathScale(1.45, -1), 1.25);

  // Cycle 1 -> 1.25 -> 1.45 -> 1
  assert.equal(practiceMod.cyclePracticeMathScale(1), 1.25);
  assert.equal(practiceMod.cyclePracticeMathScale(1.25), 1.45);
  assert.equal(practiceMod.cyclePracticeMathScale(1.45), 1);

  // localStorage persistence roundtrip & corrupt recovery
  assert.equal(practiceMod.loadPracticeMathScale(mockStorage), 1);
  assert.equal(practiceMod.savePracticeMathScale(1.45, mockStorage), true);
  assert.equal(practiceMod.loadPracticeMathScale(mockStorage), 1.45);
  mockStorage.setItem(practiceMod.PRACTICE_MATH_SCALE_KEY, "NaN");
  assert.equal(practiceMod.loadPracticeMathScale(mockStorage), 1);

  // Esc priority: 1st Esc closes Quick Inspect only, 2nd Esc exits Focus Zoom
  assert.equal(
    practiceMod.resolvePracticeEscapeAction({
      isInspectOpen: true,
      isConfigOpen: true,
      isKeypadOpen: true,
      hasActiveNode: true,
    }),
    "close_inspect",
    "1st Esc must close Quick Inspect without leaving Focus Zoom",
  );
  assert.equal(
    practiceMod.resolvePracticeEscapeAction({
      isInspectOpen: false,
      isConfigOpen: false,
      isKeypadOpen: false,
      hasActiveNode: true,
    }),
    "exit_focus",
    "2nd Esc after Quick Inspect closes must exit Focus Zoom to Overview",
  );
  assert.equal(
    practiceMod.resolvePracticeEscapeAction({
      isInspectOpen: false,
      isConfigOpen: false,
      isKeypadOpen: true,
      hasActiveNode: true,
    }),
    "close_keypad",
  );
  assert.equal(
    practiceMod.resolvePracticeEscapeAction({
      isInspectOpen: false,
      isConfigOpen: false,
      isKeypadOpen: false,
      hasActiveNode: false,
    }),
    "none",
  );
});

// ============================================================================
// Patch v0.2.6: Probe Label-Zone Clearance, Overview Top Safe Pad & Portrait <-> Landscape Reflow
// ============================================================================

test("practiceSector v0.2.6: probe spawn/docking avoids bottom label zone & portrait-landscape reflow preserves progress/remnants", () => {
  // (a) Probe initial spawn and docking for every node (including center Black Hole & edge nodes) stay outside bottom label zone
  const testConfigs = [
    { topicIds: [], difficulty: "mixed", nodeCount: 6, defaultMode: "multiple_choice" },
    { topicIds: [], difficulty: "mixed", nodeCount: 12, defaultMode: "multiple_choice" },
    { topicIds: [], difficulty: "mixed", nodeCount: 16, defaultMode: "multiple_choice" },
  ];
  for (const cfg of testConfigs) {
    for (const [vw, vh] of [
      [1280, 760],
      [390, 844],
      [844, 390],
    ]) {
      const layout = practiceMod.generateSectorLayout(cfg, 606 + cfg.nodeCount, vw, vh);
      const spawn = practiceMod.computeProbeInitialSpawn(layout.nodes, layout.worldW, layout.worldH);
      for (const n of layout.nodes) {
        assert.equal(
          practiceMod.isProbeInBottomLabelZone(spawn.x, spawn.y, n.wx, n.wy),
          false,
          `initial probe spawn overlapped bottom label of ${n.id} at ${vw}x${vh}`,
        );
        const dock = practiceMod.computeProbeDockPosition(n.wx, n.wy, 46, layout.worldW, layout.worldH);
        assert.equal(
          practiceMod.isProbeInBottomLabelZone(dock.x, dock.y, n.wx, n.wy),
          false,
          `probe dock overlapped bottom label of ${n.id} at ${vw}x${vh}`,
        );
        assert.ok(dock.y < n.wy, `probe dock must park above node vertical center (${dock.y} < ${n.wy})`);
        const expectedFace = (Math.atan2(n.wy - dock.y, n.wx - dock.x) * 180) / Math.PI;
        assert.ok(Math.abs(dock.faceAngleDeg - expectedFace) < 1e-6, "probe nose must aim at node center");
      }
    }
  }

  // Edge clamping: node near left edge flips cleanly to upper-right without entering bottom label zone
  const leftEdgeDock = practiceMod.computeProbeDockPosition(55, 220, 46, 800, 600);
  assert.ok(leftEdgeDock.x > 55, "left-edge node must dock probe on upper-right");
  assert.equal(practiceMod.isProbeInBottomLabelZone(leftEdgeDock.x, leftEdgeDock.y, 55, 220), false);

  // (b) Orientation reflow Portrait (390x844) -> Landscape (844x390) -> Portrait (390x844) preserves progress, shields & remnants
  const cfg12 = { topicIds: [], difficulty: "mixed", nodeCount: 12, defaultMode: "multiple_choice" };
  const portraitInit = practiceMod.generateSectorLayout(cfg12, 919, 390, 844);
  assert.equal(portraitInit.isPortrait, true);

  // Mutate node states to simulate in-progress sector (cleared, collapsed remnant, damaged active, idle)
  const mutatedNodes = portraitInit.nodes.map((n, idx) => {
    if (idx === 0) return { ...n, status: "collapsed", shields: 0 };
    if (idx === 1) return { ...n, status: "cleared", shields: 2 };
    if (idx === 2) return { ...n, status: "active", shields: 1 };
    return n;
  });

  const landscapeReflow = practiceMod.reflowSectorLayoutPreservingState(
    mutatedNodes,
    cfg12,
    919,
    844,
    390,
  );
  assert.equal(landscapeReflow.isPortrait, false, "844x390 Android landscape must switch isPortrait to false");
  assert.ok(landscapeReflow.worldW > landscapeReflow.worldH, "landscape world must be wider than tall");
  assert.equal(landscapeReflow.nodes.length, mutatedNodes.length);

  // Verify every node kept its exact status, shields, topicId & questionSeed across orientation flip
  for (let i = 0; i < mutatedNodes.length; i++) {
    assert.equal(landscapeReflow.nodes[i].id, mutatedNodes[i].id);
    assert.equal(landscapeReflow.nodes[i].topicId, mutatedNodes[i].topicId);
    assert.equal(landscapeReflow.nodes[i].questionSeed, mutatedNodes[i].questionSeed);
    assert.equal(landscapeReflow.nodes[i].status, mutatedNodes[i].status);
    assert.equal(landscapeReflow.nodes[i].shields, mutatedNodes[i].shields);
  }

  // Overview camera framing keeps entire sector inside viewport with top safe padding in both orientations
  const portCam = practiceMod.computeOverviewCameraTransform(
    portraitInit.worldW,
    portraitInit.worldH,
    390,
    844,
    108,
  );
  assert.ok(portCam.ty >= 108, `portrait overview ty (${portCam.ty}) must clear topSafePx (108)`);
  assert.ok(portCam.ty + portraitInit.worldH * portCam.scale <= 844, "portrait overview must fit bottom edge");

  const landCam = practiceMod.computeOverviewCameraTransform(
    landscapeReflow.worldW,
    landscapeReflow.worldH,
    844,
    390,
    64,
  );
  assert.ok(landCam.ty >= 64, `landscape overview ty (${landCam.ty}) must clear topSafePx (64)`);
  assert.ok(landCam.ty + landscapeReflow.worldH * landCam.scale <= 390, "landscape overview must fit short Android landscape height");

  // Android landscape 700x360 (narrow width <= 720 but landscape!) must still detect isPortrait=false
  const shortLandFocus = practiceMod.computeFocusCameraTransform(400, 200, 700, 360);
  assert.equal(shortLandFocus.isPortrait, false, "700x360 Android landscape must not be misclassified as portrait");
});

test("domUtils: renderInlineMathText renders inline KaTeX safely, blocks XSS, and preserves unmatched $", () => {
  // 1. Renders multiple inline LaTeX spans while keeping surrounding prose intact
  const rendered = domUtilsMod.renderInlineMathText(
    "Karena $3x^2 + 2 > 0$ untuk semua $x \\in \\mathbb{R}$, tanda mutlak dapat dihilangkan",
  );
  assert.ok(rendered.includes('<span class="inline-math">'), "must wrap inline math spans");
  assert.ok(rendered.includes("katex"), "must invoke real KaTeX renderer");
  assert.ok(rendered.includes("tanda mutlak dapat dihilangkan"), "must preserve trailing prose");

  // 2. XSS escaping outside and inside $...$
  const xssPlain = domUtilsMod.renderInlineMathText(
    '<script>alert(1)</script> dan $x^2 + 1$ <img src=x onerror="alert(2)">',
  );
  assert.ok(!xssPlain.includes("<script>"), "raw <script> must be escaped");
  assert.ok(!xssPlain.includes("<img "), "raw <img> must be escaped");
  assert.ok(xssPlain.includes("&lt;script&gt;alert(1)&lt;/script&gt;"), "escaped text preserved");

  const xssInsideMath = domUtilsMod.renderInlineMathText("$<script>alert(1)</script>$");
  assert.ok(!xssInsideMath.includes("<script>"), "raw <script> inside $...$ must never leak");

  // 3. Unmatched single $, empty $$, and escaped \$ stay literal
  const unmatched = domUtilsMod.renderInlineMathText("Biaya $50 untuk 1 paket");
  assert.equal(unmatched, "Biaya $50 untuk 1 paket");

  const emptyDollars = domUtilsMod.renderInlineMathText("Kosong $$ tetap aman");
  assert.equal(emptyDollars, "Kosong $$ tetap aman");

  const escapedDollar = domUtilsMod.renderInlineMathText("Harga \\$10 dan $x = 2$");
  assert.ok(escapedDollar.startsWith("Harga $10 dan <span class=\"inline-math\">"));
});

test("stepPlayer: Semua collapse policy & toggle preserve data-step-idx and Putar counters", () => {
  // 1. Self-contained algebraic stages collapse in Semua; graph stages stay visible
  assert.equal(stepPlayerMod.shouldCollapseStepsInAllMode("algebra_visual", "kabataku"), true);
  assert.equal(stepPlayerMod.shouldCollapseStepsInAllMode("algebra_visual", "spldv_elimination"), true);
  assert.equal(stepPlayerMod.shouldCollapseStepsInAllMode("matrix_visual", "det2x2"), true);
  assert.equal(stepPlayerMod.shouldCollapseStepsInAllMode("matrix_visual", "det3x3_sarrus"), true);
  assert.equal(stepPlayerMod.shouldCollapseStepsInAllMode("integral_visual", "substitution"), true);

  assert.equal(stepPlayerMod.shouldCollapseStepsInAllMode("integral_visual", "derivative_tangent"), false);
  assert.equal(stepPlayerMod.shouldCollapseStepsInAllMode("integral_visual", "definite_riemann"), false);
  assert.equal(stepPlayerMod.shouldCollapseStepsInAllMode("integral_visual", "limit_approach"), false);
  assert.equal(stepPlayerMod.shouldCollapseStepsInAllMode("steps_list"), false);

  // 2. renderStepsListSectionHtml emits toggle, inline math descriptions, and intact data-step-idx
  const sampleSteps = [
    { kind: "Initial", description: "Integralkan terhadap $x$", left_latex: "x", right_latex: "x" },
    { kind: "CombineLikeTerms", description: "Misalkan $u = 3x^2 + 2$", left_latex: "u", right_latex: "3x^{2} + 2" },
    { kind: "Conclude", description: "Karena $3x^2 + 2 > 0$ tanda mutlak hilang", left_latex: "I", right_latex: "\\ln(3x^2+2)+C" },
  ];
  const html = stepPlayerMod.renderStepsListSectionHtml(sampleSteps, { collapseInAllMode: true });
  assert.ok(html.includes('data-sp-text-toggle="1"'), "collapsible section must include toggle button");
  assert.ok(html.includes("Rincian teks (3 langkah) ▾"), "toggle label must report exact step count");
  assert.ok(html.includes('data-step-idx="0"') && html.includes('data-step-idx="2"'), "step indices must remain intact");
  assert.ok(html.includes('<span class="inline-math">'), "step descriptions must render inline math");

  // 3. Interactive mountStepPlayer state machine: Semua collapses by default, 1-click expands, step-by-step restores
  const makeMockEl = (dataset = {}, classes = []) => {
    const cls = new Set(classes);
    const listeners = new Map();
    const attrs = new Map();
    return {
      dataset,
      disabled: false,
      textContent: "",
      isConnected: true,
      classList: {
        add: (...xs) => xs.forEach((x) => cls.add(x)),
        remove: (...xs) => xs.forEach((x) => cls.delete(x)),
        toggle: (x, force) => (force === undefined ? (cls.has(x) ? cls.delete(x) : cls.add(x)) : force ? cls.add(x) : cls.delete(x)),
        contains: (x) => cls.has(x),
      },
      setAttribute: (k, v) => attrs.set(k, String(v)),
      getAttribute: (k) => attrs.get(k) ?? null,
      addEventListener: (ev, fn) => {
        if (!listeners.has(ev)) listeners.set(ev, []);
        listeners.get(ev).push(fn);
      },
      click: () => {
        for (const fn of listeners.get("click") ?? []) fn({ stopPropagation() {} });
      },
    };
  };

  const prevBtn = makeMockEl();
  const playBtn = makeMockEl();
  const nextBtn = makeMockEl();
  const allBtn = makeMockEl();
  const counterEl = makeMockEl();
  const textToggleBtn = makeMockEl({ stepsCount: "3" }, ["is-hidden"]);
  const collapsibleList = makeMockEl();
  const row0 = makeMockEl({ stepIdx: "0" });
  const row1 = makeMockEl({ stepIdx: "1" });
  const row2 = makeMockEl({ stepIdx: "2" });

  const rootEl = {
    dataset: { playerTotal: "3" },
    querySelector: (sel) =>
      ({
        "[data-sp-prev]": prevBtn,
        "[data-sp-play]": playBtn,
        "[data-sp-next]": nextBtn,
        "[data-sp-all]": allBtn,
        "[data-sp-counter]": counterEl,
        "[data-sp-text-toggle]": textToggleBtn,
        "[data-collapse-steps-in-all]": collapsibleList,
      })[sel] ?? null,
    querySelectorAll: (sel) => {
      if (sel === ".step-row[data-step-idx]") return [row0, row1, row2];
      if (sel === "button") return [prevBtn, playBtn, nextBtn, allBtn, textToggleBtn];
      return [];
    },
  };
  const cardEl = {
    isConnected: true,
    querySelector: (sel) => (sel === "[data-player-root]" ? rootEl : null),
  };

  const prevWin = globalThis.window;
  globalThis.window = {
    setInterval: () => 1,
    clearInterval: () => {},
    setTimeout: () => 1,
  };
  try {
    const state = {
      id: "c1",
      title: "Uji",
      x: 0,
      y: 0,
      bodyHtml: html,
      summaryText: "",
      fullStepsText: "",
      playerInitialized: true,
      playerStepIdx: 0,
      playerShowAll: false,
    };
    stepPlayerMod.mountStepPlayer(cardEl, state);

    // Step-by-step mode: toggle hidden, list visible, counter = Langkah 1 / 3
    assert.equal(counterEl.textContent, "Langkah 1 / 3");
    assert.equal(textToggleBtn.classList.contains("is-hidden"), true);
    assert.equal(collapsibleList.classList.contains("is-collapsed-in-all"), false);

    // Click Semua -> collapses list by default, shows toggle, counter = Semua (3)
    allBtn.click();
    assert.equal(counterEl.textContent, "Semua (3)");
    assert.equal(textToggleBtn.classList.contains("is-hidden"), false);
    assert.equal(collapsibleList.classList.contains("is-collapsed-in-all"), true);
    assert.equal(textToggleBtn.getAttribute("aria-expanded"), "false");

    // 1-click toggle expands text inside Semua
    textToggleBtn.click();
    assert.equal(collapsibleList.classList.contains("is-collapsed-in-all"), false);
    assert.equal(textToggleBtn.getAttribute("aria-expanded"), "true");
    assert.ok(textToggleBtn.textContent.includes("Sembunyikan rincian teks (3 langkah)"));

    // Click Next (▶) exits Semua cleanly, hides toggle, keeps list visible & advances counter
    nextBtn.click();
    assert.equal(counterEl.textContent, "Langkah 2 / 3");
    assert.equal(textToggleBtn.classList.contains("is-hidden"), true);
    assert.equal(collapsibleList.classList.contains("is-collapsed-in-all"), false);
  } finally {
    globalThis.window = prevWin;
  }
});

test("clipboardAndExport: normalizePastedMathLatex strips delimiters & TeX spacing safely without corrupting plain text", () => {
  // 1. Inline $...$, display $$...$$, \(...\), \[...\], and outer backticks
  assert.equal(
    clipboardMod.normalizePastedMathLatex("$\\int \\ln(2x + 3) \\, dx$"),
    "\\int \\ln(2x + 3) dx",
  );
  assert.equal(
    clipboardMod.normalizePastedMathLatex("$$\\displaystyle \\int \\ln(2x + 3) \\, \\mathrm{d}x$$"),
    "\\int \\ln(2x + 3) dx",
  );
  assert.equal(
    clipboardMod.normalizePastedMathLatex("\\( \\textstyle \\frac{6x}{3x^2 + 2} \\)"),
    "\\frac{6x}{3x^2 + 2}",
  );
  assert.equal(
    clipboardMod.normalizePastedMathLatex("\\[ \\mathbf{2x − 3} \\]"),
    "2x - 3",
  );
  assert.equal(
    clipboardMod.normalizePastedMathLatex("`$\\int x \\; \\text{d}x$`"),
    "\\int x dx",
  );

  // 2. Unicode minus & spacing macros (\quad, \:, \!)
  assert.equal(
    clipboardMod.normalizePastedMathLatex("5 \\quad − \\: 3 \\! × 2"),
    "5 - 3 * 2",
  );

  // 3. Plain text / unmatched $ stays safe and isProseOrStepsText still catches prose but NOT display math
  assert.equal(
    clipboardMod.normalizePastedMathLatex("Harga $50 saja"),
    "Harga $50 saja",
  );
  assert.equal(
    clipboardMod.normalizePastedMathLatex("$50 + $10"),
    "$50 + $10",
  );
  assert.equal(
    clipboardMod.isProseOrStepsText("$$\n\\int \\ln(2x + 3) \\, dx\n$$"),
    false,
    "multi-line display math must NOT be misclassified as prose",
  );
  assert.equal(
    clipboardMod.isProseOrStepsText("Ini adalah catatan panjang biasa untuk ditempel ke sticky note papan"),
    true,
    "regular multi-word prose must still be classified as prose",
  );
});

test("domUtils: renderNoteMathHtml renders inline & display LaTeX, preserves newlines, handles $10 & XSS safely", () => {
  // 1. Mixed prose + inline $...$ + \(...\) + display $$...$$ + \[...\] + multi-line \n
  const mixed = [
    "Turunan fungsi $f(x) = x^2$ adalah \\(2x\\).",
    "Integral utamanya:",
    "$$\\int \\ln(2x + 3)\\,dx$$",
    "Bentuk lain:",
    "\\[\\frac{6x}{3x^2 + 2}\\]",
    "Baris akhir 1",
    "Baris akhir 2",
  ].join("\n");
  const html = domUtilsMod.renderNoteMathHtml(mixed);
  assert.ok(html.includes('<span class="inline-math">'), "must render inline $...$ and \\(...\\)");
  assert.ok(html.includes('<div class="note-math-display">'), "must render display $$...$$ and \\[...\\]");
  assert.ok(html.includes("katex-display"), "display delimiters must invoke KaTeX displayMode: true");
  assert.ok(html.includes("Baris akhir 1\nBaris akhir 2"), "must preserve plain prose newlines");

  // 2. Unmatched single $ across lines ($10 on line 1, $20 on line 2) and escaped \$ stay literal
  const currency = "Harga paket A $10\nHarga paket B $20\nDiskon \\$5 untuk $n = 2$";
  const curHtml = domUtilsMod.renderNoteMathHtml(currency);
  assert.ok(curHtml.includes("Harga paket A $10\nHarga paket B $20"), "unmatched $ must not span lines");
  assert.ok(curHtml.includes("Diskon $5 untuk <span class=\"inline-math\">"), "escaped \\$ stays literal before inline math");

  // 3. XSS safety outside & inside delimiters + fallback if renderer throws on one fragment
  const xss = '<script>alert(1)</script> dan $<img src=x onerror=1>$ serta $$\\frac{1}{2}$$';
  const xssHtml = domUtilsMod.renderNoteMathHtml(xss);
  assert.ok(!xssHtml.includes("<script>"), "raw <script> must be escaped");
  assert.ok(!xssHtml.includes("<img "), "raw <img> must be escaped");
  assert.ok(xssHtml.includes("&lt;script&gt;alert(1)&lt;/script&gt;"), "escaped prose preserved");

  const fallbackHtml = domUtilsMod.renderNoteMathHtml(
    "Awal $bad<tag>$ lalu $$ok$$",
    (latex, displayMode) => {
      if (latex.includes("bad")) throw new Error("boom");
      return displayMode ? `<disp>${latex}</disp>` : `<inl>${latex}</inl>`;
    },
  );
  assert.ok(fallbackHtml.includes("&lt;tag&gt;"), "throwing fragment must fall back to escaped text");
  assert.ok(fallbackHtml.includes("<disp>ok</disp>"), "subsequent valid fragments must still render");
});

test("stepPlayer v0.2.7: Dari mana? sub_steps stay 1-level flat without data-step-idx & zoom scale persists safely", () => {
  // 1. renderStepMathHtml uses \displaystyle for full-size fractions/integrals
  const dispHtml = domUtilsMod.renderStepMathHtml("\\int_0^2 \\frac{1}{8}u^4\\,du");
  assert.ok(dispHtml.includes("katex"), "must render via KaTeX");
  assert.ok(dispHtml.includes("displaystyle"), "must emit displaystyle sizing for step formulas");

  // 2. renderStepRowsHtml emits Dari mana? toggle, caps at 8 flat items, and NEVER puts data-step-idx inside .step-sublist
  const manySubs = Array.from({ length: 10 }, (_, k) => ({
    kind: "Initial",
    description: `Rincian ke-${k + 1} untuk $u = ${k}$`,
    left_latex: `u_${k}`,
    right_latex: `${k}`,
    // Nested sub_steps must be ignored to enforce strict 1-level flat rendering
    sub_steps: [{ kind: "Initial", description: "nested", left_latex: "z", right_latex: "0" }],
  }));
  const steps = [
    { kind: "Initial", description: "Soal awal", left_latex: "f(x)", right_latex: "\\frac{x^2-4}{x-2}" },
    {
      kind: "CombineLikeTerms",
      description: "Aturan pembagian",
      left_latex: "f'(x)",
      right_latex: "1",
      sub_steps: manySubs,
    },
  ];
  const html = stepPlayerMod.renderStepRowsHtml(steps);
  assert.ok(html.includes('data-sp-sub-toggle="1"'), "must render Dari mana? toggle button");
  assert.ok(html.includes("Dari mana? ▾"), "toggle must use natural Indonesian label");

  const idxMatches = html.match(/data-step-idx="/g) ?? [];
  assert.equal(idxMatches.length, 2, "only the 2 top-level steps may have data-step-idx");

  const subItemMatches = html.match(/class="step-sub-item"/g) ?? [];
  assert.equal(subItemMatches.length, 8, "sub_steps must cap at 8 items (1-level flat)");
  assert.equal((html.match(/data-step-sublist="1"/g) ?? []).length, 1, "must never nest sublists");

  // 3. Interactive mountStepPlayer toggles Dari mana? without affecting Langkah 1 / N counter
  const makeMockEl = (dataset = {}, classes = []) => {
    const cls = new Set(classes);
    const listeners = new Map();
    const attrs = new Map();
    return {
      dataset,
      disabled: false,
      textContent: "",
      isConnected: true,
      classList: {
        add: (...xs) => xs.forEach((x) => cls.add(x)),
        remove: (...xs) => xs.forEach((x) => cls.delete(x)),
        toggle: (x, force) =>
          force === undefined
            ? cls.has(x)
              ? cls.delete(x)
              : cls.add(x)
            : force
              ? cls.add(x)
              : cls.delete(x),
        contains: (x) => cls.has(x),
      },
      setAttribute: (k, v) => attrs.set(k, String(v)),
      getAttribute: (k) => attrs.get(k) ?? null,
      addEventListener: (ev, fn) => {
        if (!listeners.has(ev)) listeners.set(ev, []);
        listeners.get(ev).push(fn);
      },
      click: () => {
        for (const fn of listeners.get("click") ?? []) fn({ stopPropagation() {} });
      },
    };
  };

  const counterEl = makeMockEl();
  const subList = makeMockEl({}, ["is-collapsed"]);
  const subWrap = {
    querySelector: (sel) => (sel === "[data-step-sublist]" ? subList : null),
  };
  const subToggleBtn = makeMockEl();
  subToggleBtn.closest = (sel) => (sel === "[data-step-sub-wrap]" ? subWrap : null);
  const row0 = makeMockEl({ stepIdx: "0" });
  const row1 = makeMockEl({ stepIdx: "1" });
  const rootEl = {
    dataset: { playerTotal: "2" },
    querySelector: (sel) => (sel === "[data-sp-counter]" ? counterEl : null),
    querySelectorAll: (sel) => {
      if (sel === ".step-row[data-step-idx]") return [row0, row1];
      if (sel === "[data-sp-sub-toggle]") return [subToggleBtn];
      return [];
    },
  };
  const cardEl = {
    isConnected: true,
    querySelector: (sel) => (sel === "[data-player-root]" ? rootEl : null),
  };

  stepPlayerMod.mountStepPlayer(cardEl, {
    id: "sub1",
    title: "Uji Substeps",
    x: 0,
    y: 0,
    bodyHtml: html,
    summaryText: "",
    fullStepsText: "",
    playerInitialized: true,
    playerStepIdx: 0,
    playerShowAll: false,
  });
  assert.equal(counterEl.textContent, "Langkah 1 / 2");
  subToggleBtn.click();
  assert.equal(subList.classList.contains("is-collapsed"), false, "clicking Dari mana? opens sublist");
  assert.equal(subToggleBtn.getAttribute("aria-expanded"), "true");
  assert.equal(subToggleBtn.textContent, "Tutup rincian ▴");
  assert.equal(counterEl.textContent, "Langkah 1 / 2", "opening sublist must not alter step counter");
  subToggleBtn.click();
  assert.equal(subList.classList.contains("is-collapsed"), true, "second click closes sublist");
  assert.equal(subToggleBtn.textContent, "Dari mana? ▾");

  // 4. Fullscreen font zoom helpers & localStorage persistence
  const storeMap = new Map();
  const mockStore = {
    getItem: (k) => (storeMap.has(k) ? storeMap.get(k) : null),
    setItem: (k, v) => storeMap.set(k, String(v)),
  };
  assert.equal(stepPlayerMod.loadStepFontScale(mockStore), 1.0);
  assert.equal(stepPlayerMod.stepFontScaleBy(1.0, 1), 1.15);
  assert.equal(stepPlayerMod.stepFontScaleBy(1.5, 1), 1.5, "clamped at max preset 1.5");
  assert.equal(stepPlayerMod.stepFontScaleBy(0.9, -1), 0.9, "clamped at min preset 0.9");
  stepPlayerMod.saveStepFontScale(1.3, mockStore);
  assert.equal(stepPlayerMod.loadStepFontScale(mockStore), 1.3);
  assert.equal(stepPlayerMod.formatStepFontScalePct(1.3), "130%");
  storeMap.set(stepPlayerMod.STEP_ZOOM_STORAGE_KEY, "corrupt_value");
  assert.equal(stepPlayerMod.loadStepFontScale(mockStore), 1.0, "corrupt storage falls back to 1.0");
});

test("v0.2.7 polish: matrix array conversion, KaTeX Fraction Spotlight, Derivative banner, and Porogapit 0,75", () => {
  // 1. Matrix array conversion [[...], [...]] -> \begin{bmatrix}...\end{bmatrix} with strict guards
  assert.equal(
    clipboardMod.convertArrayMatricesToLatex("[[2, 1, 3], [4, 2, 1], [1, 3, 2]]"),
    "\\begin{bmatrix} 2 & 1 & 3 \\\\ 4 & 2 & 1 \\\\ 1 & 3 & 2 \\end{bmatrix}",
  );
  assert.equal(
    clipboardMod.normalizePastedMathLatex("det([[1, 2], [3, 4]])"),
    "det(\\begin{bmatrix} 1 & 2 \\\\ 3 & 4 \\end{bmatrix})",
  );
  assert.equal(
    clipboardMod.convertArrayMatricesToLatex("[[1, 2], [3, 4]] + [[5, 6], [7, 8]]"),
    "\\begin{bmatrix} 1 & 2 \\\\ 3 & 4 \\end{bmatrix} + \\begin{bmatrix} 5 & 6 \\\\ 7 & 8 \\end{bmatrix}",
  );
  // Negative guards: jagged arrays, JSON objects, and plain text must stay untouched
  assert.equal(
    clipboardMod.convertArrayMatricesToLatex("[[1, 2], [3]]"),
    "[[1, 2], [3]]",
  );
  assert.equal(
    clipboardMod.convertArrayMatricesToLatex('[{"id": "blk_1", "x": 10}]'),
    '[{"id": "blk_1", "x": 10}]',
  );
  assert.equal(
    clipboardMod.convertArrayMatricesToLatex("[[catatan penting], [baris kedua]]"),
    "[[catatan penting], [baris kedua]]",
  );

  // 2. Fraction Spotlight 5/6 + 3/4 renders KaTeX fractions & clean mixed result 1\frac{7}{12}
  const frac56 = explainer.renderFractionSpotlightHtml(5, 6, "add", 3, 4, 2, true);
  assertCleanSvg(frac56, "frac 5/6 + 3/4");
  assert.ok(frac56.includes("frac-katex-result") && frac56.includes("katex"), "result box must render KaTeX");
  assert.ok(!frac56.includes("(= 1 7/12)"), "must not emit confusing plain-text `1 7/12`");
  assert.ok(frac56.includes("frac-rem-katex"), "improper remainder bar 7/12 must render via KaTeX");

  // 3. Derivative tangent yellow rule banner renders inline math via KaTeX (zero leaked raw $...$)
  const derivBannerHtml = svgRenderers.renderIntegralVisualStage(
    {
      technique: "derivative_tangent",
      var: "x",
      order: 1,
      f_latex: "\\frac{x^2-4}{x-2}",
      d1_latex: "1",
      d2_latex: null,
      result_latex: "1",
      rule_label: "Aturan pembagian: $\\left(\\frac{u}{v}\\right)' = \\frac{u' \\cdot v - u \\cdot v'}{v^{2}}$",
      x_min: -3,
      x_max: 5,
      y_min: -2,
      y_max: 6,
      x_ticks: [-2, 0, 2, 4],
      y_ticks: [0, 2, 4],
      curve_points: [[-2, 0], [0, 2], [4, 6]],
      deriv_curve_points: [[-2, 1], [0, 1], [4, 1]],
      samples: [{ x: 0, y: 2, slope: 1, second: 0 }],
      default_sample_idx: 0,
      conclude_step: 2,
    },
    domUtilsMod.renderStepMathHtml,
  );
  assert.ok(derivBannerHtml.includes('class="dt-rule-pill"'), "must render derivative rule pill");
  assert.ok(derivBannerHtml.includes('<span class="inline-math">'), "rule banner must render inline KaTeX");
  assert.ok(!derivBannerHtml.includes("$\\left("), "rule banner must NEVER leak raw $ delimiters");

  // 4. Porogapit decimal 18 ÷ 24 displays 0,75 with leading 0, borrowed 0 (18 -> 180), and consistent decimal comma
  const trace1824 = {
    dividend: "18",
    divisor: "24",
    is_negative: false,
    integer_quotient: "0",
    decimal_digits: "75",
    remainder: "0",
    repeating_start: null,
    steps: [
      { index: 0, digit_column: 2, brought_down_digit: 0, is_decimal_step: true, working_value: "180", quotient_digit: 7, product: "168", remainder: "12" },
      { index: 1, digit_column: 3, brought_down_digit: 0, is_decimal_step: true, working_value: "120", quotient_digit: 5, product: "120", remainder: "0" },
    ],
  };
  assert.equal(svgRenderers.formatPorogapitDisplay("0.75"), "0,75");
  const poroCaptions = svgRenderers.porogapitStepCaptions(trace1824);
  assert.equal(poroCaptions.length, 3, "18 ÷ 24 must include intro step 0 for 0, and borrowed 0 -> 180");
  assert.ok(poroCaptions[0].includes("0,") && poroCaptions[0].includes("180"));
  const poroSvg = svgRenderers.renderPorogapitSvg(trace1824, "0.75");
  assertCleanSvg(poroSvg, "porogapit 18/24");
  assert.ok(poroSvg.includes(">0,<"), "porogapit quotient must include leading 0 before comma (`0,`)");
  assert.ok(poroSvg.includes("svg-borrowed-zero"), "porogapit must highlight borrowed 0 next to 18");
  assert.ok(poroSvg.includes("porogapit-svg"), "porogapit SVG must carry porogapit-svg contrast class");
});

test("v0.2.7 hotfix: JSON paste guard, Dari mana toggle isolation, & FPB KaTeX labels", () => {
  // 1. JSON object/quoted array paste guard -> routed to DATA SLATE note with `{...}` intact
  const jsonDecision = clipboardMod.classifyBoardPasteText('{"a": [[1, 2], [3, 4]]}');
  assert.equal(jsonDecision.kind, "note", "JSON object must route to note (DATA SLATE), not formula");
  assert.equal(
    jsonDecision.text,
    '{"a": [[1, 2], [3, 4]]}',
    "JSON curly braces must stay intact in note text",
  );
  const quotedArrDecision = clipboardMod.classifyBoardPasteText('["alpha", "beta"]');
  assert.equal(quotedArrDecision.kind, "note", "quoted string array must route to note");

  // Numeric 2D matrix & det([[...]]) must still route to formula cleanly
  const matDecision = clipboardMod.classifyBoardPasteText("[[2, 1, 3], [4, 2, 1], [1, 3, 2]]");
  assert.equal(matDecision.kind, "formula");
  assert.equal(
    matDecision.text,
    "\\begin{bmatrix} 2 & 1 & 3 \\\\ 4 & 2 & 1 \\\\ 1 & 3 & 2 \\end{bmatrix}",
  );
  const detMatDecision = clipboardMod.classifyBoardPasteText("det([[2, 1, 3], [4, 2, 1], [1, 3, 2]])");
  assert.equal(detMatDecision.kind, "formula");
  assert.equal(
    detMatDecision.text,
    "det(\\begin{bmatrix} 2 & 1 & 3 \\\\ 4 & 2 & 1 \\\\ 1 & 3 & 2 \\end{bmatrix})",
  );

  // 2. Toggle `.step-sublist-toggle` (`Dari mana?` / `Tutup rincian`) toggles in-place without
  // re-rendering `.steps-list`, without changing activeIdx, and preserving scrollTop.
  const subListClasses = new Set(["step-sublist", "is-collapsed"]);
  const mockSubList = {
    hidden: true,
    classList: {
      contains: (c) => subListClasses.has(c),
      toggle: (c, force) => {
        if (force === undefined) {
          if (subListClasses.has(c)) subListClasses.delete(c);
          else subListClasses.add(c);
        } else if (force) subListClasses.add(c);
        else subListClasses.delete(c);
      },
    },
  };
  const mockBtnAttrs = { "aria-expanded": "false" };
  const mockBtn = {
    dataset: { spSubToggle: "1", closedLabel: "Dari mana? ▾", openLabel: "Tutup rincian ▴" },
    textContent: "Dari mana? ▾",
    setAttribute: (k, v) => {
      mockBtnAttrs[k] = v;
    },
    closest: (sel) => {
      if (sel === "[data-sp-sub-toggle]") return mockBtn;
      if (sel === "[data-step-sub-wrap]") {
        return {
          querySelector: (s) => (s === "[data-step-sublist]" ? mockSubList : null),
        };
      }
      return null;
    },
  };
  const cardListeners = {};
  let parentBubbleCount = 0;
  const mockCard = {
    dataset: {},
    scrollTop: 180,
    scrollHeight: 900,
    clientHeight: 400,
    classList: { contains: (c) => c === "is-fullscreen" },
    querySelector: () => null,
    addEventListener: (ev, fn) => {
      cardListeners[ev] = cardListeners[ev] || [];
      cardListeners[ev].push(fn);
    },
  };
  stepPlayerMod.mountSubStepToggles(mockCard);

  let stopped = false;
  let prevented = false;
  const clickEv = {
    target: mockBtn,
    stopPropagation: () => {
      stopped = true;
    },
    preventDefault: () => {
      prevented = true;
    },
  };
  for (const fn of cardListeners.click) fn(clickEv);
  assert.equal(stopped, true, "toggle click must call stopPropagation()");
  assert.equal(prevented, true, "toggle click must call preventDefault()");
  assert.equal(parentBubbleCount, 0);
  assert.equal(mockSubList.hidden, false, "first click must open sublist");
  assert.equal(mockSubList.classList.contains("is-collapsed"), false);
  assert.equal(mockBtnAttrs["aria-expanded"], "true");
  assert.equal(mockBtn.textContent, "Tutup rincian ▴");
  assert.equal(mockCard.scrollTop, 180, "opening sublist must preserve scrollTop");

  // Second click collapses cleanly without jumping scrollTop to 0
  for (const fn of cardListeners.click) fn(clickEv);
  assert.equal(mockSubList.hidden, true, "second click must close sublist");
  assert.equal(mockSubList.classList.contains("is-collapsed"), true);
  assert.equal(mockBtnAttrs["aria-expanded"], "false");
  assert.equal(mockBtn.textContent, "Dari mana? ▾");
  assert.equal(mockCard.scrollTop, 180, "closing sublist must preserve scrollTop without jumping to top");

  // 3. `Sederhanakan Pecahan (FPB)` `Pecahan senilai` bars render KaTeX (not plain `18/24` / `3/4`)
  const fgcdHtml = svgRenderers.renderAlgebraVisualStage(
    {
      mode: "fraction_gcd",
      orig_num: "18",
      orig_den: "24",
      gcd_str: "6",
      red_num: "3",
      red_den: "4",
      result_latex: "\\frac{3}{4}",
      orig_bar_parts: [18, 24],
      red_bar_parts: [3, 4],
      conclude_step: 2,
    },
    domUtilsMod.renderKatexHtml,
  );
  assert.ok(fgcdHtml.includes("Pecahan senilai"), "must render Pecahan senilai card");
  assert.ok(!fgcdHtml.includes(">18/24<"), "FPB bar label must not be plain `18/24`");
  assert.ok(!fgcdHtml.includes(">3/4<"), "FPB bar label must not be plain `3/4`");
  assert.ok(
    fgcdHtml.includes('class="fgcd-bar-lbl"><span class="katex">'),
    "FPB bar labels must render via KaTeX",
  );
});

test("wave3: normalizePlainLimitSyntax converts lim_{x -> a} safely without breaking guards", () => {
  assert.equal(
    clipboardMod.normalizePlainLimitSyntax("lim_{x -> 2} (x^2 - 4)/(x - 2)"),
    "\\lim_{x \\to 2} (x^2 - 4)/(x - 2)",
  );
  assert.equal(
    clipboardMod.normalizePlainLimitSyntax("lim_{x->0} sin(x)/x"),
    "\\lim_{x \\to 0} sin(x)/x",
  );
  assert.equal(
    clipboardMod.normalizePlainLimitSyntax("\\lim_{x -> 3} (x - 3)/(x^2 - 9)"),
    "\\lim_{x \\to 3} (x - 3)/(x^2 - 9)",
  );
  assert.equal(
    clipboardMod.normalizePastedMathLatex("$lim_{x -> 2} (x^2 - 4) / (x - 2)$"),
    "\\lim_{x \\to 2} (x^2 - 4) / (x - 2)",
  );
  // Negative guards: unrelated `->` syntax (senilai) and JSON objects remain untouched
  assert.equal(
    clipboardMod.normalizePlainLimitSyntax("senilai(3 -> 12000, 5 -> ?)"),
    "senilai(3 -> 12000, 5 -> ?)",
  );
  const jsonLim = clipboardMod.classifyBoardPasteText('{"expr": "lim_{x -> 2} x"}');
  assert.equal(jsonLim.kind, "note");
  assert.equal(jsonLim.text, '{"expr": "lim_{x -> 2} x"}');
});

test("v0.2.9 tahap2: convertCasesEnvToSystem & infinity limit syntax normalization with strict negative guards", () => {
  // 2-equation SPLDV cases
  assert.equal(
    clipboardMod.convertCasesEnvToSystem("\\begin{cases} 2x + y = 10 \\\\ x - y = 2 \\end{cases}"),
    "2x + y = 10 ; x - y = 2",
  );
  // 2-equation cases with `&` alignment markers
  assert.equal(
    clipboardMod.convertCasesEnvToSystem("\\begin{cases} 2x &+ y &= 10 \\\\ x &- y &= 2 \\end{cases}"),
    "2x + y = 10 ; x - y = 2",
  );
  // 3-equation SPLTV cases with mixed `\\` and `\cr`, pasted across multiple lines without `$`
  const multilineCases = "\\begin{cases}\nx + y + z = 6 \\\\\n2x - y + z = 3 \\cr\nx + 2y - z = 2\n\\end{cases}";
  const classifiedCases = clipboardMod.classifyBoardPasteText(multilineCases);
  assert.equal(classifiedCases.kind, "formula");
  assert.equal(classifiedCases.text, "x + y + z = 6 ; 2x - y + z = 3 ; x + 2y - z = 2");

  // Negative guards for cases: JSON payload and single-line cases must stay untouched
  const jsonCases = '{"raw": "\\\\begin{cases} x = 1 \\\\\\\\ y = 2 \\\\end{cases}"}';
  const classifiedJson = clipboardMod.classifyBoardPasteText(jsonCases);
  assert.equal(classifiedJson.kind, "note");
  assert.equal(classifiedJson.text, jsonCases);
  assert.equal(
    clipboardMod.convertCasesEnvToSystem("\\begin{cases} x + 1 = 2 \\end{cases}"),
    "\\begin{cases} x + 1 = 2 \\end{cases}",
  );

  // Infinity limit plain-text variants
  assert.equal(
    clipboardMod.normalizePlainLimitSyntax("lim_{x -> inf} (3x^2 + 1)/x^2"),
    "\\lim_{x \\to \\infty} (3x^2 + 1)/x^2",
  );
  assert.equal(
    clipboardMod.normalizePlainLimitSyntax("lim_{x->+inf} 1/x"),
    "\\lim_{x \\to \\infty} 1/x",
  );
  assert.equal(
    clipboardMod.normalizePlainLimitSyntax("lim_{x -> -inf} (5x^3 - x)/(2x^3 + 7)"),
    "\\lim_{x \\to -\\infty} (5x^3 - x)/(2x^3 + 7)",
  );
  assert.equal(
    clipboardMod.normalizePlainLimitSyntax("lim(x->inf) (2x + 1)/(x - 3)"),
    "\\lim_{x \\to \\infty} (2x + 1)/(x - 3)",
  );
  assert.equal(
    clipboardMod.normalizePlainLimitSyntax("lim(x -> -inf) 1/x"),
    "\\lim_{x \\to -\\infty} 1/x",
  );
  assert.equal(
    clipboardMod.normalizePastedMathLatex("$lim(x->inf) \\frac{3x^2 + 1}{x^2}$"),
    "\\lim_{x \\to \\infty} \\frac{3x^2 + 1}{x^2}",
  );

  // Negative guards for arrows outside limits
  assert.equal(
    clipboardMod.normalizeBoardExpressionInput("senilai(3 -> 12000, 5 -> ?)"),
    "senilai(3 -> 12000, 5 -> ?)",
  );
  assert.equal(
    clipboardMod.normalizeBoardExpressionInput("sebangun(6 -> 9, 4 -> ?)"),
    "sebangun(6 -> 9, 4 -> ?)",
  );
  assert.equal(
    clipboardMod.normalizeBoardExpressionInput("(p AND q) -> r"),
    "(p AND q) -> r",
  );
});

test("v0.2.9 tahap2: keypad custom templates cover 15+ domains without duplicates and core keypad buttons exist", () => {
  const templates = keypadTplMod.KEYPAD_CUSTOM_TEMPLATES;
  assert.ok(templates.length >= 20, `Expected >= 20 custom templates, got ${templates.length}`);

  const requiredKeys = [
    "proglin",
    "komposisi",
    "invers",
    "kompleks",
    "binomial",
    "bayes",
    "aritmetika",
    "geometri",
    "deret",
    "horner",
    "himpunan",
    "translasi",
    "sudutlingkaran",
    "sebangun",
    "senilai",
    "skala",
    "jam",
    "diagram",
    "kisi",
    "truth_table",
  ];
  const ids = new Set();
  const patterns = new Set();
  const keys = new Set();
  const validLevels = new Set(["SD", "SMP", "SMA", "Kuliah"]);

  for (const tpl of templates) {
    assert.ok(tpl.id.trim().length > 0, "Template id must be non-empty");
    assert.ok(tpl.title.trim().length > 0, `Template ${tpl.id} title must be non-empty`);
    assert.ok(tpl.hint.trim().length > 0, `Template ${tpl.id} hint must be non-empty`);
    assert.ok(tpl.pattern.trim().length > 0, `Template ${tpl.id} pattern must be non-empty`);
    assert.ok(validLevels.has(tpl.level), `Invalid level ${tpl.level} on ${tpl.id}`);
    assert.ok(!ids.has(tpl.id), `Duplicate template id: ${tpl.id}`);
    assert.ok(!patterns.has(tpl.pattern), `Duplicate template pattern: ${tpl.pattern}`);
    ids.add(tpl.id);
    patterns.add(tpl.pattern);
    keys.add(tpl.key);
  }

  for (const rk of requiredKeys) {
    assert.ok(keys.has(rk), `Missing required custom template domain: ${rk}`);
  }

  // Search & level filtering
  assert.ok(keypadTplMod.filterKeypadTemplates("proglin", "Semua").some((t) => t.key === "proglin"));
  assert.ok(keypadTplMod.filterKeypadTemplates("venn", "SMP").some((t) => t.key === "himpunan"));
  assert.equal(keypadTplMod.filterKeypadTemplates("proglin", "SD").length, 0);

  // Core missing keypad buttons added in appTemplate
  const html = appTplMod.appTemplate();
  assert.ok(html.includes('data-kpad="templates"'), "Keypad must include Templat tab");
  assert.ok(html.includes('data-kpane="templates"'), "Keypad must include Templat pane");
  assert.ok(html.includes('data-tap="\\int #0\\,dx"'), "Calculus tab must include indefinite integral");
  assert.ok(html.includes('data-tap="\\infty"'), "Calculus tab must include infinity symbol");
  assert.ok(html.includes('data-tap="y\' = #0"'), "Calculus tab must include ODE template");
  assert.ok(html.includes('data-tap="!"'), "f(x) tab must include factorial");
  assert.ok(html.includes('data-tap="ncr(#0, #?)"'), "f(x) tab must include nCr");
  assert.ok(html.includes('data-tap="npr(#0, #?)"'), "f(x) tab must include nPr");
  assert.ok(html.includes('data-tap="egcd(#0, #?)"'), "f(x) tab must include egcd");
});

test("v0.2.10 tahap2: normalizeLogBaseSyntax normalizes log_a(b) forms safely without breaking guards", () => {
  assert.equal(clipboardMod.normalizeLogBaseSyntax("\\log_2 8"), "\\log_{2}(8)");
  assert.equal(clipboardMod.normalizeLogBaseSyntax("\\log_{2} (x - 1)"), "\\log_{2}(x - 1)");
  assert.equal(clipboardMod.normalizeLogBaseSyntax("log_2(8)"), "\\log_{2}(8)");
  assert.equal(clipboardMod.normalizeLogBaseSyntax("log_{2}(x + 1)"), "\\log_{2}(x + 1)");
  assert.equal(clipboardMod.normalizeLogBaseSyntax("log_2 x"), "\\log_{2}(x)");

  assert.equal(
    clipboardMod.normalizePastedMathLatex("$\\log_2 8 + \\sec(x)$"),
    "\\log_{2}(8) + \\sec(x)",
  );
  const pasted = clipboardMod.classifyBoardPasteText("\\log_{2} (x - 1) = 3");
  assert.equal(pasted.kind, "formula");
  assert.equal(pasted.text, "\\log_{2}(x - 1) = 3");

  // Negative guards: log_base(...), JSON payloads, and unrelated arrows must stay untouched
  assert.equal(clipboardMod.normalizeLogBaseSyntax("log_base(2, 8)"), "log_base(2, 8)");
  assert.equal(clipboardMod.normalizeLogBaseSyntax('{"log_2": 8}'), '{"log_2": 8}');
  assert.equal(
    clipboardMod.normalizeBoardExpressionInput("senilai(3 -> 12000, 5 -> ?)"),
    "senilai(3 -> 12000, 5 -> ?)",
  );

  // v0.2.10 tahap3: infinite geometric series template registered cleanly
  assert.ok(
    keypadTplMod.KEYPAD_CUSTOM_TEMPLATES.some(
      (t) => t.id === "tpl_geometri_inf" && t.pattern === "geometri(12, 1/2, inf)",
    ),
    "Keypad templates must include infinite geometric series S_inf pattern",
  );
});

test("v0.3.0 tahap2: implicit 2D graph classifier, parameter extractor (no x/y), fallback marching squares & presets", () => {
  // 1. Classification: explicit vs implicit vs 2D inequality
  assert.equal(implicitPlotMod.classifyGraphExpression("x^2 - 2"), "explicit");
  assert.equal(implicitPlotMod.classifyGraphExpression("y = 2*x + 1"), "explicit");
  assert.equal(implicitPlotMod.classifyGraphExpression("x^2 + y^2 = 16"), "implicit");
  assert.equal(implicitPlotMod.classifyGraphExpression("x^2/9 + y^2/4 = 1"), "implicit");
  assert.equal(implicitPlotMod.classifyGraphExpression("x = 3"), "implicit");
  assert.equal(implicitPlotMod.classifyGraphExpression("y^2 = 4*x"), "implicit");
  assert.equal(implicitPlotMod.classifyGraphExpression("x^2 + y^2 <= 9"), "inequality_2d");
  assert.equal(implicitPlotMod.classifyGraphExpression("2x + y < 6"), "inequality_2d");
  assert.equal(implicitPlotMod.classifyGraphExpression("y >= x^2 - 2"), "inequality_2d");
  assert.equal(implicitPlotMod.classifyGraphExpression("x > 1"), "inequality_2d");

  assert.equal(implicitPlotMod.getGraphKindBadge("explicit").label, "y=");
  assert.equal(implicitPlotMod.getGraphKindBadge("implicit").label, "Implisit");
  assert.equal(implicitPlotMod.getGraphKindBadge("inequality_2d").label, "Arsir");

  // 2. Parameter extraction must NEVER include x, y, or math functions/constants
  const params = implicitPlotMod.extractClientGraphParameters([
    "x^2 + y^2 = r^2",
    "a*x + b*y <= k",
    "sin(x) + cos(y) = pi",
  ]);
  assert.deepEqual(params, ["a", "b", "k", "r"]);

  // 3. Fallback synchronous JS marching squares & 2D shading
  const circle = implicitPlotMod.sampleImplicitGraphFallback("x^2 + y^2 = 16", -6, 6, -6, 6, 800, 600, 64);
  assert.equal(circle.kind, "implicit");
  assert.equal(circle.strict, false);
  assert.equal(circle.error, null);
  assert.ok(circle.segments.length >= 40 * 4, "fallback circle must produce contour segments");
  assert.equal(circle.fill_rects.length, 0);

  const disk = implicitPlotMod.sampleImplicitGraphFallback("x^2 + y^2 <= 9", -6, 6, -6, 6, 800, 600, 64);
  assert.equal(disk.kind, "inequality_2d");
  assert.equal(disk.strict, false);
  assert.ok(disk.segments.length > 0 && disk.fill_rects.length > 0);

  const strictLine = implicitPlotMod.sampleImplicitGraphFallback("2x + y < 6", -6, 6, -6, 6, 800, 600, 64);
  assert.equal(strictLine.kind, "inequality_2d");
  assert.equal(strictLine.strict, true);
  assert.ok(strictLine.segments.length > 0 && strictLine.fill_rects.length > 0);

  const malformed = implicitPlotMod.sampleImplicitGraphFallback("x^2 + y^2 <= <= 4", -6, 6, -6, 6, 800, 600, 48);
  assert.ok(typeof malformed.error === "string" && malformed.error.length > 0);

  // 4. Studio Grafik preset chips exist in appTemplate
  const html = appTplMod.appTemplate();
  assert.ok(html.includes('data-gpreset="x^2 + y^2 = 16"'), "Missing Lingkaran preset");
  assert.ok(html.includes('data-gpreset="x^2/9 + y^2/4 = 1"'), "Missing Elips preset");
  assert.ok(html.includes('data-gpreset="x^2 - y^2 = 4"'), "Missing Hiperbola preset");
  assert.ok(html.includes('data-gpreset="x^2 + y^2 <= 9"'), "Missing Arsir preset");
});

test("v0.3.0 tahap3: conic & partial/gradient templates, keypad buttons, and paste normalization", () => {
  // 1. Keypad templates include conics (circle/ellipse/hyperbola/parabola), partial, and grad
  for (const id of [
    "tpl_conic_circle",
    "tpl_conic_ellipse",
    "tpl_conic_hyperbola",
    "tpl_conic_parabola",
    "tpl_partial_deriv",
    "tpl_gradient",
  ]) {
    assert.ok(
      keypadTplMod.KEYPAD_CUSTOM_TEMPLATES.some((t) => t.id === id),
      `Missing template ${id}`,
    );
  }
  assert.ok(keypadTplMod.filterKeypadTemplates("parsial", "Kuliah").some((t) => t.key === "partial"));
  assert.ok(keypadTplMod.filterKeypadTemplates("gradien", "Kuliah").some((t) => t.key === "grad"));
  assert.ok(keypadTplMod.filterKeypadTemplates("elips", "SMA").some((t) => t.key === "conic_ellipse"));

  // 2. Calculus Keypad tab includes partial & gradient buttons
  const html = appTplMod.appTemplate();
  assert.ok(html.includes('data-tap="\\frac{\\partial}{\\partial x}(#0)"'), "Missing partial x keypad key");
  assert.ok(html.includes('data-tap="\\frac{\\partial}{\\partial y}(#0)"'), "Missing partial y keypad key");
  assert.ok(html.includes('data-tap="\\nabla(#0)"'), "Missing nabla keypad key");

  // 3. Partial & gradient clipboard normalization + strict negative guards
  assert.equal(
    clipboardMod.normalizePartialAndGradientSyntax("∂/∂x(x^2*y + sin(x*y))"),
    "\\frac{\\partial}{\\partial x}(x^2*y + sin(x*y))",
  );
  assert.equal(
    clipboardMod.normalizePartialAndGradientSyntax("\\partial / \\partial y (x^2*y + y^3)"),
    "\\frac{\\partial}{\\partial y}(x^2*y + y^3)",
  );
  assert.equal(
    clipboardMod.normalizePartialAndGradientSyntax("∇(x^2 + y^2)"),
    "\\nabla(x^2 + y^2)",
  );
  // Negative guards: ordinary d/dx, partial(...), grad(...), and JSON stay untouched
  assert.equal(clipboardMod.normalizePartialAndGradientSyntax("d/dx(x^2)"), "d/dx(x^2)");
  assert.equal(
    clipboardMod.normalizePartialAndGradientSyntax("partial(x^2*y, x)"),
    "partial(x^2*y, x)",
  );
  assert.equal(
    clipboardMod.normalizePartialAndGradientSyntax("grad(x^2*y + y^3)"),
    "grad(x^2*y + y^3)",
  );
  assert.equal(
    clipboardMod.normalizePartialAndGradientSyntax('{"op": "∂/∂x"}'),
    '{"op": "∂/∂x"}',
  );
});

test("v0.3.0 tahap4: one-sided limit normalization, partial fractions/limit templates, and 18 practice topics", () => {
  // 1. One-sided limit paste normalization + strict negative guards
  assert.equal(
    clipboardMod.normalizePlainLimitSyntax("lim_{x -> 2+} 1/(x - 2)"),
    "\\lim_{x \\to 2^{+}} 1/(x - 2)",
  );
  assert.equal(
    clipboardMod.normalizePlainLimitSyntax("lim_{x -> 3-} |x - 3|/(x - 3)"),
    "\\lim_{x \\to 3^{-}} |x - 3|/(x - 3)",
  );
  assert.equal(
    clipboardMod.normalizePlainLimitSyntax("lim_{x -> -2-} 1/(x + 2)"),
    "\\lim_{x \\to -2^{-}} 1/(x + 2)",
  );
  assert.equal(
    clipboardMod.normalizePlainLimitSyntax("lim_{x -> 0^+} ln(x)"),
    "\\lim_{x \\to 0^{+}} ln(x)",
  );
  // Negative guards: negative number `-2`, `+inf`, `-inf`, and JSON stay intact
  assert.equal(
    clipboardMod.normalizePlainLimitSyntax("lim_{x -> -2} (x^2 + 1)"),
    "\\lim_{x \\to -2} (x^2 + 1)",
  );
  assert.equal(
    clipboardMod.normalizePlainLimitSyntax("lim_{x -> +inf} 1/x"),
    "\\lim_{x \\to \\infty} 1/x",
  );
  assert.equal(
    clipboardMod.normalizePlainLimitSyntax("lim_{x -> -inf} 1/x"),
    "\\lim_{x \\to -\\infty} 1/x",
  );
  assert.equal(
    clipboardMod.normalizePlainLimitSyntax('{"expr": "lim_{x -> 2+} 1/(x-2)"}'),
    '{"expr": "lim_{x -> 2+} 1/(x-2)"}',
  );

  // 2. New Kuliah templates for partial fractions & one-sided limits (unique IDs)
  const ids = keypadTplMod.KEYPAD_CUSTOM_TEMPLATES.map((t) => t.id);
  assert.equal(new Set(ids).size, ids.length, "Duplicate template IDs detected");
  for (const id of ["tpl_partial_fractions", "tpl_limit_right", "tpl_limit_left"]) {
    assert.ok(ids.includes(id), `Missing template ${id}`);
  }
  assert.ok(
    keypadTplMod.filterKeypadTemplates("pecahan parsial", "Kuliah").some((t) => t.id === "tpl_partial_fractions"),
  );
  assert.ok(
    keypadTplMod.filterKeypadTemplates("limit sepihak", "Kuliah").length >= 2,
  );

  // 3. 20 Sektor Latihan topics with valid archetypes, massRanks, matrix placeholder, and clean 16-node layout
  assert.equal(practiceMod.DEFAULT_GENERATOR_TOPICS.length, 20);
  assert.equal(practiceMod.getTopicArchetype("fungsi_komposisi_invers").visualType, "ai_planet");
  assert.equal(practiceMod.getTopicMassRank("fungsi_komposisi_invers"), 30);
  assert.equal(practiceMod.getTopicArchetype("matriks_invers_eigen").visualType, "yellow_pulsar");
  assert.equal(practiceMod.getTopicMassRank("matriks_invers_eigen"), 65);
  assert.equal(practiceMod.getTopicArchetype("aljabar_hots").visualType, "ai_planet");
  assert.equal(practiceMod.getTopicMassRank("aljabar_hots"), 30);
  assert.equal(practiceMod.getTopicArchetype("hitung_cepat_tiu").visualType, "rocky_planet");
  assert.equal(practiceMod.getTopicMassRank("hitung_cepat_tiu"), 10);
  assert.ok(
    practiceMod
      .getExactInputPlaceholder({ kind: "scalar", value: { Matrix: [[1, 0], [0, 1]] } })
      .includes("[["),
    "Matrix scalar answer should provide [[...]] placeholder hint",
  );
  const mixed16 = practiceMod.generateSectorLayout(
    { topicIds: [], difficulty: "mixed", nodeCount: 16, defaultMode: "multiple_choice" },
    practiceMod.DEFAULT_GENERATOR_TOPICS,
    98765,
    1280,
    800,
  );
  assert.equal(mixed16.nodes.length, 16);
});

test("v0.3.0 hotfix: graph IPC bridge functions fall back safely in non-Tauri & minimal-shim modes", async () => {
  const prevWin = globalThis.window;

  try {
    // 1. Non-Tauri pure browser mode (no __TAURI_INTERNALS__)
    globalThis.window = {};
    const gridNoTauri = await bridgeMod.computeGridAndRoots(["x^2 + y^2 = 16"], -6, 6, -4, 4);
    assert.ok(gridNoTauri.x_grid && Array.isArray(gridNoTauri.x_grid.major_ticks) && gridNoTauri.x_grid.minor_step > 0);
    assert.ok(gridNoTauri.y_grid && Array.isArray(gridNoTauri.y_grid.major_ticks) && gridNoTauri.y_grid.minor_step > 0);
    assert.deepEqual(gridNoTauri.roots, []);

    const batchNoTauri = await bridgeMod.sampleCurvesBinary(["x^2"], -6, 6, -4, 4, 800, 600);
    assert.deepEqual(batchNoTauri.ranges, []);
    assert.equal(batchNoTauri.points.length, 0);

    const hudNoTauri = await bridgeMod.analyzePointsAndVectors(0, 0, 3, 4);
    assert.ok(Math.abs(hudNoTauri.distance_f64 - 5) < 1e-9);
    assert.equal(hudNoTauri.resultant_x, 3);
    assert.equal(hudNoTauri.resultant_y, 4);

    // 2. Minimal Tauri shim mode (like Chromium CDP CI where unmocked invoke returns `{}`)
    globalThis.window = {
      __TAURI_INTERNALS__: {
        invoke: async () => ({}),
      },
    };
    const gridShim = await bridgeMod.computeGridAndRoots(["x^2 + y^2 = 16"], -6, 6, -4, 4);
    assert.ok(gridShim.x_grid && Array.isArray(gridShim.x_grid.major_ticks) && gridShim.x_grid.minor_step > 0);
    assert.ok(gridShim.y_grid && Array.isArray(gridShim.y_grid.major_ticks) && gridShim.y_grid.minor_step > 0);

    const batchShim = await bridgeMod.sampleCurvesBinary(["x^2"], -6, 6, -4, 4, 800, 600);
    assert.deepEqual(batchShim.ranges, []);
    assert.equal(batchShim.points.length, 0);

    const implicitShim = await bridgeMod.sampleImplicitGraphs(["x^2 + y^2 = 16", "x^2 + y^2 <= 9"], -6, 6, -4, 4, 800, 600, 48);
    assert.equal(implicitShim.length, 2);
    assert.equal(implicitShim[0].kind, "implicit");
    assert.equal(implicitShim[1].kind, "inequality_2d");

    const paramsShim = await bridgeMod.listCurveParameters(["a*x^2 + y^2 = 16"]);
    assert.deepEqual(paramsShim, ["a"]);

    const hudShim = await bridgeMod.analyzePointsAndVectors(1, 2, 4, 6);
    assert.ok(Math.abs(hudShim.distance_f64 - 5) < 1e-9);
    assert.equal(hudShim.resultant_x, 5);
    assert.equal(hudShim.resultant_y, 8);
  } finally {
    if (prevWin === undefined) delete globalThis.window;
    else globalThis.window = prevWin;
  }
});

test("v0.3.1 tahap1: composerModel multi-line compilation, 6+ targets, 8-row cap, Live Intent Pill, round-trip, paste guard & zoom storage", () => {
  // 1. Single normal expression (plain arithmetic hides pill; single equation exposes pill for Buktikan toggle)
  const plainArithDraft = {
    premises: ["2 + 3 * 4"],
    targets: [],
    intentOverride: "auto",
    zoomScale: 1.0,
  };
  const plainIntent = composerModelMod.detectComposerIntent(plainArithDraft);
  assert.equal(plainIntent.intent, "normal");
  assert.equal(plainIntent.showPill, false);

  const singleDraft = {
    premises: ["2x + 5 = 11"],
    targets: [],
    intentOverride: "auto",
    zoomScale: 1.0,
  };
  const singleIntent = composerModelMod.detectComposerIntent(singleDraft);
  assert.equal(singleIntent.intent, "normal");
  assert.equal(singleIntent.showPill, true);
  const singleCompiled = composerModelMod.compileComposerToCanonical(singleDraft);
  assert.deepEqual(singleCompiled.expressions, ["2x + 5 = 11"]);
  assert.equal(singleCompiled.isConditional, false);

  // 2. Multi-line SPLDV & SPLTV -> joined with ` ; `
  const spldvDraft = {
    premises: ["2x + y = 7", "x - y = 2"],
    targets: [],
    intentOverride: "auto",
    zoomScale: 1.0,
  };
  const spldvIntent = composerModelMod.detectComposerIntent(spldvDraft);
  assert.equal(spldvIntent.intent, "system_eq");
  assert.equal(spldvIntent.showPill, true);
  assert.equal(spldvIntent.label, "Sistem Persamaan");
  assert.deepEqual(composerModelMod.compileComposerToCanonical(spldvDraft).expressions, [
    "2x + y = 7 ; x - y = 2",
  ]);

  const spltvDraft = {
    premises: ["x + y + z = 6", "2x - y + z = 3", "x + 2y - z = 2"],
    targets: [],
    intentOverride: "auto",
    zoomScale: 1.0,
  };
  assert.deepEqual(composerModelMod.compileComposerToCanonical(spltvDraft).expressions, [
    "x + y + z = 6 ; 2x - y + z = 3 ; x + 2y - z = 2",
  ]);

  // 3. System of inequalities detection
  const ineqDraft = {
    premises: ["x + y <= 6", "2x + y <= 8"],
    targets: [],
    intentOverride: "auto",
    zoomScale: 1.0,
  };
  assert.equal(composerModelMod.detectComposerIntent(ineqDraft).intent, "system_ineq");

  // 4. Conditional intent: implicit (last premise has no relation) and explicit 1 & 6 targets
  const implicitCond = {
    premises: ["2x + y = 7", "x - y = 2", "3x + 2y"],
    targets: [],
    intentOverride: "auto",
    zoomScale: 1.0,
  };
  assert.equal(composerModelMod.detectComposerIntent(implicitCond).intent, "conditional");
  assert.deepEqual(composerModelMod.compileComposerToCanonical(implicitCond).expressions, [
    "jika(2x + y = 7 ; x - y = 2, 3x + 2y)",
  ]);

  const sixTargetsDraft = {
    premises: ["2x + y = 7", "x - y = 2"],
    targets: ["x + y", "x - 2y", "3x + y", "x^2 + y^2", "2x*y", "x/y"],
    intentOverride: "auto",
    zoomScale: 1.2,
  };
  const sixCompiled = composerModelMod.compileComposerToCanonical(sixTargetsDraft);
  assert.equal(sixCompiled.isConditional, true);
  assert.equal(sixCompiled.expressions.length, 6);
  assert.equal(sixCompiled.expressions[0], "jika(2x + y = 7 ; x - y = 2, x + y)");
  assert.equal(sixCompiled.expressions[5], "jika(2x + y = 7 ; x - y = 2, x/y)");

  // 5. Safe 8-row cap on both premises and targets
  const oversized = composerModelMod.normalizeComposerDraft({
    premises: Array.from({ length: 12 }, (_, i) => `x_${i} = ${i}`),
    targets: Array.from({ length: 11 }, (_, i) => `x_${i} + 1`),
    intentOverride: "auto",
    zoomScale: 9.9,
  });
  assert.equal(oversized.premises.length, composerModelMod.COMPOSER_MAX_PREMISES);
  assert.equal(oversized.targets.length, composerModelMod.COMPOSER_MAX_TARGETS);
  assert.equal(oversized.zoomScale, 1.6);

  // 6. Clickable intent override cycle
  let ov = "auto";
  ov = composerModelMod.cycleIntentOverride(ov);
  assert.equal(ov, "system");
  ov = composerModelMod.cycleIntentOverride(ov);
  assert.equal(ov, "conditional");
  ov = composerModelMod.cycleIntentOverride(ov);
  assert.equal(ov, "proglin");
  ov = composerModelMod.cycleIntentOverride(ov);
  assert.equal(ov, "proof");
  ov = composerModelMod.cycleIntentOverride(ov);
  assert.equal(ov, "single");
  const forcedSingle = composerModelMod.detectComposerIntent({ ...spldvDraft, intentOverride: "single" });
  assert.equal(forcedSingle.intent, "normal");
  assert.equal(forcedSingle.isOverridden, true);
  assert.equal(forcedSingle.showPill, true);
  ov = composerModelMod.cycleIntentOverride(ov);
  assert.equal(ov, "auto");

  // 7. Round-trip parseCanonicalToComposer for SPLDV & jika(...)
  const rtSpldv = composerModelMod.parseCanonicalToComposer("2x + y = 7 ; x - y = 2");
  assert.deepEqual(rtSpldv.premises, ["2x + y = 7", "x - y = 2"]);
  assert.deepEqual(rtSpldv.targets, []);

  const rtJika = composerModelMod.parseCanonicalToComposer("jika(2x + y = 7 ; x - y = 2, 3x + y)");
  assert.deepEqual(rtJika.premises, ["2x + y = 7", "x - y = 2"]);
  assert.deepEqual(rtJika.targets, ["3x + y"]);

  // 8. Multi-line paste parser + strict JSON paste guard
  const pastedJson = composerModelMod.parsePastedMultiLineInput('{"schema_version": 2, "blocks": []}');
  assert.equal(pastedJson.kind, "json_or_note");

  const pastedNatural = composerModelMod.parsePastedMultiLineInput(
    "Jika 2x + y = 7 dan x - y = 2, tentukan 3x + y",
  );
  assert.equal(pastedNatural.kind, "draft");
  assert.deepEqual(pastedNatural.draft.premises, ["2x + y = 7", "x - y = 2"]);
  assert.deepEqual(pastedNatural.draft.targets, ["3x + y"]);

  const pastedMulti = composerModelMod.parsePastedMultiLineInput(
    "Diketahui:\n1. x + y = 5\n2. x - y = 1\nTentukan:\na. 2x + y\nb. x^2 - y^2",
  );
  assert.equal(pastedMulti.kind, "draft");
  assert.deepEqual(pastedMulti.draft.premises, ["x + y = 5", "x - y = 1"]);
  assert.deepEqual(pastedMulti.draft.targets, ["2x + y", "x^2 - y^2"]);

  // 9. Zoom storage sanitization & clamping
  const mem = new Map();
  const fakeStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, v),
  };
  assert.equal(composerModelMod.loadComposerZoom(fakeStorage, 1.0), 1.0);
  mem.set(composerModelMod.COMPOSER_ZOOM_STORAGE_KEY, "999");
  assert.equal(composerModelMod.loadComposerZoom(fakeStorage, 1.0), 1.6);
  mem.set(composerModelMod.COMPOSER_ZOOM_STORAGE_KEY, "invalid");
  assert.equal(composerModelMod.loadComposerZoom(fakeStorage, 1.2), 1.2);
  composerModelMod.saveComposerZoom(1.4, fakeStorage);
  assert.equal(composerModelMod.loadComposerZoom(fakeStorage, 1.0), 1.4);
  assert.equal(composerModelMod.stepComposerZoom(1.4, 1), 1.6);
  assert.equal(composerModelMod.stepComposerZoom(1.6, 1), 1.6);
  assert.equal(composerModelMod.stepComposerZoom(1.0, -1), 1.0);
});

test("Proglin Composer auto-detection, Maks/Min toggle, round-trip, paste, and templates", () => {
  // 1. Auto-detect Program Linear when >= 2 inequalities + 1 objective target
  const lpDraft = {
    premises: ["x + y <= 10", "2x + y <= 16", "x >= 0", "y >= 0"],
    targets: ["3x + 4y"],
    intentOverride: "auto",
    optimizeGoal: "maks",
    zoomScale: 1.0,
  };
  const infoMaks = composerModelMod.detectComposerIntent(lpDraft);
  assert.equal(infoMaks.intent, "proglin");
  assert.equal(infoMaks.label, "Program Linear");
  assert.equal(infoMaks.showPill, true);

  const compMaks = composerModelMod.compileComposerToCanonical(lpDraft);
  assert.equal(compMaks.isProglin, true);
  assert.deepEqual(compMaks.expressions, [
    "proglin(maks, 3x + 4y, x + y <= 10 ; 2x + y <= 16 ; x >= 0 ; y >= 0)",
  ]);

  // 2. Toggle to Min
  const compMin = composerModelMod.compileComposerToCanonical({
    premises: ["x + y >= 6", "2x + y >= 8", "x >= 0", "y >= 0"],
    targets: ["5x + 2y"],
    intentOverride: "auto",
    optimizeGoal: "min",
    zoomScale: 1.0,
  });
  assert.equal(compMin.isProglin, true);
  assert.deepEqual(compMin.expressions, [
    "proglin(min, 5x + 2y, x + y >= 6 ; 2x + y >= 8 ; x >= 0 ; y >= 0)",
  ]);

  // 3. Round-trip canonical & legacy proglin(...) back into ComposerDraft
  const rtCanonical = composerModelMod.parseCanonicalToComposer(compMin.expressions[0]);
  assert.equal(rtCanonical.optimizeGoal, "min");
  assert.deepEqual(rtCanonical.targets, ["5x + 2y"]);
  assert.deepEqual(rtCanonical.premises, ["x + y >= 6", "2x + y >= 8", "x >= 0", "y >= 0"]);

  const rtLegacy = composerModelMod.parseCanonicalToComposer(
    "proglin(max: 5*x + 4*y, x + y <= 6, 2*x + y <= 8)",
  );
  assert.equal(rtLegacy.optimizeGoal, "maks");
  assert.deepEqual(rtLegacy.targets, ["5*x + 4*y"]);
  assert.deepEqual(rtLegacy.premises, ["x + y <= 6", "2*x + y <= 8"]);

  // 4. parseProglinForCard structured extraction
  const cardData = composerModelMod.parseProglinForCard(compMaks.expressions[0]);
  assert.ok(cardData);
  assert.equal(cardData.goal, "maks");
  assert.equal(cardData.objective, "3x + 4y");
  assert.equal(cardData.constraints.length, 4);

  // 5. Multi-line paste "Maksimalkan 3x + 4y\nx + y <= 10\n..."
  const pastedLp = composerModelMod.parsePastedMultiLineInput(
    "Maksimalkan 3x + 4y\nx + y <= 10\n2x + y <= 16\nx >= 0\ny >= 0",
  );
  assert.equal(pastedLp.kind, "draft");
  assert.equal(pastedLp.draft.optimizeGoal, "maks");
  assert.deepEqual(pastedLp.draft.targets, ["3x + 4y"]);
  assert.deepEqual(pastedLp.draft.premises, ["x + y <= 10", "2x + y <= 16", "x >= 0", "y >= 0"]);
  assert.equal(composerModelMod.detectComposerIntent(pastedLp.draft).intent, "proglin");

  const pastedMin = composerModelMod.parsePastedMultiLineInput(
    "Minimalkan Z = 5x + 2y\nx + y >= 6\n2x + y >= 8\nx >= 0\ny >= 0",
  );
  assert.equal(pastedMin.kind, "draft");
  assert.equal(pastedMin.draft.optimizeGoal, "min");
  assert.deepEqual(pastedMin.draft.targets, ["5x + 2y"]);

  // 6. Both new canonical Proglin templates exist
  const proglinTpls = keypadTplMod.KEYPAD_CUSTOM_TEMPLATES.filter((t) => t.key === "proglin");
  assert.equal(proglinTpls.length, 2);
  assert.ok(proglinTpls.some((t) => t.pattern.startsWith("proglin(maks,")));
  assert.ok(proglinTpls.some((t) => t.pattern.startsWith("proglin(min,")));
});

test("v0.3.1 tahap2a: Jika/Cari card parser, ellipsis normalization, and conditional/series templates", () => {
  // 1. parseConditionalForCard & formatCardFragmentLatex
  const parsed = composerModelMod.parseConditionalForCard("jika(m^2 = 64 ; m > 0 ; m + m*n = 64, n^2)");
  assert.ok(parsed);
  assert.deepEqual(parsed.premises, ["m^2 = 64", "m > 0", "m + m*n = 64"]);
  assert.equal(parsed.target, "n^2");
  assert.equal(composerModelMod.parseConditionalForCard("2x + 5 = 11"), null);
  assert.equal(composerModelMod.formatCardFragmentLatex("m >= 0"), "m \\ge 0");
  assert.equal(composerModelMod.formatCardFragmentLatex("a*b != 0"), "a \\cdot b \\ne 0");

  // 2. Ellipsis normalization for Unicode `…` and LaTeX `\dots`/`\cdots`/`\ldots`
  assert.equal(
    clipboardMod.normalizeBoardExpressionInput("2018 + 2019 + 2020 + … + 2048"),
    "2018 + 2019 + 2020 + ... + 2048",
  );
  assert.equal(
    clipboardMod.normalizeBoardExpressionInput(String.raw`2 + 4 + 8 + \cdots + 1024`),
    "2 + 4 + 8 + ... + 1024",
  );
  assert.equal(
    clipboardMod.isProseOrStepsText("Jika x + 1/x = 4, tentukan x^2 + 1/x^2"),
    false,
  );

  // 3. New Keypad templates for jika(...), ellipsis series, and TIU/UTBK shortcuts exist
  const tplIds = new Set(keypadTplMod.KEYPAD_CUSTOM_TEMPLATES.map((t) => t.id));
  for (const id of [
    "tpl_jika_recip",
    "tpl_jika_chain",
    "tpl_ellipsis_gauss",
    "tpl_ellipsis_tele",
    "tpl_shortcut_exp_same",
    "tpl_shortcut_diff_sq",
    "tpl_shortcut_nested_rad",
    "tpl_shortcut_pct_tiu",
  ]) {
    assert.ok(tplIds.has(id), `Expected new v0.3.1 template: ${id}`);
  }
});

test("boardCamera: anchored zoom 1:1 invariant, 35%-220% clamp, extreme deltaY cap, pinch anti-teleport, and scroll-lock cooldown", () => {
  const {
    BOARD_MIN_ZOOM,
    BOARD_MAX_ZOOM,
    createBoardCamera,
    getCameraZoomFactor,
    worldToScreen,
    screenToWorld,
    zoomCameraAnchored,
    computeNormalizedWheelZoomFactor,
    classifyBoardWheelAction,
    PinchPanTracker,
    computeAutoFocusCamera,
  } = boardCameraMod;

  // 1. Cursor-anchor invariant across arbitrary screen anchors & zoom factors
  let cam = createBoardCamera(1280, 800, true);
  const anchors = [
    [240, 180],
    [640, 400],
    [980, 520],
    [120, 650],
  ];
  for (const [ax, ay] of anchors) {
    for (const factor of [1.18, 0.85, 1.09, 0.91]) {
      const worldBefore = screenToWorld(cam, ax, ay);
      const next = zoomCameraAnchored(cam, factor, ax, ay);
      const screenAfter = worldToScreen(next, worldBefore.x, worldBefore.y);
      assert.ok(
        Math.abs(screenAfter.x - ax) < 1e-8 && Math.abs(screenAfter.y - ay) < 1e-8,
        `Anchored zoom drifted at (${ax},${ay}) factor=${factor}: got (${screenAfter.x},${screenAfter.y})`,
      );
      cam = next;
    }
  }

  // 2. Strict clamping to 35% - 220%
  let zoomedIn = createBoardCamera(1280, 800, true);
  for (let i = 0; i < 40; i++) zoomedIn = zoomCameraAnchored(zoomedIn, 1.25, 640, 400);
  assert.ok(Math.abs(getCameraZoomFactor(zoomedIn) - BOARD_MAX_ZOOM) < 1e-9);

  let zoomedOut = createBoardCamera(1280, 800, true);
  for (let i = 0; i < 40; i++) zoomedOut = zoomCameraAnchored(zoomedOut, 0.75, 640, 400);
  assert.ok(Math.abs(getCameraZoomFactor(zoomedOut) - BOARD_MIN_ZOOM) < 1e-9);

  // 3. Extreme deltaY resistance (deltaY = ±2000 must never jump > 10% per tick)
  const fExtremeOut = computeNormalizedWheelZoomFactor(2000, 0);
  const fExtremeIn = computeNormalizedWheelZoomFactor(-2000, 0);
  assert.ok(fExtremeOut >= 1 / 1.1001 && fExtremeOut < 1, `deltaY=2000 jumped too far: ${fExtremeOut}`);
  assert.ok(fExtremeIn <= 1.1001 && fExtremeIn > 1, `deltaY=-2000 jumped too far: ${fExtremeIn}`);
  const fLineMode = computeNormalizedWheelZoomFactor(-3, 1);
  assert.ok(fLineMode > 1 && fLineMode <= 1.1001, `line-mode wheel factor out of bounds: ${fLineMode}`);

  // 4. Figma wheel dispatch + 200ms scrollable-card cooldown
  const lock = { lockedUntilMs: 0 };
  const cardCtxScrolling = { isScrollableCard: true, canScrollInDir: true, atBoundary: false };
  const cardCtxBoundary = { isScrollableCard: true, canScrollInDir: false, atBoundary: true };
  const emptyCtx = { isScrollableCard: false, canScrollInDir: false, atBoundary: false };

  assert.equal(
    classifyBoardWheelAction({ deltaX: 0, deltaY: 40 }, cardCtxScrolling, lock, 1000).kind,
    "card_scroll",
  );
  // Touchpad inertia hits card boundary 50ms later -> ignored, never throws the board
  assert.equal(
    classifyBoardWheelAction({ deltaX: 0, deltaY: 40 }, cardCtxBoundary, lock, 1050).kind,
    "cooldown_ignore",
  );
  // Leaving card 100ms later during cooldown -> still locked
  assert.equal(
    classifyBoardWheelAction({ deltaX: 0, deltaY: 40 }, emptyCtx, lock, 1150).kind,
    "cooldown_ignore",
  );
  // After 200ms cooldown expires -> plain scroll pans the board 2D
  const panAct = classifyBoardWheelAction({ deltaX: 12, deltaY: 30 }, emptyCtx, lock, 1300);
  assert.equal(panAct.kind, "pan");
  assert.equal(panAct.dx, -12);
  assert.equal(panAct.dy, -30);
  // Shift + vertical scroll pans horizontally
  const shiftPan = classifyBoardWheelAction({ deltaX: 0, deltaY: 40, shiftKey: true }, emptyCtx, lock, 1320);
  assert.equal(shiftPan.kind, "pan");
  assert.equal(shiftPan.dx, -40);
  assert.equal(shiftPan.dy, 0);
  // Ctrl + scroll zooms even inside cooldown
  const zoomAct = classifyBoardWheelAction({ deltaX: 0, deltaY: -2000, ctrlKey: true }, cardCtxScrolling, lock, 1050);
  assert.equal(zoomAct.kind, "zoom");
  assert.ok(zoomAct.factor > 1 && zoomAct.factor <= 1.1001);

  // 5. Android 2-finger pinch + pan AND 2 -> 1 finger anti-teleport (exact 0 px shift)
  const tracker = new PinchPanTracker();
  let pCam = createBoardCamera(360, 800, true);
  tracker.pointerDown(1, 120, 400, pCam, true);
  tracker.pointerDown(2, 240, 400, pCam, true);
  const midBefore = { x: 180, y: 400 };
  const worldAtMid = screenToWorld(pCam, midBefore.x, midBefore.y);
  // Spread fingers symmetrically from dist=120 to dist=180 (ratio 1.5, capped to 1.15 per frame!)
  const r1 = tracker.pointerMove(1, 90, 400, pCam);
  pCam = r1.cam;
  const r2 = tracker.pointerMove(2, 270, 400, pCam);
  pCam = r2.cam;
  const zAfterPinch = getCameraZoomFactor(pCam);
  assert.ok(zAfterPinch > 1 && zAfterPinch <= 1.15 * 1.15 + 0.01, `Pinch zoom should scale smoothly: ${zAfterPinch}`);
  const screenMidAfter = worldToScreen(pCam, worldAtMid.x, worldAtMid.y);
  assert.ok(Math.hypot(screenMidAfter.x - 180, screenMidAfter.y - 400) < 12, "Pinch midpoint stayed anchored");

  // Lift finger #2 -> 1 finger remains: camera MUST shift by exact 0 px (anti-teleport)
  const originBeforeLift = { x: pCam.originX, y: pCam.originY, s: pCam.scale };
  const upRes = tracker.pointerUp(2, pCam, true);
  pCam = upRes.cam;
  assert.equal(pCam.originX, originBeforeLift.x);
  assert.equal(pCam.originY, originBeforeLift.y);
  assert.equal(pCam.scale, originBeforeLift.s);
  // Moving remaining finger #1 by (+10, -5) pans cleanly by exact (+10, -5)
  const moveAfterLift = tracker.pointerMove(1, 100, 395, pCam);
  assert.equal(moveAfterLift.cam.originX, originBeforeLift.x + 10);
  assert.equal(moveAfterLift.cam.originY, originBeforeLift.y - 5);

  // 6. Auto-focus normalizes extreme zoom (< 65% or > 160%) back to 100%
  const extremeCam = zoomCameraAnchored(createBoardCamera(1280, 800, true), 2.1, 640, 400);
  const autoRes = computeAutoFocusCamera(
    extremeCam,
    { x: 10, y: 2, w: 6, h: 4 },
    1280,
    800,
    { top: 64, right: 24, bottom: 72, left: 24 },
  );
  assert.equal(autoRes.needsMove, true);
  assert.ok(Math.abs(getCameraZoomFactor(autoRes.target) - 1.0) < 1e-6, "Extreme zoom should normalize to 100%");
});

test("boardLayout: findFreeBoardSlot guarantees 0 overlap on crowded 24-card board, multi-target batch, and child Cara hitung card", () => {
  const { findFreeBoardSlot, computeRectOverlapArea, rectsOverlapWithGap } = boardLayout;
  const gap = 28;

  // Build a crowded 6x4 = 24-card board
  const crowded = [];
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 6; col++) {
      crowded.push({
        x: col * 260,
        y: row * 150,
        w: 220,
        h: 110,
      });
    }
  }

  // 1. New single card targeting an occupied cell -> 0 overlap & >= 28px clearance
  const singleSlot = findFreeBoardSlot({ x: 260, y: 150, w: 240, h: 120 }, crowded, { gap });
  for (const r of crowded) {
    assert.equal(computeRectOverlapArea(singleSlot, r), 0, "Single new card must have 0 overlap");
    assert.equal(rectsOverlapWithGap(singleSlot, r, gap), false, "Single new card must respect 28px gap");
  }

  // 2. Multi-target batch of 4 cards on the crowded board -> 0 overlap with all 24 existing + each other
  const batchExisting = [...crowded];
  const batchPlaced = [];
  for (let i = 0; i < 4; i++) {
    const slot = findFreeBoardSlot({ x: 0, y: 0, w: 260, h: 136 }, batchExisting, { gap });
    for (const r of batchExisting) {
      assert.equal(computeRectOverlapArea(slot, r), 0, `Multi-target card ${i} overlapped existing`);
      assert.equal(rectsOverlapWithGap(slot, r, gap), false, `Multi-target card ${i} violated 28px gap`);
    }
    batchExisting.push(slot);
    batchPlaced.push(slot);
  }
  assert.equal(batchPlaced.length, 4);

  // 3. Child `Cara hitung` card when parent's right slot is ALREADY occupied by a neighbor
  const parentRect = { x: 0, y: 0, w: 220, h: 110 };
  const rightNeighbor = { x: 260, y: 0, w: 220, h: 110 };
  const childSlot = findFreeBoardSlot(
    { x: parentRect.x + parentRect.w + gap, y: parentRect.y, w: 450, h: 360 },
    [parentRect, rightNeighbor, ...crowded.slice(2)],
    { gap, mode: "child_right", parentRect },
  );
  for (const r of [parentRect, rightNeighbor, ...crowded.slice(2)]) {
    assert.equal(computeRectOverlapArea(childSlot, r), 0, "Child Cara hitung card must not overlap any neighbor");
    assert.equal(rectsOverlapWithGap(childSlot, r, gap), false, "Child Cara hitung card must preserve 28px gap");
  }
});

test("composerModel & specialCardRenderers: Buktikan & Fungsi Sebagian round-trip, cards, templates, and implicitPlot classification", () => {
  // 1. Single equation exposes Live Intent Pill and compiles to buktikan(lhs, rhs) when intentOverride === 'proof'
  const eqDraft = {
    premises: ["(x + 1)^2 - (x - 1)^2 = 4*x"],
    targets: [],
    intentOverride: "auto",
    zoomScale: 1.0,
  };
  const eqInfo = composerModelMod.detectComposerIntent(eqDraft);
  assert.equal(eqInfo.showPill, true, "Single equation must expose Live Intent Pill for switching to Buktikan");
  const proofDraft = { ...eqDraft, intentOverride: "proof" };
  assert.equal(composerModelMod.detectComposerIntent(proofDraft).intent, "proof");
  const proofCompiled = composerModelMod.compileComposerToCanonical(proofDraft);
  assert.deepEqual(proofCompiled.expressions, ["buktikan((x + 1)^2 - (x - 1)^2, 4*x)"]);

  // Round-trip canonical buktikan(...) back into ComposerDraft
  const rtProof = composerModelMod.parseCanonicalToComposer("buktikan(tan(x) + cot(x), sec(x)*csc(x))");
  assert.equal(rtProof.intentOverride, "proof");
  assert.deepEqual(rtProof.premises, ["tan(x) + cot(x) = sec(x)*csc(x)"]);

  // Paste alias `Buktikan A = B`
  const pastedProof = composerModelMod.parsePastedMultiLineInput("Buktikan (x + 1)^2 - (x - 1)^2 = 4*x");
  assert.equal(pastedProof.kind, "draft");
  assert.equal(pastedProof.draft.intentOverride, "proof");

  // 2. Piecewise auto-detection, compilation (with and without target), and round-trip edit
  const pwDraft = {
    premises: ["x^2 | x < 0", "2x + 1 | x >= 0"],
    targets: [],
    intentOverride: "auto",
    zoomScale: 1.0,
  };
  assert.equal(composerModelMod.detectComposerIntent(pwDraft).intent, "piecewise");
  assert.deepEqual(
    composerModelMod.compileComposerToCanonical(pwDraft).expressions,
    ["piecewise(x^2 | x < 0 ; 2x + 1 | x >= 0)"],
  );
  const pwEvalDraft = { ...pwDraft, targets: ["x = 0"] };
  assert.deepEqual(
    composerModelMod.compileComposerToCanonical(pwEvalDraft).expressions,
    ["piecewise(x^2 | x < 0 ; 2x + 1 | x >= 0, x = 0)"],
  );
  const rtPw = composerModelMod.parseCanonicalToComposer("piecewise(x^2 | x < 1 ; 3x - 1 | x >= 1, x = 1)");
  assert.deepEqual(rtPw.premises, ["x^2 | x < 1", "3x - 1 | x >= 1"]);
  assert.deepEqual(rtPw.targets, ["x = 1"]);
  assert.equal(composerModelMod.detectComposerIntent(rtPw).intent, "piecewise");

  // 3. Special board card renderers (proof badges & piecewise cases + graph button)
  const dummyTex = (tex) => `<span class="katex-mock">${tex}</span>`;
  const proofCard = specialCardMod.renderSpecialBoardCardBody(
    "buktikan((x + 1)^2 - (x - 1)^2, 4*x)",
    { ok: true, display: "Terbukti (Eksak)", latex: "\\text{Terbukti (Eksak)}", expr_latex: "(x+1)^2-(x-1)^2=4x" },
    dummyTex,
  );
  assert.equal(proofCard?.kind, "proof");
  assert.ok(proofCard?.bodyHtml.includes("Buktikan"));
  assert.ok(proofCard?.bodyHtml.includes("is-proven"));

  const disprovenCard = specialCardMod.renderSpecialBoardCardBody(
    "buktikan((x + 2)^2, x^2 + 4)",
    { ok: true, display: "Terbantahkan (pada x = 1: 9 ≠ 5)", latex: "\\text{Terbantahkan}" },
    dummyTex,
  );
  assert.ok(disprovenCard?.bodyHtml.includes("is-disproven"));

  const pwCard = specialCardMod.renderSpecialBoardCardBody(
    "piecewise(x^2 | x < 0 ; 2x + 1 | x >= 0)",
    undefined,
    dummyTex,
  );
  assert.equal(pwCard?.kind, "piecewise");
  assert.ok(pwCard?.bodyHtml.includes("\\begin{cases}"));
  assert.ok(pwCard?.actionHtml.includes("data-piecewise-graph-open"));
  assert.ok(pwCard?.actionHtml.includes("Lihat di Grafik ↗"));

  // Local fallback piecewise payload builds filled + hollow markers cleanly
  const fbPayload = specialCardMod.buildFallbackPiecewiseGraphPayload("piecewise(x^2 | x < 0 ; 2x + 1 | x >= 0)");
  assert.ok(fbPayload && fbPayload.markers.some((m) => !m.closed && m.y === 0));
  assert.ok(fbPayload && fbPayload.markers.some((m) => m.closed && m.y === 1));

  // Domain-restricted explicit curve classification & parameter extraction
  assert.equal(implicitPlotMod.classifyGraphExpression("x^2 | x < 0"), "explicit");
  assert.equal(implicitPlotMod.classifyGraphExpression("2x + 1 | 0 <= x < 3"), "explicit");
  assert.deepEqual(implicitPlotMod.extractClientGraphParameters(["a*x^2 | x < 0", "2x + 1 | lainnya"]), ["a"]);

  // 4. All 4 new Keypad templates exist
  const proofTpls = keypadTplMod.KEYPAD_CUSTOM_TEMPLATES.filter((t) => t.key === "buktikan");
  const pwTpls = keypadTplMod.KEYPAD_CUSTOM_TEMPLATES.filter((t) => t.key === "piecewise");
  assert.equal(proofTpls.length, 2);
  assert.equal(pwTpls.length, 2);
});

test("Tahap 2C stepCopyUtils & stepPlayer: pure-formula single-step copy, readable copy-all, and button markup", () => {
  const step1 = {
    kind: "Initial",
    description: "Persamaan awal (kedua ruas setara)",
    left_latex: "8665 - 6954",
    right_latex: "x",
    sub_steps: [],
  };
  const step2 = {
    kind: "CombineLikeTerms",
    description: "Sederhanakan ruas kiri terlebih dulu",
    left_latex: "1711",
    right_latex: "x",
    sub_steps: [
      {
        kind: "CombineLikeTerms",
        description: "Kurangi ribuan ($6000$)",
        left_latex: "8665 - 6000",
        right_latex: "2665",
        sub_steps: [],
      },
    ],
  };
  const stepAnti = {
    kind: "Initial",
    description: "Cari antiturunan $F(x)$ dari aturan integrasi dasar",
    left_latex: "F(x)",
    right_latex: "3x^{3} - 3x^{2} - 2x",
    sub_steps: [],
  };
  const stepFrac = {
    kind: "DivideByCoefficient",
    description: "Bagi kedua ruas dengan $2$",
    left_latex: "y",
    right_latex: "\\frac{x + 1}{x - 2}",
    sub_steps: [],
  };
  const stepHasil = {
    kind: "Conclude",
    description: "Nilai integral tentu (akurasi tinggi)",
    left_latex: "\\text{Hasil}",
    right_latex: "40",
    sub_steps: [],
  };
  const stepPendekatan = {
    kind: "CombineLikeTerms",
    description: "Hitung luas dengan kuadratur adaptif",
    left_latex: "\\text{Pendekatan}",
    right_latex: "40",
    sub_steps: [],
  };
  const stepMul = {
    kind: "CombineLikeTerms",
    description: "Hitung pangkat dan perkalian",
    left_latex: "3 \\cdot 2^{3}",
    right_latex: "24",
    sub_steps: [],
  };

  // 1. formatSingleStepForCopy MUST return pure math formula ONLY (never description, never `:`)
  assert.equal(stepCopyMod.formatSingleStepForCopy(step1, "readable"), "8665 - 6954 = x");
  assert.equal(stepCopyMod.formatSingleStepForCopy(step1, "latex"), "8665 - 6954 = x");
  assert.equal(stepCopyMod.formatSingleStepForCopy(step2, "readable"), "1711 = x");
  assert.equal(stepCopyMod.formatSingleStepForCopy(step2, "latex"), "1711 = x");
  assert.equal(stepCopyMod.formatSingleStepForCopy(stepAnti, "readable"), "F(x) = 3x^3 - 3x^2 - 2x");
  assert.equal(stepCopyMod.formatSingleStepForCopy(stepAnti, "latex"), "F(x) = 3x^{3} - 3x^{2} - 2x");
  assert.equal(stepCopyMod.formatSingleStepForCopy(stepFrac, "readable"), "y = (x + 1)/(x - 2)");
  assert.equal(stepCopyMod.formatSingleStepForCopy(stepFrac, "latex"), "y = \\frac{x + 1}{x - 2}");
  assert.equal(stepCopyMod.formatSingleStepForCopy(stepMul, "readable"), "3 * 2^3 = 24");

  // Strips non-formula prose prefixes (`\text{Hasil} = 40` -> `40`, `\text{Pendekatan} = 40` -> `40`)
  assert.equal(stepCopyMod.formatSingleStepForCopy(stepHasil, "readable"), "40");
  assert.equal(stepCopyMod.formatSingleStepForCopy(stepHasil, "latex"), "40");
  assert.equal(stepCopyMod.formatSingleStepForCopy(stepPendekatan, "readable"), "40");

  for (const s of [step1, step2, stepAnti, stepFrac, stepHasil, stepPendekatan, stepMul]) {
    const r = stepCopyMod.formatSingleStepForCopy(s, "readable");
    const l = stepCopyMod.formatSingleStepForCopy(s, "latex");
    assert.ok(!r.includes(":") && !l.includes(":"), `Single-step copy must not leak ':' prose: ${r} | ${l}`);
    assert.ok(!/[<>]/.test(r) && !r.includes("= ="), `Single-step copy must be clean: ${r}`);
  }

  // 2. formatAllStepsForCopy keeps numbered descriptions + readable formulas for documents/notes
  const allTxt = stepCopyMod.formatAllStepsForCopy("Kesetaraan Kedua Ruas", [step1, step2, stepAnti]);
  assert.ok(allTxt.startsWith("Kesetaraan Kedua Ruas\n1. Persamaan awal"));
  assert.ok(allTxt.includes("2. Sederhanakan ruas kiri terlebih dulu: 1711 = x"));
  assert.ok(allTxt.includes("3. Cari antiturunan F(x) dari aturan integrasi dasar: F(x) = 3x^3 - 3x^2 - 2x"));
  assert.ok(!allTxt.includes("<span") && !allTxt.includes("= ="));

  // 3. stepPlayer renders per-step copy buttons & compact Copy-All button without altering data-step-idx
  const rowsHtml = stepPlayerMod.renderStepRowsHtml([step1, step2], { indexed: true });
  assert.ok(rowsHtml.includes('data-step-idx="0"') && rowsHtml.includes('data-step-idx="1"'));
  assert.ok(rowsHtml.includes('data-step-item-copy="1"'));
  assert.ok(rowsHtml.includes('aria-label="Salin langkah 1"'));
  assert.ok(rowsHtml.includes('aria-label="Salin langkah 2"'));
  assert.ok(rowsHtml.includes('data-sp-sub-toggle="1"'));

  const playerHtml = stepPlayerMod.wrapWithStepPlayer(2, rowsHtml, false);
  assert.ok(playerHtml.includes('data-sp-copy-all="1"'));
  assert.ok(playerHtml.includes('title="Salin semua langkah"'));
});

test("boardCameraPerf & inkRenderer: 1x rAF coalescing, 120ms is-camera-moving settle, zero-reflow dimension cache, and fast branch stroke", () => {
  // 1. CameraFrameCoalescer: 10 rapid pan events in 1 frame commit EXACTLY once with the latest camera
  const rafQueue = [];
  const commits = [];
  const coalescer = new cameraPerfMod.CameraFrameCoalescer(
    (cam, inter) => commits.push({ cam, inter }),
    (cb) => {
      rafQueue.push(cb);
      return rafQueue.length;
    },
    () => {},
  );
  for (let i = 1; i <= 10; i++) {
    coalescer.enqueue({ originX: 100 + i * 12, originY: 200 - i * 5, scale: 56, minScale: 20, maxScale: 120 }, true);
  }
  assert.equal(rafQueue.length, 1, "10 pan events in one frame must schedule only 1 rAF");
  assert.equal(commits.length, 0, "must not commit synchronously before rAF");
  rafQueue[0](16.6);
  assert.equal(commits.length, 1, "must commit exactly once on rAF");
  assert.equal(commits[0].cam.originX, 220);
  assert.equal(commits[0].cam.originY, 150);

  // 2. CameraMotionStateManager: toggles .is-camera-moving & auto-clears after 120ms idle
  const cls = new Set();
  const mockRoot = {
    classList: {
      add: (c) => cls.add(c),
      remove: (c) => cls.delete(c),
      toggle: (c, f) => (f ? cls.add(c) : cls.delete(c)),
      contains: (c) => cls.has(c),
    },
  };
  let scheduledCb = null;
  let scheduledMs = 0;
  let idleCount = 0;
  const mgr = new cameraPerfMod.CameraMotionStateManager({
    rootEl: mockRoot,
    idleMs: 120,
    onIdle: () => { idleCount += 1; },
    setTimeoutFn: (cb, ms) => {
      scheduledCb = cb;
      scheduledMs = ms;
      return 1;
    },
    clearTimeoutFn: () => {},
  });
  mgr.markMoving();
  assert.equal(cls.has("is-camera-moving"), true);
  assert.equal(cls.has("is-viewport-interacting"), true);
  assert.equal(scheduledMs, 120);
  mgr.setDragging(true);
  assert.equal(cls.has("is-camera-dragging"), true);
  mgr.setDragging(false);
  assert.equal(cls.has("is-camera-dragging"), false);
  scheduledCb();
  assert.equal(cls.has("is-camera-moving"), false);
  assert.equal(cls.has("is-viewport-interacting"), false);
  assert.equal(idleCount, 1);

  // 3. CardDimensionCache: zero layout reads (`offsetWidth`/`offsetHeight`) during interactive pan/zoom
  let roCb = null;
  const cache = new cameraPerfMod.CardDimensionCache((cb) => {
    roCb = cb;
    return { observe() {}, unobserve() {}, disconnect() {} };
  });
  let layoutReadCount = 0;
  const mockEl = {
    get offsetWidth() {
      layoutReadCount += 1;
      return 340;
    },
    get offsetHeight() {
      layoutReadCount += 1;
      return 260;
    },
  };
  cache.observe("step:s1", mockEl, 320, 220);
  assert.equal(layoutReadCount, 2, "initial idle observe reads size once");
  // Simulate 60 interactive pan/zoom frames -> 0 layout reads!
  for (let f = 0; f < 60; f++) {
    const dim = cache.get("step:s1", mockEl, 320, 220, false);
    assert.deepEqual(dim, { w: 340, h: 260 });
  }
  assert.equal(layoutReadCount, 2, "60 interactive pan/zoom frames must trigger 0 offsetWidth/offsetHeight reads");
  // ResizeObserver updates cached dimensions automatically when card grows (e.g. Dari mana? expands)
  roCb([{ target: mockEl, borderBoxSize: [{ inlineSize: 380, blockSize: 420 }], contentRect: { width: 380, height: 420 } }]);
  assert.deepEqual(cache.get("step:s1", mockEl, 320, 220, false), { w: 380, h: 420 });
  assert.equal(layoutReadCount, 2, "ResizeObserver update requires 0 forced reflow reads");

  // 4. drawBoardBranchLinkOnCtx uses one consistent, lightweight 2-pass luminous style (zero pop-out flicker)
  const makeMockCtx = () => {
    const rec = { strokes: 0, fills: 0 };
    return {
      rec,
      save() {}, restore() {}, beginPath() {}, moveTo() {}, bezierCurveTo() {}, arc() {},
      stroke() { rec.strokes += 1; },
      fill() { rec.fills += 1; },
    };
  };
  const link = { id: "l1", x1: 0, y1: 0, cx1: 40, cy1: 0, cx2: 60, cy2: 80, x2: 100, y2: 80, color: "#38bdf8", glow: "rgba(56,189,248,0.2)" };
  const ctxA = makeMockCtx();
  inkRendererMod.drawBoardBranchLinkOnCtx(ctxA, link);
  assert.equal(ctxA.rec.strokes, 2, "unified connector must draw consistent 2-pass stroke (halo + core, no shadowBlur)");
});

test("CosmicTileCache & backdropSeed: cache hit, LRU eviction, clear on seed/theme change, and deterministic seed variation", () => {
  const makeSurface = (px) => ({
    width: px,
    height: px,
    getContext() {
      return {
        setTransform() {},
        clearRect() {},
      };
    },
  });

  // 1. Cache HIT on identical chunk key does not re-rasterize
  const cache = new cosmicTileCacheMod.CosmicTileCache(4, makeSurface);
  const k0 = { theme: "dark", seed: 101, chunkX: 0, chunkY: 0, tileRes: 1.5 };
  const s1 = cache.getOrRasterize(k0, () => {});
  const s2 = cache.getOrRasterize(k0, () => {});
  assert.ok(s1 && s1 === s2, "same tile key must return cached surface");
  assert.equal(cache.rasterCount, 1);
  assert.equal(cache.hitCount, 1);

  // 2. LRU eviction strictly caps size at maxEntries (4) and keeps recently touched tiles
  cache.getOrRasterize({ ...k0, chunkX: 1 }, () => {});
  cache.getOrRasterize({ ...k0, chunkX: 2 }, () => {});
  cache.getOrRasterize({ ...k0, chunkX: 3 }, () => {});
  // Touch (0,0) again so (1,0) becomes the oldest LRU entry
  cache.getOrRasterize(k0, () => {});
  cache.getOrRasterize({ ...k0, chunkX: 4 }, () => {});
  assert.equal(cache.size, 4, "LRU cache must never exceed maxEntries");
  assert.equal(cache.has(cosmicTileCacheMod.makeCosmicTileKey(k0)), true, "recently used tile must stay cached");
  assert.equal(
    cache.has(cosmicTileCacheMod.makeCosmicTileKey({ ...k0, chunkX: 1 })),
    false,
    "least-recently-used tile must be evicted",
  );

  // 3. clear() on seed or theme change forces regeneration
  const beforeClearRasters = cache.rasterCount;
  cache.clear();
  assert.equal(cache.size, 0);
  cache.getOrRasterize({ ...k0, theme: "light" }, () => {});
  assert.equal(cache.rasterCount, beforeClearRasters + 1, "clear() must trigger fresh rasterization");

  // 4. VRAM-safe tile resolution cap & safe null fallback when offscreen 2D is unavailable
  assert.equal(cosmicTileCacheMod.resolveCosmicTileRes(1), 1.0);
  assert.equal(cosmicTileCacheMod.resolveCosmicTileRes(2), 1.5);
  assert.equal(cosmicTileCacheMod.resolveCosmicTileRes(3), 1.0);
  const nullCache = new cosmicTileCacheMod.CosmicTileCache(4, () => null);
  assert.equal(nullCache.getOrRasterize(k0, () => {}), null);

  // 5. Persistent backdropSeed round-trip & deterministic variation across 2 distinct seeds
  const mem = new Map();
  const mockStore = {
    getItem: (k) => mem.get(k) ?? null,
    setItem: (k, v) => mem.set(k, String(v)),
  };
  const seedA = cosmicTileCacheMod.loadBackdropSeed(cosmicMod.COSMIC_DEFAULT_WORLD_SEED, mockStore);
  assert.equal(seedA, cosmicMod.COSMIC_DEFAULT_WORLD_SEED);
  const seedB = cosmicTileCacheMod.generateNextBackdropSeed(seedA);
  assert.notEqual(seedB, seedA, "generateNextBackdropSeed must produce a fresh seed");
  cosmicTileCacheMod.saveBackdropSeed(seedB, mockStore);
  assert.equal(cosmicTileCacheMod.loadBackdropSeed(seedA, mockStore), seedB);

  const sigA = cosmicMod.describeCosmicTileSignature(0, 0, seedA);
  const sigB = cosmicMod.describeCosmicTileSignature(0, 0, seedB);
  assert.notEqual(sigA, sigB, "2 different backdrop seeds must produce different procedural tile layouts");
});

test("Frame-Budgeted Tile Rasterization: max 1 new tile per frame, returns hasPendingTiles until viewport complete", () => {
  const noopGrad = () => ({ addColorStop() {} });
  const makeMockCtx = () => ({
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    lineCap: "butt",
    globalCompositeOperation: "source-over",
    drawCalls: 0,
    setTransform() {},
    clearRect() {},
    fillRect() {},
    save() {},
    restore() {},
    translate() {},
    scale() {},
    beginPath() {},
    moveTo() {},
    lineTo() {},
    arc() {},
    ellipse() {},
    fill() {},
    stroke() {},
    setLineDash() {},
    createLinearGradient: noopGrad,
    createRadialGradient: noopGrad,
    drawImage() {
      this.drawCalls += 1;
    },
  });
  const makeSurface = (px) => ({
    width: px,
    height: px,
    getContext() {
      return makeMockCtx();
    },
  });

  const cache = new cosmicTileCacheMod.CosmicTileCache(24, makeSurface);
  const mainCtx = makeMockCtx();
  const baseParams = {
    ctx: mainCtx,
    width: 1280,
    height: 800,
    originX: 640,
    originY: 400,
    scale: 56,
    isDark: false,
    palette: null,
    worldSeed: 123456,
    includeLandmarks: true,
    dpr: 1,
    tileCache: cache,
    maxNewTilesPerFrame: 1,
  };

  // Frame 1: viewport spans 6 tiles (3x2), budget allows strictly 1 new tile -> hasPendingTiles === true
  const r1 = cosmicMod.drawCosmicInfiniteChunks(baseParams);
  assert.equal(r1.newTilesRasterized, 1, "Frame 1 must rasterize at most 1 new tile");
  assert.equal(r1.hasPendingTiles, true, "Frame 1 must report pending tiles when >1 tiles visible");
  assert.equal(cache.rasterCount, 1);

  // Pump frames until complete; each frame must rasterize <= 1 tile
  let frames = 1;
  let last = r1;
  while (last.hasPendingTiles && frames < 16) {
    last = cosmicMod.drawCosmicInfiniteChunks(baseParams);
    assert.ok(last.newTilesRasterized <= 1, `Frame ${frames + 1} exceeded 1-tile budget: ${last.newTilesRasterized}`);
    frames += 1;
  }
  assert.equal(last.hasPendingTiles, false, "All visible tiles must finish rasterizing");
  assert.ok(cache.rasterCount >= 6, `Expected >=6 tiles cached for 1280x800, got ${cache.rasterCount}`);

  // Steady-state frame: 0 new rasters, all tiles drawn from cache via drawImage
  const steady = cosmicMod.drawCosmicInfiniteChunks(baseParams);
  assert.equal(steady.newTilesRasterized, 0, "Steady-state pan within cached tiles must rasterize 0 new tiles");
  assert.equal(steady.hasPendingTiles, false);
  assert.ok(steady.cachedTilesDrawn >= 6, "Steady-state frame must draw all visible tiles from cache");
});

test("Single World Stage 1:1 projection: stage + static card transform match worldToScreen across 0.35x..2.20x zoom", () => {
  const baseScale = boardCameraMod.BOARD_BASE_SCALE_PX;
  const parseTranslateScale = (str) => {
    const m = /translate3d\((-?[\d.]+)px,\s*(-?[\d.]+)px,\s*0\)(?:\s*scale\(([\d.]+)\))?/.exec(str);
    assert.ok(m, `Invalid transform format: ${str}`);
    return { x: Number(m[1]), y: Number(m[2]), z: m[3] ? Number(m[3]) : 1 };
  };

  for (const zoom of [0.35, 1.0, 1.45, 2.2]) {
    const cam = { originX: 412.5, originY: 287.25, scale: baseScale * zoom, baseScale };
    const stageTf = parseTranslateScale(cameraPerfMod.computeWorldStageTransform(cam));
    assert.ok(Math.abs(stageTf.z - zoom) < 1e-4, `Stage zoom mismatch at ${zoom}x`);

    for (const [wx, wy] of [
      [-6.5, 4.25],
      [0, 0],
      [8.75, -3.5],
    ]) {
      // Static card local transform NEVER includes scale() and NEVER changes when camera pans/zooms
      const cardTfStr = cameraPerfMod.computeCardWorldTransform(wx, wy, baseScale);
      assert.equal(cardTfStr.includes("scale("), false, "Card local transform must not carry per-card scale");
      const cardTf = parseTranslateScale(cardTfStr);

      const composedScreenX = stageTf.x + stageTf.z * cardTf.x;
      const composedScreenY = stageTf.y + stageTf.z * cardTf.y;
      const expectedScreenX = cam.originX + wx * cam.scale;
      const expectedScreenY = cam.originY - wy * cam.scale;

      assert.ok(
        Math.abs(composedScreenX - expectedScreenX) < 0.05,
        `X projection drift at zoom=${zoom}: got ${composedScreenX}, expected ${expectedScreenX}`,
      );
      assert.ok(
        Math.abs(composedScreenY - expectedScreenY) < 0.05,
        `Y projection drift at zoom=${zoom}: got ${composedScreenY}, expected ${expectedScreenY}`,
      );

      // Inverse screenToWorldStageLocal roundtrip for drag positioning
      const local = cameraPerfMod.screenToWorldStageLocal(cam, expectedScreenX, expectedScreenY);
      assert.ok(Math.abs(local.x - cardTf.x) < 0.05);
      assert.ok(Math.abs(local.y - cardTf.y) < 0.05);
    }
  }
});

test("Soft Daylight Light Mode polish: WCAG >= 4.5:1 on all Light pairs and zero Dark Mode overrides", () => {
  const polishCss = fs.readFileSync(path.join(appDir, "src", "styles", "16-soft-daylight-polish.css"), "utf8");
  assert.ok(polishCss.includes(".board-world-stage"), "Single World Stage class must be defined");
  assert.ok(polishCss.includes("contain: layout style"), ".step-row layout containment must be defined");
  assert.equal(
    /\[data-theme="dark"\]\s*\{/.test(polishCss),
    false,
    "Soft Daylight stylesheet must never override [data-theme=\"dark\"]",
  );

  const hexToLum = (hex) => {
    const clean = hex.replace("#", "");
    const rgb = [0, 2, 4].map((i) => {
      const c = Number.parseInt(clean.slice(i, i + 2), 16) / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
  };
  const contrast = (fg, bg) => {
    const l1 = hexToLum(fg);
    const l2 = hexToLum(bg);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  };

  const pairs = [
    ["Topbar ink on soft light surface", "#1e293b", "#f4f6f9"],
    ["Card primary ink on elevated card", "#1e293b", "#fafbfd"],
    ["Muted ink on elevated card", "#475569", "#fafbfd"],
    ["Muted ink on soft daylight canvas", "#475569", "#e6ebf1"],
    ["Primary active button ink", "#ffffff", "#2563eb"],
    ["Primary hover button ink", "#ffffff", "#1d4ed8"],
    ["Pastel active chip ink", "#1e40af", "#e0ecff"],
  ];
  for (const [label, fg, bg] of pairs) {
    const ratio = contrast(fg, bg);
    assert.ok(ratio >= 4.5, `${label} (${fg} on ${bg}) contrast ${ratio.toFixed(2)}:1 < 4.5:1`);
  }
});

test("LOC Guard: all source files strictly <= 1,500 LOC (with frozen zero-growth ratchet on pre-existing legacy monoliths)", () => {
  const repoRoot = path.resolve(appDir, "..");
  const MAX_LOC = 1500;
  // Pre-existing legacy monoliths predating v0.3.2 Tahap 2, frozen at exact current ceiling so they can NEVER grow.
  const LEGACY_RATCHET_CEILINGS = {
    "crates/mathra-core/src/expr.rs": 4890,
    "crates/mathra-core/src/system.rs": 2519,
    "crates/mathra-core/src/inequality.rs": 2372,
    "crates/mathra-core/src/human_methods.rs": 2043,
    "app/src/explainer.ts": 4657,
    "app/src/ui/practiceSector.ts": 3608,
    "app/src/svg/algebraMatrix.ts": 1903,
    "app/src/bridge.ts": 1785,
  };

  function walk(dir, ext, out = []) {
    if (!fs.existsSync(dir)) return out;
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) walk(full, ext, out);
      else if (ent.isFile() && ent.name.endsWith(ext)) out.push(full);
    }
    return out;
  }

  const files = [
    ...walk(path.join(repoRoot, "crates", "mathra-core", "src"), ".rs"),
    ...walk(path.join(repoRoot, "app", "src"), ".ts"),
    ...walk(path.join(repoRoot, "app", "src", "styles"), ".css"),
  ];
  assert.ok(files.length >= 60, `Expected >= 60 source files scanned by LOC Guard, got ${files.length}`);

  const violations = [];
  for (const full of files) {
    const rel = path.relative(repoRoot, full).replace(/\\/g, "/");
    const content = fs.readFileSync(full, "utf8");
    const loc = content.length === 0 ? 0 : content.replace(/\r?\n$/, "").split(/\r?\n/).length;
    const ceiling = LEGACY_RATCHET_CEILINGS[rel] ?? MAX_LOC;
    if (loc > ceiling) {
      violations.push(`${rel}: ${loc} LOC (limit ${ceiling})`);
    }
    // Enforce < 1,000 LOC strictly for new v0.3.2 proof/ and piecewise/ modules
    if ((rel.startsWith("crates/mathra-core/src/proof/") || rel.startsWith("crates/mathra-core/src/piecewise/")) && loc >= 1000) {
      violations.push(`${rel}: ${loc} LOC (new module limit < 1000)`);
    }
  }
  assert.deepEqual(violations, [], `LOC Guard violations:\n${violations.join("\n")}`);
});

test.after(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});
