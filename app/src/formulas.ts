export type FormulaCategory =
  | "dasar"
  | "aljabar"
  | "kalkulus"
  | "geometri"
  | "trigo"
  | "matriks"
  | "lanjutan"
  | "custom";

export interface FormulaItem {
  id: string;
  title: string;
  category: FormulaCategory;
  expression: string;
  note?: string;
  isCustom?: boolean;
}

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
    expression: "125 / 5",
    note: "Bisa pilih porogapit sisa, desimal, atau FPB",
  },
  {
    id: "f_mul",
    title: "Perkalian bersusun & kisi",
    category: "dasar",
    expression: "23 * 14",
    note: "Bisa cara bersusun, kotak kisi (lattice), atau distributif",
  },
  {
    id: "f_senilai",
    title: "Perbandingan senilai (SD)",
    category: "dasar",
    expression: "senilai(3 -> 12000, 5 -> ?)",
    note: "Visual kali silang dan nilai satuan",
  },
  {
    id: "f_berbalik",
    title: "Perbandingan berbalik nilai (SD)",
    category: "dasar",
    expression: "berbalik(6 -> 10, 4 -> ?)",
    note: "Visual kali sejajar untuk waktu & pekerja",
  },
  {
    id: "f_skala",
    title: "Skala peta (JP, S, JS)",
    category: "dasar",
    expression: "skala(1:500000, 4cm)",
    note: "Cari jarak sebenarnya, jarak peta, atau rasio skala",
  },
  {
    id: "f_jam_sudut",
    title: "Sudut jam analog (SD)",
    category: "dasar",
    expression: "jam(03:30)",
    note: "Jam analog interaktif, sudut terkecil & refleks",
  },
  {
    id: "f_pie_sd",
    title: "Diagram lingkaran SD (360°)",
    category: "dasar",
    expression: "diagram(Matematika:12, IPA:8, Bahasa:10, Seni:6)",
    note: "Otomatis hitung pecahan, persen 100%, & sudut 360°",
  },
  {
    id: "f_frac",
    title: "Jumlah pecahan",
    category: "dasar",
    expression: "\\frac{2}{3} + \\frac{1}{6}",
    note: "Hasil eksak dalam pecahan sederhana",
  },
  {
    id: "f_kabataku",
    title: "Operasi campuran",
    category: "dasar",
    expression: "5 + 3 * 2^2",
    note: "Urutan pangkat, kali, lalu tambah",
  },
  {
    id: "f_sub_borrow",
    title: "Pengurangan pinjam beruntun",
    category: "dasar",
    expression: "502 - 168",
    note: "Visual coret pinjam melewati angka nol",
  },
  {
    id: "f_frac_div",
    title: "Pembagian pecahan",
    category: "dasar",
    expression: "\\frac{3}{4} \\div \\frac{2}{5}",
    note: "Visual balik pecahan lalu kalikan",
  },
  {
    id: "f_dec_col",
    title: "Desimal bersusun",
    category: "dasar",
    expression: "12.5 + 3.75",
    note: "Luruskan koma desimal dan nol bantu",
  },
  {
    id: "f_dist_fac",
    title: "Faktor persekutuan",
    category: "dasar",
    expression: "7 * 18 + 7 * 12",
    note: "Tarik faktor sama keluar kurung",
  },
  {
    id: "f_pct_disc",
    title: "Diskon persentase",
    category: "dasar",
    expression: "200 * (1 - 15\\%)",
    note: "Batang proporsi 100% potongan diskon",
  },
  {
    id: "f_sengkedan_fpb",
    title: "Tabel sengkedan FPB",
    category: "dasar",
    expression: "gcd(24, 36)",
    note: "Bagi serentak dengan prima untuk FPB & KPK",
  },
  {
    id: "f_sengkedan_kpk",
    title: "Tabel sengkedan KPK",
    category: "dasar",
    expression: "lcm(12, 18)",
    note: "Kelipatan persekutuan terkecil dengan sengkedan",
  },

  // Aljabar
  {
    id: "f_spldv",
    title: "Sistem 2 variabel (SPLDV)",
    category: "aljabar",
    expression: "2x + y = 10 ; x - y = 2",
    note: "Bisa eliminasi, substitusi, campuran, Cramer, atau OBE",
  },
  {
    id: "f_spltv",
    title: "Sistem 3 variabel (SPLTV)",
    category: "aljabar",
    expression: "x + y + z = 6 ; 2x - y + z = 3 ; x + 2y - z = 2",
    note: "Bisa aturan Cramer 3×3 atau OBE Gauss-Jordan",
  },
  {
    id: "f_lin",
    title: "Persamaan linear",
    category: "aljabar",
    expression: "2x + 5 = 5x - 4",
    note: "Bisa cara pindah ruas atau kesetaraan",
  },
  {
    id: "f_quad_fac",
    title: "Kuadrat (akar bulat)",
    category: "aljabar",
    expression: "x^2 - 5x + 6 = 0",
    note: "Pemfaktoran, kuadrat sempurna, atau ABC",
  },
  {
    id: "f_quad_rad",
    title: "Kuadrat (akar bentuk akar)",
    category: "aljabar",
    expression: "x^2 - 2 = 0",
    note: "Hasil akar eksak tanpa dibulatkan",
  },
  {
    id: "f_sqrt_simp",
    title: "Sederhana bentuk akar",
    category: "aljabar",
    expression: "2\\sqrt{3} + \\sqrt{12}",
    note: "Otomatis menyederhanakan akar",
  },
  {
    id: "f_exp_law",
    title: "Sifat pangkat / eksponen",
    category: "aljabar",
    expression: "4^2 * 2^3",
    note: "Samakan basis lalu gabungkan pangkat",
  },
  {
    id: "f_sqrt_72",
    title: "Sederhana akar kuadrat",
    category: "aljabar",
    expression: "\\sqrt{72}",
    note: "Pasangkan faktor prima kembar & keluarkan",
  },
  {
    id: "f_rad_rat",
    title: "Rasionalisasi penyebut akar",
    category: "aljabar",
    expression: "\\frac{6}{\\sqrt{3}}",
    note: "Kalikan akar sekawan agar penyebut bulat",
  },

  {
    id: "f_ineq_lin",
    title: "Pertidaksamaan linear",
    category: "aljabar",
    expression: "-3x + 6 \\ge 0",
    note: "Tanda berbalik saat membagi bilangan negatif",
  },
  {
    id: "f_ineq_quad",
    title: "Pertidaksamaan kuadrat",
    category: "aljabar",
    expression: "x^2 - 5x + 6 \\le 0",
    note: "Uji tanda antar selang akar",
  },
  {
    id: "f_smp_venn2",
    title: "Himpunan & Diagram Venn (SMP)",
    category: "aljabar",
    expression: "venn(S={1,2,3,4,5,6,7,8}, A={1,2,3,4}, B={3,4,5,6})",
    note: "Irisan, gabungan, selisih, komplemen, dan 2 atau 3 lingkaran",
  },
  {
    id: "f_sma_proglin",
    title: "Program linear 2 variabel (SMA)",
    category: "aljabar",
    expression: "proglin(max: 5*x + 4*y, x + y <= 6, 2*x + y <= 8)",
    note: "Gambar daerah arsiran DHP dan uji titik pojok optimum",
  },
  {
    id: "f_sma_komposisi",
    title: "Fungsi komposisi (f ∘ g)(x)",
    category: "aljabar",
    expression: "komposisi(2*x + 3, x^2 - 1)",
    note: "Substitusi (f ∘ g)(x) sekaligus bandingkan (g ∘ f)(x)",
  },
  {
    id: "f_sma_invers",
    title: "Fungsi invers pecahan linear",
    category: "aljabar",
    expression: "invers((2*x + 1)/(x - 3))",
    note: "Rumus eksak f⁻¹(x) dan grafik cermin terhadap y = x",
  },

  // Kalkulus
  {
    id: "f_fn_poly",
    title: "Fungsi kubik f(x)",
    category: "kalkulus",
    expression: "x^3 - 3x^2 + 2",
    note: "Bisa turunan 1, turunan 2, titik stasioner, atau integral",
  },
  {
    id: "f_diff_chain",
    title: "Turunan aturan rantai",
    category: "kalkulus",
    expression: "\\frac{d}{dx}(sin(2x) + x^3)",
    note: "Turunan simbolik langsung terhadap x",
  },
  {
    id: "f_int_sub",
    title: "Integral substitusi u",
    category: "kalkulus",
    expression: "\\int \\frac{8x}{\\sqrt{x^2 + 5}} dx",
    note: "Substitusi otomatis dengan langkah misal u dan du/dx",
  },
  {
    id: "f_int_parts",
    title: "Integral parsial (tabular)",
    category: "kalkulus",
    expression: "\\int (x^2 + 1)e^{2x} dx",
    note: "Integral parsial polinomial × eksponen / trigonometri",
  },
  {
    id: "f_int_def",
    title: "Integral tentu polinomial",
    category: "kalkulus",
    expression: "\\int_{0}^{2} (3x^2 + 2x) dx",
    note: "Bisa Teorema Dasar Kalkulus eksak atau Gauss-Kronrod",
  },
  {
    id: "f_int_gauss",
    title: "Integral Gauss (numerik)",
    category: "kalkulus",
    expression: "\\int_{0}^{1} exp(-x^2) dx",
    note: "Akurasi tinggi dengan kuadratur 15 titik",
  },
  {
    id: "f_lim_lhop",
    title: "Limit L'Hôpital (0/0)",
    category: "kalkulus",
    expression: "\\lim_{x \\to 0} \\frac{sin(x)}{x}",
    note: "Otomatis memakai aturan L'Hôpital",
  },
  {
    id: "f_lim_inf",
    title: "Limit tak hingga (x → ∞)",
    category: "kalkulus",
    expression: "\\lim_{x \\to \\infty} \\frac{3x^2 + 2x - 1}{x^2 - 5}",
    note: "Aturan pangkat tertinggi eksak dan uji konvergensi",
  },

  // Geometri
  {
    id: "f_pyth",
    title: "Pythagoras",
    category: "geometri",
    expression: "\\sqrt{3^2 + 4^2}",
    note: "Sisi miring segitiga siku-siku",
  },
  {
    id: "f_circle_area",
    title: "Luas lingkaran",
    category: "geometri",
    expression: "\\pi * 7^2",
    note: "Ganti angka 7 sesuai jari-jari",
  },
  {
    id: "f_dist",
    title: "Jarak dua titik",
    category: "geometri",
    expression: "\\sqrt{(4 - 1)^2 + (6 - 2)^2}",
    note: "Akar dari selisih kuadrat x dan y",
  },
  {
    id: "f_slope",
    title: "Gradien garis",
    category: "geometri",
    expression: "\\frac{6 - 2}{4 - 1}",
    note: "Perubahan y dibagi perubahan x",
  },
  {
    id: "f_smp_translasi",
    title: "Transformasi: Translasi 2D (SMP)",
    category: "geometri",
    expression: "translasi((2, 3), (4, -1))",
    note: "Geser titik A oleh vektor translasi T(a, b)",
  },
  {
    id: "f_smp_refleksi",
    title: "Transformasi: Refleksi 2D (SMP)",
    category: "geometri",
    expression: "refleksi((3, 4), y=x)",
    note: "Cerminkan terhadap x, y, y=x, y=-x, O, x=h, atau y=k",
  },
  {
    id: "f_smp_rotasi",
    title: "Transformasi: Rotasi 2D (SMP)",
    category: "geometri",
    expression: "rotasi((3, 2), 90)",
    note: "Putar titik dengan sudut derajat terhadap pusat (0,0) atau (cx,cy)",
  },
  {
    id: "f_smp_dilatasi",
    title: "Transformasi: Dilatasi 2D (SMP)",
    category: "geometri",
    expression: "dilatasi((2, -3), 3)",
    note: "Perbesar atau perkecil koordinat dengan faktor skala k",
  },
  {
    id: "f_smp_circle_ang",
    title: "Sudut pusat & keliling lingkaran (SMP)",
    category: "geometri",
    expression: "sudutlingkaran(pusat=80)",
    note: "Sudut pusat = 2x sudut keliling dan segi empat tali busur",
  },
  {
    id: "f_smp_sebangun",
    title: "Kesebangunan segitiga (SMP)",
    category: "geometri",
    expression: "sebangun(6, 9, 4, ?)",
    note: "Cari sisi bersesuaian, faktor skala k, dan rasio luas k²",
  },

  // Trigonometri & Logaritma
  {
    id: "f_sin30_vis",
    title: "Sinus 30° (visual segitiga)",
    category: "trigo",
    expression: "sin(30)",
    note: "Aktifkan DEG di atas, lalu buka menu ⋮ → Visual lingkaran",
  },
  {
    id: "f_trig_id",
    title: "Identitas sinus kosinus",
    category: "trigo",
    expression: "sin(\\pi / 6)^2 + cos(\\pi / 6)^2",
    note: "Selalu bernilai 1 untuk sudut sama",
  },
  {
    id: "f_log",
    title: "Logaritma basis 10",
    category: "trigo",
    expression: "log(1000) + log(10)",
    note: "Basis sepuluh",
  },
  {
    id: "f_log_sub",
    title: "Sifat pengurangan logaritma",
    category: "trigo",
    expression: "log(200) - log(2)",
    note: "Gabungkan argumen jadi pembagian eksak",
  },
  {
    id: "f_ln",
    title: "Logaritma natural",
    category: "trigo",
    expression: "ln(e^3)",
    note: "Kebalikan fungsi eksponen e",
  },
  {
    id: "f_nth_root",
    title: "Akar pangkat tiga",
    category: "trigo",
    expression: "\\sqrt[3]{27}",
    note: "Ganti 3 dan 27 dengan klik ganda",
  },

  // Matriks & Deret
  {
    id: "f_mat2",
    title: "Matriks 2×2",
    category: "matriks",
    expression: "\\begin{pmatrix}1 & 2 \\\\ 3 & 4\\end{pmatrix}",
    note: "Bisa hitung determinan atau invers",
  },
  {
    id: "f_mat3",
    title: "Matriks 3×3",
    category: "matriks",
    expression: "\\begin{pmatrix}2 & 1 & 0 \\\\ 1 & 3 & 1 \\\\ 0 & 1 & 2\\end{pmatrix}",
    note: "Bisa hitung determinan aturan Sarrus",
  },
  {
    id: "f_sum",
    title: "Deret sigma kuadrat",
    category: "matriks",
    expression: "\\sum_{i=1}^{5} i^2",
    note: "Penjumlahan dari i = 1 sampai 5",
  },
  {
    id: "f_prod",
    title: "Perkalian faktorial",
    category: "matriks",
    expression: "\\prod_{k=1}^{5} k",
    note: "Hasil kali 1 × 2 × 3 × 4 × 5",
  },

  // Lanjutan (ODE, Numerik, Aljabar Linear, Teori Bilangan)
  {
    id: "f_ode_decay",
    title: "ODE orde 1 (RK4)",
    category: "lanjutan",
    expression: "y' = -y",
    note: "Kondisi awal otomatis y(0) = 1",
  },
  {
    id: "f_ode_logistic",
    title: "ODE logistik (RK4)",
    category: "lanjutan",
    expression: "y' = y * (1 - y) ; y(0) = 0.5",
    note: "Atur kondisi awal setelah tanda titik koma",
  },
  {
    id: "f_newton",
    title: "Akar Newton-Raphson",
    category: "lanjutan",
    expression: "cos(x) = x",
    note: "Persamaan transendental dengan iterasi cepat",
  },
  {
    id: "f_eigen_mat",
    title: "Nilai eigen & SVD",
    category: "lanjutan",
    expression: "\\begin{pmatrix}2 & 1 \\\\ 1 & 2\\end{pmatrix}",
    note: "Pilih eigen, LU, SVD, atau Gram-Schmidt di menu langkah",
  },
  {
    id: "f_egcd",
    title: "Algoritma Euclid (Bézout)",
    category: "lanjutan",
    expression: "gcd(240, 46)",
    note: "Hitung FPB sekaligus koefisien ax + by = FPB",
  },
  {
    id: "f_sma_kompleks",
    title: "Bilangan kompleks & Bidang Argand",
    category: "lanjutan",
    expression: "kompleks((3 + 4i) / (1 - 2i))",
    note: "Bentuk Kartesius, konjugat, modulus, polar, dan Euler",
  },
  {
    id: "f_sma_binomial",
    title: "Distribusi peluang Binomial",
    category: "lanjutan",
    expression: "binomial(5, 2, 0.4)",
    note: "Grafik batang P(X=k), kumulatif P(X<=k), rata-rata, dan varians",
  },
  {
    id: "f_sma_bayes",
    title: "Pohon peluang Teorema Bayes",
    category: "lanjutan",
    expression: "bayes(0.02, 0.95, 0.05)",
    note: "Pohon 2 tahap prior, sensitivitas, dan posterior P(A|B)",
  },
  {
    id: "f_ncr",
    title: "Kombinasi & coret faktorial",
    category: "lanjutan",
    expression: "ncr(10, 3)",
    note: "Visual coret faktorial; juga dukung npr, 7!/5!, FPB, KPK",
  },
  {
    id: "f_fact_div",
    title: "Coret pecahan faktorial",
    category: "lanjutan",
    expression: "7! / 5!",
    note: "Urai pembilang lalu coret faktor faktorial yang sama",
  },
  {
    id: "f_prime_fac",
    title: "Faktorisasi prima",
    category: "lanjutan",
    expression: "360",
    note: "Uji prima Miller-Rabin dan uraian faktor prima",
  },
];

const CUSTOM_STORAGE_KEY = "mathra-custom-formulas-v1";

export function loadCustomFormulas(): FormulaItem[] {
  try {
    const raw = localStorage.getItem(CUSTOM_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is FormulaItem =>
        typeof item === "object" &&
        item !== null &&
        typeof item.id === "string" &&
        typeof item.title === "string" &&
        typeof item.expression === "string",
    );
  } catch {
    return [];
  }
}

export function saveCustomFormulas(items: FormulaItem[]): void {
  try {
    localStorage.setItem(CUSTOM_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors in restricted webviews.
  }
}
