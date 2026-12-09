export type FormulaCategory =
  | "dasar"
  | "aljabar"
  | "kalkulus"
  | "geometri"
  | "trigo"
  | "matriks"
  | "lanjutan"
  | "custom";

export type EducationLevel = "sd" | "smp" | "sma" | "kuliah";
export type EducationLevelFilter = "all" | EducationLevel;
export type FormulaSortMode = "level_asc" | "level_desc" | "topic";

export interface FormulaItem {
  id: string;
  title: string;
  category: FormulaCategory;
  level: EducationLevel;
  expression: string;
  note?: string;
  isCustom?: boolean;
}

export const EDUCATION_LEVELS: { id: EducationLevelFilter; label: string; shortLabel: string }[] = [
  { id: "all", label: "Semua jenjang", shortLabel: "Semua" },
  { id: "sd", label: "SD", shortLabel: "SD" },
  { id: "smp", label: "SMP", shortLabel: "SMP" },
  { id: "sma", label: "SMA", shortLabel: "SMA" },
  { id: "kuliah", label: "Kuliah", shortLabel: "Kuliah" },
];

export const EDUCATION_LEVEL_RANK: Record<EducationLevel, number> = {
  sd: 0,
  smp: 1,
  sma: 2,
  kuliah: 3,
};

export const EDUCATION_LEVEL_LABEL: Record<EducationLevel, string> = {
  sd: "SD",
  smp: "SMP",
  sma: "SMA",
  kuliah: "Kuliah",
};

export const FORMULA_CATEGORIES: { id: FormulaCategory; label: string }[] = [
  { id: "dasar", label: "Dasar" },
  { id: "aljabar", label: "Aljabar" },
  { id: "kalkulus", label: "Kalkulus" },
  { id: "geometri", label: "Geometri" },
  { id: "trigo", label: "Trigo & Log" },
  { id: "matriks", label: "Matriks & Deret" },
  { id: "lanjutan", label: "Lanjutan" },
  { id: "custom", label: "Rumus saya" },
];

