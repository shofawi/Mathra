// Detektor 2 lapis untuk memilih 1 dari 18 pesawat kartu dan 1 dari 16 pabrik solver.
import { classifyCardShape, type CardVisualShape } from "../boardTheme";
import {
  CARD_TOPIC_PARENT,
  SOLVER_TOPIC_PARENT,
  type CardSkinKey,
  type CardTopicShape,
  type SolverBaseKey,
  type SolverSkinKey,
  type SolverTopicKey,
} from "./types";

export interface ClassifiedCardSkin {
  key: CardSkinKey;
  parentShape: CardVisualShape;
  isTopicSpecial: boolean;
}

export function parentShapeOf(key: CardSkinKey): CardVisualShape {
  if (key in CARD_TOPIC_PARENT) {
    return CARD_TOPIC_PARENT[key as CardTopicShape];
  }
  return key as CardVisualShape;
}

// Kenali spesialisasi bab (Lapis 2) lebih dulu, lalu jatuh ke 8 kelas induk (Lapis 1).
export function classifyCardSkinKey(
  block: { expression: string; is_note?: boolean; is_answer?: boolean },
  ev?: { is_matrix?: boolean; is_system?: boolean; status?: string } | null,
): ClassifiedCardSkin {
  const parentShape = classifyCardShape(block, ev);
  if (parentShape === "note" || parentShape === "answer" || parentShape === "matrix") {
    return { key: parentShape, parentShape, isTopicSpecial: false };
  }

  const expr = (block.expression || "").trim();
  const low = expr.toLowerCase();

  // 1. Himpunan & Diagram Venn
  if (/^venn\s*\(/i.test(expr)) {
    return { key: "venn", parentShape: CARD_TOPIC_PARENT.venn, isTopicSpecial: true };
  }

  // 2. Program Linear 2D
  if (/^(?:proglin|linearprog)\s*\(/i.test(expr)) {
    return { key: "proglin", parentShape: CARD_TOPIC_PARENT.proglin, isTopicSpecial: true };
  }

  // 3. Sistem Persamaan SPLDV / SPLTV (tetap memakai Flagship)
  if (parentShape === "system") {
    return { key: "system", parentShape: "system", isTopicSpecial: false };
  }

  // 4. Geometri 2D, Transformasi, Sudut Lingkaran, dan Kesebangunan
  if (/^(?:translasi|refleksi|rotasi|dilatasi|sudutlingkaran|sebangun)\s*\(/i.test(expr)) {
    return { key: "geometry", parentShape: CARD_TOPIC_PARENT.geometry, isTopicSpecial: true };
  }

  // 5. Kalkulus & ODE (integral, limit, turunan, persamaan diferensial)
  if (
    /^\s*(?:y'|dy\/dx|\\frac\{dy\}\{dx\})\s*=/.test(expr) ||
    /\\(?:int|lim|frac\{d\}\{d[a-zA-Z]\})/.test(expr) ||
    /\bd\/d[a-z]\b/i.test(expr)
  ) {
    return { key: "calculus", parentShape: CARD_TOPIC_PARENT.calculus, isTopicSpecial: true };
  }

  // 6. Biner, Oktal, Heksa, Bitwise, dan Tabel Kebenaran Logika
  if (
    /^(?:truth|tabelkebenaran|bin|oct|hex|dec|base)\s*\(/i.test(expr) ||
    /\b0[bxo][0-9a-f_]+\b/i.test(expr) ||
    /\b(?:xor|and|or|shl|shr)\b/i.test(expr)
  ) {
    return { key: "radix", parentShape: CARD_TOPIC_PARENT.radix, isTopicSpecial: true };
  }

  // 7. Peluang (Binomial, Bayes, Kombinatorika) & Bilangan Kompleks Argand
  if (
    /^(?:binomial|bayes|kompleks|argand|ncr|npr|pascal)\s*\(/i.test(expr) ||
    /\d+!\s*\/\s*\d+!/.test(expr)
  ) {
    return { key: "probability", parentShape: CARD_TOPIC_PARENT.probability, isTopicSpecial: true };
  }

  // 8. Perbandingan, Skala, Jam Analog, Diagram 360, dan Persen (SD)
  if (
    /^(?:senilai|berbalik|skala|jam|diagram)\s*\(/i.test(expr) ||
    /\d\s*\\?%/.test(expr)
  ) {
    return { key: "ratio", parentShape: CARD_TOPIC_PARENT.ratio, isTopicSpecial: true };
  }

  // 9. Trigonometri (sin, cos, tan, invers trigo)
  if (/\b(?:a?sin|a?cos|a?tan|sec|csc|cot)\b/i.test(low)) {
    return { key: "trig", parentShape: CARD_TOPIC_PARENT.trig, isTopicSpecial: true };
  }

  // 10. Persamaan & Pertidaksamaan Kuadrat (pangkat 2 pada variabel)
  if (
    parentShape === "equation" &&
    /[a-zA-Z]\s*\^\s*\{?\s*2\s*\}?/.test(expr)
  ) {
    return { key: "quadratic", parentShape: CARD_TOPIC_PARENT.quadratic, isTopicSpecial: true };
  }

  // 11. Pecahan & Desimal murni (tanpa variabel persamaan/fungsi)
  if (
    parentShape === "op" &&
    (/\\frac\s*\{|\b\d+\s*\/\s*\d+|\b\d+\.\d+\b|\\div\b/.test(expr)) &&
    !/[a-zA-Z]\s*\(/.test(expr)
  ) {
    return { key: "fraction", parentShape: CARD_TOPIC_PARENT.fraction, isTopicSpecial: true };
  }

  return { key: parentShape, parentShape, isTopicSpecial: false };
}

export interface ClassifiedSolverSkin {
  key: SolverSkinKey;
  parentFactory: SolverBaseKey;
  isTopicSpecial: boolean;
}

export function parentSolverOf(key: SolverSkinKey): SolverBaseKey {
  if (key in SOLVER_TOPIC_PARENT) {
    return SOLVER_TOPIC_PARENT[key as SolverTopicKey];
  }
  return key as SolverBaseKey;
}

// Cocokkan judul/isi kartu solver ke 1 dari 16 pabrik (10 spesialis Lapis 2 + 6 dasar Lapis 1).
export function classifySolverSkinKey(title: string, bodyHint = ""): ClassifiedSolverSkin {
  const text = `${title || ""} ${bodyHint || ""}`.toLowerCase();

  // 1. Pusat Server Superkomputer (biner, heksa, oktal, radix, bitwise, tabel kebenaran)
  if (/\b(biner|heksa|hex|oktal|radix|bitwise|tabel kebenaran|two's complement|konversi basis)\b/.test(text)) {
    return { key: "server", parentFactory: "server", isTopicSpecial: false };
  }

  // 2. Bengkel Jam & Tangga Satuan (sudut jam, skala peta, perbandingan, konversi satuan)
  if (/\b(jam analog|sudut jam|skala peta|perbandingan|tangga satuan|konversi satuan|satuan)\b/.test(text)) {
    return { key: "chronometer", parentFactory: SOLVER_TOPIC_PARENT.chronometer, isTopicSpecial: true };
  }

  // 3. Studio Cermin & Fase Argand (komposisi, fungsi invers, transformasi 2D, bilangan kompleks)
  if (/\b(komposisi|fungsi invers|transformasi geometri|translasi|refleksi|rotasi|dilatasi|kompleks|argand|euler)\b/.test(text)) {
    return { key: "optics", parentFactory: SOLVER_TOPIC_PARENT.optics, isTopicSpecial: true };
  }

  // 4. Kilang Filter Himpunan & DHP (diagram Venn, himpunan, program linear, titik pojok)
  if (/\b(venn|himpunan|program linear|titik pojok|daerah layak|dhp)\b/.test(text)) {
    return { key: "vennlab", parentFactory: SOLVER_TOPIC_PARENT.vennlab, isTopicSpecial: true };
  }

  // 5. Lab Probabilitas & Pohon Bayes (binomial, bayes, peluang, kombinatorika, diagram lingkaran)
  if (/\b(binomial|bayes|peluang|kombinatorika|permutasi|kombinasi|diagram lingkaran)\b/.test(text)) {
    return { key: "probability", parentFactory: SOLVER_TOPIC_PARENT.probability, isTopicSpecial: true };
  }

  // 6. Menara Deret & Sigma (barisan, deret, sigma, produk, faktorial)
  if (/\b(barisan|deret|sigma|produk|faktorial|aritmetika|geometri)\b/.test(text) && !/\btransformasi geometri\b/.test(text)) {
    return { key: "conveyor", parentFactory: SOLVER_TOPIC_PARENT.conveyor, isTopicSpecial: true };
  }

  // 7. Bendungan Pias Integral (integral, antiturunan, teorema dasar kalkulus, riemann, gauss-kronrod, rk4, diferensial)
  if (/\b(integral|antiturunan|teorema dasar|riemann|gauss-kronrod|runge-kutta|rk4|diferensial)\b/.test(text)) {
    return { key: "hydro", parentFactory: SOLVER_TOPIC_PARENT.hydro, isTopicSpecial: true };
  }

  // 8. Reaktor Matriks & Eigen (eigen, lu, svd, gram-schmidt, determinan, invers matriks, matriks)
  if (/\b(eigen|dekomposisi lu|svd|gram-schmidt|invers matriks|determinan|transpose|matriks)\b/.test(text) && !/\bgauss-jordan|cramer\b/.test(text)) {
    return { key: "reactor", parentFactory: SOLVER_TOPIC_PARENT.reactor, isTopicSpecial: true };
  }

  // 9. Tanur Parabola (kuadrat, pemfaktoran, kuadrat sempurna, rumus abc, diskriminan, newton-raphson)
  if (/\b(kuadrat|pemfaktoran|kuadrat sempurna|rumus abc|diskriminan|newton-raphson)\b/.test(text)) {
    return { key: "forge", parentFactory: SOLVER_TOPIC_PARENT.forge, isTopicSpecial: true };
  }

  // 10. Kilang Pecah Faktor (pohon faktor, prima, sengkedan, fpb, kpk, modulo, euclid)
  if (/\b(pohon faktor|prima|sengkedan|fpb|kpk|modulo|euclid)\b/.test(text)) {
    return { key: "quarry", parentFactory: SOLVER_TOPIC_PARENT.quarry, isTopicSpecial: true };
  }

  // 11. Pabrik Cetak Kisi / Foundry (lattice, metode kisi, perkalian kotak, pecahan, persen, desimal)
  if (/\b(lattice|metode kisi|perkalian kotak|pecahan|persen|desimal)\b/.test(text)) {
    return { key: "foundry", parentFactory: SOLVER_TOPIC_PARENT.foundry, isTopicSpecial: true };
  }

  // 12. Menara Radar & Kompas (trigonometri, lingkaran satuan, sudut lingkaran, kesebangunan, pythagoras, vektor)
  if (/\b(trigonometri|lingkaran satuan|sudut lingkaran|kesebangunan|sebangun|pythagoras|vektor)\b/.test(text)) {
    return { key: "radar", parentFactory: "radar", isTopicSpecial: false };
  }

  // 13. Turbin Gelombang (turunan, limit, l'hopital, kalkulus)
  if (/\b(turunan|limit|l'h|hopital|kalkulus)\b/.test(text)) {
    return { key: "turbine", parentFactory: "turbine", isTopicSpecial: false };
  }

  // 14. Pembangkit Inti Grid (spldv, spltv, eliminasi, substitusi, campuran, cramer, gauss-jordan, obe)
  if (/\b(spldv|spltv|eliminasi|substitusi|campuran|cramer|gauss-jordan|obe|sistem)\b/.test(text)) {
    return { key: "gridcore", parentFactory: "gridcore", isTopicSpecial: false };
  }

  // 15. Pabrik Neraca (pindah ruas, kesetaraan, linear, pertidaksamaan, logaritma, eksponen, nyatakan)
  if (/\b(pindah ruas|kesetaraan|linear|pertidaksamaan|logaritma|eksponen|nyatakan|akar)\b/.test(text)) {
    return { key: "balance", parentFactory: "balance", isTopicSpecial: false };
  }

  // 16. Pabrik Perakitan (porogapit, perkalian bersusun, kabataku, default)
  return { key: "assembly", parentFactory: "assembly", isTopicSpecial: false };
}