export const BUILTIN_FORMULAS: FormulaItem[] = [
  // Dasar
  {
    id: "f_poro",
    title: "Pembagian bersusun",
    category: "dasar",
    level: "sd",
    expression: "125 / 5",
    note: "Bisa pilih porogapit sisa, desimal, atau FPB",
  },
  {
    id: "f_mul",
    title: "Perkalian bersusun & kisi",
    category: "dasar",
    level: "sd",
    expression: "23 * 14",
    note: "Bisa cara bersusun, kotak kisi (lattice), atau distributif",
  },
  {
    id: "f_senilai",
    title: "Perbandingan senilai",
    category: "dasar",
    level: "sd",
    expression: "senilai(3 -> 12000, 5 -> ?)",
    note: "Visual kali silang dan nilai satuan",
  },
  {
    id: "f_berbalik",
    title: "Perbandingan berbalik nilai",
    category: "dasar",
    level: "sd",
    expression: "berbalik(6 -> 10, 4 -> ?)",
    note: "Visual kali sejajar untuk soal waktu dan pekerja",
  },
  {
    id: "f_skala",
    title: "Skala peta (JP, S, JS)",
    category: "dasar",
    level: "sd",
    expression: "skala(1:500000, 4cm)",
    note: "Cari jarak sebenarnya, jarak peta, atau rasio skala",
  },
  {
    id: "f_jam_sudut",
    title: "Sudut jam analog",
    category: "dasar",
    level: "sd",
    expression: "jam(03:30)",
    note: "Jam analog interaktif dengan sudut terkecil dan refleks",
  },
  {
    id: "f_pie_sd",
    title: "Diagram lingkaran 360°",
    category: "dasar",
    level: "sd",
    expression: "diagram(Matematika:12, IPA:8, Bahasa:10, Seni:6)",
    note: "Hitung pecahan, persen 100%, dan sudut 360° secara otomatis",
  },
  {
    id: "f_frac",
    title: "Jumlah pecahan",
    category: "dasar",
    level: "sd",
    expression: "\\frac{2}{3} + \\frac{1}{6}",
    note: "Hasil eksak dalam bentuk pecahan paling sederhana",
  },
  {
    id: "f_kabataku",
    title: "Operasi hitung campuran",
    category: "dasar",
    level: "sd",
    expression: "5 + 3 * 2^2",
    note: "Urutan pangkat, perkalian, lalu penjumlahan",
  },
  {
    id: "f_sub_borrow",
    title: "Pengurangan pinjam beruntun",
    category: "dasar",
    level: "sd",
    expression: "502 - 168",
    note: "Visual coret pinjam saat melewati angka nol",
  },
  {
    id: "f_frac_div",
    title: "Pembagian pecahan",
    category: "dasar",
    level: "sd",
    expression: "\\frac{3}{4} \\div \\frac{2}{5}",
    note: "Balik pecahan pembagi lalu kalikan",
  },
  {
    id: "f_dec_col",
    title: "Desimal bersusun",
    category: "dasar",
    level: "sd",
    expression: "12.5 + 3.75",
    note: "Luruskan tanda koma dan tambahkan nol bantu",
  },
  {
    id: "f_dist_fac",
    title: "Faktor persekutuan",
    category: "dasar",
    level: "sd",
    expression: "7 * 18 + 7 * 12",
    note: "Tarik faktor yang sama keluar tanda kurung",
  },
  {
    id: "f_pct_disc",
    title: "Diskon persentase",
    category: "dasar",
    level: "sd",
    expression: "200 * (1 - 15\\%)",
    note: "Batang proporsi 100% dengan potongan diskon",
  },
  {
    id: "f_sengkedan_fpb",
    title: "Tabel sengkedan FPB",
    category: "dasar",
    level: "sd",
    expression: "gcd(24, 36)",
    note: "Bagi serentak dengan bilangan prima untuk mencari FPB dan KPK",
  },
  {
    id: "f_sengkedan_kpk",
    title: "Tabel sengkedan KPK",
    category: "dasar",
    level: "sd",
    expression: "lcm(12, 18)",
    note: "Kelipatan persekutuan terkecil dengan tabel sengkedan",
  },

  // Aljabar
  {
    id: "f_spldv",
    title: "Sistem 2 variabel (SPLDV)",
    category: "aljabar",
    level: "smp",
    expression: "2x + y = 10 ; x - y = 2",
    note: "Bisa eliminasi, substitusi, campuran, Cramer, atau OBE",
  },
  {
    id: "f_spltv",
    title: "Sistem 3 variabel (SPLTV)",
    category: "aljabar",
    level: "sma",
    expression: "x + y + z = 6 ; 2x - y + z = 3 ; x + 2y - z = 2",
    note: "Bisa aturan Cramer 3×3 atau OBE Gauss-Jordan",
  },
  {
    id: "f_lin",
    title: "Persamaan linear",
    category: "aljabar",
    level: "smp",
    expression: "2x + 5 = 5x - 4",
    note: "Bisa cara pindah ruas atau kesetaraan dua sisi",
  },
  {
    id: "f_quad_fac",
    title: "Kuadrat (akar bulat)",
    category: "aljabar",
    level: "smp",
    expression: "x^2 - 5x + 6 = 0",
    note: "Pemfaktoran, melengkapkan kuadrat sempurna, atau rumus ABC",
  },
  {
    id: "f_quad_rad",
    title: "Kuadrat (bentuk akar)",
    category: "aljabar",
    level: "smp",
    expression: "x^2 - 2 = 0",
    note: "Hasil akar eksak tanpa pembulatan desimal",
  },
  {
    id: "f_sqrt_simp",
    title: "Penjumlahan bentuk akar",
    category: "aljabar",
    level: "smp",
    expression: "2\\sqrt{3} + \\sqrt{12}",
    note: "Sederhanakan akar sejenis lalu gabungkan koefisiennya",
  },
  {
    id: "f_exp_law",
    title: "Sifat pangkat / eksponen",
    category: "aljabar",
    level: "smp",
    expression: "4^2 * 2^3",
    note: "Samakan basis bilangan lalu gabungkan pangkatnya",
  },
  {
    id: "f_sqrt_72",
    title: "Sederhana akar kuadrat",
    category: "aljabar",
    level: "smp",
    expression: "\\sqrt{72}",
    note: "Pasangkan faktor prima kembar lalu keluarkan dari akar",
  },
  {
    id: "f_rad_rat",
    title: "Rasionalisasi penyebut akar",
    category: "aljabar",
    level: "smp",
    expression: "\\frac{6}{\\sqrt{3}}",
    note: "Kalikan akar sekawan agar penyebut menjadi bilangan bulat",
  },
  {
    id: "f_ineq_lin",
    title: "Pertidaksamaan linear",
    category: "aljabar",
    level: "smp",
    expression: "-3x + 6 \\ge 0",
    note: "Tanda pertidaksamaan berbalik saat dibagi bilangan negatif",
  },
  {
    id: "f_ineq_quad",
    title: "Pertidaksamaan kuadrat",
    category: "aljabar",
    level: "sma",
    expression: "x^2 - 5x + 6 \\le 0",
    note: "Uji tanda plus dan minus antar selang akar",
  },
  {
    id: "f_smp_venn2",
    title: "Himpunan & Diagram Venn",
    category: "aljabar",
    level: "smp",
    expression: "venn(S={1,2,3,4,5,6,7,8}, A={1,2,3,4}, B={3,4,5,6})",
    note: "Irisan, gabungan, selisih, dan komplemen untuk 2 atau 3 lingkaran",
  },
  {
    id: "f_sma_proglin",
    title: "Program linear 2 variabel",
    category: "aljabar",
    level: "sma",
    expression: "proglin(max: 5*x + 4*y, x + y <= 6, 2*x + y <= 8)",
    note: "Gambar daerah himpunan penyelesaian dan uji titik pojok optimum",
  },
  {
    id: "f_sma_komposisi",
    title: "Fungsi komposisi (f ∘ g)(x)",
    category: "aljabar",
    level: "sma",
    expression: "komposisi(2*x + 3, x^2 - 1)",
    note: "Substitusi (f ∘ g)(x) sekaligus bandingkan dengan (g ∘ f)(x)",
  },
  {
    id: "f_sma_invers",
    title: "Fungsi invers pecahan linear",
    category: "aljabar",
    level: "sma",
    expression: "invers((2*x + 1)/(x - 3))",
    note: "Rumus eksak f⁻¹(x) dan grafik cermin terhadap garis y = x",
  },

  // Kalkulus
  {
    id: "f_fn_poly",
    title: "Fungsi kubik f(x)",
    category: "kalkulus",
    level: "sma",
    expression: "x^3 - 3x^2 + 2",
    note: "Bisa turunan 1, turunan 2, titik stasioner, atau integral",
  },
  {
    id: "f_diff_chain",
    title: "Turunan aturan rantai",
    category: "kalkulus",
    level: "sma",
    expression: "\\frac{d}{dx}(sin(2x) + x^3)",
    note: "Turunan simbolik langsung terhadap variabel x",
  },
  {
    id: "f_int_sub",
    title: "Integral substitusi u",
    category: "kalkulus",
    level: "sma",
    expression: "\\int \\frac{8x}{\\sqrt{x^2 + 5}} dx",
    note: "Substitusi otomatis dengan langkah pemisalan u dan du/dx",
  },
  {
    id: "f_int_parts",
    title: "Integral parsial (tabular)",
    category: "kalkulus",
    level: "kuliah",
    expression: "\\int (x^2 + 1)e^{2x} dx",
    note: "Integral parsial polinomial dengan eksponen atau trigonometri",
  },
  {
    id: "f_int_def",
    title: "Integral tentu polinomial",
    category: "kalkulus",
    level: "sma",
    expression: "\\int_{0}^{2} (3x^2 + 2x) dx",
    note: "Bisa Teorema Dasar Kalkulus eksak atau numerik Gauss-Kronrod",
  },
  {
    id: "f_int_gauss",
    title: "Integral Gauss (numerik)",
    category: "kalkulus",
    level: "kuliah",
    expression: "\\int_{0}^{1} exp(-x^2) dx",
    note: "Kuadratur 15 titik untuk fungsi tanpa antiturunan elementer",
  },
  {
    id: "f_lim_lhop",
    title: "Limit L'Hôpital (0/0)",
    category: "kalkulus",
    level: "kuliah",
    expression: "\\lim_{x \\to 0} \\frac{sin(x)}{x}",
    note: "Bentuk tak tentu 0/0 dengan aturan L'Hôpital",
  },
  {
    id: "f_lim_inf",
    title: "Limit tak hingga (x → ∞)",
    category: "kalkulus",
    level: "kuliah",
    expression: "\\lim_{x \\to \\infty} \\frac{3x^2 + 2x - 1}{x^2 - 5}",
    note: "Bandingkan pangkat tertinggi pembilang dan penyebut",
  },

  // Geometri
  {
    id: "f_pyth",
    title: "Teorema Pythagoras",
    category: "geometri",
    level: "smp",
    expression: "\\sqrt{3^2 + 4^2}",
    note: "Hitung sisi miring segitiga siku-siku",
  },
  {
    id: "f_circle_area",
    title: "Luas lingkaran",
    category: "geometri",
    level: "sd",
    expression: "\\pi * 7^2",
    note: "Ganti angka 7 sesuai panjang jari-jari",
  },
  {
    id: "f_dist",
    title: "Jarak dua titik",
    category: "geometri",
    level: "smp",
    expression: "\\sqrt{(4 - 1)^2 + (6 - 2)^2}",
    note: "Akar dari jumlah kuadrat selisih x dan y",
  },
  {
    id: "f_slope",
    title: "Gradien garis",
    category: "geometri",
    level: "smp",
    expression: "\\frac{6 - 2}{4 - 1}",
    note: "Perubahan vertikal y dibagi perubahan mendatar x",
  },
  {
    id: "f_smp_translasi",
    title: "Transformasi: Translasi 2D",
    category: "geometri",
    level: "smp",
    expression: "translasi((2, 3), (4, -1))",
    note: "Geser titik A oleh vektor translasi T(a, b)",
  },
  {
    id: "f_smp_refleksi",
    title: "Transformasi: Refleksi 2D",
    category: "geometri",
    level: "smp",
    expression: "refleksi((3, 4), y=x)",
    note: "Cerminkan terhadap sumbu x, y, y=x, y=-x, O, x=h, atau y=k",
  },
  {
    id: "f_smp_rotasi",
    title: "Transformasi: Rotasi 2D",
    category: "geometri",
    level: "smp",
    expression: "rotasi((3, 2), 90)",
    note: "Putar titik dengan sudut derajat terhadap pusat (0,0) atau (cx,cy)",
  },
  {
    id: "f_smp_dilatasi",
    title: "Transformasi: Dilatasi 2D",
    category: "geometri",
    level: "smp",
    expression: "dilatasi((2, -3), 3)",
    note: "Perbesar atau perkecil koordinat dengan faktor skala k",
  },
  {
    id: "f_smp_circle_ang",
    title: "Sudut pusat & keliling lingkaran",
    category: "geometri",
    level: "smp",
    expression: "sudutlingkaran(pusat=80)",
    note: "Sudut pusat = 2x sudut keliling dan sifat segi empat tali busur",
  },
  {
    id: "f_smp_sebangun",
    title: "Kesebangunan segitiga",
    category: "geometri",
    level: "smp",
    expression: "sebangun(6, 9, 4, ?)",
    note: "Cari sisi bersesuaian, faktor skala k, dan perbandingan luas k²",
  },

  // Trigonometri & Logaritma
  {
    id: "f_sin30_vis",
    title: "Sinus 30° (lingkaran satuan)",
    category: "trigo",
    level: "sma",
    expression: "sin(30)",
    note: "Aktifkan mode DEG di atas, lalu buka menu ⋮ → Visual lingkaran",
  },
  {
    id: "f_trig_id",
    title: "Identitas sinus kosinus",
    category: "trigo",
    level: "sma",
    expression: "sin(\\pi / 6)^2 + cos(\\pi / 6)^2",
    note: "Selalu bernilai 1 untuk sudut yang sama",
  },
  {
    id: "f_log",
    title: "Logaritma basis 10",
    category: "trigo",
    level: "sma",
    expression: "log(1000) + log(10)",
    note: "Penjumlahan logaritma dengan basis sepuluh",
  },
  {
    id: "f_log_sub",
    title: "Sifat pengurangan logaritma",
    category: "trigo",
    level: "sma",
    expression: "log(200) - log(2)",
    note: "Gabungkan argumen menjadi pembagian eksak",
  },
  {
    id: "f_ln",
    title: "Logaritma natural",
    category: "trigo",
    level: "sma",
    expression: "ln(e^3)",
    note: "Kebalikan dari fungsi eksponen basis e",
  },
  {
    id: "f_nth_root",
    title: "Akar pangkat tiga",
    category: "trigo",
    level: "smp",
    expression: "\\sqrt[3]{27}",
    note: "Klik ganda untuk mengganti pangkat akar dan angkanya",
  },

  // Matriks & Deret
  {
    id: "f_mat2",
    title: "Matriks 2×2",
    category: "matriks",
    level: "sma",
    expression: "\\begin{pmatrix}1 & 2 \\\\ 3 & 4\\end{pmatrix}",
    note: "Bisa hitung determinan atau invers matriks",
  },
  {
    id: "f_mat3",
    title: "Matriks 3×3",
    category: "matriks",
    level: "sma",
    expression: "\\begin{pmatrix}2 & 1 & 0 \\\\ 1 & 3 & 1 \\\\ 0 & 1 & 2\\end{pmatrix}",
    note: "Bisa hitung determinan memakai aturan Sarrus",
  },
  {
    id: "f_sum",
    title: "Deret sigma kuadrat",
    category: "matriks",
    level: "sma",
    expression: "\\sum_{i=1}^{5} i^2",
    note: "Penjumlahan kuadrat dari i = 1 sampai 5",
  },
  {
    id: "f_prod",
    title: "Perkalian faktorial",
    category: "matriks",
    level: "sma",
    expression: "\\prod_{k=1}^{5} k",
    note: "Hasil kali berurutan 1 × 2 × 3 × 4 × 5",
  },

  // Lanjutan (ODE, Numerik, Aljabar Linear, Peluang, Teori Bilangan)
  {
    id: "f_ode_decay",
    title: "ODE orde 1 (RK4)",
    category: "lanjutan",
    level: "kuliah",
    expression: "y' = -y",
    note: "Kondisi awal bawaan y(0) = 1 dengan medan arah",
  },
  {
    id: "f_ode_logistic",
    title: "ODE logistik (RK4)",
    category: "lanjutan",
    level: "kuliah",
    expression: "y' = y * (1 - y) ; y(0) = 0.5",
    note: "Atur kondisi awal setelah tanda titik koma",
  },
  {
    id: "f_newton",
    title: "Akar Newton-Raphson",
    category: "lanjutan",
    level: "kuliah",
    expression: "cos(x) = x",
    note: "Cari akar persamaan transendental dengan iterasi garis singgung",
  },
  {
    id: "f_eigen_mat",
    title: "Nilai eigen & SVD",
    category: "lanjutan",
    level: "kuliah",
    expression: "\\begin{pmatrix}2 & 1 \\\\ 1 & 2\\end{pmatrix}",
    note: "Pilih eigen, LU, SVD, atau Gram-Schmidt di menu langkah",
  },
  {
    id: "f_egcd",
    title: "Algoritma Euclid (Bézout)",
    category: "lanjutan",
    level: "kuliah",
    expression: "gcd(240, 46)",
    note: "Hitung FPB sekaligus koefisien ax + by = FPB",
  },
  {
    id: "f_sma_kompleks",
    title: "Bilangan kompleks & Bidang Argand",
    category: "lanjutan",
    level: "sma",
    expression: "kompleks((3 + 4i) / (1 - 2i))",
    note: "Bentuk Kartesius, konjugat, modulus, polar, dan Euler",
  },
  {
    id: "f_sma_binomial",
    title: "Distribusi peluang Binomial",
    category: "lanjutan",
    level: "sma",
    expression: "binomial(5, 2, 0.4)",
    note: "Grafik batang P(X=k), kumulatif P(X<=k), rata-rata, dan varians",
  },
  {
    id: "f_sma_bayes",
    title: "Pohon peluang Teorema Bayes",
    category: "lanjutan",
    level: "kuliah",
    expression: "bayes(0.02, 0.95, 0.05)",
    note: "Pohon 2 tahap untuk prior, sensitivitas, dan posterior P(A|B)",
  },
  {
    id: "f_ncr",
    title: "Kombinasi & coret faktorial",
    category: "lanjutan",
    level: "sma",
    expression: "ncr(10, 3)",
    note: "Visual coret faktorial; juga mendukung npr, 7!/5!, FPB, dan KPK",
  },
  {
    id: "f_fact_div",
    title: "Coret pecahan faktorial",
    category: "lanjutan",
    level: "sma",
    expression: "7! / 5!",
    note: "Urai pembilang lalu coret faktor faktorial yang sama",
  },
  {
    id: "f_prime_fac",
    title: "Faktorisasi prima",
    category: "lanjutan",
    level: "sd",
    expression: "360",
    note: "Pohon faktor dan uji keprimaan bilangan bulat",
  },
];

export interface FormulaFilterOptions {
  level: EducationLevelFilter;
  category: FormulaCategory | "all";
  query: string;
  sortMode: FormulaSortMode;
}

// Saring rumus berdasarkan jenjang, topik, dan kata kunci, lalu urutkan sesuai pilihan pengguna.
export function filterAndSortFormulas(
  items: FormulaItem[],
  opts: FormulaFilterOptions,
): FormulaItem[] {
  const q = opts.query.trim().toLowerCase();
  const filtered = items.filter((item) => {
    if (opts.level !== "all" && item.level !== opts.level) {
      return false;
    }
    if (!q && opts.category !== "all" && item.category !== opts.category) {
      return false;
    }
    if (q) {
      const levelName = EDUCATION_LEVEL_LABEL[item.level].toLowerCase();
      return (
        item.title.toLowerCase().includes(q) ||
        item.expression.toLowerCase().includes(q) ||
        levelName.includes(q) ||
        (item.note?.toLowerCase().includes(q) ?? false)
      );
    }
    return true;
  });

  if (opts.sortMode === "topic") {
    return filtered;
  }

  return [...filtered].sort((a, b) => {
    const diff = EDUCATION_LEVEL_RANK[a.level] - EDUCATION_LEVEL_RANK[b.level];
    return opts.sortMode === "level_asc" ? diff : -diff;
  });
}

export function countFormulasByLevel(items: FormulaItem[]): Record<EducationLevelFilter, number> {
  const counts: Record<EducationLevelFilter, number> = {
    all: items.length,
    sd: 0,
    smp: 0,
    sma: 0,
    kuliah: 0,
  };
  for (const item of items) {
    counts[item.level] = (counts[item.level] ?? 0) + 1;
  }
  return counts;
}

const CUSTOM_STORAGE_KEY = "mathra-custom-formulas-v1";

function isValidLevel(val: unknown): val is EducationLevel {
  return val === "sd" || val === "smp" || val === "sma" || val === "kuliah";
}

export function loadCustomFormulas(): FormulaItem[] {
  try {
    const raw = localStorage.getItem(CUSTOM_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is Record<string, unknown> =>
          typeof item === "object" &&
          item !== null &&
          typeof item.id === "string" &&
          typeof item.title === "string" &&
          typeof item.expression === "string",
      )
      .map((item) => ({
        id: String(item.id),
        title: String(item.title),
        category: "custom" as const,
        level: isValidLevel(item.level) ? item.level : "sma",
        expression: String(item.expression),
        note: typeof item.note === "string" ? item.note : undefined,
        isCustom: true,
      }));
  } catch {
    return [];
  }
}

export function saveCustomFormulas(items: FormulaItem[]): void {
  try {
    localStorage.setItem(CUSTOM_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Abaikan jika penyimpanan lokal penuh atau dibatasi oleh webview.
  }
}
