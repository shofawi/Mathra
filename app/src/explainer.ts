/**
 * Deterministic Offline Concept Knowledge Graph (`?` + Mode B Recursive Drill-Down)
 * and Digit-by-Digit Carry Breakdown Engine for Porogapit & Perkalian Bersusun.
 * Uses crisp monochrome inline SVG icons (zero emojis).
 */

import { renderInlineMathText, renderKatexHtml, renderStepMathHtml } from "./ui/domUtils";

export const ICON_HELP_SVG = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><path d="M9.4 9.2a2.8 2.8 0 0 1 5.3 1c0 1.8-2.7 2.2-2.7 3.8"/><circle cx="12" cy="17.2" r="0.8" fill="currentColor" stroke="none"/></svg>`;

export const ICON_BRANCH_SVG = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="6" cy="6" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="12" cy="18" r="2.5"/><path d="M6 8.5v2a3.5 3.5 0 0 0 3.5 3.5h5A3.5 3.5 0 0 0 18 10.5v-2"/><path d="M12 14v1.5"/></svg>`;

export const ICON_PIN_BOARD_SVG = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M12 9v6"/><path d="M9 12h6"/></svg>`;

export const ICON_BACK_SVG = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>`;

export const ICON_EXPORT_PNG_SVG = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12"/><path d="M7 10l5 5 5-5"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg>`;

export interface ConceptNode {
  id: string;
  title: string;
  what: string;
  why: string;
  exampleLatex: string;
  exampleNote: string;
  boardExpr?: string;
  /** Simpler prerequisite concept IDs (strict DAG: always moves closer to basics). */
  branches: string[];
}

export const CONCEPT_GRAPH: Record<string, ConceptNode> = {
  // ---- Foundations (leaf nodes) ----
  place_value: {
    id: "place_value",
    title: "Nilai Tempat (Satuan, Puluhan, Ratusan)",
    what: "Posisi setiap digit menentukan nilainya: paling kanan satuan (×1), kirinya puluhan (×10), lalu ratusan (×100).",
    why: "Karena setiap kolom bernilai 10 kali kolom di kanannya, setiap kali hasil di satu kolom mencapai 10 atau lebih, puluhannya harus naik satu kolom ke kiri.",
    exampleLatex: "99 = 9\\times 10 + 9\\times 1",
    exampleNote: "Angka 9 di kiri bernilai 90, sedangkan 9 di kanan bernilai 9.",
    boardExpr: "90 + 9",
    branches: [],
  },
  basic_ops: {
    id: "basic_ops",
    title: "Operasi Kebalikan (Invers Dasar)",
    what: "Tambah adalah kebalikan dari kurang; kali adalah kebalikan dari bagi.",
    why: "Untuk menghapus suatu angka di sisi persamaan, kita lakukan kebalikannya supaya angka itu menjadi 0 (untuk +/-) atau 1 (untuk ×/÷).",
    exampleLatex: "x + 6 - 6 = x, \\qquad \\frac{2x}{2} = x",
    exampleNote: "Menambah lalu mengurangi bilangan yang sama selalu kembali ke nilai awal.",
    boardExpr: "14 - 6",
    branches: [],
  },
  number_line: {
    id: "number_line",
    title: "Urutan di Garis Bilangan",
    what: "Di garis bilangan, angka yang lebih kanan selalu lebih besar daripada angka di kirinya.",
    why: "Saat semua titik dikali -1, garis bilangan dicerminkan melewati nol: kanan pindah ke kiri, sehingga angka yang tadinya lebih besar justru menjadi lebih kecil.",
    exampleLatex: "2 < 5 \\quad \\xrightarrow{\\times (-1)} \\quad -2 > -5",
    exampleNote: "Di garis bilangan, -2 berada di sebelah kanan -5, jadi -2 > -5.",
    boardExpr: "-2 > -5",
    branches: [],
  },
  unit_base: {
    id: "unit_base",
    title: "Satuan Dasar SI (m, kg, L)",
    what: "Satuan dasar adalah patokan utama (meter untuk panjang, kilogram untuk massa, meter kubik/liter untuk volume) agar angka dari satuan berbeda bisa dibandingkan.",
    why: "Kita tidak bisa menjumlahkan angka yang patokannya berbeda (misalnya 1 km + 250 m bukan 251) sebelum keduanya disamakan dulu ke satu patokan yang sama.",
    exampleLatex: "1\\,\\text{km} = 1000\\,\\text{m}",
    exampleNote: "Satu kilometer selalu sama panjang dengan seribu meter.",
    boardExpr: "1\\text{km} + 250\\text{m}",
    branches: [],
  },
  sqrt_concept: {
    id: "sqrt_concept",
    title: "Akar Kuadrat (√)",
    what: "Akar kuadrat dari bilangan a adalah bilangan positif yang bila dikali dengan dirinya sendiri menghasilkan a.",
    why: "Akar kuadrat merupakan kebalikan dari pangkat dua, berguna untuk mencari panjang sisi persegi jika luasnya diketahui.",
    exampleLatex: "\\sqrt{25} = 5 \\quad \\text{karena } 5 \\times 5 = 25",
    exampleNote: "Jika tidak bulat (seperti √20), keluarkan faktor kuadrat terbesarnya: √(4×5) = 2√5.",
    boardExpr: "sqrt(20)",
    branches: ["basic_ops"],
  },

  // ---- Arithmetic & Long Methods ----
  carry_rule: {
    id: "carry_rule",
    title: "Aturan Simpanan (Carry)",
    what: "Ketika hasil kali atau jumlah di satu kolom mencapai 10 atau lebih, digit satuannya ditulis di bawah dan puluhannya disimpan di atas kolom kiri.",
    why: "Satu kolom nilai tempat hanya boleh menampung 1 digit (0 sampai 9). Nilai puluhan (10, 20, ..., 80) otomatis setara dengan 1, 2, ..., 8 di kolom sebelah kirinya.",
    exampleLatex: "9 \\times 9 = 81 \\implies \\text{tulis } 1,\\ \\text{simpan } 8",
    exampleNote: "Pada 99 × 9, simpanan 8 ditambahkan ke hasil puluhan berikutnya: 9×9 + 8 = 89.",
    boardExpr: "99 * 9",
    branches: ["place_value"],
  },
  borrow_rule: {
    id: "borrow_rule",
    title: "Pengurangan Bersusun & Aturan Pinjam",
    what: "Saat digit atas lebih kecil daripada digit bawah pada kolom yang sama, kita meminjam 1 dari kolom sebelah kiri (yang bernilai +10 di kolom sekarang).",
    why: "Setiap 1 satuan di kolom kiri setara 10 satuan di kolom kanan. Jika kolom kiri bernilai 0, pinjaman merambat melewati nol (0 menjadi 9) hingga menemukan digit bukan nol.",
    exampleLatex: "502 - 168 \\implies 5\\to 4,\\ 0\\to 9,\\ 2\\to 12 \\implies 334",
    exampleNote: "Digit yang dipinjam dicoret miring lalu nilai barunya ditulis di atas kolomnya.",
    boardExpr: "502 - 168",
    branches: ["place_value"],
  },
  column_mul: {
    id: "column_mul",
    title: "Perkalian Bersusun",
    what: "Cara mengalikan bilangan besar dengan memecahnya per digit dari kanan ke kiri, memakai simpanan (carry), lalu menjumlahkan baris hasilnya.",
    why: "Sifat distributif menjamin mengalikan tiap digit lalu menjumlahkan sesuai nilai tempat memberi hasil yang persis sama dengan perkalian utuh.",
    exampleLatex: "99 \\times 9 = (90 \\times 9) + (9 \\times 9) = 810 + 81 = 891",
    exampleNote: "Jika pengali punya 2 digit, baris kedua digeser 1 kolom ke kiri karena bernilai puluhan.",
    boardExpr: "99 * 9",
    branches: ["carry_rule", "place_value"],
  },
  porogapit: {
    id: "porogapit",
    title: "Pembagian Bersusun (Porogapit)",
    what: "Cara membagi bilangan besar dari digit paling kiri dengan mengulang 4 langkah: bagi, kali, kurangi, lalu turunkan digit berikutnya.",
    why: "Mengambil bagian dari kiri (ratusan dulu, lalu puluhan, lalu satuan) memecah pembagian besar menjadi perkalian satu digit yang jauh lebih mudah.",
    exampleLatex: "895 \\div 99 = 9 \\text{ sisa } 4 \\quad (9 \\times 99 = 891,\\ 895 - 891 = 4)",
    exampleNote: "Jika masih ada sisa dan ingin hasil desimal, tambahkan koma pada hasil lalu turunkan angka 0.",
    boardExpr: "895 / 99",
    branches: ["column_mul", "carry_rule", "place_value"],
  },
  fraction_gcd: {
    id: "fraction_gcd",
    title: "Sederhanakan Pecahan dengan FPB",
    what: "Membagi pembilang dan penyebut dengan Faktor Persekutuan Terbesar (FPB) agar pecahan menjadi bentuk paling ringkas.",
    why: "Membagi atas dan bawah dengan angka yang sama berarti membagi pecahan dengan 1, sehingga nilainya tidak berubah sama sekali.",
    exampleLatex: "\\frac{12}{18} = \\frac{12 \\div 6}{18 \\div 6} = \\frac{2}{3}",
    exampleNote: "FPB dari 12 dan 18 adalah 6.",
    boardExpr: "12 / 18",
    branches: ["prime_factor", "basic_ops"],
  },
  frac_ops: {
    id: "frac_ops",
    title: "Operasi Pecahan (KPK, Luas & Balik-Kali)",
    what: "Tambah dan kurang butuh penyebut sama lewat KPK. Perkalian langsung atas×atas dan bawah×bawah. Pembagian membalik pecahan kedua lalu dikali.",
    why: "Penyebut berbeda berarti ukuran potongannya berbeda (1/3 lebih besar dari 1/4), jadi perlu disamakan dulu ke KPK-nya.",
    exampleLatex: "\\frac{2}{3} + \\frac{1}{4} = \\frac{8}{12} + \\frac{3}{12} = \\frac{11}{12}",
    exampleNote: "Di akhir, selalu cek apakah pembilang dan penyebut masih bisa disederhanakan dengan FPB.",
    boardExpr: "2/3 + 1/4",
    branches: ["fraction_gcd", "prime_factor"],
  },
  exp_laws: {
    id: "exp_laws",
    title: "Sifat Pangkat / Eksponen (Basis Sama)",
    what: "Basis sama: kali menjumlahkan pangkat (a^m × a^n = a^(m+n)), bagi mengurangi pangkat (a^m ÷ a^n = a^(m−n)), dan pangkat berpangkat mengalikannya.",
    why: "a^m adalah m faktor a yang dikalikan. Perkalian menggabungkan jumlah faktor, sedangkan pembagian mencoret faktor yang sama.",
    exampleLatex: "2^3 \\times 2^4 = 2^{3+4} = 2^7 = 128",
    exampleNote: "Menyederhanakan pangkat dulu menghindarkan kita dari angka perantara raksasa seperti pada 2^10 × 2^5 ÷ 2^12 = 2^3 = 8.",
    boardExpr: "2^3 * 2^4",
    branches: ["prime_factor", "basic_ops"],
  },
  prime_factor: {
    id: "prime_factor",
    title: "Faktorisasi Prima",
    what: "Memecah bilangan bulat menjadi perkalian bilangan-bilangan prima (2, 3, 5, 7, 11, ...).",
    why: "Setiap bilangan bulat ≥ 2 hanya punya satu susunan faktor prima yang unik, sehingga sangat cepat untuk mencari FPB, KPK, dan menyederhanakan akar.",
    exampleLatex: "36 = 2^2 \\times 3^2",
    exampleNote: "Bagi berulang dengan prima terkecil yang habis membagi hingga bersisa 1.",
    boardExpr: "36",
    branches: ["basic_ops"],
  },
  kabataku: {
    id: "kabataku",
    title: "Urutan Operasi (KABATAKU)",
    what: "Aturan prioritas hitung: Kurung dulu, lalu Pangkat/Akar, lalu Kali & Bagi (kiri ke kanan), terakhir Tambah & Kurang.",
    why: "Tanpa kesepakatan urutan, satu ekspresi seperti 2 + 3 × 4 bisa menghasilkan dua jawaban berbeda (20 atau 14).",
    exampleLatex: "2 + 3 \\times 4 = 2 + 12 = 14",
    exampleNote: "Perkalian 3 × 4 dikerjakan lebih dulu sebelum ditambah 2.",
    boardExpr: "2 + 3 * 4",
    branches: ["basic_ops"],
  },

  // ---- Algebra & Equations ----
  balance_rule: {
    id: "balance_rule",
    title: "Konsep Neraca (Kesetaraan Dua Ruas)",
    what: "Tanda '=' berarti ruas kiri dan ruas kanan sama berat. Apa pun yang dilakukan di kiri wajib dilakukan persis sama di kanan.",
    why: "Kalau cuma satu sisi yang dikurangi atau dibagi, kesetaraannya rusak dan nilai variabel berubah.",
    exampleLatex: "2x + 6 = 14 \\implies (2x + 6) - 6 = 14 - 6 \\implies 2x = 8",
    exampleNote: "Setelah +6 hilang, bagi kedua ruas dengan 2 agar tersisa x = 4.",
    boardExpr: "2x + 6 = 14",
    branches: ["basic_ops"],
  },
  linear_transpose: {
    id: "linear_transpose",
    title: "Metode Pindah Ruas",
    what: "Aturan pindah ruas: suku yang lewat tanda '=' berganti operasi (+ jadi -, × jadi ÷).",
    why: "Kedua ruas sebenarnya dioperasikan dengan kebalikannya sampai suku di sisi lama habis.",
    exampleLatex: "2x + 6 = 14 \\implies 2x = 14 - 6 = 8 \\implies x = \\frac{8}{2} = 4",
    exampleNote: "Bandingkan dengan Konsep Neraca untuk melihat asal perubahan tandanya.",
    boardExpr: "2x + 6 = 14",
    branches: ["balance_rule", "basic_ops"],
  },
  ineq_flip: {
    id: "ineq_flip",
    title: "Kenapa Tanda Pertidaksamaan Dibalik?",
    what: "Ketika kedua ruas pertidaksamaan dikali atau dibagi bilangan negatif, tanda '<' berubah menjadi '>' (dan sebaliknya).",
    why: "Mengali dengan bilangan negatif membalik posisi semua angka di garis bilangan; yang tadinya lebih besar jadi lebih kecil.",
    exampleLatex: "-2x < 6 \\xrightarrow{\\div (-2)} x > -3",
    exampleNote: "Coba uji x = 0 (lebih besar dari -3): -2(0) = 0 < 6 (benar!).",
    boardExpr: "-2x < 6",
    branches: ["number_line", "balance_rule"],
  },
  quad_discriminant: {
    id: "quad_discriminant",
    title: "Diskriminan (D = b² − 4ac)",
    what: "Nilai di dalam tanda akar pada Rumus ABC yang menentukan berapa banyak akar real persamaan kuadrat.",
    why: "Karena √D hanya menghasilkan bilangan real bila D ≥ 0: jika D > 0 ada 2 akar, D = 0 ada 1 akar kembar, dan D < 0 tidak ada akar real.",
    exampleLatex: "D = b^2 - 4ac",
    exampleNote: "Untuk x² − 5x + 6 = 0: D = (-5)² − 4(1)(6) = 1 > 0 (2 akar real).",
    boardExpr: "x^2 - 5x + 6 = 0",
    branches: ["sqrt_concept", "basic_ops"],
  },
  quad_abc: {
    id: "quad_abc",
    title: "Rumus ABC (Kuadratik)",
    what: "Rumus umum yang selalu bisa menyelesaikan semua persamaan kuadrat ax² + bx + c = 0.",
    why: "Rumus ini diturunkan dari proses melengkapkan kuadrat sempurna pada ax² + bx + c = 0 sehingga langsung memisahkan x.",
    exampleLatex: "x_{1,2} = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}",
    exampleNote: "Tanda ± artinya ada dua cabang hitungan: satu memakai +, satu memakai -.",
    boardExpr: "x^2 - 5x + 6 = 0",
    branches: ["quad_discriminant", "sqrt_concept", "balance_rule"],
  },
  quad_factor: {
    id: "quad_factor",
    title: "Pemfaktoran Kuadrat",
    what: "Mengubah ax² + bx + c = 0 menjadi perkalian dua faktor linear, misalnya (x + p)(x + q) = 0.",
    why: "Jika hasil kali dua bilangan sama dengan nol, maka minimal salah satunya pasti nol, sehingga tiap faktor bisa diselesaikan sebagai persamaan linear biasa.",
    exampleLatex: "x^2 - 5x + 6 = (x - 2)(x - 3) = 0 \\implies x = 2 \\text{ atau } x = 3",
    exampleNote: "Cari p dan q yang jumlahnya b (-5) dan hasil kalinya c (6).",
    boardExpr: "x^2 - 5x + 6 = 0",
    branches: ["linear_transpose", "basic_ops"],
  },
  spldv: {
    id: "spldv",
    title: "Sistem Persamaan Linear (SPLDV/SPLTV)",
    what: "Mencari satu titik potong (x, y) yang memenuhi dua atau lebih persamaan garis sekaligus.",
    why: "Satu persamaan dengan dua variabel punya tak hingga jawaban; dibutuhkan persamaan kedua untuk mengeliminasi salah satu variabel hingga tersisa 1 variabel.",
    exampleLatex: "x + y = 5,\\ x - y = 1 \\implies 2x = 6 \\implies x = 3,\\ y = 2",
    exampleNote: "Metode eliminasi, substitusi, dan Cramer semuanya menuju titik potong yang sama.",
    boardExpr: "x + y = 5; x - y = 1",
    branches: ["linear_transpose", "balance_rule"],
  },

  // ---- Units & Dimensional Analysis ----
  unit_staircase: {
    id: "unit_staircase",
    title: "Tangga Satuan Metrik",
    what: "Susunan satuan dari besar ke kecil; tiap turun satu anak tangga nilainya dikali kelipatan tetap, dan tiap naik dibagi.",
    why: "Satuan yang lebih kecil membutuhkan lebih banyak potongan untuk panjang/luas/volume yang sama (1 m butuh 100 potongan 1 cm).",
    exampleLatex: "1\\,\\text{km} = 1000\\,\\text{m}, \\qquad 1\\,\\text{m}^2 = 10000\\,\\text{cm}^2",
    exampleNote: "Panjang: ×10/÷10 per tangga. Luas: ×100/÷100. Volume: ×1000/÷1000.",
    boardExpr: "1\\text{km} + 250\\text{m}",
    branches: ["unit_base", "unit_are", "unit_liter"],
  },
  unit_are: {
    id: "unit_are",
    title: "Satuan Are dan Hektare (ha)",
    what: "Are adalah satuan luas tanah yang sama dengan 1 dam² (100 m²), sedangkan 1 hektare (ha) adalah 100 are (10.000 m²).",
    why: "Bayangkan sebidang tanah persegi 10 m × 10 m = 100 m²; ukuran itu diberi nama singkat 1 are, dan 100 kali are disebut hekto-are (hektare).",
    exampleLatex: "1\\,\\text{are} = 1\\,\\text{dam}^2 = 100\\,\\text{m}^2, \\quad 1\\,\\text{ha} = 10000\\,\\text{m}^2",
    exampleNote: "Contoh: 10 cm × 1 km = 0,1 m × 1000 m = 100 m² = 1 are.",
    boardExpr: "10\\text{cm} * 1\\text{km}",
    branches: ["unit_base"],
  },
  unit_liter: {
    id: "unit_liter",
    title: "Hubungan Liter dengan m³ dan cm³",
    what: "1 Liter tepat sama dengan 1 dm³ (kubus 10 cm × 10 cm × 10 cm = 1.000 cm³), dan 1 mL tepat sama dengan 1 cm³ (1 cc).",
    why: "Satuan kubik (cm³, m³) dan satuan cairan (mL, L) mengukur dimensi yang sama yaitu volume ruang.",
    exampleLatex: "1\\,\\text{m}^3 = 1000\\,\\text{L}, \\qquad 1\\,\\text{L} = 1000\\,\\text{mL} = 1000\\,\\text{cm}^3",
    exampleNote: "Bak 100 cm × 60 cm × 70 cm = 420.000 cm³ = 420 Liter.",
    boardExpr: "100\\text{cm} * 60\\text{cm} * 70\\text{cm}",
    branches: ["unit_base"],
  },
  unit_compound: {
    id: "unit_compound",
    title: "Satuan Gabungan SI (kg·m², kg/m³, kg²)",
    what: "Saat dua besaran dikalikan atau dibagi, angka dan satuannya sama-sama ikut dikalikan atau dibagi setelah diubah ke satuan dasar SI.",
    why: "Berbeda dengan penjumlahan (yang harus sejenis), perkalian/pembagian memang melahirkan besaran baru seperti massa jenis (kg/m³) atau momen inersia (kg·m²).",
    exampleLatex: "10\\,\\text{kg} \\div 2\\,\\text{m}^3 = 5\\,\\text{kg/m}^3",
    exampleNote: "Ubah tiap suku ke m atau kg dulu, lalu gabungkan jalur angka dan jalur satuannya.",
    boardExpr: "10\\text{kg} / 2\\text{m}^3",
    branches: ["unit_staircase", "unit_base"],
  },

  // ---- Geometry, Trig, Vectors ----
  pythagoras: {
    id: "pythagoras",
    title: "Teorema Pythagoras (a² + b² = c²)",
    what: "Pada segitiga siku-siku, luas kotak pada sisi miring (c²) selalu sama dengan jumlah luas kotak pada dua sisi tegaknya (a² + b²).",
    why: "Karena sudutnya tepat 90°, dua sisi tegak dan sisi miring selalu terikat oleh hubungan luas persegi tersebut.",
    exampleLatex: "3^2 + 4^2 = 9 + 16 = 25 = 5^2",
    exampleNote: "Untuk mencari sisi miring c, ambil akar kuadrat dari a² + b².",
    boardExpr: "sqrt(3^2 + 4^2)",
    branches: ["sqrt_concept"],
  },
  trig_unit_circle: {
    id: "trig_unit_circle",
    title: "Lingkaran Satuan (sin, cos, tan)",
    what: "Lingkaran berjari-jari 1 di pusat (0, 0). Untuk sudut θ dari sumbu x positif, koordinat titiknya adalah (cos θ, sin θ).",
    why: "Karena sisi miring r = 1, perbandingan depan/miring langsung menjadi y = sin θ, dan samping/miring langsung menjadi x = cos θ untuk semua kuadran.",
    exampleLatex: "\\cos(60^\\circ) = \\frac{1}{2}, \\quad \\sin(60^\\circ) = \\frac{\\sqrt{3}}{2}",
    exampleNote: "Identitas sin²θ + cos²θ = 1 berasal langsung dari Pythagoras dengan r = 1.",
    boardExpr: "sin(60)",
    branches: ["pythagoras", "sqrt_concept"],
  },
  vec_proj: {
    id: "vec_proj",
    title: "Proyeksi & Dot Product Vektor",
    what: "Dot product (u·v) mengukur seberapa searah dua vektor; proyeksi proj_v(u) adalah bayangan tegak lurus vektor u di atas garis vektor v.",
    why: "Jika dua vektor saling tegak lurus (90°), bayangannya menjadi titik nol sehingga u·v = 0.",
    exampleLatex: "\\operatorname{proj}_v(u) = \\frac{u \\cdot v}{v \\cdot v}\\,v",
    exampleNote: "Sisa vektor (u − proj_v(u)) selalu tegak lurus terhadap v.",
    branches: ["pythagoras", "basic_ops"],
  },

  // ---- Matrices & Linear Algebra ----
  mat_det: {
    id: "mat_det",
    title: "Determinan Matriks (det)",
    what: "Satu bilangan yang mengukur faktor skala luas (2×2) atau volume (3×3) saat ruang ditransformasikan oleh matriks A.",
    why: "Jika det(A) = 0, matriks menggepengkan ruang menjadi garis/titik sehingga transformasinya tidak bisa dibalik (tidak punya invers).",
    exampleLatex: "\\det\\begin{pmatrix}a & b \\\\ c & d\\end{pmatrix} = ad - bc",
    exampleNote: "Tanda negatif pada determinan berarti orientasi ruang ikut terbalik (dicerminkan).",
    boardExpr: "det(\\begin{pmatrix}4 & 1 \\\\ 2 & 3\\end{pmatrix})",
    branches: ["basic_ops"],
  },
  mat_inv: {
    id: "mat_inv",
    title: "Invers Matriks (A⁻¹)",
    what: "Matriks kebalikan yang bila dikalikan dengan A menghasilkan matriks identitas I (seperti 1 pada bilangan biasa).",
    why: "Karena A⁻¹ membatalkan efek A, rumus A⁻¹ = (1/det A)·adj(A) hanya bekerja jika det(A) ≠ 0.",
    exampleLatex: "A \\cdot A^{-1} = I = \\begin{pmatrix}1 & 0 \\\\ 0 & 1\\end{pmatrix}",
    exampleNote: "Periksa determinan dulu sebelum menghitung invers.",
    branches: ["mat_det", "basic_ops"],
  },
  mat_eigen: {
    id: "mat_eigen",
    title: "Nilai & Vektor Eigen (Av = λv)",
    what: "Vektor eigen adalah arah khusus yang tidak berputar arahnya saat dikali matriks A; vektor itu hanya memanjang, memendek, atau berbalik sebesar faktor λ.",
    why: "Dari Av = λv didapat (A − λI)v = 0. Agar ada vektor v tak nol, matriks (A − λI) harus menggepengkan ruang, yaitu det(A − λI) = 0.",
    exampleLatex: "\\det(A - \\lambda I) = \\lambda^2 - \\operatorname{tr}(A)\\lambda + \\det(A) = 0",
    exampleNote: "Akar persamaan karakteristik itu adalah nilai eigen λ.",
    branches: ["mat_det", "quad_abc"],
  },
  mat_lu: {
    id: "mat_lu",
    title: "Dekomposisi LU (A = L·U)",
    what: "Memecah matriks A menjadi perkalian matriks segitiga bawah L (berisi faktor pengali eliminasi) dan segitiga atas U (hasil eliminasi).",
    why: "Menyelesaikan sistem segitiga L y = b lalu U x = y jauh lebih cepat daripada mengulang eliminasi dari nol.",
    exampleLatex: "A = L \\cdot U \\implies Ly = b,\\ Ux = y",
    exampleNote: "Diagonal utama L bernilai 1, sedangkan diagonal U menyimpan pivot.",
    branches: ["spldv", "mat_det"],
  },
  mat_svd: {
    id: "mat_svd",
    title: "Dekomposisi Nilai Singular (SVD)",
    what: "Memecah sembarang matriks A menjadi tiga langkah geometri sederhana: putar (Vᵀ), regangkan sumbu (Σ), lalu putar lagi (U).",
    why: "Nilai singular σ₁, σ₂ menunjukkan panjang sumbu utama elips bayangan dari lingkaran satuan; banyaknya σ > 0 sama dengan rank matriks.",
    exampleLatex: "A = U \\Sigma V^T, \\qquad \\kappa = \\frac{\\sigma_{\\max}}{\\sigma_{\\min}}",
    exampleNote: "Bilangan kondisi κ besar menandakan matriks hampir singular.",
    branches: ["mat_eigen", "pythagoras"],
  },
  mat_gram_schmidt: {
    id: "mat_gram_schmidt",
    title: "Ortonormalisasi Gram-Schmidt",
    what: "Proses mengubah sekumpulan vektor miring menjadi vektor-vektor baru yang saling tegak lurus (90°) dan panjangnya tepat 1.",
    why: "Dengan mengurangkan bayangan proyeksi vektor kedua pada arah vektor pertama, sisa vektornya dijamin tegak lurus 90°.",
    exampleLatex: "u_2 = a_2 - \\operatorname{proj}_{e_1}(a_2), \\qquad e_2 = \\frac{u_2}{\\|u_2\\|}",
    exampleNote: "Basis ortonormal memudahkan perhitungan koordinat dan regresi QR.",
    branches: ["vec_proj", "pythagoras"],
  },

  // ---- Calculus & Statistics ----
  calc_deriv: {
    id: "calc_deriv",
    title: "Turunan (Laju Perubahan & Gradien)",
    what: "Turunan f'(x) menyatakan kemiringan (gradien) garis singgung kurva di titik x atau seberapa cepat nilai fungsi berubah.",
    why: "Untuk pangkat xⁿ, saat x digeser sedikit oleh h, selisih ((x+h)ⁿ − xⁿ)/h mendekati n·xⁿ⁻¹ ketika h menuju 0.",
    exampleLatex: "\\frac{d}{dx}(x^n) = n\\,x^{n-1}",
    exampleNote: "Di puncak atau lembah kurva, garis singgungnya mendatar sehingga f'(x) = 0.",
    boardExpr: "diff(x^3 - 3x, x)",
    branches: ["calc_limit", "basic_ops"],
  },
  calc_int: {
    id: "calc_int",
    title: "Integral (Luas di Bawah Kurva)",
    what: "Integral tentu menjumlahkan luas potongan persegi panjang sangat tipis di bawah kurva dari a sampai b; integral tak tentu adalah kebalikan dari turunan.",
    why: "Teorema Dasar Kalkulus menghubungkan luas kurva dengan antiturunan F(x): luas total dari a ke b cukup dihitung lewat F(b) − F(a).",
    exampleLatex: "\\int_a^b f(x)\\,dx = F(b) - F(a)",
    exampleNote: "Luas di bawah sumbu x bernilai negatif pada integral bertanda.",
    boardExpr: "integrate(x^2, x, 0, 3)",
    branches: ["calc_deriv", "basic_ops"],
  },
  calc_limit: {
    id: "calc_limit",
    title: "Limit (Nilai yang Didekati)",
    what: "Limit lim(x → a) f(x) melihat nilai yang didekati grafik saat x sangat dekat dengan a, meskipun f(a) sendiri mungkin berlubang (0/0).",
    why: "Jika substitusi langsung menghasilkan 0/0, faktor pembuat nol bisa dicoret atau dibandingkan laju perubahannya (aturan L'Hôpital).",
    exampleLatex: "\\lim_{x \\to 2} \\frac{x^2 - 4}{x - 2} = \\lim_{x \\to 2}(x + 2) = 4",
    exampleNote: "Di x = 2 fungsi tak terdefinisi, tetapi dari kiri dan kanan nilainya mendekati 4.",
    boardExpr: "limit((x^2 - 4)/(x - 2), x, 2)",
    branches: ["quad_factor", "basic_ops"],
  },
  stat_ttest: {
    id: "stat_ttest",
    title: "Uji-t, p-value, dan Derajat Bebas (df)",
    what: "Uji-t mengukur seberapa jauh rata-rata sampel dari nilai dugaan μ₀ dalam satuan galat baku. Jika p-value lebih kecil dari α (misal 0,05), H₀ ditolak.",
    why: "Karena simpangan baku populasi tak diketahui dan diestimasi dari sampel, dipakai kurva t dengan ekor lebih tebal sesuai derajat bebas df = n − 1.",
    exampleLatex: "t = \\frac{\\bar{x} - \\mu_0}{s / \\sqrt{n}}, \\qquad df = n - 1",
    exampleNote: "Semakin besar |t|, semakin kecil p-value dan semakin kuat bukti perbedaan.",
    branches: ["sqrt_concept", "basic_ops"],
  },
};

/** Extracts an integer multiplication pair (e.g. `56 * 96` or `99 × 9`) from a step description. */
export function extractStepMulPair(desc: string): { a: string; b: string } | null {
  const m = desc.match(/(?:^|[^\d])(\d{1,6})\s*(?:\*|×|\\times|\\cdot)\s*(\d{1,6})(?:[^\d]|$)/);
  if (!m) return null;
  const a = m[1];
  const b = m[2];
  if (Number(a) <= 1 || Number(b) <= 1) return null;
  return { a, b };
}

/** Maps a step row or card title to the most specific ConceptNode ID using strict word boundaries. */
export function detectConceptId(stepKind: string, desc: string, cardTitle: string): string {
  const titleLo = cardTitle.toLowerCase();
  const txt = `${stepKind} ${desc} ${cardTitle}`.toLowerCase();
  const isUnitContext = /\b(satuan|tangga|konversi)\b/.test(titleLo);

  if (isUnitContext) {
    if (/\b(are|hektar|hektare)\b/.test(txt)) return "unit_are";
    if (/\b(liter|dm³|ml)\b/.test(txt)) return "unit_liter";
    if (txt.includes("gabungan") || txt.includes("kg·m") || txt.includes("kg/m") || txt.includes("kg²")) {
      return "unit_compound";
    }
    return "unit_staircase";
  }

  if (/\bporogapit\b/.test(txt)) return "porogapit";
  if (/\bpinjam\b/.test(txt) || txt.includes("pengurangan bersusun")) return "borrow_rule";
  if (/\b(simpanan|carry)\b/.test(txt) || txt.includes("penjumlahan bersusun")) return "carry_rule";
  if (/\b(bersusun|distributif)\b/.test(txt)) return "column_mul";
  if (/\b(eksponen|sifat pangkat|basis sama)\b/.test(txt)) return "exp_laws";
  if (txt.includes("operasi pecahan") || /\b(kpk|penyebut|pembagi|balik pecahan)\b/.test(txt)) {
    return "frac_ops";
  }
  if (/\b(fpb|pecahan)\b/.test(txt)) return "fraction_gcd";
  if (/\bprima\b/.test(txt)) return "prime_factor";
  if (/\b(kabataku|prioritas)\b/.test(txt)) return "kabataku";
  if (txt.includes("balik tanda") || /\b(flip|pertidaksamaan)\b/.test(txt)) return "ineq_flip";
  if (txt.includes("kedua ruas") || /\b(neraca|balance)\b/.test(txt)) return "balance_rule";
  if (txt.includes("pindah ruas") || /\btranspose\b/.test(txt)) return "linear_transpose";
  if (/\bdiskriminan\b/.test(txt) || txt.includes("b^2 - 4ac")) return "quad_discriminant";
  if (txt.includes("rumus abc") || /\bkuadratik\b/.test(txt)) return "quad_abc";
  if (/\b(integral|riemann|antiturunan)\b/.test(txt)) return "calc_int";
  if (/\b(turunan|stasioner|deriv)\b/.test(txt)) return "calc_deriv";
  if (/\blimit\b/.test(txt) || txt.includes("l'h")) return "calc_limit";
  if (txt.includes("uji-t") || txt.includes("p-value") || /\bstudent\b/.test(txt)) return "stat_ttest";
  if (/\beigen\b/.test(txt)) return "mat_eigen";
  if (txt.includes("dekomposisi lu") || txt.includes("pa = lu")) return "mat_lu";
  if (/\b(svd|singular)\b/.test(txt)) return "mat_svd";
  if (txt.includes("gram-schmidt") || /\bortonormal\b/.test(txt)) return "mat_gram_schmidt";
  if (/\b(invers|adjoin)\b/.test(txt)) return "mat_inv";
  if (/\b(determinan|sarrus)\b/.test(txt)) return "mat_det";
  if (/\b(eliminasi|substitusi|cramer|spldv|spltv)\b/.test(txt)) return "spldv";
  if (/\bfaktor\b/.test(txt) || /\bpemfaktoran\b/.test(txt)) return "quad_factor";
  if (txt.includes("lingkaran satuan") || /\b(trigonometri|sin|cos|tan)\b/.test(txt)) {
    return "trig_unit_circle";
  }
  if (/\bpythagoras\b/.test(txt) || txt.includes("sisi miring")) return "pythagoras";
  if (/\b(proyeksi|dot)\b/.test(txt)) return "vec_proj";
  if (/\bakar\b/.test(txt)) return "sqrt_concept";
  return "basic_ops";
}

// ============================================================================
// Digit-by-Digit Carry Breakdown Engine (`99 × 9`, `99 × 29`, etc.)
// ============================================================================

export interface DigitCarryStep {
  colFromRight: number;
  placeName: string;
  topDigit: number;
  botDigit: number;
  carryIn: number;
  rawProd: number;
  total: number;
  writeDigit: number;
  carryOut: number;
  isFinalFlush: boolean;
  caption: string;
}

export interface PartialCarryRow {
  botDigit: number;
  shift: number;
  carriesAbove: (number | null)[]; // aligned to `absA` indices (0..absA.length-1)
  rowResult: string;
  steps: DigitCarryStep[];
}

export interface DigitCarryMulResult {
  absA: string;
  absB: string;
  negative: boolean;
  finalProduct: string;
  rows: PartialCarryRow[];
}

const PLACE_NAMES = ["Satuan", "Puluhan", "Ratusan", "Ribuan", "Puluh ribuan", "Ratus ribuan"];

function placeLabel(idxFromRight: number): string {
  return PLACE_NAMES[idxFromRight] ?? `Kolom 10^${idxFromRight}`;
}

/**
 * Computes exact digit-by-digit multiplication steps with explicit carry ("simpanan")
 * for arbitrarily sized integers (using BigInt for exact final sum!).
 */
export function computeDigitCarryMul(aStr: string, bStr: string): DigitCarryMulResult {
  const cleanA = aStr.trim().replace(/^(-|\+)/, "");
  const cleanB = bStr.trim().replace(/^(-|\+)/, "");
  const absA = /^\d+$/.test(cleanA) ? cleanA.replace(/^0+(?=\d)/, "") : "0";
  const absB = /^\d+$/.test(cleanB) ? cleanB.replace(/^0+(?=\d)/, "") : "0";
  const negA = aStr.trim().startsWith("-");
  const negB = bStr.trim().startsWith("-");
  const negative = negA !== negB && absA !== "0" && absB !== "0";

  const rows: PartialCarryRow[] = [];
  for (let bi = absB.length - 1; bi >= 0; bi--) {
    const botDigit = Number(absB[bi]);
    const shift = absB.length - 1 - bi;
    let carry = 0;
    const carriesAbove: (number | null)[] = new Array(absA.length).fill(null);
    const digitsOut: number[] = [];
    const steps: DigitCarryStep[] = [];

    for (let ai = absA.length - 1; ai >= 0; ai--) {
      const topDigit = Number(absA[ai]);
      const colFromRight = absA.length - 1 - ai;
      const carryIn = carry;
      if (carryIn > 0) {
        carriesAbove[ai] = carryIn;
      }
      const rawProd = topDigit * botDigit;
      const total = rawProd + carryIn;
      const isLeftmost = ai === 0;
      const writeDigit = isLeftmost ? total : total % 10;
      const carryOut = isLeftmost ? 0 : Math.floor(total / 10);

      const mulPart = `${topDigit} × ${botDigit} = ${rawProd}`;
      const addPart = carryIn > 0 ? ` + simpanan ${carryIn} = ${total}` : "";
      const outPart = isLeftmost
        ? `tulis ${total}`
        : carryOut > 0
          ? `tulis ${writeDigit}, simpan ${carryOut}`
          : `tulis ${writeDigit}`;

      steps.push({
        colFromRight,
        placeName: placeLabel(colFromRight),
        topDigit,
        botDigit,
        carryIn,
        rawProd,
        total,
        writeDigit,
        carryOut,
        isFinalFlush: isLeftmost,
        caption: `${placeLabel(colFromRight)}: ${mulPart}${addPart} → ${outPart}`,
      });

      if (isLeftmost) {
        const s = String(total);
        for (let k = s.length - 1; k >= 0; k--) {
          digitsOut.push(Number(s[k]));
        }
      } else {
        digitsOut.push(writeDigit);
      }
      carry = carryOut;
    }

    const rowResult = digitsOut.reverse().join("").replace(/^0+(?=\d)/, "") || "0";
    rows.push({ botDigit, shift, carriesAbove, rowResult, steps });
  }

  const finalProduct = (BigInt(absA) * BigInt(absB)).toString();
  return { absA, absB, negative, finalProduct, rows };
}

function escHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/**
 * Renders an explicit digit-by-digit multiplication SVG with floating amber carry superscripts
 * above `absA` (for the active/first partial row) plus clickable step breakdown list!
 */
export function renderDigitCarryMulSvg(aStr: string, bStr: string, activeRowIdx = 0): string {
  const res = computeDigitCarryMul(aStr, bStr);
  const rowIdx = Math.max(0, Math.min(res.rows.length - 1, activeRowIdx));
  const activeRow = res.rows[rowIdx];

  const cellW = 26;
  const rowH = 28;
  const cols = Math.max(res.absA.length, res.absB.length, res.finalProduct.length) + 2;
  const width = Math.max(190, cols * cellW + 56);
  const totalRows = 3 + res.rows.length + (res.rows.length > 1 ? 1 : 0);
  const height = totalRows * rowH + 26;
  const rightX = width - 44;

  const drawRight = (text: string, y: number, shift: number, cls: string) => {
    let out = "";
    for (let i = 0; i < text.length; i++) {
      const off = shift + (text.length - 1 - i);
      const x = rightX - off * cellW;
      out += `<text x="${x}" y="${y}" text-anchor="middle" class="${cls}">${escHtml(text[i])}</text>`;
    }
    return out;
  };

  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" class="math-svg carry-mul-svg">`;

  // Row 0: Floating amber carry ("simpanan") superscripts directly above `absA`!
  const carryY = 20;
  if (activeRow) {
    for (let ai = 0; ai < res.absA.length; ai++) {
      const cVal = activeRow.carriesAbove[ai];
      if (cVal !== null && cVal > 0) {
        const off = res.absA.length - 1 - ai;
        const x = rightX - off * cellW;
        svg += `<rect x="${x - 10}" y="${carryY - 12}" width="20" height="15" rx="7.5" fill="rgba(245,158,11,0.22)" stroke="#d97706" stroke-width="1"/>`;
        svg += `<text x="${x}" y="${carryY - 1}" text-anchor="middle" font-size="10" font-weight="700" font-family="var(--font-mono)" fill="#d97706">+${cVal}</text>`;
      }
    }
  }

  let y = 46;
  svg += drawRight(res.absA, y, 0, "svg-digit");
  y += rowH;
  svg += drawRight(res.absB, y, 0, "svg-digit");
  svg += `<text x="${rightX + 24}" y="${y}" text-anchor="middle" class="svg-op">×</text>`;
  svg += `<line x1="18" y1="${y + 8}" x2="${width - 14}" y2="${y + 8}" class="svg-rule"/>`;

  res.rows.forEach((r, idx) => {
    y += rowH;
    const cls =
      res.rows.length === 1
        ? "svg-quotient"
        : idx === rowIdx
          ? "svg-digit-hl"
          : "svg-digit";
    svg += drawRight(r.rowResult, y, r.shift, cls);
    if (r.shift > 0) {
      svg += drawRight("·".repeat(r.shift), y, 0, "svg-muted");
    }
  });

  if (res.rows.length > 1) {
    svg += `<text x="${rightX + 24}" y="${y}" text-anchor="middle" class="svg-op">+</text>`;
    svg += `<line x1="18" y1="${y + 8}" x2="${width - 14}" y2="${y + 8}" class="svg-rule"/>`;
    y += rowH;
    svg += drawRight((res.negative ? "-" : "") + res.finalProduct, y, 0, "svg-quotient");
  }

  svg += `</svg>`;
  return svg;
}

/** Renders the full digit-by-digit carry explanation card HTML (SVG + micro steps). */
export function renderDigitCarryBreakdownHtml(aStr: string, bStr: string): string {
  const res = computeDigitCarryMul(aStr, bStr);
  const svg = renderDigitCarryMulSvg(aStr, bStr, 0);

  const rowBlocks = res.rows
    .map((r, rIdx) => {
      const header =
        res.rows.length > 1
          ? `<div class="carry-row-head">Baris ${rIdx + 1}: ${escHtml(res.absA)} × ${r.botDigit}${r.shift > 0 ? ` (geser ${r.shift} kolom)` : ""} = <strong>${escHtml(r.rowResult)}</strong></div>`
          : "";
      const items = r.steps
        .map(
          (st, i) => `
          <div class="carry-micro-step">
            <span class="carry-step-num">${i + 1}</span>
            <span class="carry-step-txt">${escHtml(st.caption)}</span>
            ${st.carryOut > 0 ? `<span class="carry-pill">simpan +${st.carryOut}</span>` : ""}
          </div>`,
        )
        .join("");
      return `${header}<div class="carry-micro-list">${items}</div>`;
    })
    .join("");

  return `
    <div class="carry-breakdown-box">
      <div class="carry-svg-wrap">${svg}</div>
      ${rowBlocks}
    </div>
  `;
}

export interface ColumnMulSpotlightStep {
  kind: "digit" | "sum";
  rowIdx: number;
  digitStepIdx: number;
  caption: string;
}

/** Builds exact Spotlight step list (one per digit-carry step + final sum step when multi-digit). */
export function buildColumnMulSpotlightSteps(aStr: string, bStr: string): ColumnMulSpotlightStep[] {
  const res = computeDigitCarryMul(aStr, bStr);
  const steps: ColumnMulSpotlightStep[] = [];
  res.rows.forEach((r, rIdx) => {
    const rowPrefix = res.rows.length > 1 ? `Baris ${rIdx + 1} (×${r.botDigit}) · ` : "";
    r.steps.forEach((st, dIdx) => {
      steps.push({
        kind: "digit",
        rowIdx: rIdx,
        digitStepIdx: dIdx,
        caption: `${rowPrefix}${st.caption}`,
      });
    });
  });
  if (res.rows.length > 1) {
    const parts = res.rows.map((r) => `${r.rowResult}${"0".repeat(r.shift)}`).join(" + ");
    steps.push({
      kind: "sum",
      rowIdx: res.rows.length,
      digitStepIdx: 0,
      caption: `Jumlahkan semua baris: ${parts} = ${(res.negative ? "-" : "") + res.finalProduct}`,
    });
  }
  return steps;
}

/**
 * Renders deterministic Spotlight Step Progression for Perkalian Bersusun:
 * - Spotlight mode (`showAll = false`): dims completed rows/digits, highlights active pair + single active amber carry in top slot, hides future rows.
 * - Reveal All mode (`showAll = true`): full brightness on all rows, hides overlapping top carry badge, shows full micro-step summary list below.
 */
export function renderColumnMulSpotlightHtml(
  aStr: string,
  bStr: string,
  stepIdx: number,
  showAll: boolean,
): string {
  const res = computeDigitCarryMul(aStr, bStr);
  const spSteps = buildColumnMulSpotlightSteps(aStr, bStr);
  const clampedIdx = Math.max(0, Math.min(spSteps.length - 1, stepIdx));
  const cur = spSteps[clampedIdx];
  const isSumActive = !showAll && cur?.kind === "sum";
  const activeRowIdx = !showAll && cur?.kind === "digit" ? cur.rowIdx : -1;
  const activeDigitIdx = !showAll && cur?.kind === "digit" ? cur.digitStepIdx : -1;

  const cellW = 28;
  const rowH = 30;
  const cols = Math.max(res.absA.length, res.absB.length, res.finalProduct.length) + 2;
  const width = Math.max(210, cols * cellW + 60);
  const totalRows = 3 + res.rows.length + (res.rows.length > 1 ? 1 : 0);
  const height = totalRows * rowH + 26;
  const rightX = width - 46;

  const colX = (offFromRight: number) => rightX - offFromRight * cellW;

  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" class="math-svg carry-mul-svg">`;

  // Active top carry slot (ONLY in Spotlight digit mode — replaces previous row's carry cleanly, hidden in `Semua`!).
  const carryY = 21;
  if (!showAll && cur?.kind === "digit") {
    const activeRow = res.rows[activeRowIdx];
    const dStep = activeRow?.steps[activeDigitIdx];
    if (dStep) {
      // Show carry being added right now (above current top digit) OR newly generated carry (above next left digit)!
      if (dStep.carryIn > 0) {
        const cx = colX(dStep.colFromRight);
        svg += `<rect x="${cx - 12}" y="${carryY - 13}" width="24" height="17" rx="8.5" fill="rgba(245,158,11,0.28)" stroke="#f59e0b" stroke-width="1.5"/>`;
        svg += `<text x="${cx}" y="${carryY - 1}" text-anchor="middle" font-size="10.5" font-weight="700" font-family="var(--font-mono)" fill="#f59e0b">+${dStep.carryIn}</text>`;
      }
      if (dStep.carryOut > 0) {
        const cx = colX(dStep.colFromRight + 1);
        svg += `<rect x="${cx - 12}" y="${carryY - 13}" width="24" height="17" rx="8.5" fill="rgba(245,158,11,0.22)" stroke="#f59e0b" stroke-width="1.4" stroke-dasharray="3 2"/>`;
        svg += `<text x="${cx}" y="${carryY - 1}" text-anchor="middle" font-size="10.5" font-weight="700" font-family="var(--font-mono)" fill="#f59e0b">+${dStep.carryOut}</text>`;
      }
    }
  }

  // Row 1: Top multiplicand `absA` (dims during final sum step; highlights active digit during digit step!)
  let y = 48;
  const topDimClass = isSumActive ? " svg-dimmed" : "";
  for (let i = 0; i < res.absA.length; i++) {
    const off = res.absA.length - 1 - i;
    const x = colX(off);
    const isActTop =
      !showAll &&
      cur?.kind === "digit" &&
      res.rows[activeRowIdx]?.steps[activeDigitIdx]?.colFromRight === off;
    if (isActTop) {
      svg += `<rect x="${x - 11}" y="${y - 19}" width="22" height="24" rx="6" fill="rgba(29,168,235,0.2)" stroke="var(--vector-cyan)" stroke-width="1.4"/>`;
    }
    svg += `<text x="${x}" y="${y}" text-anchor="middle" class="svg-digit${isActTop ? " svg-digit-hl" : topDimClass}">${escHtml(res.absA[i])}</text>`;
  }

  // Row 2: Bottom multiplier `absB`
  y += rowH;
  for (let i = 0; i < res.absB.length; i++) {
    const off = res.absB.length - 1 - i;
    const x = colX(off);
    const isActBot = !showAll && cur?.kind === "digit" && off === res.rows[activeRowIdx]?.shift;
    const isDoneBot = !showAll && cur?.kind === "digit" && off < res.rows[activeRowIdx]?.shift;
    if (isActBot) {
      svg += `<rect x="${x - 11}" y="${y - 19}" width="22" height="24" rx="6" fill="rgba(245,158,11,0.2)" stroke="#f59e0b" stroke-width="1.4"/>`;
    }
    const cls = isActBot
      ? "svg-digit svg-rem-active"
      : isSumActive || isDoneBot
        ? "svg-digit svg-dimmed"
        : "svg-digit";
    svg += `<text x="${x}" y="${y}" text-anchor="middle" class="${cls}">${escHtml(res.absB[i])}</text>`;
  }
  svg += `<text x="${rightX + 26}" y="${y}" text-anchor="middle" class="svg-op${topDimClass}">×</text>`;
  svg += `<line x1="16" y1="${y + 9}" x2="${width - 12}" y2="${y + 9}" class="svg-rule${topDimClass}"/>`;

  // Partial product rows
  res.rows.forEach((r, rIdx) => {
    y += rowH;
    const visible = showAll || isSumActive || rIdx <= activeRowIdx;
    if (!visible) return;

    const isDoneRow = !showAll && !isSumActive && rIdx < activeRowIdx;
    const isCurrentRow = !showAll && !isSumActive && rIdx === activeRowIdx;

    // Shift placeholder dots (for tens/hundreds partial rows)
    for (let s = 0; s < r.shift; s++) {
      const x = colX(s);
      svg += `<text x="${x}" y="${y}" text-anchor="middle" class="svg-muted${isDoneRow ? " svg-dimmed" : ""}">·</text>`;
    }

    // How many rightmost digits of `r.rowResult` are revealed so far?
    let revealedCount = r.rowResult.length;
    if (isCurrentRow) {
      const st = r.steps[activeDigitIdx];
      revealedCount = st?.isFinalFlush ? r.rowResult.length : activeDigitIdx + 1;
    }

    for (let i = 0; i < r.rowResult.length; i++) {
      const idxFromRight = r.rowResult.length - 1 - i;
      if (idxFromRight >= revealedCount) continue;
      const x = colX(r.shift + idxFromRight);
      const isNewestDigit =
        isCurrentRow &&
        (r.steps[activeDigitIdx]?.isFinalFlush
          ? idxFromRight >= activeDigitIdx
          : idxFromRight === activeDigitIdx);
      const cls = isDoneRow
        ? "svg-digit svg-dimmed"
        : isNewestDigit
          ? "svg-digit svg-rem-active"
          : res.rows.length === 1 && showAll
            ? "svg-quotient"
            : isSumActive
              ? "svg-digit"
              : "svg-quotient";
      svg += `<text x="${x}" y="${y}" text-anchor="middle" class="${cls}">${escHtml(r.rowResult[i])}</text>`;
    }
  });

  // Final sum row (for multi-digit multipliers)
  if (res.rows.length > 1) {
    const showSum = showAll || isSumActive;
    if (showSum) {
      svg += `<text x="${rightX + 26}" y="${y}" text-anchor="middle" class="svg-op">+</text>`;
      svg += `<line x1="16" y1="${y + 9}" x2="${width - 12}" y2="${y + 9}" class="svg-rule"/>`;
      y += rowH;
      const finalTxt = (res.negative ? "-" : "") + res.finalProduct;
      for (let i = 0; i < finalTxt.length; i++) {
        const off = finalTxt.length - 1 - i;
        const x = colX(off);
        svg += `<text x="${x}" y="${y}" text-anchor="middle" class="svg-quotient">${escHtml(finalTxt[i])}</text>`;
      }
    }
  }

  svg += `</svg>`;

  // In `Semua` mode, show the full micro breakdown list cleanly below; in Spotlight mode keep compact 1-screen fit!
  const detailListHtml = showAll
    ? res.rows
        .map((r, rIdx) => {
          const head =
            res.rows.length > 1
              ? `<div class="carry-row-head">Baris ${rIdx + 1}: ${escHtml(res.absA)} × ${r.botDigit}${r.shift > 0 ? ` (geser ${r.shift} kolom)` : ""} = <strong>${escHtml(r.rowResult)}</strong></div>`
              : "";
          const items = r.steps
            .map(
              (st, i) => `
              <div class="carry-micro-step">
                <span class="carry-step-num">${i + 1}</span>
                <span class="carry-step-txt">${escHtml(st.caption)}</span>
                ${st.carryOut > 0 ? `<span class="carry-pill">simpan +${st.carryOut}</span>` : ""}
              </div>`,
            )
            .join("");
          return `${head}<div class="carry-micro-list">${items}</div>`;
        })
        .join("")
    : "";

  return `
    <div class="carry-breakdown-box">
      <div class="carry-svg-wrap">${svg}</div>
      ${detailListHtml}
    </div>
  `;
}

// ============================================================================
// Column Addition (Carry) & Subtraction (Chain Borrow / Coret) Spotlight Engine
// ============================================================================

export type AddSubOp = "add" | "sub";

export interface AddSubColumnStep {
  colFromRight: number;
  placeName: string;
  topOrig: number;
  topEffective: number;
  botDigit: number;
  carryIn: number;
  carryOut: number;
  borrowedCols: number[]; // columns from right touched by a borrow chain on this step
  /** Snapshot of top digits after this step (length = totalCols, index 0 = rightmost). */
  topSnapshot: number[];
  /** Snapshot of crossed-out flags after this step (index 0 = rightmost). */
  crossedSnapshot: boolean[];
  writeDigit: number;
  caption: string;
}

export interface DigitAddSubResult {
  op: AddSubOp;
  origA: string;
  origB: string;
  topStr: string;
  botStr: string;
  swappedForNegative: boolean;
  finalResult: string;
  steps: AddSubColumnStep[];
}

export function computeDigitAddSub(aStr: string, bStr: string, op: AddSubOp): DigitAddSubResult {
  const cleanA = aStr.trim().replace(/^\+/, "").replace(/^0+(?=\d)/, "") || "0";
  const cleanB = bStr.trim().replace(/^\+/, "").replace(/^0+(?=\d)/, "") || "0";
  const bigA = BigInt(cleanA);
  const bigB = BigInt(cleanB);

  let topStr = cleanA;
  let botStr = cleanB;
  let swappedForNegative = false;
  if (op === "sub" && bigA < bigB) {
    topStr = cleanB;
    botStr = cleanA;
    swappedForNegative = true;
  }

  const finalBig = op === "add" ? bigA + bigB : bigA - bigB;
  const finalResult = finalBig.toString();

  const cols = Math.max(topStr.length, botStr.length);
  const topDigits: number[] = Array.from({ length: cols }, (_, off) => {
    const idx = topStr.length - 1 - off;
    return idx >= 0 ? Number(topStr[idx]) : 0;
  });
  const botDigits: number[] = Array.from({ length: cols }, (_, off) => {
    const idx = botStr.length - 1 - off;
    return idx >= 0 ? Number(botStr[idx]) : 0;
  });

  const steps: AddSubColumnStep[] = [];
  if (op === "add") {
    let carry = 0;
    const crossed = new Array(cols).fill(false);
    for (let off = 0; off < cols; off++) {
      const a = topDigits[off];
      const b = botDigits[off];
      const carryIn = carry;
      const sum = a + b + carryIn;
      const isLeftmost = off === cols - 1;
      const writeDigit = isLeftmost ? sum : sum % 10;
      const carryOut = isLeftmost ? 0 : Math.floor(sum / 10);

      const addTxt = carryIn > 0 ? `${a} + ${b} + simpanan ${carryIn} = ${sum}` : `${a} + ${b} = ${sum}`;
      const outTxt = isLeftmost
        ? `tulis ${sum}`
        : carryOut > 0
          ? `tulis ${writeDigit}, simpan +${carryOut}`
          : `tulis ${writeDigit}`;
      steps.push({
        colFromRight: off,
        placeName: placeLabel(off),
        topOrig: a,
        topEffective: a,
        botDigit: b,
        carryIn,
        carryOut,
        borrowedCols: [],
        topSnapshot: [...topDigits],
        crossedSnapshot: [...crossed],
        writeDigit,
        caption: `${placeLabel(off)}: ${addTxt} → ${outTxt}`,
      });
      carry = carryOut;
    }
  } else {
    // Subtraction with exact chain-borrowing across zeros (e.g. 502 - 168, 1000 - 437)!
    const curTop = [...topDigits];
    const crossed = new Array(cols).fill(false);
    for (let off = 0; off < cols; off++) {
      const topOrig = topDigits[off];
      const b = botDigits[off];
      const borrowedCols: number[] = [];

      if (curTop[off] < b) {
        // Find nearest non-zero donor to the left
        let donor = off + 1;
        while (donor < cols && curTop[donor] === 0) {
          donor++;
        }
        if (donor < cols) {
          curTop[donor] -= 1;
          crossed[donor] = true;
          borrowedCols.push(donor);
          for (let mid = donor - 1; mid > off; mid--) {
            curTop[mid] = 9;
            crossed[mid] = true;
            borrowedCols.push(mid);
          }
          curTop[off] += 10;
          crossed[off] = true;
          borrowedCols.push(off);
        }
      }

      const topEff = curTop[off];
      const diff = topEff - b;
      const borrowNote =
        borrowedCols.length > 0
          ? `pinjam ke kiri (jadi ${topEff}), lalu ${topEff} − ${b} = ${diff}`
          : `${topEff} − ${b} = ${diff}`;
      steps.push({
        colFromRight: off,
        placeName: placeLabel(off),
        topOrig,
        topEffective: topEff,
        botDigit: b,
        carryIn: 0,
        carryOut: 0,
        borrowedCols,
        topSnapshot: [...curTop],
        crossedSnapshot: [...crossed],
        writeDigit: diff,
        caption: `${placeLabel(off)}: ${borrowNote}`,
      });
    }
  }

  return {
    op,
    origA: cleanA,
    origB: cleanB,
    topStr,
    botStr,
    swappedForNegative,
    finalResult,
    steps,
  };
}

export function renderAddSubSpotlightHtml(
  aStr: string,
  bStr: string,
  op: AddSubOp,
  stepIdx: number,
  showAll: boolean,
): string {
  const res = computeDigitAddSub(aStr, bStr, op);
  const clamped = Math.max(0, Math.min(res.steps.length - 1, stepIdx));
  const activeStep = res.steps[clamped];
  const cols = Math.max(res.topStr.length, res.botStr.length, res.finalResult.replace(/^-/, "").length);

  const cellW = 32;
  const rowH = 30;
  const width = Math.max(210, (cols + 2) * cellW + 48);
  const height = 148;
  const rightX = width - 48;
  const colX = (off: number) => rightX - off * cellW;

  const snapTop = showAll
    ? res.steps[res.steps.length - 1]?.topSnapshot ?? []
    : activeStep?.topSnapshot ?? [];
  const snapCrossed = showAll
    ? res.steps[res.steps.length - 1]?.crossedSnapshot ?? []
    : activeStep?.crossedSnapshot ?? [];

  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" class="math-svg carry-mul-svg">`;

  // Row 0: Carry badges (add) OR Borrowed updated numbers (sub)
  const badgeY = 23;
  if (op === "add") {
    for (let off = 0; off < res.steps.length; off++) {
      const st = res.steps[off];
      const showCarryHere = showAll
        ? st.carryIn > 0
        : (off === clamped && st.carryIn > 0) || (off === clamped + 1 && activeStep.carryOut > 0);
      if (!showCarryHere) continue;
      const cVal = showAll
        ? st.carryIn
        : off === clamped
          ? st.carryIn
          : activeStep.carryOut;
      const isNew = !showAll && off === clamped + 1;
      const cx = colX(off);
      svg += `<rect x="${cx - 12}" y="${badgeY - 13}" width="24" height="17" rx="8.5" fill="rgba(245,158,11,${isNew ? "0.2" : "0.28"})" stroke="#f59e0b" stroke-width="1.4"${isNew ? ' stroke-dasharray="3 2"' : ""}/>`;
      svg += `<text x="${cx}" y="${badgeY - 1}" text-anchor="middle" font-size="10.5" font-weight="700" font-family="var(--font-mono)" fill="#f59e0b">+${cVal}</text>`;
    }
  } else {
    for (let off = 0; off < snapTop.length; off++) {
      if (!snapCrossed[off]) continue;
      const isDim = !showAll && off < clamped;
      const isActiveTouch = !showAll && (off === clamped || activeStep.borrowedCols.includes(off));
      const cx = colX(off);
      const valStr = String(snapTop[off]);
      const bw = valStr.length >= 2 ? 26 : 20;
      svg += `<rect x="${cx - bw / 2}" y="${badgeY - 13}" width="${bw}" height="17" rx="8.5" fill="rgba(245,158,11,${isActiveTouch ? "0.28" : "0.15"})" stroke="#f59e0b" stroke-width="${isActiveTouch ? 1.5 : 1.1}" class="${isDim ? "svg-dimmed" : ""}"/>`;
      svg += `<text x="${cx}" y="${badgeY - 1}" text-anchor="middle" font-size="10.5" font-weight="700" font-family="var(--font-mono)" fill="#f59e0b" class="${isDim ? "svg-dimmed" : ""}">${escHtml(valStr)}</text>`;
    }
  }

  // Row 1: Top number
  const topY = 52;
  for (let i = 0; i < res.topStr.length; i++) {
    const off = res.topStr.length - 1 - i;
    const cx = colX(off);
    const isAct = !showAll && off === clamped;
    const isDone = !showAll && off < clamped;
    const isCrossed = op === "sub" && Boolean(snapCrossed[off]);
    if (isAct && !isCrossed) {
      svg += `<rect x="${cx - 11}" y="${topY - 19}" width="22" height="24" rx="6" fill="rgba(29,168,235,0.2)" stroke="var(--vector-cyan)" stroke-width="1.4"/>`;
    }
    const cls = isCrossed
      ? "svg-digit svg-dimmed"
      : isAct
        ? "svg-digit svg-digit-hl"
        : isDone
          ? "svg-digit svg-dimmed"
          : "svg-digit";
    svg += `<text x="${cx}" y="${topY}" text-anchor="middle" class="${cls}">${escHtml(res.topStr[i])}</text>`;
    if (isCrossed) {
      svg += `<line x1="${cx - 8}" y1="${topY + 2}" x2="${cx + 8}" y2="${topY - 15}" stroke="#ef4444" stroke-width="1.8" stroke-linecap="round" class="${isDone ? "svg-dimmed" : ""}"/>`;
    }
  }

  // Row 2: Bottom number + operator + rule
  const botY = topY + rowH;
  for (let i = 0; i < res.botStr.length; i++) {
    const off = res.botStr.length - 1 - i;
    const cx = colX(off);
    const isAct = !showAll && off === clamped;
    const isDone = !showAll && off < clamped;
    if (isAct) {
      svg += `<rect x="${cx - 11}" y="${botY - 19}" width="22" height="24" rx="6" fill="rgba(245,158,11,0.18)" stroke="#f59e0b" stroke-width="1.4"/>`;
    }
    const cls = isAct ? "svg-digit svg-rem-active" : isDone ? "svg-digit svg-dimmed" : "svg-digit";
    svg += `<text x="${cx}" y="${botY}" text-anchor="middle" class="${cls}">${escHtml(res.botStr[i])}</text>`;
  }
  svg += `<text x="${rightX + 26}" y="${botY}" text-anchor="middle" class="svg-op">${op === "add" ? "+" : "−"}</text>`;
  svg += `<line x1="16" y1="${botY + 9}" x2="${width - 12}" y2="${botY + 9}" class="svg-rule"/>`;

  // Row 3: Result digits revealed up to `clamped` (or all in `showAll`)
  const resY = botY + rowH + 4;
  const absRes = res.finalResult.replace(/^-/, "");
  const revealedCols = showAll
    ? absRes.length
    : clamped === res.steps.length - 1
      ? absRes.length
      : clamped + 1;

  for (let i = 0; i < absRes.length; i++) {
    const off = absRes.length - 1 - i;
    if (off >= revealedCols) continue;
    const cx = colX(off);
    const isNewest =
      !showAll &&
      (clamped === res.steps.length - 1 ? off >= clamped : off === clamped);
    const isDone = !showAll && off < clamped;
    const cls = isDone ? "svg-digit svg-dimmed" : isNewest ? "svg-digit svg-rem-active" : "svg-quotient";
    svg += `<text x="${cx}" y="${resY}" text-anchor="middle" class="${cls}">${escHtml(absRes[i])}</text>`;
  }

  if (res.swappedForNegative && (showAll || clamped === res.steps.length - 1)) {
    const negX = colX(absRes.length);
    svg += `<text x="${negX}" y="${resY}" text-anchor="middle" class="svg-minus">−</text>`;
  }

  svg += `</svg>`;

  const swapNote = res.swappedForNegative
    ? `<div class="carry-row-head">Karena ${escHtml(res.origA)} &lt; ${escHtml(res.origB)}, hitung ${escHtml(res.origB)} − ${escHtml(res.origA)} lalu beri tanda negatif (−).</div>`
    : "";

  const detailList = showAll
    ? `<div class="carry-micro-list">${res.steps
        .map(
          (st, i) => `
          <div class="carry-micro-step">
            <span class="carry-step-num">${i + 1}</span>
            <span class="carry-step-txt">${escHtml(st.caption)}</span>
            ${
              st.carryOut > 0
                ? `<span class="carry-pill">simpan +${st.carryOut}</span>`
                : st.borrowedCols.length > 0
                  ? `<span class="carry-pill">pinjam</span>`
                  : ""
            }
          </div>`,
        )
        .join("")}</div>`
    : "";

  return `
    <div class="carry-breakdown-box">
      ${swapNote}
      <div class="carry-svg-wrap">${svg}</div>
      ${detailList}
    </div>
  `;
}

// ============================================================================
// Interactive Prime Factor Tree SVG Spotlight (`nt_prime_factor`)
// ============================================================================

export interface PrimeSplitStep {
  parent: number;
  primeLeft: number;
  quotientRight: number;
  rightIsPrime: boolean;
  caption: string;
}

export interface PrimeFactorTreeResult {
  n: number;
  isAlreadyPrime: boolean;
  splits: PrimeSplitStep[];
  primes: number[];
  formattedPow: string;
  captions: string[];
}

export function buildPrimeFactorTree(n: number): PrimeFactorTreeResult {
  const safeN = Math.max(2, Math.floor(Math.abs(n)));
  const splits: PrimeSplitStep[] = [];
  const primes: number[] = [];

  let cur = safeN;
  while (cur > 1) {
    let found = 0;
    for (let d = 2; d * d <= cur; d++) {
      if (cur % d === 0) {
        found = d;
        break;
      }
    }
    if (found === 0) {
      primes.push(cur);
      break;
    }
    const q = Math.floor(cur / found);
    let qIsPrime = true;
    for (let d = 2; d * d <= q; d++) {
      if (q % d === 0) {
        qIsPrime = false;
        break;
      }
    }
    splits.push({
      parent: cur,
      primeLeft: found,
      quotientRight: q,
      rightIsPrime: qIsPrime,
      caption: qIsPrime
        ? `Bagi ${cur} dengan prima ${found} → hasil ${q} (keduanya sudah prima!)`
        : `Bagi ${cur} dengan prima terkecil ${found} → cabang ${found} (prima) dan ${q}`,
    });
    primes.push(found);
    cur = q;
  }

  // Group into exponent notation `2² × 3²`
  const counts = new Map<number, number>();
  for (const p of primes) {
    counts.set(p, (counts.get(p) ?? 0) + 1);
  }
  const supMap: Record<string, string> = {
    "0": "⁰",
    "1": "¹",
    "2": "²",
    "3": "³",
    "4": "⁴",
    "5": "⁵",
    "6": "⁶",
    "7": "⁷",
    "8": "⁸",
    "9": "⁹",
  };
  const toSup = (k: number) =>
    String(k)
      .split("")
      .map((ch) => supMap[ch] ?? ch)
      .join("");
  const formattedPow = Array.from(counts.entries())
    .map(([p, e]) => (e === 1 ? `${p}` : `${p}${toSup(e)}`))
    .join(" × ");

  const isAlreadyPrime = splits.length === 0;
  const captions = isAlreadyPrime
    ? [`${safeN} sudah merupakan bilangan prima (tidak bisa dipecah lagi).`]
    : [
        ...splits.map((s) => s.caption),
        `Kumpulkan seluruh daun prima hijau: ${safeN} = ${formattedPow}`,
      ];

  return { n: safeN, isAlreadyPrime, splits, primes, formattedPow, captions };
}

function drawPrimePillSvg(
  cx: number,
  cy: number,
  val: number,
  fill: string,
  stroke: string,
  txtColor: string,
  strokeWidth: number,
  dim: boolean,
): string {
  const s = String(val);
  const cls = dim ? "svg-dimmed" : "";
  if (s.length <= 2) {
    return `<g class="${cls}"><circle cx="${cx}" cy="${cy}" r="18" fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth}"/><text x="${cx}" y="${cy + 4.8}" text-anchor="middle" font-size="13" font-weight="700" font-family="var(--font-mono)" fill="${txtColor}">${s}</text></g>`;
  }
  const w = Math.max(46, Math.round(s.length * 8.4 + 18));
  const h = 30;
  return `<g class="${cls}"><rect x="${cx - w / 2}" y="${cy - h / 2}" width="${w}" height="${h}" rx="15" fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth}"/><text x="${cx}" y="${cy + 4.8}" text-anchor="middle" font-size="12.5" font-weight="700" font-family="var(--font-mono)" fill="${txtColor}">${s}</text></g>`;
}

export function renderPrimeTreeSpotlightHtml(
  n: number,
  stepIdx: number,
  showAll: boolean,
): string {
  const tree = buildPrimeFactorTree(n);
  const totalSteps = tree.captions.length;
  const clamped = Math.max(0, Math.min(totalSteps - 1, stepIdx));
  const isFinalGather = !showAll && !tree.isAlreadyPrime && clamped === tree.splits.length;

  const edgeColor = "rgba(148,163,184,0.62)";

  if (tree.isAlreadyPrime) {
    const W = 280;
    const H = 112;
    let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" class="math-svg prime-tree-svg">`;
    svg += drawPrimePillSvg(W / 2, 46, tree.n, "rgba(16,185,129,0.22)", "#10b981", "#10b981", 2.2, false);
    svg += `<text x="${W / 2}" y="${H - 14}" text-anchor="middle" font-size="11" font-weight="600" fill="var(--ink-muted)">Bilangan prima (tidak bercabang)</text>`;
    svg += `</svg>`;
    return `<div class="carry-breakdown-box"><div class="carry-svg-wrap">${svg}</div></div>`;
  }

  // Deep factorizations (> 6 splits, e.g. 12000000) switch automatically to a compact
  // vertical factor ladder (fixed readable width <= 340px, zero microscopic shrinking!)
  const useVerticalLadder = tree.splits.length > 6;
  let svg = "";

  if (useVerticalLadder) {
    const maxDigits = String(tree.n).length;
    const pillPad = Math.max(52, Math.round(maxDigits * 8.4 + 22));
    const primeX = 72;
    const spineX = Math.max(216, primeX + 94 + Math.round(pillPad / 2));
    const W = Math.min(400, spineX + Math.round(pillPad / 2) + 28);
    const rowH = 44;
    const topY = 28;
    const visSplits = showAll || isFinalGather ? tree.splits.length : clamped + 1;
    const H = topY + visSplits * rowH + 34;

    svg += `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" class="math-svg prime-tree-ladder-svg">`;

    // Root node at top of spine
    const rootDim = !showAll && (isFinalGather || clamped > 0);
    svg += drawPrimePillSvg(spineX, topY, tree.n, "var(--surface)", "var(--vector-cyan)", "var(--ink-text)", 2, rootDim);

    tree.splits.forEach((sp, i) => {
      if (i >= visSplits) return;
      const yFrom = topY + i * rowH;
      const yTo = topY + (i + 1) * rowH;
      const midY = yFrom + 20;
      const isCurrentSplit = !showAll && !isFinalGather && i === clamped;
      const isPastSplit = !showAll && !isFinalGather && i < clamped;
      const branchCls = isPastSplit || isFinalGather ? "svg-dimmed" : "";
      const edgeW = isCurrentSplit ? 2.2 : 1.6;

      // Crisp visible elbow branch: parent -> left prime leaf + vertical spine -> quotient
      svg += `<path d="M ${spineX} ${yFrom + 16} L ${spineX} ${yTo - 16}" fill="none" stroke="${edgeColor}" stroke-width="${edgeW}" class="${branchCls}"/>`;
      svg += `<path d="M ${spineX} ${midY} L ${primeX + 20} ${midY} Q ${primeX} ${midY} ${primeX} ${yTo - 18}" fill="none" stroke="${edgeColor}" stroke-width="${edgeW}" class="${branchCls}"/>`;

      // Left prime leaf (emerald)
      const leftHighlight = showAll || isFinalGather || isCurrentSplit;
      svg += drawPrimePillSvg(
        primeX,
        yTo,
        sp.primeLeft,
        `rgba(16,185,129,${leftHighlight ? "0.24" : "0.14"})`,
        "#10b981",
        "#10b981",
        isFinalGather || isCurrentSplit ? 2.2 : 1.6,
        !leftHighlight,
      );

      // Right/spine quotient (emerald if final prime, amber if active composite)
      const rightIsPrime = sp.rightIsPrime;
      const rightHighlight = rightIsPrime
        ? showAll || isFinalGather || isCurrentSplit
        : showAll || isCurrentSplit || (!isFinalGather && i + 1 === clamped);
      const rFill = rightIsPrime
        ? `rgba(16,185,129,${rightHighlight ? "0.24" : "0.14"})`
        : isCurrentSplit
          ? "rgba(245,158,11,0.22)"
          : "var(--surface)";
      const rStroke = rightIsPrime ? "#10b981" : isCurrentSplit ? "#f59e0b" : edgeColor;
      const rTxt = rightIsPrime ? "#10b981" : isCurrentSplit ? "#f59e0b" : "var(--ink-text)";
      svg += drawPrimePillSvg(
        spineX,
        yTo,
        sp.quotientRight,
        rFill,
        rStroke,
        rTxt,
        rightHighlight ? 2.1 : 1.5,
        !rightHighlight,
      );
    });

    svg += `</svg>`;
  } else {
    const levels = Math.max(1, tree.splits.length + 1);
    const dx = 48;
    const dy = 52;
    const maxPillHalf = Math.max(24, Math.round((String(tree.n).length * 8.4 + 20) / 2));
    const padX = Math.max(46, maxPillHalf + 18);
    const padY = 30;
    const startX = padX + 34;
    const W = Math.min(480, Math.max(250, startX + (levels - 1) * dx + maxPillHalf + 26));
    const H = Math.max(120, padY * 2 + (levels - 1) * dy + 22);

    const parentPos = (lvl: number) => ({ x: startX + lvl * dx, y: padY + lvl * dy });
    const leftPos = (lvl: number) => ({ x: startX + lvl * dx - dx * 0.85, y: padY + (lvl + 1) * dy });

    svg += `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" class="math-svg prime-tree-svg">`;

    const rootP = parentPos(0);
    const rootDim = !showAll && (isFinalGather || clamped > 0);
    svg += drawPrimePillSvg(rootP.x, rootP.y, tree.n, "var(--surface)", "var(--vector-cyan)", "var(--ink-text)", 2, rootDim);

    tree.splits.forEach((sp, i) => {
      const visible = showAll || isFinalGather || i <= clamped;
      if (!visible) return;

      const pFrom = parentPos(i);
      const pLeft = leftPos(i);
      const pRight = parentPos(i + 1);
      const isCurrentSplit = !showAll && !isFinalGather && i === clamped;
      const isPastSplit = !showAll && !isFinalGather && i < clamped;
      const branchCls = isPastSplit || isFinalGather ? "svg-dimmed" : "";

      svg += `<line x1="${pFrom.x - 10}" y1="${pFrom.y + 15}" x2="${pLeft.x + 8}" y2="${pLeft.y - 16}" stroke="${edgeColor}" stroke-width="${isCurrentSplit ? 2.2 : 1.7}" class="${branchCls}"/>`;
      svg += `<line x1="${pFrom.x + 10}" y1="${pFrom.y + 15}" x2="${pRight.x - 8}" y2="${pRight.y - 16}" stroke="${edgeColor}" stroke-width="${isCurrentSplit ? 2.2 : 1.7}" class="${branchCls}"/>`;

      const leftHighlight = showAll || isFinalGather || isCurrentSplit;
      svg += drawPrimePillSvg(
        pLeft.x,
        pLeft.y,
        sp.primeLeft,
        `rgba(16,185,129,${leftHighlight ? "0.24" : "0.14"})`,
        "#10b981",
        "#10b981",
        isFinalGather || isCurrentSplit ? 2.3 : 1.7,
        !leftHighlight,
      );

      const rightIsPrime = sp.rightIsPrime;
      const rightHighlight = rightIsPrime
        ? showAll || isFinalGather || isCurrentSplit
        : showAll || isCurrentSplit || (!isFinalGather && i + 1 === clamped);
      const rFill = rightIsPrime
        ? `rgba(16,185,129,${rightHighlight ? "0.24" : "0.14"})`
        : isCurrentSplit
          ? "rgba(245,158,11,0.22)"
          : "var(--surface)";
      const rStroke = rightIsPrime ? "#10b981" : isCurrentSplit ? "#f59e0b" : edgeColor;
      const rTxt = rightIsPrime ? "#10b981" : isCurrentSplit ? "#f59e0b" : "var(--ink-text)";
      svg += drawPrimePillSvg(
        pRight.x,
        pRight.y,
        sp.quotientRight,
        rFill,
        rStroke,
        rTxt,
        rightHighlight ? 2.2 : 1.5,
        !rightHighlight,
      );
    });

    svg += `</svg>`;
  }

  const summaryPill =
    showAll || isFinalGather
      ? `<div class="prime-tree-result">${tree.n} = <strong>${escHtml(tree.formattedPow)}</strong></div>`
      : "";

  const wrapCls = useVerticalLadder ? "carry-svg-wrap prime-tree-scroll" : "carry-svg-wrap";

  return `
    <div class="carry-breakdown-box">
      <div class="${wrapCls}">${svg}</div>
      ${summaryPill}
    </div>
  `;
}

// ============================================================================
// Interactive Fraction Operations SVG Spotlight (`frac_visual_op`)
// Supports `+`, `-` (LCM aligned bars), `*` (Area Grid), `/` (Flip & Multiply)
// ============================================================================

export type FracOp = "add" | "sub" | "mul" | "div";
export type FracStepKind = "init" | "lcm" | "flip" | "grid" | "combine" | "reduce";

export interface FractionStep {
  kind: FracStepKind;
  caption: string;
  pill?: string;
}

export interface FractionOpResult {
  n1: number;
  d1: number;
  n2: number;
  d2: number;
  op: FracOp;
  lcmDen: number;
  scaledN1: number;
  scaledN2: number;
  mul1: number;
  mul2: number;
  rawNum: number;
  rawDen: number;
  gcdReduce: number;
  finalNum: number;
  finalDen: number;
  finalDisplay: string;
  mixedDisplay: string | null;
  steps: FractionStep[];
}

function gcdNum(a: number, b: number): number {
  let x = Math.abs(Math.trunc(a));
  let y = Math.abs(Math.trunc(b));
  while (y !== 0) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x || 1;
}

function fmtFrac(n: number, d: number): string {
  return d === 1 ? String(n) : `${n}/${d}`;
}

function fmtMixed(n: number, d: number): string | null {
  if (d <= 1) return null;
  const absN = Math.abs(n);
  if (absN <= d) return null;
  const whole = Math.floor(absN / d);
  const rem = absN % d;
  if (rem === 0) return null;
  return `${n < 0 ? "−" : ""}${whole} ${rem}/${d}`;
}

export function computeFractionOp(
  rawN1: number,
  rawD1: number,
  op: FracOp,
  rawN2: number,
  rawD2: number,
): FractionOpResult {
  const n1 = rawD1 < 0 ? -Math.trunc(rawN1) : Math.trunc(rawN1);
  const d1 = Math.max(1, Math.abs(Math.trunc(rawD1)));
  const n2 = rawD2 < 0 ? -Math.trunc(rawN2) : Math.trunc(rawN2);
  const d2 = Math.max(1, Math.abs(Math.trunc(rawD2)));

  const gD = gcdNum(d1, d2);
  const lcmDen = Math.round((d1 / gD) * d2);
  const mul1 = Math.round(lcmDen / d1);
  const mul2 = Math.round(lcmDen / d2);
  const scaledN1 = n1 * mul1;
  const scaledN2 = n2 * mul2;

  let rawNum = 0;
  let rawDen = 1;
  if (op === "add") {
    rawNum = scaledN1 + scaledN2;
    rawDen = lcmDen;
  } else if (op === "sub") {
    rawNum = scaledN1 - scaledN2;
    rawDen = lcmDen;
  } else if (op === "mul") {
    rawNum = n1 * n2;
    rawDen = d1 * d2;
  } else {
    // div: (n1/d1) / (n2/d2) = (n1 * d2) / (d1 * n2)
    rawNum = n1 * d2;
    rawDen = d1 * n2;
    if (rawDen < 0) {
      rawNum = -rawNum;
      rawDen = -rawDen;
    }
    if (rawDen === 0) rawDen = 1;
  }

  const gcdReduce = rawNum === 0 ? rawDen : gcdNum(rawNum, rawDen);
  const finalNum = rawNum === 0 ? 0 : Math.round(rawNum / gcdReduce);
  const finalDen = rawNum === 0 ? 1 : Math.round(rawDen / gcdReduce);
  const finalDisplay = fmtFrac(finalNum, finalDen);
  const mixedDisplay = fmtMixed(finalNum, finalDen);
  const opTex = op === "add" ? "+" : op === "sub" ? "-" : op === "mul" ? "\\times" : "\\div";
  const fmtFracTex = (n: number, d: number): string => {
    if (d === 1) return String(n);
    return n < 0 ? `-\\frac{${Math.abs(n)}}{${d}}` : `\\frac{${n}}{${d}}`;
  };
  const fmtMixedTex = (n: number, d: number): string | null => {
    if (d <= 1 || Math.abs(n) <= d) return null;
    const whole = Math.floor(Math.abs(n) / d);
    const rem = Math.abs(n) % d;
    if (rem === 0) return null;
    return `${n < 0 ? "-" : ""}${whole}\\frac{${rem}}{${d}}`;
  };

  const f1Tex = fmtFracTex(n1, d1);
  const f2Tex = fmtFracTex(n2, d2);
  const s1Tex = fmtFracTex(scaledN1, lcmDen);
  const s2Tex = fmtFracTex(scaledN2, lcmDen);
  const rawTex = fmtFracTex(rawNum, rawDen);
  const finalTex = fmtFracTex(finalNum, finalDen);
  const mixedTex = fmtMixedTex(finalNum, finalDen);

  const steps: FractionStep[] = [];
  if (op === "add" || op === "sub") {
    steps.push({
      kind: "init",
      caption: `Mulai dari pecahan awal $${f1Tex} ${opTex} ${f2Tex}$ ($${d1}$ potongan dan $${d2}$ potongan).`,
    });
    if (d1 !== d2) {
      steps.push({
        kind: "lcm",
        caption: `Samakan penyebut dengan $\\operatorname{KPK}(${d1}, ${d2}) = ${lcmDen}$, sehingga $${f1Tex} = ${s1Tex}$ dan $${f2Tex} = ${s2Tex}$.`,
        pill: `KPK ${lcmDen}`,
      });
    }
    steps.push({
      kind: "combine",
      caption:
        op === "add"
          ? `Penyebut sudah sama ($${lcmDen}$), jumlahkan pembilang: $${scaledN1} + ${scaledN2} = ${rawNum} \\implies ${rawTex}$.`
          : `Penyebut sudah sama ($${lcmDen}$), kurangkan pembilang: $${scaledN1} - ${scaledN2} = ${rawNum} \\implies ${rawTex}$.`,
    });
    if (gcdReduce > 1 && rawNum !== 0) {
      steps.push({
        kind: "reduce",
        caption: `Sederhanakan dengan $\\operatorname{FPB}(${Math.abs(rawNum)}, ${rawDen}) = ${gcdReduce}$: $${rawTex} = ${finalTex}${mixedTex ? ` = ${mixedTex}` : ""}$.`,
        pill: `÷${gcdReduce}`,
      });
    } else if (rawNum === 0 && rawDen > 1) {
      steps.push({
        kind: "reduce",
        caption: `Pembilangnya $0$, sehingga $\\frac{0}{${rawDen}} = 0$.`,
      });
    }
  } else if (op === "mul") {
    steps.push({
      kind: "init",
      caption: `Siapkan perkalian pecahan $${f1Tex} \\times ${f2Tex}$.`,
    });
    const useGrid = n1 > 0 && n2 > 0 && n1 <= d1 && n2 <= d2 && d1 <= 12 && d2 <= 12;
    steps.push({
      kind: "grid",
      caption: useGrid
        ? `Grid luas $${d1} \\times ${d2} = ${rawDen}$ petak: irisan $${n1}$ baris dan $${n2}$ kolom memberi $${rawNum}$ petak hijau $\\implies ${rawTex}$.`
        : `Kalikan pembilang dengan pembilang dan penyebut dengan penyebut: $\\frac{${n1} \\times ${n2}}{${d1} \\times ${d2}} = ${rawTex}$.`,
    });
    if (gcdReduce > 1 && rawNum !== 0) {
      steps.push({
        kind: "reduce",
        caption: `Sederhanakan dengan $\\operatorname{FPB}(${Math.abs(rawNum)}, ${rawDen}) = ${gcdReduce}$: $${rawTex} = ${finalTex}${mixedTex ? ` = ${mixedTex}` : ""}$.`,
        pill: `÷${gcdReduce}`,
      });
    }
  } else {
    // div
    const flipNum = n2 < 0 ? -d2 : d2;
    const flipDen = Math.abs(n2);
    const flipTex = fmtFracTex(flipNum, flipDen);
    steps.push({
      kind: "init",
      caption: `Soal pembagian pecahan $${f1Tex} \\div ${f2Tex}$.`,
    });
    steps.push({
      kind: "flip",
      caption: `Balik pecahan pembagi ($${f2Tex} \\to ${flipTex}$) lalu ubah $\\div$ menjadi $\\times$.`,
      pill: "balik ×",
    });
    steps.push({
      kind: "combine",
      caption: `Kalikan lurus: $\\frac{${n1} \\times ${flipNum}}{${d1} \\times ${flipDen}} = ${rawTex}${mixedTex && gcdReduce === 1 ? ` = ${mixedTex}` : ""}$.`,
    });
    if (gcdReduce > 1 && rawNum !== 0) {
      steps.push({
        kind: "reduce",
        caption: `Sederhanakan dengan $\\operatorname{FPB}(${Math.abs(rawNum)}, ${rawDen}) = ${gcdReduce}$: $${rawTex} = ${finalTex}${mixedTex ? ` = ${mixedTex}` : ""}$.`,
        pill: `÷${gcdReduce}`,
      });
    }
  }

  return {
    n1,
    d1,
    n2,
    d2,
    op,
    lcmDen,
    scaledN1,
    scaledN2,
    mul1,
    mul2,
    rawNum,
    rawDen,
    gcdReduce,
    finalNum,
    finalDen,
    finalDisplay,
    mixedDisplay,
    steps,
  };
}

function drawFracBarSvg(
  x: number,
  y: number,
  w: number,
  h: number,
  num: number,
  den: number,
  fillRgba: string,
  strokeHex: string,
  dim: boolean,
  opts?: {
    splitSub?: number;
    secondFillCount?: number;
    secondFillRgba?: string;
    crossedCount?: number;
  },
): string {
  const cls = dim ? "svg-dimmed" : "";
  const absNum = Math.abs(num);
  let out = `<g class="${cls}">`;
  // Outer background
  out += `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="5" fill="var(--surface)" stroke="var(--line-strong)" stroke-width="1.3"/>`;

  if (den <= 24 && absNum <= den && num >= 0) {
    const sw = w / den;
    const primaryCount = opts?.secondFillCount !== undefined
      ? Math.max(0, Math.min(den, absNum - opts.secondFillCount))
      : absNum;
    const secondCount = opts?.secondFillCount !== undefined
      ? Math.max(0, Math.min(den - primaryCount, opts.secondFillCount))
      : 0;
    const crossed = opts?.crossedCount ?? 0;

    for (let i = 0; i < den; i++) {
      const sx = x + i * sw;
      if (i < primaryCount) {
        out += `<rect x="${sx + 0.5}" y="${y + 0.5}" width="${Math.max(1, sw - 1)}" height="${h - 1}" fill="${fillRgba}"/>`;
      } else if (i < primaryCount + secondCount) {
        out += `<rect x="${sx + 0.5}" y="${y + 0.5}" width="${Math.max(1, sw - 1)}" height="${h - 1}" fill="${opts?.secondFillRgba ?? fillRgba}"/>`;
      } else if (i < primaryCount + secondCount + crossed) {
        out += `<rect x="${sx + 0.5}" y="${y + 0.5}" width="${Math.max(1, sw - 1)}" height="${h - 1}" fill="rgba(239,68,68,0.16)"/>`;
        out += `<line x1="${sx + 2}" y1="${y + h - 3}" x2="${sx + sw - 2}" y2="${y + 3}" stroke="#ef4444" stroke-width="1.5" stroke-linecap="round"/>`;
      }
    }
    // Slice dividers
    const splitSub = opts?.splitSub ?? 1;
    for (let i = 1; i < den; i++) {
      const sx = x + i * sw;
      const isSub = splitSub > 1 && i % splitSub !== 0;
      out += `<line x1="${sx}" y1="${y}" x2="${sx}" y2="${y + h}" stroke="${isSub ? "#f59e0b" : strokeHex}" stroke-width="${isSub ? 1.1 : 1.3}"${isSub ? ' stroke-dasharray="3 2"' : ""}/>`;
    }
    out += `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="5" fill="none" stroke="${strokeHex}" stroke-width="1.4"/>`;
  } else if (num > den && den > 0) {
    // Improper fraction (> 1): split visually into [ whole utuh ] + [ remainder/den ]!
    const whole = Math.floor(num / den);
    const rem = num % den;
    if (rem === 0) {
      out += `<rect x="${x + 1}" y="${y + 1}" width="${w - 2}" height="${h - 2}" rx="4" fill="${fillRgba}"/>`;
      out += `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="5" fill="none" stroke="${strokeHex}" stroke-width="1.4"/>`;
      out += `<text x="${x + w / 2}" y="${y + h / 2 + 4}" text-anchor="middle" font-size="11.5" font-weight="700" font-family="var(--font-mono)" fill="var(--ink-text)">${whole} utuh</text>`;
    } else {
      // Overwrite full background with two separate rounded bars!
      out = `<g class="${cls}">`;
      const gap = 18;
      const w1 = Math.round((w - gap) * 0.48);
      const w2 = w - gap - w1;
      const x2 = x + w1 + gap;
      // Left bar: full unit(s)
      out += `<rect x="${x}" y="${y}" width="${w1}" height="${h}" rx="5" fill="${fillRgba}" stroke="${strokeHex}" stroke-width="1.4"/>`;
      out += `<text x="${x + w1 / 2}" y="${y + h / 2 + 4}" text-anchor="middle" font-size="11" font-weight="700" font-family="var(--font-mono)" fill="var(--ink-text)">${whole} utuh</text>`;
      // Plus sign between whole & remainder bars
      out += `<text x="${x + w1 + gap / 2}" y="${y + h / 2 + 4.5}" text-anchor="middle" font-size="12" font-weight="700" class="svg-op">+</text>`;
      // Right bar: remainder portion (honestly showing overflow past 1!)
      const remRatio = Math.min(1, rem / den);
      const remFw = Math.max(4, Math.round((w2 - 2) * remRatio));
      out += `<rect x="${x2}" y="${y}" width="${w2}" height="${h}" rx="5" fill="var(--surface)" stroke="${strokeHex}" stroke-width="1.4"/>`;
      out += `<rect x="${x2 + 1}" y="${y + 1}" width="${remFw}" height="${h - 2}" rx="4" fill="${fillRgba}"/>`;
      out += `<text x="${x2 + w2 / 2}" y="${y + h / 2 + 4}" text-anchor="middle" font-size="10.5" font-weight="700" font-family="var(--font-mono)" fill="var(--ink-text)">${rem}/${den}</text>`;
    }
  } else {
    // Proportional meter for large denominators (> 24) or negative fractions
    const ratio = den > 0 ? Math.min(1, absNum / den) : 0;
    const fw = Math.max(absNum > 0 ? 4 : 0, w * ratio);
    out += `<rect x="${x + 1}" y="${y + 1}" width="${Math.max(0, fw - 2)}" height="${h - 2}" rx="4" fill="${num < 0 ? "rgba(239,68,68,0.28)" : fillRgba}"/>`;
    const pct = den > 0 ? Math.round((absNum / den) * 1000) / 10 : 0;
    const pctStr = `${num < 0 ? "−" : ""}${String(pct).replace(".", ",")}%`;
    out += `<text x="${x + w / 2}" y="${y + h / 2 + 4}" text-anchor="middle" font-size="11" font-weight="700" font-family="var(--font-mono)" fill="${num < 0 ? "#f87171" : "var(--ink-text)"}">${escHtml(pctStr)}</text>`;
    out += `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="5" fill="none" stroke="${strokeHex}" stroke-width="1.4"/>`;
  }
  out += `</g>`;
  return out;
}

export function renderFractionSpotlightHtml(
  n1: number,
  d1: number,
  op: FracOp,
  n2: number,
  d2: number,
  stepIdx: number,
  showAll: boolean,
): string {
  const res = computeFractionOp(n1, d1, op, n2, d2);
  const clamped = Math.max(0, Math.min(res.steps.length - 1, stepIdx));
  const curKind: FracStepKind = showAll
    ? res.steps[res.steps.length - 1].kind
    : res.steps[clamped].kind;

  const hasStep = (k: FracStepKind) => {
    if (showAll) return res.steps.some((s) => s.kind === k);
    const idx = res.steps.findIndex((s) => s.kind === k);
    return idx >= 0 && idx <= clamped;
  };

  const fmtFracTex = (n: number, d: number): string => {
    if (d === 1) return String(n);
    return n < 0 ? `-\\frac{${Math.abs(n)}}{${d}}` : `\\frac{${n}}{${d}}`;
  };
  const fmtMixedTex = (n: number, d: number): string | null => {
    if (d <= 1 || Math.abs(n) <= d) return null;
    const whole = Math.floor(Math.abs(n) / d);
    const rem = Math.abs(n) % d;
    if (rem === 0) return null;
    return `${n < 0 ? "-" : ""}${whole}\\frac{${rem}}{${d}}`;
  };

  let visualStage = "";

  if (op === "add" || op === "sub") {
    const showLcm = hasStep("lcm");
    const showCombine = hasStep("combine");
    const showReduce = hasStep("reduce");

    const renderBarWidget = (
      num: number,
      den: number,
      fillRgba: string,
      strokeHex: string,
      dim: boolean,
      opts?: {
        splitSub?: number;
        secondFillCount?: number;
        secondFillRgba?: string;
        crossedCount?: number;
      },
    ): string => {
      if (num > den && den > 0) {
        const whole = Math.floor(num / den);
        const rem = num % den;
        if (rem > 0) {
          const remW = 140;
          const remH = 28;
          const remFw = Math.max(6, Math.round(remW * Math.min(1, rem / den)));
          const remSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${remW}" height="${remH}" viewBox="0 0 ${remW} ${remH}" class="math-svg frac-rem-svg" preserveAspectRatio="none"><rect x="0" y="0" width="${remFw}" height="${remH}" fill="${fillRgba}"/></svg>`;
          return `
            <div class="frac-improper-bar${dim ? " is-dim" : ""}" style="--frac-stroke:${strokeHex};--frac-fill:${fillRgba}">
              <span class="frac-whole-pill">${whole} utuh</span>
              <span class="frac-whole-plus">+</span>
              <div class="frac-rem-bar">
                ${remSvg}
                <span class="frac-rem-katex">${renderKatexHtml(`\\tfrac{${rem}}{${den}}`)}</span>
              </div>
            </div>`;
        }
      }
      const barW = 240;
      const barH = 28;
      return `<svg xmlns="http://www.w3.org/2000/svg" width="${barW}" height="${barH}" viewBox="0 0 ${barW} ${barH}" class="math-svg frac-bar-svg">${drawFracBarSvg(0, 0, barW, barH, num, den, fillRgba, strokeHex, dim, opts)}</svg>`;
    };

    const r0Dim = !showAll && (curKind === "combine" || curKind === "reduce");
    const r0Den = showLcm ? res.lcmDen : res.d1;
    const r0Num = showLcm ? res.scaledN1 : res.n1;
    const r0Tex = fmtFracTex(r0Num, r0Den);

    const r1Dim = !showAll && (curKind === "combine" || curKind === "reduce");
    const r1Den = showLcm ? res.lcmDen : res.d2;
    const r1Num = showLcm ? res.scaledN2 : res.n2;
    const r1Tex = fmtFracTex(r1Num, r1Den);

    const rows: string[] = [];
    rows.push(`
      <div class="frac-katex-row${r0Dim ? " is-dim" : ""}">
        <span class="frac-row-op"></span>
        <span class="frac-row-lbl is-primary">${renderKatexHtml(r0Tex)}</span>
        <div class="frac-row-bar">${renderBarWidget(r0Num, r0Den, "rgba(29,168,235,0.3)", "#0284c7", r0Dim, {
          splitSub: showLcm && res.mul1 > 1 ? res.mul1 : 1,
        })}</div>
        <span class="frac-row-tag">${showLcm && res.mul1 > 1 ? `×${res.mul1}` : ""}</span>
      </div>`);

    rows.push(`
      <div class="frac-katex-row${r1Dim ? " is-dim" : ""}">
        <span class="frac-row-op">${op === "add" ? "+" : "−"}</span>
        <span class="frac-row-lbl is-amber">${renderKatexHtml(r1Tex)}</span>
        <div class="frac-row-bar">${renderBarWidget(r1Num, r1Den, "rgba(245,158,11,0.3)", "#d97706", r1Dim, {
          splitSub: showLcm && res.mul2 > 1 ? res.mul2 : 1,
        })}</div>
        <span class="frac-row-tag">${showLcm && res.mul2 > 1 ? `×${res.mul2}` : ""}</span>
      </div>`);

    if (showCombine) {
      const cDim = !showAll && curKind === "reduce";
      const combColor = showReduce ? "#0284c7" : "#10b981";
      const combFill = showReduce ? "rgba(29,168,235,0.28)" : "rgba(16,185,129,0.28)";
      const combBar =
        op === "add" && res.scaledN1 >= 0 && res.scaledN2 >= 0 && res.rawNum <= res.rawDen
          ? renderBarWidget(res.rawNum, res.rawDen, "rgba(29,168,235,0.32)", combColor, cDim, {
              secondFillCount: res.scaledN2,
              secondFillRgba: "rgba(245,158,11,0.36)",
            })
          : op === "sub" && res.rawNum >= 0 && res.scaledN1 <= res.rawDen && res.scaledN2 >= 0
            ? renderBarWidget(res.rawNum, res.rawDen, combFill, combColor, cDim, {
                crossedCount: res.scaledN2,
              })
            : renderBarWidget(res.rawNum, res.rawDen, combFill, combColor, cDim);

      rows.push(`<div class="frac-katex-rule${cDim ? " is-dim" : ""}"></div>`);
      rows.push(`
        <div class="frac-katex-row${cDim ? " is-dim" : ""}">
          <span class="frac-row-op">=</span>
          <span class="frac-row-lbl ${showReduce ? "is-primary" : "is-final"}">${renderKatexHtml(fmtFracTex(res.rawNum, res.rawDen))}</span>
          <div class="frac-row-bar">${combBar}</div>
          <span class="frac-row-tag"></span>
        </div>`);
    }

    if (showReduce) {
      rows.push(`
        <div class="frac-katex-row">
          <span class="frac-row-op is-final">=</span>
          <span class="frac-row-lbl is-final">${renderKatexHtml(fmtFracTex(res.finalNum, res.finalDen))}</span>
          <div class="frac-row-bar">${renderBarWidget(res.finalNum, res.finalDen, "rgba(16,185,129,0.3)", "#10b981", false)}</div>
          <span class="frac-row-tag is-final">${res.gcdReduce > 1 && res.rawNum !== 0 ? `÷${res.gcdReduce}` : ""}</span>
        </div>`);
    }

    visualStage = `<div class="frac-katex-stage">${rows.join("")}</div>`;
  } else if (op === "mul") {
    let svg = "";
    const useGrid =
      res.n1 > 0 && res.n2 > 0 && res.n1 <= res.d1 && res.n2 <= res.d2 && res.d1 <= 12 && res.d2 <= 12;
    const showGrid = hasStep("grid");
    const showReduce = hasStep("reduce");
    const W = 340;
    const H = useGrid ? (showReduce ? 228 : 178) : showReduce ? 168 : 122;
    svg += `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" class="math-svg frac-spotlight-svg">`;

    if (useGrid) {
      const gx = 76;
      const gy = 30;
      const gw = 192;
      const gh = 114;
      const cw = gw / res.d2;
      const rh = gh / res.d1;
      const gridDim = !showAll && curKind === "reduce";

      // Axis fraction labels
      svg += `<text x="${gx + gw / 2}" y="19" text-anchor="middle" font-size="12.5" font-weight="700" font-family="var(--font-mono)" fill="#d97706" class="${gridDim ? "svg-dimmed" : ""}">${res.n2}/${res.d2} (kolom)</text>`;
      svg += `<text x="${gx - 10}" y="${gy + gh / 2 + 4}" text-anchor="end" font-size="12.5" font-weight="700" font-family="var(--font-mono)" fill="#0284c7" class="${gridDim ? "svg-dimmed" : ""}">${res.n1}/${res.d1}</text>`;

      svg += `<g class="${gridDim ? "svg-dimmed" : ""}">`;
      svg += `<rect x="${gx}" y="${gy}" width="${gw}" height="${gh}" rx="4" fill="var(--surface)" stroke="var(--line-strong)" stroke-width="1.4"/>`;
      for (let r = 0; r < res.d1; r++) {
        for (let c = 0; c < res.d2; c++) {
          const inR = r < res.n1;
          const inC = c < res.n2;
          let fill = "none";
          if (showGrid && inR && inC) {
            fill = "rgba(16,185,129,0.42)";
          } else if (inR && !inC) {
            fill = "rgba(29,168,235,0.2)";
          } else if (inC && !inR) {
            fill = "rgba(245,158,11,0.2)";
          } else if (!showGrid && inR && inC) {
            fill = "rgba(29,168,235,0.22)";
          }
          if (fill !== "none") {
            svg += `<rect x="${gx + c * cw + 0.5}" y="${gy + r * rh + 0.5}" width="${Math.max(1, cw - 1)}" height="${Math.max(1, rh - 1)}" fill="${fill}"/>`;
          }
        }
      }
      // Grid dividers
      for (let c = 1; c < res.d2; c++) {
        svg += `<line x1="${gx + c * cw}" y1="${gy}" x2="${gx + c * cw}" y2="${gy + gh}" stroke="var(--line-strong)" stroke-width="1.1"/>`;
      }
      for (let r = 1; r < res.d1; r++) {
        svg += `<line x1="${gx}" y1="${gy + r * rh}" x2="${gx + gw}" y2="${gy + r * rh}" stroke="var(--line-strong)" stroke-width="1.1"/>`;
      }
      // Highlight intersection box
      if (showGrid) {
        svg += `<rect x="${gx}" y="${gy}" width="${res.n2 * cw}" height="${res.n1 * rh}" fill="none" stroke="#10b981" stroke-width="2.2"/>`;
        svg += `<text x="${gx + gw / 2}" y="${gy + gh + 20}" text-anchor="middle" font-size="12.5" font-weight="700" font-family="var(--font-mono)" fill="#10b981">Irisan = ${res.rawNum}/${res.rawDen} petak</text>`;
      }
      svg += `</g>`;

      if (showReduce) {
        const ry = gy + gh + 36;
        svg += `<text x="68" y="${ry + 18}" text-anchor="end" font-size="13.5" font-weight="700" font-family="var(--font-mono)" fill="#10b981">${escHtml(res.finalDisplay)}</text>`;
        svg += drawFracBarSvg(gx, ry, gw, 24, res.finalNum, res.finalDen, "rgba(16,185,129,0.3)", "#10b981", false);
        svg += `<text x="${gx + gw + 8}" y="${ry + 17}" font-size="10.5" font-weight="700" font-family="var(--font-mono)" fill="#10b981">÷${res.gcdReduce}</text>`;
      }
    } else {
      const topDim = !showAll && (curKind === "grid" || curKind === "reduce");
      svg += `<g class="${topDim ? "svg-dimmed" : ""}">`;
      svg += `<text x="${W / 2}" y="38" text-anchor="middle" font-size="16" font-weight="700" font-family="var(--font-mono)" fill="var(--ink-text)">${escHtml(fmtFrac(res.n1, res.d1))} × ${escHtml(fmtFrac(res.n2, res.d2))}</text>`;
      svg += `</g>`;
      if (showGrid) {
        const gDim = !showAll && curKind === "reduce";
        svg += `<g class="${gDim ? "svg-dimmed" : ""}">`;
        svg += `<text x="${W / 2}" y="82" text-anchor="middle" font-size="14" font-weight="700" font-family="var(--font-mono)" fill="#0284c7">(${res.n1} × ${res.n2}) / (${res.d1} × ${res.d2}) = ${res.rawNum}/${res.rawDen}</text>`;
        svg += `</g>`;
      }
      if (showReduce) {
        svg += `<text x="${W / 2}" y="132" text-anchor="middle" font-size="15.5" font-weight="700" font-family="var(--font-mono)" fill="#10b981">= ${escHtml(res.finalDisplay)} (÷${res.gcdReduce})</text>`;
      }
    }

    svg += `</svg>`;
    visualStage = svg;
  } else {
    let svg = "";
    // div: Flip & Multiply visual stage!
    const showFlip = hasStep("flip");
    const showCombine = hasStep("combine");
    const showReduce = hasStep("reduce");
    const flipNum = res.n2 < 0 ? -res.d2 : res.d2;
    const flipDen = Math.abs(res.n2);
    const W = 376;
    const H = 76 + (showFlip ? 64 : 0) + (showCombine ? 56 : 0) + (showReduce ? 44 : 0);
    svg += `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" class="math-svg frac-spotlight-svg">`;

    // Helper for crisp stacked fraction box
    const drawFracBox = (cx: number, cy: number, num: number, den: number, stroke: string, fill: string, dim: boolean) => {
      let b = `<g class="${dim ? "svg-dimmed" : ""}">`;
      b += `<rect x="${cx - 32}" y="${cy - 24}" width="64" height="48" rx="10" fill="${fill}" stroke="${stroke}" stroke-width="1.6"/>`;
      b += `<text x="${cx}" y="${cy - 5}" text-anchor="middle" font-size="14" font-weight="700" font-family="var(--font-mono)" fill="var(--ink-text)">${num}</text>`;
      b += `<line x1="${cx - 18}" y1="${cy + 1}" x2="${cx + 18}" y2="${cy + 1}" stroke="${stroke}" stroke-width="1.6"/>`;
      b += `<text x="${cx}" y="${cy + 17}" text-anchor="middle" font-size="14" font-weight="700" font-family="var(--font-mono)" fill="var(--ink-text)">${den}</text>`;
      b += `</g>`;
      return b;
    };

    // Row 0: Initial division
    const r0Dim = !showAll && curKind !== "init";
    svg += drawFracBox(108, 38, res.n1, res.d1, "#0284c7", "rgba(29,168,235,0.14)", r0Dim);
    svg += `<text x="175" y="44" text-anchor="middle" font-size="18" font-weight="700" class="svg-op ${r0Dim ? "svg-dimmed" : ""}">÷</text>`;
    svg += drawFracBox(242, 38, res.n2, res.d2, "#f59e0b", "rgba(245,158,11,0.16)", r0Dim);

    let yCur = 74;
    if (showFlip) {
      const fDim = !showAll && curKind !== "flip";
      // Flip arrow from divisor box down to reciprocal box
      svg += `<g class="${fDim ? "svg-dimmed" : ""}">`;
      svg += `<path d="M 280 42 C 298 52, 298 86, 280 98" fill="none" stroke="#f59e0b" stroke-width="2" stroke-dasharray="4 2"/>`;
      svg += `<text x="306" y="74" text-anchor="start" font-size="11" font-weight="700" font-family="var(--font-mono)" fill="#f59e0b">balik!</text>`;
      svg += `</g>`;
      svg += drawFracBox(108, yCur + 28, res.n1, res.d1, "#0284c7", "rgba(29,168,235,0.14)", fDim);
      svg += `<text x="175" y="${yCur + 34}" text-anchor="middle" font-size="18" font-weight="700" fill="#10b981" class="${fDim ? "svg-dimmed" : ""}">×</text>`;
      svg += drawFracBox(242, yCur + 28, flipNum, flipDen, "#10b981", "rgba(16,185,129,0.18)", fDim);
      yCur += 64;
    }

    if (showCombine) {
      const cDim = !showAll && curKind === "reduce";
      svg += `<line x1="24" y1="${yCur + 4}" x2="${W - 24}" y2="${yCur + 4}" class="svg-rule ${cDim ? "svg-dimmed" : ""}"/>`;
      const combColor = showReduce ? "#0284c7" : "#10b981";
      svg += `<text x="${W / 2}" y="${yCur + 32}" text-anchor="middle" font-size="14" font-weight="700" font-family="var(--font-mono)" fill="${combColor}" class="${cDim ? "svg-dimmed" : ""}">(${res.n1} × ${flipNum}) / (${res.d1} × ${flipDen}) = ${res.rawNum}/${res.rawDen}</text>`;
      yCur += 52;
    }

    if (showReduce) {
      svg += `<text x="${W / 2}" y="${yCur + 24}" text-anchor="middle" font-size="15" font-weight="700" font-family="var(--font-mono)" fill="#10b981">= ${escHtml(res.finalDisplay)} (÷${res.gcdReduce})</text>`;
    }

    svg += `</svg>`;
    visualStage = svg;
  }

  const isFinished = showAll || clamped === res.steps.length - 1;
  const opLatex = op === "add" ? "+" : op === "sub" ? "-" : op === "mul" ? "\\times" : "\\div";
  const mixedTex = fmtMixedTex(res.finalNum, res.finalDen);
  const resultLatex = `${fmtFracTex(res.n1, res.d1)} ${opLatex} ${fmtFracTex(res.n2, res.d2)} = ${fmtFracTex(res.finalNum, res.finalDen)}${mixedTex ? ` = ${mixedTex}` : ""}`;
  const resultPill = isFinished
    ? `<div class="prime-tree-result frac-katex-result">${renderStepMathHtml(resultLatex)}</div>`
    : "";

  const detailList = showAll
    ? `<div class="step-sub-wrap frac-detail-wrap" data-step-sub-wrap="1">
        <button
          class="step-sub-toggle step-sublist-toggle"
          type="button"
          data-sp-sub-toggle="1"
          data-closed-label="Rincian langkah (${res.steps.length}) ▾"
          data-open-label="Tutup rincian ▴"
          aria-expanded="false"
        >Rincian langkah (${res.steps.length}) ▾</button>
        <div class="step-sublist is-collapsed" data-step-sublist="1" hidden>
          <div class="carry-micro-list">${res.steps
            .map(
              (st, i) => `
              <div class="carry-micro-step">
                <span class="carry-step-num">${i + 1}</span>
                <span class="carry-step-txt">${renderInlineMathText(st.caption)}</span>
                ${st.pill ? `<span class="carry-pill">${escHtml(st.pill)}</span>` : ""}
              </div>`,
            )
            .join("")}</div>
        </div>
      </div>`
    : "";

  return `
    <div class="carry-breakdown-box">
      <div class="carry-svg-wrap">${visualStage}</div>
      ${resultPill}
      ${detailList}
    </div>
  `;
}


// ============================================================================
// Interactive Square Root Simplification Spotlight (`sqrt_simplify`)
// Visualizes Prime Factorization -> Twin Pairing -> Extraction out of √
// ============================================================================

export type SqrtStepKind = "factor" | "pair" | "extract" | "conclude";

export interface SqrtStep {
  kind: SqrtStepKind;
  caption: string;
  pill?: string;
}

export interface SqrtSimplifyResult {
  n: number;
  primes: number[];
  pairs: number[];
  leftovers: number[];
  outside: number;
  inside: number;
  isPerfectSquare: boolean;
  isSquareFree: boolean;
  display: string;
  steps: SqrtStep[];
}

export function computeSqrtSimplify(n: number): SqrtSimplifyResult {
  const safeN = Math.max(2, Math.min(1_000_000_000, Math.floor(Math.abs(n))));
  const tree = buildPrimeFactorTree(safeN);
  const primes = tree.primes;

  const pairs: number[] = [];
  const leftovers: number[] = [];
  let i = 0;
  while (i < primes.length) {
    if (i + 1 < primes.length && primes[i] === primes[i + 1]) {
      pairs.push(primes[i]);
      i += 2;
    } else {
      leftovers.push(primes[i]);
      i += 1;
    }
  }

  const outside = pairs.reduce((acc, p) => acc * p, 1);
  const inside = leftovers.reduce((acc, p) => acc * p, 1);
  const isPerfectSquare = inside === 1;
  const isSquareFree = outside === 1;
  const display = isPerfectSquare
    ? String(outside)
    : isSquareFree
      ? `√${inside}`
      : `${outside}√${inside}`;

  const steps: SqrtStep[] = [];
  const factorStr = primes.join(" × ");
  steps.push({
    kind: "factor",
    caption:
      primes.length === 1
        ? `${safeN} adalah bilangan prima, sehingga √${safeN} tidak bisa difaktorkan lagi.`
        : `Urai ${safeN} ke faktor prima di dalam akar: √${safeN} = √(${factorStr}).`,
  });

  if (isSquareFree) {
    steps.push({
      kind: "conclude",
      caption: `Tidak ada faktor prima kembar untuk dikeluarkan, jadi bentuk paling sederhana tetap √${safeN}.`,
    });
  } else {
    const pairLabels = pairs.map((p) => `(${p}×${p})`).join(" · ");
    const remTxt = leftovers.length > 0 ? ` dan sisa ${leftovers.join(" × ")}` : " (habis berpasangan!)";
    steps.push({
      kind: "pair",
      caption: `Pasangkan faktor prima kembar: ${pairLabels}${remTxt}.`,
      pill: `${pairs.length} pasang`,
    });

    const outExpr = pairs.join(" × ");
    const inExpr = leftovers.length > 0 ? `√(${leftovers.join(" × ")})` : "";
    steps.push({
      kind: "extract",
      caption: isPerfectSquare
        ? `Keluarkan 1 angka dari tiap pasangan kembar ke luar akar: ${outExpr} (akar habis, kuadrat sempurna!).`
        : `Keluarkan 1 angka dari tiap pasangan kembar ke luar akar: (${outExpr}) · ${inExpr}.`,
      pill: "keluar √",
    });

    if (pairs.length > 1 || leftovers.length > 1) {
      steps.push({
        kind: "conclude",
        caption: `Kalikan angka di luar dan sisa di dalam akar: √${safeN} = ${display}.`,
      });
    }
  }

  return {
    n: safeN,
    primes,
    pairs,
    leftovers,
    outside,
    inside,
    isPerfectSquare,
    isSquareFree,
    display,
    steps,
  };
}

export function renderSqrtSpotlightHtml(
  n: number,
  stepIdx: number,
  showAll: boolean,
): string {
  const res = computeSqrtSimplify(n);
  const clamped = Math.max(0, Math.min(res.steps.length - 1, stepIdx));
  const curKind: SqrtStepKind = showAll
    ? res.steps[res.steps.length - 1].kind
    : res.steps[clamped].kind;

  const hasStep = (k: SqrtStepKind) => {
    if (showAll) return res.steps.some((s) => s.kind === k);
    const idx = res.steps.findIndex((s) => s.kind === k);
    return idx >= 0 && idx <= clamped;
  };

  const showPair = hasStep("pair");
  const showExtract = hasStep("extract");
  const showConclude = hasStep("conclude");

  const pairPalette = [
    { stroke: "#0284c7", fill: "rgba(29,168,235,0.22)", txt: "#38bdf8" },
    { stroke: "#d97706", fill: "rgba(245,158,11,0.22)", txt: "#fbbf24" },
    { stroke: "#7c3aed", fill: "rgba(139,92,246,0.22)", txt: "#a78bfa" },
    { stroke: "#059669", fill: "rgba(16,185,129,0.22)", txt: "#34d399" },
  ];

  interface TokenSlot {
    label: string;
    width: number;
    pairIdx: number;
  }
  const slots: TokenSlot[] = [];
  if (showPair) {
    res.pairs.forEach((p, idx) => {
      const txt = `${p} × ${p}`;
      slots.push({ label: txt, width: Math.max(54, txt.length * 8.6 + 18), pairIdx: idx });
    });
    res.leftovers.forEach((p) => {
      const txt = String(p);
      slots.push({ label: txt, width: Math.max(30, txt.length * 8.6 + 16), pairIdx: -1 });
    });
  } else {
    res.primes.forEach((p) => {
      const txt = String(p);
      slots.push({ label: txt, width: Math.max(30, txt.length * 8.6 + 16), pairIdx: -1 });
    });
  }

  const slotGap = 16;
  const contentW =
    slots.reduce((acc, s) => acc + s.width, 0) + Math.max(0, slots.length - 1) * slotGap;
  const roofStartX = 56;
  const roofPadX = 16;
  const W = Math.max(320, roofStartX + roofPadX * 2 + contentW + 24);
  const H = 82 + (showExtract ? 66 : 0) + (showConclude && !res.isSquareFree ? 44 : 0);

  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" class="math-svg frac-spotlight-svg">`;

  const topDim = !showAll && (curKind === "extract" || (curKind === "conclude" && !res.isSquareFree));
  const roofY = 20;
  const roofEndX = roofStartX + roofPadX * 2 + contentW;
  svg += `<g class="${topDim ? "svg-dimmed" : ""}">`;
  svg += `<path d="M ${roofStartX - 30} 44 L ${roofStartX - 22} 44 L ${roofStartX - 13} 62 L ${roofStartX - 3} ${roofY} L ${roofEndX} ${roofY}" fill="none" stroke="var(--vector-cyan)" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`;

  let cx = roofStartX + roofPadX;
  const pairCenters: { x: number; p: number; idx: number }[] = [];
  slots.forEach((slot, idx) => {
    const pal = slot.pairIdx >= 0 ? pairPalette[slot.pairIdx % pairPalette.length] : null;
    const stroke = pal ? pal.stroke : "var(--line-strong)";
    const fill = pal ? pal.fill : "var(--surface)";
    const txtColor = pal ? pal.txt : "var(--ink-text)";
    svg += `<rect x="${cx}" y="30" width="${slot.width}" height="30" rx="8" fill="${fill}" stroke="${stroke}" stroke-width="${pal ? 1.8 : 1.3}"/>`;
    svg += `<text x="${cx + slot.width / 2}" y="49.5" text-anchor="middle" font-size="13" font-weight="700" font-family="var(--font-mono)" fill="${txtColor}">${escHtml(slot.label)}</text>`;
    if (slot.pairIdx >= 0) {
      pairCenters.push({ x: cx + slot.width / 2, p: res.pairs[slot.pairIdx], idx: slot.pairIdx });
    }
    cx += slot.width;
    if (idx < slots.length - 1) {
      svg += `<text x="${cx + slotGap / 2}" y="49" text-anchor="middle" font-size="12" font-weight="700" class="svg-op">×</text>`;
      cx += slotGap;
    }
  });
  svg += `</g>`;

  let yCur = 86;
  if (showExtract) {
    const extDim = !showAll && curKind === "conclude";
    svg += `<g class="${extDim ? "svg-dimmed" : ""}">`;
    pairCenters.forEach((pc) => {
      const pal = pairPalette[pc.idx % pairPalette.length];
      svg += `<path d="M ${pc.x} 62 C ${pc.x} 76, ${Math.max(40, pc.x - 18)} 76, ${Math.max(40, pc.x - 18)} ${yCur + 2}" fill="none" stroke="${pal.stroke}" stroke-width="1.6" stroke-dasharray="3 2"/>`;
    });

    const outStr = res.pairs.join(" × ");
    const outBoxW = Math.max(54, outStr.length * 8.8 + 22);
    const inStr = res.leftovers.join(" × ");
    const inBoxW = res.isPerfectSquare ? 0 : Math.max(42, inStr.length * 8.8 + 20);
    const totalRowW = outBoxW + (res.isPerfectSquare ? 0 : 44 + inBoxW);
    const startX = Math.max(24, Math.round((W - totalRowW) / 2));

    svg += `<rect x="${startX}" y="${yCur + 8}" width="${outBoxW}" height="32" rx="9" fill="rgba(16,185,129,0.22)" stroke="#10b981" stroke-width="2"/>`;
    svg += `<text x="${startX + outBoxW / 2}" y="${yCur + 28.5}" text-anchor="middle" font-size="13.5" font-weight="700" font-family="var(--font-mono)" fill="#10b981">${escHtml(outStr)}</text>`;

    if (!res.isPerfectSquare) {
      const rX = startX + outBoxW + 34;
      svg += `<text x="${startX + outBoxW + 10}" y="${yCur + 28}" text-anchor="middle" font-size="14" font-weight="700" class="svg-op">·</text>`;
      svg += `<path d="M ${rX - 18} ${yCur + 24} L ${rX - 12} ${yCur + 24} L ${rX - 6} ${yCur + 38} L ${rX} ${yCur + 6} L ${rX + inBoxW + 6} ${yCur + 6}" fill="none" stroke="var(--vector-cyan)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;
      svg += `<text x="${rX + inBoxW / 2 + 3}" y="${yCur + 28.5}" text-anchor="middle" font-size="13.5" font-weight="700" font-family="var(--font-mono)" fill="var(--ink-text)">${escHtml(inStr)}</text>`;
    } else {
      svg += `<text x="${startX + outBoxW + 10}" y="${yCur + 28}" font-size="11" font-weight="600" fill="#10b981">(kuadrat sempurna)</text>`;
    }
    svg += `</g>`;
    yCur += 58;
  }

  if (showConclude && !res.isSquareFree) {
    svg += `<text x="${W / 2}" y="${yCur + 26}" text-anchor="middle" font-size="16" font-weight="700" font-family="var(--font-mono)" fill="#10b981">= ${escHtml(res.display)}</text>`;
  }

  svg += `</svg>`;

  const isFinished = showAll || clamped === res.steps.length - 1;
  const resultPill = isFinished
    ? `<div class="prime-tree-result">√${res.n} = <strong>${escHtml(res.display)}</strong></div>`
    : "";

  const detailList = showAll
    ? `<div class="carry-micro-list">${res.steps
        .map(
          (st, i) => `
          <div class="carry-micro-step">
            <span class="carry-step-num">${i + 1}</span>
            <span class="carry-step-txt">${escHtml(st.caption)}</span>
            ${st.pill ? `<span class="carry-pill">${escHtml(st.pill)}</span>` : ""}
          </div>`,
        )
        .join("")}</div>`
    : "";

  return `
    <div class="carry-breakdown-box">
      <div class="carry-svg-wrap">${svg}</div>
      ${resultPill}
      ${detailList}
    </div>
  `;
}


// ============================================================================
// Interactive Exponent Laws SVG Spotlight (`exp_laws`)
// Visualizes `a^m × a^n`, `a^m ÷ a^n` (cancellation!), `(a^m)^n`, and base rewrite (`4^2 × 2^3`)
// ============================================================================

export type ExpLawMode = "powpow" | "chain";
export type ExpLawStepKind = "init" | "rewrite" | "visual" | "combine" | "eval";

export interface ExpLawTerm {
  sign: 1 | -1;
  rawBase: number;
  rawExp: number;
  basePowK: number;
  effExp: number; // rawExp * basePowK
}

export interface ExpLawStep {
  kind: ExpLawStepKind;
  caption: string;
  pill?: string;
}

export interface ExpLawSpec {
  mode: ExpLawMode;
  rootBase: number;
  innerExp?: number;
  outerExp?: number;
  terms: ExpLawTerm[];
  exactDisplay: string;
}

export interface ExpLawResult extends ExpLawSpec {
  needsBaseRewrite: boolean;
  totalExp: number;
  origExprText: string;
  combinedExprText: string;
  steps: ExpLawStep[];
}

function toSupText(n: number): string {
  const map: Record<string, string> = {
    "-": "⁻",
    "0": "⁰",
    "1": "¹",
    "2": "²",
    "3": "³",
    "4": "⁴",
    "5": "⁵",
    "6": "⁶",
    "7": "⁷",
    "8": "⁸",
    "9": "⁹",
  };
  return String(n)
    .split("")
    .map((c) => map[c] ?? c)
    .join("");
}

function fmtPowBase(base: number, exp: number): string {
  const bStr = base < 0 ? `(${base})` : String(base);
  return `${bStr}${toSupText(exp)}`;
}

export function parseExpLawPayload(payload: string): ExpLawSpec | null {
  const parts = payload.trim().split("|");
  if (parts[0] === "powpow" && parts.length >= 5) {
    const base = Number(parts[1]);
    const innerExp = Number(parts[2]);
    const outerExp = Number(parts[3]);
    const exactDisplay = parts.slice(4).join("|");
    if (!Number.isInteger(base) || !Number.isInteger(innerExp) || !Number.isInteger(outerExp)) {
      return null;
    }
    return {
      mode: "powpow",
      rootBase: base,
      innerExp,
      outerExp,
      terms: [],
      exactDisplay,
    };
  }
  if (parts[0] === "chain" && parts.length >= 4) {
    const rootBase = Number(parts[1]);
    const rawTerms = parts[2].split(",");
    const exactDisplay = parts.slice(3).join("|");
    if (!Number.isInteger(rootBase) || rawTerms.length < 2) return null;
    const terms: ExpLawTerm[] = [];
    for (const rt of rawTerms) {
      const [s, b, e, k] = rt.split(":").map(Number);
      if (![s, b, e, k].every((x) => Number.isInteger(x))) return null;
      terms.push({
        sign: s < 0 ? -1 : 1,
        rawBase: b,
        rawExp: e,
        basePowK: k,
        effExp: e * k,
      });
    }
    return {
      mode: "chain",
      rootBase,
      terms,
      exactDisplay,
    };
  }
  return null;
}

export function computeExpLaws(spec: ExpLawSpec): ExpLawResult {
  const steps: ExpLawStep[] = [];
  let totalExp = 0;
  let needsBaseRewrite = false;
  let origExprText = "";
  let combinedExprText = "";

  if (spec.mode === "powpow") {
    const m = spec.innerExp ?? 1;
    const n = spec.outerExp ?? 1;
    totalExp = m * n;
    origExprText = `(${fmtPowBase(spec.rootBase, m)})${toSupText(n)}`;
    combinedExprText = fmtPowBase(spec.rootBase, totalExp);

    steps.push({
      kind: "init",
      caption: `Pangkat dipangkatkan: ${origExprText} (basis ${spec.rootBase}, pangkat dalam ${m}, luar ${n}).`,
    });
    steps.push({
      kind: "visual",
      caption:
        n >= 1 && n <= 5 && m >= 1 && m <= 5
          ? `Ulang kelompok ${fmtPowBase(spec.rootBase, m)} sebanyak ${n} kali: total ada ${n} × ${m} = ${totalExp} faktor angka ${spec.rootBase}.`
          : `Aturan (aᵐ)ⁿ = aᵐˣⁿ: ${n} kelompok × ${m} faktor menghasilkan pangkat ${m} × ${n} = ${totalExp}.`,
      pill: "pangkat ×",
    });
    steps.push({
      kind: "combine",
      caption: `Kalikan pangkatnya terlebih dahulu: ${spec.rootBase}^(${m} × ${n}) = ${combinedExprText}.`,
    });
    steps.push({
      kind: "eval",
      caption:
        totalExp === 0
          ? `Bilangan bukan nol pangkat 0 selalu bernilai 1: ${combinedExprText} = 1.`
          : totalExp < 0
            ? `Pangkat negatif berarti kebalikan: ${combinedExprText} = 1 / ${fmtPowBase(spec.rootBase, -totalExp)} = ${spec.exactDisplay}.`
            : `Hitung hasil akhir dari pangkat yang sudah ringkas: ${combinedExprText} = ${spec.exactDisplay}.`,
    });
  } else {
    needsBaseRewrite = spec.terms.some((t) => t.basePowK > 1);
    totalExp = spec.terms.reduce((acc, t) => acc + t.sign * t.effExp, 0);

    origExprText = spec.terms
      .map((t, idx) => {
        const piece = fmtPowBase(t.rawBase, t.rawExp);
        if (idx === 0) return piece;
        return t.sign > 0 ? ` × ${piece}` : ` ÷ ${piece}`;
      })
      .join("");

    const expMathStr = spec.terms
      .map((t, idx) => {
        const val = t.effExp;
        if (idx === 0) return String(val);
        if (t.sign > 0) return val < 0 ? ` + (${val})` : ` + ${val}`;
        return val < 0 ? ` − (${val})` : ` − ${val}`;
      })
      .join("");

    combinedExprText = fmtPowBase(spec.rootBase, totalExp);

    steps.push({
      kind: "init",
      caption: needsBaseRewrite
        ? `Soal eksponen ${origExprText}: semua basis bisa disamakan ke basis ${spec.rootBase}.`
        : `Soal eksponen basis sama (${spec.rootBase}): ${origExprText}.`,
    });

    if (needsBaseRewrite) {
      const rwNotes = spec.terms
        .filter((t) => t.basePowK > 1)
        .map(
          (t) =>
            `${fmtPowBase(t.rawBase, t.rawExp)} = (${fmtPowBase(spec.rootBase, t.basePowK)})${toSupText(t.rawExp)} = ${fmtPowBase(spec.rootBase, t.effExp)}`,
        )
        .join(", ");
      steps.push({
        kind: "rewrite",
        caption: `Samakan basis ke ${spec.rootBase}: ${rwNotes}.`,
        pill: `basis ${spec.rootBase}`,
      });
    }

    const isSimpleDiv =
      spec.terms.length === 2 && spec.terms[0].sign === 1 && spec.terms[1].sign === -1;
    const isSimpleMul = spec.terms.every((t) => t.sign === 1);

    if (isSimpleDiv) {
      const m = spec.terms[0].effExp;
      const n = spec.terms[1].effExp;
      const cancelCnt = m > 0 && n > 0 ? Math.min(m, n) : 0;
      steps.push({
        kind: "visual",
        caption:
          cancelCnt > 0
            ? `Coret ${cancelCnt} pasang faktor ${spec.rootBase} di atas dan bawah, lalu kurangi pangkat (${m} − ${n}).`
            : `Pembagian basis sama mengurangi pangkat: ${m} − (${n}) = ${totalExp}.`,
        pill: "coret ÷",
      });
    } else if (isSimpleMul) {
      steps.push({
        kind: "visual",
        caption: `Perkalian basis sama menggabungkan seluruh faktor angka ${spec.rootBase}, sehingga pangkatnya cukup dijumlahkan (${expMathStr}).`,
        pill: "jumlah +",
      });
    } else {
      steps.push({
        kind: "visual",
        caption: `Gabungkan seluruh faktor basis ${spec.rootBase}: kali (+) menambah pangkat, bagi (−) mengurangi pangkat.`,
        pill: "gabung",
      });
    }

    steps.push({
      kind: "combine",
      caption: `Sederhanakan pangkat dulu tanpa menghitung angka besar: ${spec.rootBase}^(${expMathStr}) = ${combinedExprText}.`,
    });

    steps.push({
      kind: "eval",
      caption:
        totalExp === 0
          ? `Pangkat akhir 0, jadi ${combinedExprText} = 1.`
          : totalExp < 0
            ? `Pangkat negatif menjadi pecahan: ${combinedExprText} = 1 / ${fmtPowBase(spec.rootBase, -totalExp)} = ${spec.exactDisplay}.`
            : `Baru hitung hasil akhirnya: ${combinedExprText} = ${spec.exactDisplay}.`,
    });
  }

  return {
    ...spec,
    needsBaseRewrite,
    totalExp,
    origExprText,
    combinedExprText,
    steps,
  };
}

export function renderExpLawsSpotlightHtml(
  spec: ExpLawSpec,
  stepIdx: number,
  showAll: boolean,
): string {
  const res = computeExpLaws(spec);
  const clamped = Math.max(0, Math.min(res.steps.length - 1, stepIdx));
  const curKind: ExpLawStepKind = showAll
    ? res.steps[res.steps.length - 1].kind
    : res.steps[clamped].kind;

  const hasStep = (k: ExpLawStepKind) => {
    if (showAll) return res.steps.some((s) => s.kind === k);
    const idx = res.steps.findIndex((s) => s.kind === k);
    return idx >= 0 && idx <= clamped;
  };

  const showRewrite = hasStep("rewrite");
  const showVisual = hasStep("visual");
  const showCombine = hasStep("combine");
  const showEval = hasStep("eval");

  const W = 380;
  let yCur = 16;
  let innerSvg = "";

  // Row 0: Original expression badge
  const initDim = !showAll && curKind !== "init";
  innerSvg += `<g class="${initDim ? "svg-dimmed" : ""}">`;
  innerSvg += `<rect x="20" y="${yCur}" width="${W - 40}" height="38" rx="10" fill="var(--surface)" stroke="var(--vector-cyan)" stroke-width="1.6"/>`;
  innerSvg += `<text x="${W / 2}" y="${yCur + 24}" text-anchor="middle" font-size="15" font-weight="700" font-family="var(--font-mono)" fill="var(--ink-text)">${escHtml(res.origExprText)}</text>`;
  innerSvg += `</g>`;
  yCur += 48;

  // Optional Row: Base rewrite (`4² × 2³ → 2⁴ × 2³`)
  if (showRewrite) {
    const rwDim = !showAll && curKind !== "rewrite";
    const unifiedStr = res.terms
      .map((t, idx) => {
        const piece = fmtPowBase(res.rootBase, t.effExp);
        if (idx === 0) return piece;
        return t.sign > 0 ? ` × ${piece}` : ` ÷ ${piece}`;
      })
      .join("");
    innerSvg += `<g class="${rwDim ? "svg-dimmed" : ""}">`;
    innerSvg += `<text x="${W / 2}" y="${yCur + 9}" text-anchor="middle" font-size="10.5" font-weight="700" fill="#f59e0b">↓ samakan ke basis ${res.rootBase}</text>`;
    innerSvg += `<rect x="28" y="${yCur + 16}" width="${W - 56}" height="34" rx="9" fill="rgba(245,158,11,0.14)" stroke="#f59e0b" stroke-width="1.5"/>`;
    innerSvg += `<text x="${W / 2}" y="${yCur + 38}" text-anchor="middle" font-size="14" font-weight="700" font-family="var(--font-mono)" fill="#f59e0b">${escHtml(unifiedStr)}</text>`;
    innerSvg += `</g>`;
    yCur += 60;
  }

  // Visual proof row (bubbles / red slash cancellation / compact factor blocks — strictly O(1) bounded!)
  if (showVisual) {
    const visDim = !showAll && curKind !== "visual";
    innerSvg += `<g class="${visDim ? "svg-dimmed" : ""}">`;

    if (res.mode === "powpow") {
      const m = res.innerExp ?? 1;
      const n = res.outerExp ?? 1;
      if (n >= 1 && n <= 4 && m >= 1 && m <= 5) {
        const grpW = Math.min(82, Math.floor((W - 44 - (n - 1) * 14) / n));
        const totalW = n * grpW + (n - 1) * 14;
        let gx = Math.round((W - totalW) / 2);
        const grpLabel = Array.from({ length: m }, () => String(res.rootBase)).join("·");
        for (let g = 0; g < n; g++) {
          innerSvg += `<rect x="${gx}" y="${yCur + 6}" width="${grpW}" height="34" rx="8" fill="rgba(29,168,235,0.16)" stroke="#0284c7" stroke-width="1.5"/>`;
          innerSvg += `<text x="${gx + grpW / 2}" y="${yCur + 27}" text-anchor="middle" font-size="${grpLabel.length > 7 ? 10.5 : 12.5}" font-weight="700" font-family="var(--font-mono)" fill="var(--ink-text)">${escHtml(grpLabel)}</text>`;
          if (g < n - 1) {
            innerSvg += `<text x="${gx + grpW + 7}" y="${yCur + 27}" text-anchor="middle" font-size="13" font-weight="700" class="svg-op">×</text>`;
          }
          gx += grpW + 14;
        }
        innerSvg += `<text x="${W / 2}" y="${yCur + 56}" text-anchor="middle" font-size="11" font-weight="700" fill="#f59e0b">${n} kelompok × ${m} faktor = ${m * n} faktor</text>`;
        yCur += 66;
      } else {
        innerSvg += `<rect x="34" y="${yCur + 4}" width="${W - 68}" height="34" rx="9" fill="rgba(29,168,235,0.14)" stroke="#0284c7" stroke-width="1.4"/>`;
        innerSvg += `<text x="${W / 2}" y="${yCur + 25}" text-anchor="middle" font-size="12.5" font-weight="700" font-family="var(--font-mono)" fill="var(--ink-text)">${n} kelompok × ${m} faktor (basis ${res.rootBase})</text>`;
        yCur += 46;
      }
    } else if (
      res.terms.length === 2 &&
      res.terms[0].sign === 1 &&
      res.terms[1].sign === -1 &&
      res.terms[0].effExp >= 1 &&
      res.terms[0].effExp <= 7 &&
      res.terms[1].effExp >= 1 &&
      res.terms[1].effExp <= 7
    ) {
      // Visual cancellation! Top row factors / Bottom row factors with red diagonal slash on cancelled pairs!
      const m = res.terms[0].effExp;
      const n = res.terms[1].effExp;
      const cancelCnt = Math.min(m, n);
      const maxCols = Math.max(m, n);
      const cellW = Math.min(36, Math.floor((W - 64) / maxCols));
      const rowW = maxCols * cellW;
      const x0 = Math.round((W - rowW) / 2);

      // Top row (m factors)
      for (let i = 0; i < m; i++) {
        const cx = x0 + i * cellW + cellW / 2;
        const isCancelled = i < cancelCnt;
        innerSvg += `<circle cx="${cx}" cy="${yCur + 18}" r="12" fill="${isCancelled ? "rgba(239,68,68,0.14)" : "rgba(16,185,129,0.22)"}" stroke="${isCancelled ? "#ef4444" : "#10b981"}" stroke-width="1.5"/>`;
        innerSvg += `<text x="${cx}" y="${yCur + 22.5}" text-anchor="middle" font-size="12" font-weight="700" font-family="var(--font-mono)" fill="${isCancelled ? "var(--ink-muted)" : "#10b981"}">${res.rootBase}</text>`;
        if (isCancelled) {
          innerSvg += `<line x1="${cx - 9}" y1="${yCur + 27}" x2="${cx + 9}" y2="${yCur + 9}" stroke="#ef4444" stroke-width="2" stroke-linecap="round"/>`;
        }
      }
      // Fraction bar
      innerSvg += `<line x1="${x0 - 8}" y1="${yCur + 38}" x2="${x0 + rowW + 8}" y2="${yCur + 38}" class="svg-rule"/>`;
      // Bottom row (n factors)
      for (let i = 0; i < n; i++) {
        const cx = x0 + i * cellW + cellW / 2;
        const isCancelled = i < cancelCnt;
        innerSvg += `<circle cx="${cx}" cy="${yCur + 58}" r="12" fill="${isCancelled ? "rgba(239,68,68,0.14)" : "rgba(16,185,129,0.22)"}" stroke="${isCancelled ? "#ef4444" : "#10b981"}" stroke-width="1.5"/>`;
        innerSvg += `<text x="${cx}" y="${yCur + 62.5}" text-anchor="middle" font-size="12" font-weight="700" font-family="var(--font-mono)" fill="${isCancelled ? "var(--ink-muted)" : "#10b981"}">${res.rootBase}</text>`;
        if (isCancelled) {
          innerSvg += `<line x1="${cx - 9}" y1="${yCur + 67}" x2="${cx + 9}" y2="${yCur + 49}" stroke="#ef4444" stroke-width="2" stroke-linecap="round"/>`;
        }
      }
      const remNote =
        m > n
          ? `Coret ${cancelCnt} pasang → sisa ${m - n} faktor di atas`
          : m < n
            ? `Coret ${cancelCnt} pasang → sisa ${n - m} faktor di bawah (1/${fmtPowBase(res.rootBase, n - m)})`
            : `Semua ${cancelCnt} pasang habis dicoret → hasil 1`;
      innerSvg += `<text x="${W / 2}" y="${yCur + 88}" text-anchor="middle" font-size="11" font-weight="700" fill="#10b981">${escHtml(remNote)}</text>`;
      yCur += 98;
    } else if (
      res.terms.length === 2 &&
      res.terms[0].sign === 1 &&
      res.terms[1].sign === 1 &&
      res.terms[0].effExp >= 1 &&
      res.terms[1].effExp >= 1 &&
      res.terms[0].effExp + res.terms[1].effExp <= 9
    ) {
      // Small multiplication: grouped factor bubbles `(2 · 2) × (2 · 2 · 2)`!
      const m = res.terms[0].effExp;
      const n = res.terms[1].effExp;
      const g1 = Array.from({ length: m }, () => String(res.rootBase)).join("·");
      const g2 = Array.from({ length: n }, () => String(res.rootBase)).join("·");
      const w1 = Math.max(54, g1.length * 8.8 + 20);
      const w2 = Math.max(54, g2.length * 8.8 + 20);
      const totW = w1 + 26 + w2;
      const sx = Math.max(16, Math.round((W - totW) / 2));
      innerSvg += `<rect x="${sx}" y="${yCur + 6}" width="${w1}" height="32" rx="8" fill="rgba(29,168,235,0.18)" stroke="#0284c7" stroke-width="1.6"/>`;
      innerSvg += `<text x="${sx + w1 / 2}" y="${yCur + 26.5}" text-anchor="middle" font-size="13" font-weight="700" font-family="var(--font-mono)" fill="var(--ink-text)">${escHtml(g1)}</text>`;
      innerSvg += `<text x="${sx + w1 + 13}" y="${yCur + 27}" text-anchor="middle" font-size="14" font-weight="700" class="svg-op">×</text>`;
      innerSvg += `<rect x="${sx + w1 + 26}" y="${yCur + 6}" width="${w2}" height="32" rx="8" fill="rgba(245,158,11,0.18)" stroke="#f59e0b" stroke-width="1.6"/>`;
      innerSvg += `<text x="${sx + w1 + 26 + w2 / 2}" y="${yCur + 26.5}" text-anchor="middle" font-size="13" font-weight="700" font-family="var(--font-mono)" fill="var(--ink-text)">${escHtml(g2)}</text>`;
      innerSvg += `<text x="${W / 2}" y="${yCur + 54}" text-anchor="middle" font-size="11" font-weight="700" fill="#10b981">${m} faktor + ${n} faktor = ${m + n} faktor angka ${res.rootBase}</text>`;
      yCur += 64;
    } else {
      // Compact O(terms) summary blocks for large exponents or multi-term chains (anti-DOM-flood!)
      const count = res.terms.length;
      const bw = Math.min(104, Math.floor((W - 36 - (count - 1) * 10) / count));
      const totalW = count * bw + (count - 1) * 10;
      let bx = Math.round((W - totalW) / 2);
      for (const t of res.terms) {
        const isPos = t.sign > 0;
        const stroke = isPos ? "#0284c7" : "#ef4444";
        const fill = isPos ? "rgba(29,168,235,0.16)" : "rgba(239,68,68,0.16)";
        const lbl = `${isPos ? "+" : "−"}${t.effExp}`;
        innerSvg += `<rect x="${bx}" y="${yCur + 4}" width="${bw}" height="34" rx="8" fill="${fill}" stroke="${stroke}" stroke-width="1.5"/>`;
        innerSvg += `<text x="${bx + bw / 2}" y="${yCur + 25.5}" text-anchor="middle" font-size="12.5" font-weight="700" font-family="var(--font-mono)" fill="var(--ink-text)">${escHtml(lbl)} fkt</text>`;
        bx += bw + 10;
      }
      yCur += 48;
    }

    innerSvg += `</g>`;
  }

  // Combine step: Exponent formula box
  if (showCombine) {
    const combDim = !showAll && curKind === "eval";
    const formulaTxt =
      res.mode === "powpow"
        ? `${res.rootBase}^(${res.innerExp} × ${res.outerExp}) = ${res.combinedExprText}`
        : `${res.rootBase}^(${res.terms
            .map((t, i) => (i === 0 ? String(t.effExp) : `${t.sign > 0 ? " + " : " − "}${t.effExp}`))
            .join("")}) = ${res.combinedExprText}`;
    innerSvg += `<g class="${combDim ? "svg-dimmed" : ""}">`;
    innerSvg += `<rect x="24" y="${yCur + 4}" width="${W - 48}" height="36" rx="9" fill="rgba(245,158,11,0.16)" stroke="#f59e0b" stroke-width="1.7"/>`;
    innerSvg += `<text x="${W / 2}" y="${yCur + 26.5}" text-anchor="middle" font-size="${formulaTxt.length > 26 ? 12 : 14}" font-weight="700" font-family="var(--font-mono)" fill="#f59e0b">${escHtml(formulaTxt)}</text>`;
    innerSvg += `</g>`;
    yCur += 48;
  }

  // Eval step: Final exact value in bright emerald
  if (showEval) {
    const evalTxt =
      res.totalExp < 0
        ? `${res.combinedExprText} = 1/${fmtPowBase(res.rootBase, -res.totalExp)} = ${res.exactDisplay}`
        : `${res.combinedExprText} = ${res.exactDisplay}`;
    innerSvg += `<text x="${W / 2}" y="${yCur + 24}" text-anchor="middle" font-size="${evalTxt.length > 24 ? 13 : 16}" font-weight="700" font-family="var(--font-mono)" fill="#10b981">${escHtml(evalTxt)}</text>`;
    yCur += 36;
  }

  const H = Math.max(92, yCur + 10);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" class="math-svg frac-spotlight-svg">${innerSvg}</svg>`;

  const isFinished = showAll || clamped === res.steps.length - 1;
  const resultPill = isFinished
    ? `<div class="prime-tree-result">${escHtml(res.origExprText)} = ${escHtml(res.combinedExprText)} = <strong>${escHtml(res.exactDisplay)}</strong></div>`
    : "";

  const detailList = showAll
    ? `<div class="carry-micro-list">${res.steps
        .map(
          (st, i) => `
          <div class="carry-micro-step">
            <span class="carry-step-num">${i + 1}</span>
            <span class="carry-step-txt">${escHtml(st.caption)}</span>
            ${st.pill ? `<span class="carry-pill">${escHtml(st.pill)}</span>` : ""}
          </div>`,
        )
        .join("")}</div>`
    : "";

  return `
    <div class="carry-breakdown-box">
      <div class="carry-svg-wrap">${svg}</div>
      ${resultPill}
      ${detailList}
    </div>
  `;
}



// ============================================================================
// 1. Radical Arithmetic & Rationalization Spotlight (`rad_ops`)
//    `sqrt(12) + sqrt(27)`, `sqrt(8) * sqrt(2)`, `6 / sqrt(3)`
// ============================================================================

export type RadOpSpec =
  | { kind: "addsub"; op: "+" | "-"; c1: number; r1: number; c2: number; r2: number; exactDisplay: string }
  | { kind: "mul"; c1: number; r1: number; c2: number; r2: number; exactDisplay: string }
  | { kind: "rat"; num: number; denCoeff: number; denRad: number; exactDisplay: string };

export interface SimpleSpotlightStep {
  caption: string;
  pill?: string;
}

function fmtRadTerm(coeff: number, inside: number): string {
  if (inside === 1) return String(coeff);
  if (coeff === 1) return `√${inside}`;
  if (coeff === -1) return `−√${inside}`;
  return `${coeff}√${inside}`;
}

export function parseRadOpPayload(payload: string): RadOpSpec | null {
  const p = payload.trim().split("|");
  if (p[0] === "addsub" && p.length >= 7) {
    const op = p[1] === "-" ? "-" : "+";
    const [c1, r1, c2, r2] = p.slice(2, 6).map(Number);
    if (![c1, r1, c2, r2].every(Number.isInteger)) return null;
    return { kind: "addsub", op, c1, r1, c2, r2, exactDisplay: p.slice(6).join("|") };
  }
  if (p[0] === "mul" && p.length >= 6) {
    const [c1, r1, c2, r2] = p.slice(1, 5).map(Number);
    if (![c1, r1, c2, r2].every(Number.isInteger)) return null;
    return { kind: "mul", c1, r1, c2, r2, exactDisplay: p.slice(5).join("|") };
  }
  if (p[0] === "rat" && p.length >= 5) {
    const [num, denCoeff, denRad] = p.slice(1, 4).map(Number);
    if (![num, denCoeff, denRad].every(Number.isInteger)) return null;
    return { kind: "rat", num, denCoeff, denRad, exactDisplay: p.slice(4).join("|") };
  }
  return null;
}

export function computeRadOp(spec: RadOpSpec): {
  origText: string;
  steps: SimpleSpotlightStep[];
  rows: { label: string; tag?: string; color: string; bg: string }[];
  exactDisplay: string;
} {
  const steps: SimpleSpotlightStep[] = [];
  const rows: { label: string; tag?: string; color: string; bg: string }[] = [];

  if (spec.kind === "addsub") {
    const opSym = spec.op === "+" ? "+" : "−";
    const origText = `${fmtRadTerm(spec.c1, spec.r1)} ${opSym} ${fmtRadTerm(spec.c2, spec.r2)}`;
    const s1 = computeSqrtSimplify(spec.r1);
    const s2 = computeSqrtSimplify(spec.r2);
    const k1 = spec.c1 * s1.outside;
    const k2 = spec.c2 * s2.outside;
    const simp1 = fmtRadTerm(k1, s1.inside);
    const simp2 = fmtRadTerm(k2, s2.inside);

    rows.push({ label: origText, color: "var(--vector-cyan)", bg: "var(--surface)" });
    steps.push({ caption: `Soal bentuk akar: ${origText}.` });

    rows.push({
      label: `${simp1} ${opSym} ${simp2}`,
      tag: s1.inside === s2.inside ? `sejenis √${s1.inside}` : "sederhanakan",
      color: "#f59e0b",
      bg: "rgba(245,158,11,0.14)",
    });
    steps.push({
      caption: `Sederhanakan tiap akar dulu: √${spec.r1} = ${s1.display} dan √${spec.r2} = ${s2.display} → ${simp1} ${opSym} ${simp2}.`,
      pill: "urai akar",
    });

    if (s1.inside === s2.inside) {
      const comb = spec.op === "+" ? k1 + k2 : k1 - k2;
      const finalTxt = comb === 0 ? "0" : fmtRadTerm(comb, s1.inside);
      rows.push({
        label: s1.inside === 1 ? `${k1} ${opSym} ${k2} = ${finalTxt}` : `(${k1} ${opSym} ${k2})√${s1.inside} = ${finalTxt}`,
        color: "#10b981",
        bg: "rgba(16,185,129,0.16)",
      });
      steps.push({
        caption: `Karena akarnya sejenis (√${s1.inside}), gabungkan koefisiennya: (${k1} ${opSym} ${k2}) = ${comb} → ${finalTxt}.`,
        pill: "gabung",
      });
    } else {
      rows.push({
        label: `= ${simp1} ${opSym} ${simp2}`,
        tag: "tidak sejenis",
        color: "#10b981",
        bg: "rgba(16,185,129,0.14)",
      });
      steps.push({
        caption: `Akar √${s1.inside} dan √${s2.inside} berbeda (tidak sejenis), sehingga tidak dapat digabung lebih lanjut.`,
      });
    }
    return { origText, steps, rows, exactDisplay: spec.exactDisplay };
  }

  if (spec.kind === "mul") {
    const origText = `${fmtRadTerm(spec.c1, spec.r1)} × ${fmtRadTerm(spec.c2, spec.r2)}`;
    const cProd = spec.c1 * spec.c2;
    const rProd = spec.r1 * spec.r2;
    const simp = computeSqrtSimplify(rProd);
    const finalOut = cProd * simp.outside;
    const finalTxt = fmtRadTerm(finalOut, simp.inside);

    rows.push({ label: origText, color: "var(--vector-cyan)", bg: "var(--surface)" });
    steps.push({ caption: `Perkalian bentuk akar: ${origText}.` });

    const mergedLabel = cProd === 1 ? `√(${spec.r1} × ${spec.r2}) = √${rProd}` : `${cProd}·√(${spec.r1} × ${spec.r2}) = ${cProd}√${rProd}`;
    rows.push({ label: mergedLabel, tag: "gabung √", color: "#f59e0b", bg: "rgba(245,158,11,0.14)" });
    steps.push({
      caption: `Kalikan koefisien luar dan gabungkan bilangan di dalam satu akar: ${mergedLabel}.`,
      pill: "√(a×b)",
    });

    rows.push({ label: `= ${finalTxt}`, color: "#10b981", bg: "rgba(16,185,129,0.16)" });
    steps.push({
      caption: simp.isPerfectSquare
        ? `√${rProd} adalah kuadrat sempurna (${simp.outside}), jadi hasil akhirnya ${finalTxt}.`
        : `Sederhanakan √${rProd} = ${simp.display}, sehingga hasil akhirnya ${finalTxt}.`,
    });
    return { origText, steps, rows, exactDisplay: spec.exactDisplay };
  }

  // Rationalize denominator: `num / (denCoeff * sqrt(denRad))`
  const origDen = fmtRadTerm(spec.denCoeff, spec.denRad);
  const origText = `${spec.num} / ${origDen}`;
  const newDenInt = spec.denCoeff * spec.denRad;
  const g = gcdNum(spec.num, newDenInt);
  const simpRad = computeSqrtSimplify(spec.denRad);
  const numCoeff = spec.num * simpRad.outside;
  const g2 = gcdNum(numCoeff, newDenInt);
  const redNum = Math.round(numCoeff / g2);
  const redDen = Math.round(newDenInt / g2);
  const finalTxt =
    redDen === 1
      ? fmtRadTerm(redNum, simpRad.inside)
      : `${fmtRadTerm(redNum, simpRad.inside)} / ${redDen}`;

  rows.push({ label: origText, tag: "akar di bawah", color: "var(--vector-cyan)", bg: "var(--surface)" });
  steps.push({ caption: `Penyebut memuat bentuk akar (${origDen}), perlu dirasionalkan.` });

  rows.push({
    label: `(${spec.num} / ${origDen}) × (√${spec.denRad} / √${spec.denRad})`,
    tag: `× √${spec.denRad}/√${spec.denRad}`,
    color: "#f59e0b",
    bg: "rgba(245,158,11,0.14)",
  });
  steps.push({
    caption: `Kalikan pembilang dan penyebut dengan √${spec.denRad} agar akar di bawah hilang (√${spec.denRad} × √${spec.denRad} = ${spec.denRad}).`,
    pill: "rasionalkan",
  });

  rows.push({
    label: `${fmtRadTerm(spec.num, spec.denRad)} / ${newDenInt}`,
    color: "#0284c7",
    bg: "rgba(29,168,235,0.14)",
  });
  steps.push({
    caption: `Penyebut menjadi bilangan bulat ${newDenInt}: ${fmtRadTerm(spec.num, spec.denRad)} / ${newDenInt}.`,
  });

  if (g > 1 || g2 > 1 || simpRad.outside > 1) {
    rows.push({ label: `= ${finalTxt}`, tag: g2 > 1 ? `÷${g2}` : undefined, color: "#10b981", bg: "rgba(16,185,129,0.16)" });
    steps.push({
      caption: `Sederhanakan koefisien pembilang dan penyebut: hasil akhir = ${finalTxt}.`,
      pill: g2 > 1 ? `÷${g2}` : undefined,
    });
  }

  return { origText, steps, rows, exactDisplay: spec.exactDisplay };
}

function renderStackedSpotlightCard(
  origText: string,
  exactDisplay: string,
  rows: { label: string; tag?: string; color: string; bg: string }[],
  steps: SimpleSpotlightStep[],
  stepIdx: number,
  showAll: boolean,
): string {
  const clamped = Math.max(0, Math.min(rows.length - 1, stepIdx));
  const visCount = showAll ? rows.length : clamped + 1;
  const W = 380;
  const rowH = 48;
  const H = 18 + visCount * rowH + 8;

  let inner = "";
  for (let i = 0; i < visCount; i++) {
    const r = rows[i];
    const y = 14 + i * rowH;
    const isDim = !showAll && i < clamped;
    const isCur = showAll || i === clamped;
    if (i > 0) {
      inner += `<text x="${W / 2}" y="${y - 2}" text-anchor="middle" font-size="11" font-weight="700" fill="${r.color}" class="${isDim ? "svg-dimmed" : ""}">↓</text>`;
    }
    inner += `<g class="${isDim ? "svg-dimmed" : ""}">`;
    inner += `<rect x="18" y="${y + 2}" width="${W - 36}" height="34" rx="9" fill="${r.bg}" stroke="${r.color}" stroke-width="${isCur ? 1.8 : 1.3}"/>`;
    const fz = r.label.length > 32 ? 11 : r.label.length > 24 ? 12.5 : 14;
    inner += `<text x="${W / 2}" y="${y + 23.5}" text-anchor="middle" font-size="${fz}" font-weight="700" font-family="var(--font-mono)" fill="${i === 0 ? "var(--ink-text)" : r.color}">${escHtml(r.label)}</text>`;
    inner += `</g>`;
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" class="math-svg frac-spotlight-svg">${inner}</svg>`;
  const isFinished = showAll || clamped === rows.length - 1;
  const resultPill = isFinished
    ? `<div class="prime-tree-result">${escHtml(origText)} = <strong>${escHtml(exactDisplay)}</strong></div>`
    : "";
  const detailList = showAll
    ? `<div class="carry-micro-list">${steps
        .map(
          (st, i) => `
          <div class="carry-micro-step">
            <span class="carry-step-num">${i + 1}</span>
            <span class="carry-step-txt">${escHtml(st.caption)}</span>
            ${st.pill ? `<span class="carry-pill">${escHtml(st.pill)}</span>` : ""}
          </div>`,
        )
        .join("")}</div>`
    : "";

  return `
    <div class="carry-breakdown-box">
      <div class="carry-svg-wrap">${svg}</div>
      ${resultPill}
      ${detailList}
    </div>
  `;
}


export function renderRadOpSpotlightHtml(spec: RadOpSpec, stepIdx: number, showAll: boolean): string {
  const c = computeRadOp(spec);
  return renderStackedSpotlightCard(c.origText, c.exactDisplay, c.rows, c.steps, stepIdx, showAll);
}

// ============================================================================
// 2. Logarithm Laws Spotlight (`log_laws`)
//    `log(4) + log(25)`, `log(200) - log(2)`, `ln(e^5)`
// ============================================================================

export type LogLawSpec =
  | { kind: "combine"; func: string; op: "+" | "-"; a: number; b: number; exactDisplay: string }
  | { kind: "power"; func: string; baseLabel: string; exp: number; exactDisplay: string };

export function parseLogLawPayload(payload: string): LogLawSpec | null {
  const p = payload.trim().split("|");
  if (p[0] === "combine" && p.length >= 6) {
    const func = p[1];
    const op = p[2] === "-" ? "-" : "+";
    const a = Number(p[3]);
    const b = Number(p[4]);
    if (!Number.isInteger(a) || !Number.isInteger(b)) return null;
    return { kind: "combine", func, op, a, b, exactDisplay: p.slice(5).join("|") };
  }
  if (p[0] === "power" && p.length >= 5) {
    const func = p[1];
    const baseLabel = p[2];
    const exp = Number(p[3]);
    if (!Number.isInteger(exp)) return null;
    return { kind: "power", func, baseLabel, exp, exactDisplay: p.slice(4).join("|") };
  }
  return null;
}

export function computeLogLaw(spec: LogLawSpec): {
  origText: string;
  steps: SimpleSpotlightStep[];
  rows: { label: string; tag?: string; color: string; bg: string }[];
  exactDisplay: string;
} {
  const steps: SimpleSpotlightStep[] = [];
  const rows: { label: string; tag?: string; color: string; bg: string }[] = [];

  if (spec.kind === "combine") {
    const opSym = spec.op === "+" ? "+" : "−";
    const origText = `${spec.func}(${spec.a}) ${opSym} ${spec.func}(${spec.b})`;
    rows.push({ label: origText, color: "var(--vector-cyan)", bg: "var(--surface)" });
    steps.push({ caption: `Soal logaritma dengan basis sama (${spec.func}): ${origText}.` });

    const ruleLabel =
      spec.op === "+"
        ? `${spec.func}(${spec.a} × ${spec.b})`
        : `${spec.func}(${spec.a} ÷ ${spec.b})`;
    rows.push({ label: ruleLabel, color: "#f59e0b", bg: "rgba(245,158,11,0.14)" });
    steps.push({
      caption:
        spec.op === "+"
          ? `Penjumlahan logaritma menggabungkan argumen dengan perkalian: ${ruleLabel}.`
          : `Pengurangan logaritma menggabungkan argumen dengan pembagian: ${ruleLabel}.`,
      pill: spec.op === "+" ? "log(a×b)" : "log(a/b)",
    });

    const combinedArg =
      spec.op === "+"
        ? String(spec.a * spec.b)
        : spec.a % spec.b === 0
          ? String(spec.a / spec.b)
          : `${spec.a / gcdNum(spec.a, spec.b)}/${spec.b / gcdNum(spec.a, spec.b)}`;
    rows.push({
      label: `${spec.func}(${combinedArg})`,
      color: "#0284c7",
      bg: "rgba(29,168,235,0.14)",
    });
    steps.push({
      caption: `Hitung isi di dalam kurung dulu: ${spec.func}(${combinedArg}).`,
    });

    rows.push({
      label: `= ${spec.exactDisplay}`,
      color: "#10b981",
      bg: "rgba(16,185,129,0.16)",
    });
    steps.push({
      caption: `Evaluasi nilai akhirnya: ${spec.func}(${combinedArg}) = ${spec.exactDisplay}.`,
    });
    return { origText, steps, rows, exactDisplay: spec.exactDisplay };
  }

  // Power law: `ln(e^5)` or `log(10^4)`
  const origText = `${spec.func}(${spec.baseLabel}${toSupText(spec.exp)})`;
  rows.push({ label: origText, color: "var(--vector-cyan)", bg: "var(--surface)" });
  steps.push({ caption: `Logaritma bilangan berpangkat: ${origText}.` });

  rows.push({
    label: `${spec.exp} × ${spec.func}(${spec.baseLabel})`,
    color: "#f59e0b",
    bg: "rgba(245,158,11,0.14)",
  });
  steps.push({
    caption: `Tarik pangkat ${spec.exp} ke depan sebagai pengali: ${spec.exp} × ${spec.func}(${spec.baseLabel}).`,
    pill: "k·log(a)",
  });

  const isUnitIdentity =
    (spec.func === "ln" && spec.baseLabel === "e") ||
    (spec.func === "log" && spec.baseLabel === "10");
  rows.push({
    label: isUnitIdentity ? `${spec.exp} × 1 = ${spec.exactDisplay}` : `= ${spec.exactDisplay}`,
    color: "#10b981",
    bg: "rgba(16,185,129,0.16)",
  });
  steps.push({
    caption: isUnitIdentity
      ? `Karena ${spec.func}(${spec.baseLabel}) = 1, hasilnya langsung ${spec.exp} × 1 = ${spec.exactDisplay}.`
      : `Hitung nilai akhir: ${spec.exp} × ${spec.func}(${spec.baseLabel}) = ${spec.exactDisplay}.`,
  });
  return { origText, steps, rows, exactDisplay: spec.exactDisplay };
}

export function renderLogLawSpotlightHtml(spec: LogLawSpec, stepIdx: number, showAll: boolean): string {
  const c = computeLogLaw(spec);
  return renderStackedSpotlightCard(c.origText, c.exactDisplay, c.rows, c.steps, stepIdx, showAll);
}

// ============================================================================
// 3. Decimal Column Operations Spotlight (`dec_bersusun`)
//    `12.5 + 3.75`, `10.2 - 4.85`, `2.4 * 1.5`
// ============================================================================

export interface DecOpSpec {
  op: "+" | "-" | "*";
  aStr: string;
  bStr: string;
  exactDisplay: string;
}

export function parseDecOpPayload(payload: string): DecOpSpec | null {
  const p = payload.trim().split("|");
  if (p[0] !== "dec" || p.length < 5) return null;
  const op = p[1] === "-" ? "-" : p[1] === "*" ? "*" : "+";
  return { op, aStr: p[2], bStr: p[3], exactDisplay: p.slice(4).join("|") };
}

function splitDecParts(s: string): { intPart: string; fracPart: string } {
  const idx = s.indexOf(".");
  if (idx < 0) return { intPart: s, fracPart: "" };
  return { intPart: s.slice(0, idx) || "0", fracPart: s.slice(idx + 1) };
}

export function computeDecOp(spec: DecOpSpec): {
  origText: string;
  steps: SimpleSpotlightStep[];
  rows: { label: string; tag?: string; color: string; bg: string }[];
  exactDisplay: string;
} {
  const steps: SimpleSpotlightStep[] = [];
  const rows: { label: string; tag?: string; color: string; bg: string }[] = [];
  const opSym = spec.op === "+" ? "+" : spec.op === "-" ? "−" : "×";
  const origText = `${spec.aStr} ${opSym} ${spec.bStr}`;
  const pa = splitDecParts(spec.aStr);
  const pb = splitDecParts(spec.bStr);

  if (spec.op === "+" || spec.op === "-") {
    const maxFrac = Math.max(pa.fracPart.length, pb.fracPart.length);
    const padA = `${pa.intPart}.${pa.fracPart.padEnd(maxFrac, "0")}`;
    const padB = `${pb.intPart}.${pb.fracPart.padEnd(maxFrac, "0")}`;
    const intA = `${pa.intPart}${pa.fracPart.padEnd(maxFrac, "0")}`;
    const intB = `${pb.intPart}${pb.fracPart.padEnd(maxFrac, "0")}`;
    const intSum = spec.op === "+" ? BigInt(intA) + BigInt(intB) : BigInt(intA) - BigInt(intB);

    rows.push({ label: origText, color: "var(--vector-cyan)", bg: "var(--surface)" });
    steps.push({ caption: `Operasi desimal: ${origText}.` });

    rows.push({
      label: `${padA}  ${opSym}  ${padB}`,
      color: "#f59e0b",
      bg: "rgba(245,158,11,0.14)",
    });
    steps.push({
      caption: `Sejajarkan tanda koma (${maxFrac} angka di belakang koma) dengan menambahkan nol bantu: ${padA} ${opSym} ${padB}.`,
      pill: "lurus koma",
    });

    const sign = intSum < 0n ? "−" : "";
    const absStr = (intSum < 0n ? -intSum : intSum).toString().padStart(maxFrac + 1, "0");
    const splitPos = absStr.length - maxFrac;
    const rawDec = `${sign}${absStr.slice(0, splitPos)}.${absStr.slice(splitPos)}`;
    rows.push({
      label: `Hitung bersusun → ${rawDec}`,
      color: "#0284c7",
      bg: "rgba(29,168,235,0.14)",
    });
    steps.push({
      caption: `Hitung seperti bilangan bulat (${intA} ${opSym} ${intB} = ${intSum.toString()}), lalu turunkan tanda koma lurus: ${rawDec}.`,
    });

    rows.push({
      label: `= ${spec.exactDisplay}`,
      color: "#10b981",
      bg: "rgba(16,185,129,0.16)",
    });
    steps.push({
      caption: `Hilangkan nol tak perlu di belakang koma: hasil akhir = ${spec.exactDisplay}.`,
    });
  } else {
    // Decimal multiplication: strip dots -> multiply integers -> shift dot left by (dA + dB)
    const dA = pa.fracPart.length;
    const dB = pb.fracPart.length;
    const totDec = dA + dB;
    const intA = (`${pa.intPart}${pa.fracPart}`).replace(/^0+(?=\d)/, "") || "0";
    const intB = (`${pb.intPart}${pb.fracPart}`).replace(/^0+(?=\d)/, "") || "0";
    const intProd = (BigInt(intA) * BigInt(intB)).toString();

    rows.push({ label: origText, color: "var(--vector-cyan)", bg: "var(--surface)" });
    steps.push({
      caption: `Hitung jumlah angka di belakang koma: ${spec.aStr} (${dA}) + ${spec.bStr} (${dB}) = ${totDec} angka desimal.`,
      pill: `${totDec} desimal`,
    });

    rows.push({
      label: `${intA} × ${intB} = ${intProd}`,
      color: "#f59e0b",
      bg: "rgba(245,158,11,0.14)",
    });
    steps.push({
      caption: `Abaikan koma sementara, kalikan bilangan bulat: ${intA} × ${intB} = ${intProd}.`,
    });

    const padded = intProd.padStart(totDec + 1, "0");
    const splitPos = padded.length - totDec;
    const shifted = `${padded.slice(0, splitPos)}.${padded.slice(splitPos)}`;
    rows.push({
      label: `Geser koma ${totDec} kiri → ${shifted}`,
      color: "#0284c7",
      bg: "rgba(29,168,235,0.14)",
    });
    steps.push({
      caption: `Geser tanda koma ${totDec} digit dari kanan: ${intProd} → ${shifted}.`,
      pill: `← ${totDec} digit`,
    });

    rows.push({
      label: `= ${spec.exactDisplay}`,
      color: "#10b981",
      bg: "rgba(16,185,129,0.16)",
    });
    steps.push({
      caption: `Hasil akhir rapi tanpa nol ekor: ${spec.exactDisplay}.`,
    });
  }

  return { origText, steps, rows, exactDisplay: spec.exactDisplay };
}

export function renderDecOpSpotlightHtml(spec: DecOpSpec, stepIdx: number, showAll: boolean): string {
  const c = computeDecOp(spec);
  const clamped = Math.max(0, Math.min(c.steps.length - 1, stepIdx));
  const pa = splitDecParts(spec.aStr);
  const pb = splitDecParts(spec.bStr);
  const opSym = spec.op === "+" ? "+" : spec.op === "-" ? "−" : "×";

  let svg = "";
  if (spec.op === "+" || spec.op === "-") {
    // True vertical aligned-decimal column SVG with glowing cyan decimal-point spine!
    const maxFrac = Math.max(pa.fracPart.length, pb.fracPart.length);
    const padFracA = pa.fracPart.padEnd(maxFrac, "0");
    const padFracB = pb.fracPart.padEnd(maxFrac, "0");
    const intA = `${pa.intPart}${padFracA}`;
    const intB = `${pb.intPart}${padFracB}`;
    const intRes = spec.op === "+" ? BigInt(intA) + BigInt(intB) : BigInt(intA) - BigInt(intB);
    const negRes = intRes < 0n;
    const absResStr = (negRes ? -intRes : intRes).toString().padStart(maxFrac + 1, "0");
    const resInt = absResStr.slice(0, absResStr.length - maxFrac);
    const resFrac = absResStr.slice(absResStr.length - maxFrac);

    const maxIntLen = Math.max(pa.intPart.length, pb.intPart.length, resInt.length) + (negRes ? 1 : 0);
    const totalCols = maxIntLen + 1 + maxFrac; // int cols + dot col + frac cols
    const cellW = 24;
    const W = Math.max(250, totalCols * cellW + 76);
    const showAlign = showAll || clamped >= 1;
    const showRes = showAll || clamped >= 2;
    const H = showRes ? 148 : 112;

    const leftX = Math.round((W - (totalCols * cellW + 24)) / 2);
    const colX = (colIdx: number) => leftX + colIdx * cellW + cellW / 2;
    const dotColIdx = maxIntLen;
    const dotX = colX(dotColIdx);

    svg += `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" class="math-svg carry-mul-svg">`;

    // Glowing vertical decimal-point guide stripe (lights up on align & result!)
    if (showAlign) {
      svg += `<rect x="${dotX - 8}" y="12" width="16" height="${H - 22}" rx="8" fill="rgba(29,168,235,0.14)" stroke="rgba(29,168,235,0.45)" stroke-width="1" stroke-dasharray="3 2"/>`;
    }

    // Helper to draw one aligned decimal number row
    const drawDecRow = (
      y: number,
      iPart: string,
      origFrac: string,
      paddedFrac: string,
      isNegative: boolean,
      cls: string,
      highlightPads: boolean,
    ) => {
      let row = "";
      if (isNegative) {
        const negCol = dotColIdx - iPart.length - 1;
        row += `<text x="${colX(negCol)}" y="${y}" text-anchor="middle" class="svg-minus">−</text>`;
      }
      for (let i = 0; i < iPart.length; i++) {
        const col = dotColIdx - iPart.length + i;
        row += `<text x="${colX(col)}" y="${y}" text-anchor="middle" class="${cls}">${escHtml(iPart[i])}</text>`;
      }
      // Decimal point
      row += `<text x="${dotX}" y="${y}" text-anchor="middle" font-size="20" font-weight="800" fill="var(--vector-cyan)">.</text>`;
      // Fractional digits (padded zeros highlighted in amber when aligned!)
      const fStr = showAlign ? paddedFrac : origFrac;
      for (let i = 0; i < fStr.length; i++) {
        const col = dotColIdx + 1 + i;
        const isHelperZero = i >= origFrac.length;
        const digitCls = isHelperZero && highlightPads ? "svg-digit svg-rem-active" : cls;
        row += `<text x="${colX(col)}" y="${y}" text-anchor="middle" class="${digitCls}">${escHtml(fStr[i])}</text>`;
      }
      return row;
    };

    const topDim = !showAll && clamped >= 2;
    const rowCls = topDim ? "svg-digit svg-dimmed" : "svg-digit";
    svg += drawDecRow(44, pa.intPart, pa.fracPart, padFracA, false, rowCls, !showAll && clamped === 1);
    svg += drawDecRow(76, pb.intPart, pb.fracPart, padFracB, false, rowCls, !showAll && clamped === 1);

    // Operator & rule
    const opX = leftX + totalCols * cellW + 14;
    svg += `<text x="${opX}" y="76" text-anchor="middle" class="svg-op ${topDim ? "svg-dimmed" : ""}">${opSym}</text>`;
    svg += `<line x1="${leftX - 6}" y1="88" x2="${opX + 12}" y2="88" class="svg-rule"/>`;

    // Result row
    if (showRes) {
      svg += drawDecRow(118, resInt, resFrac, resFrac, negRes, "svg-quotient", false);
    }

    svg += `</svg>`;
  } else {
    // Decimal multiplication: column `a × b`, integer product, and curved amber arrow shifting dot left!
    const dA = pa.fracPart.length;
    const dB = pb.fracPart.length;
    const totDec = dA + dB;
    const intA = (`${pa.intPart}${pa.fracPart}`).replace(/^0+(?=\d)/, "") || "0";
    const intB = (`${pb.intPart}${pb.fracPart}`).replace(/^0+(?=\d)/, "") || "0";
    const intProd = (BigInt(intA) * BigInt(intB)).toString();
    const padded = intProd.padStart(totDec + 1, "0");
    const splitPos = padded.length - totDec;
    const shifted = `${padded.slice(0, splitPos)}.${padded.slice(splitPos)}`;

    const showProd = showAll || clamped >= 1;
    const showShift = showAll || clamped >= 2;
    const W = 360;
    const H = showShift ? 176 : showProd ? 124 : 84;
    svg += `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" class="math-svg frac-spotlight-svg">`;

    const r0Dim = !showAll && clamped >= 1;
    svg += `<g class="${r0Dim ? "svg-dimmed" : ""}">`;
    svg += `<rect x="26" y="14" width="136" height="44" rx="9" fill="rgba(29,168,235,0.14)" stroke="#0284c7" stroke-width="1.5"/>`;
    svg += `<text x="94" y="34" text-anchor="middle" font-size="14" font-weight="700" font-family="var(--font-mono)" fill="var(--ink-text)">${escHtml(spec.aStr)}</text>`;
    svg += `<text x="94" y="50" text-anchor="middle" font-size="10" font-weight="700" fill="#38bdf8">${dA} desimal</text>`;
    svg += `<text x="180" y="40" text-anchor="middle" font-size="16" font-weight="700" class="svg-op">×</text>`;
    svg += `<rect x="198" y="14" width="136" height="44" rx="9" fill="rgba(245,158,11,0.14)" stroke="#f59e0b" stroke-width="1.5"/>`;
    svg += `<text x="266" y="34" text-anchor="middle" font-size="14" font-weight="700" font-family="var(--font-mono)" fill="var(--ink-text)">${escHtml(spec.bStr)}</text>`;
    svg += `<text x="266" y="50" text-anchor="middle" font-size="10" font-weight="700" fill="#fbbf24">${dB} desimal</text>`;
    svg += `</g>`;

    if (showProd) {
      const pDim = !showAll && clamped >= 2;
      svg += `<g class="${pDim ? "svg-dimmed" : ""}">`;
      svg += `<rect x="44" y="74" width="272" height="34" rx="9" fill="var(--surface)" stroke="#f59e0b" stroke-width="1.5"/>`;
      svg += `<text x="180" y="96" text-anchor="middle" font-size="14" font-weight="700" font-family="var(--font-mono)" fill="#f59e0b">${escHtml(intA)} × ${escHtml(intB)} = ${escHtml(intProd)}</text>`;
      svg += `</g>`;
    }

    if (showShift) {
      svg += `<text x="180" y="126" text-anchor="middle" font-size="11" font-weight="700" fill="#38bdf8">← geser koma ${totDec} digit ke kiri</text>`;
      svg += `<rect x="64" y="134" width="232" height="34" rx="9" fill="rgba(16,185,129,0.16)" stroke="#10b981" stroke-width="1.8"/>`;
      svg += `<text x="180" y="156" text-anchor="middle" font-size="15" font-weight="700" font-family="var(--font-mono)" fill="#10b981">${escHtml(shifted)} = ${escHtml(spec.exactDisplay)}</text>`;
    }

    svg += `</svg>`;
  }

  const isFinished = showAll || clamped === c.steps.length - 1;
  const resultPill = isFinished
    ? `<div class="prime-tree-result">${escHtml(c.origText)} = <strong>${escHtml(spec.exactDisplay)}</strong></div>`
    : "";
  const detailList = showAll
    ? `<div class="carry-micro-list">${c.steps
        .map(
          (st, i) => `
          <div class="carry-micro-step">
            <span class="carry-step-num">${i + 1}</span>
            <span class="carry-step-txt">${escHtml(st.caption)}</span>
            ${st.pill ? `<span class="carry-pill">${escHtml(st.pill)}</span>` : ""}
          </div>`,
        )
        .join("")}</div>`
    : "";

  return `
    <div class="carry-breakdown-box">
      <div class="carry-svg-wrap">${svg}</div>
      ${resultPill}
      ${detailList}
    </div>
  `;
}


// ============================================================================
// 4. Common-Factor Distributive Shortcut Spotlight (`dist_factor`)
//    `7 * 18 + 7 * 12 = 7 * (18 + 12) = 7 * 30 = 210`
// ============================================================================

export interface DistFactorSpec {
  op: "+" | "-";
  k: number;
  x: number;
  y: number;
  exactDisplay: string;
}

export function parseDistFactorPayload(payload: string): DistFactorSpec | null {
  const p = payload.trim().split("|");
  if (p[0] !== "dist" || p.length < 6) return null;
  const op = p[1] === "-" ? "-" : "+";
  const [k, x, y] = p.slice(2, 5).map(Number);
  if (![k, x, y].every(Number.isInteger)) return null;
  return { op, k, x, y, exactDisplay: p.slice(5).join("|") };
}

export function computeDistFactor(spec: DistFactorSpec): {
  origText: string;
  steps: SimpleSpotlightStep[];
  rows: { label: string; tag?: string; color: string; bg: string }[];
  exactDisplay: string;
} {
  const opSym = spec.op === "+" ? "+" : "−";
  const origText = `${spec.k}×${spec.x} ${opSym} ${spec.k}×${spec.y}`;
  const inner = spec.op === "+" ? spec.x + spec.y : spec.x - spec.y;

  const rows = [
    { label: origText, color: "var(--vector-cyan)", bg: "var(--surface)" },
    { label: `${spec.k} × (${spec.x} ${opSym} ${spec.y})`, color: "#f59e0b", bg: "rgba(245,158,11,0.14)" },
    { label: `${spec.k} × ${inner}`, color: "#0284c7", bg: "rgba(29,168,235,0.14)" },
    { label: `= ${spec.exactDisplay}`, color: "#10b981", bg: "rgba(16,185,129,0.16)" },
  ];
  const steps: SimpleSpotlightStep[] = [
    { caption: `Kedua suku sama-sama punya faktor pengali ${spec.k}: ${origText}.` },
    {
      caption: `Tarik faktor sama (${spec.k}) keluar kurung: ${spec.k} × (${spec.x} ${opSym} ${spec.y}).`,
      pill: `faktor ${spec.k}`,
    },
    {
      caption: `Hitung di dalam kurung dulu (jauh lebih ringan): ${spec.x} ${opSym} ${spec.y} = ${inner} → ${spec.k} × ${inner}.`,
    },
    {
      caption: `Kalikan hasil akhirnya: ${spec.k} × ${inner} = ${spec.exactDisplay}.`,
    },
  ];
  return { origText, steps, rows, exactDisplay: spec.exactDisplay };
}

export function renderDistFactorSpotlightHtml(
  spec: DistFactorSpec,
  stepIdx: number,
  showAll: boolean,
): string {
  const c = computeDistFactor(spec);
  return renderStackedSpotlightCard(c.origText, c.exactDisplay, c.rows, c.steps, stepIdx, showAll);
}

// ============================================================================
// 5. Factorial Cancellation & Combinatorics Spotlight (`fact_comb`)
//    `7! / 5!`, `10! / (3! * 7!)`, `ncr(10, 3)`, `npr(5, 3)`, `5!`
// ============================================================================

export type FactCombSpec =
  | { kind: "ratio"; n: number; k: number; exactDisplay: string }
  | { kind: "ratio2"; n: number; a: number; b: number; exactDisplay: string }
  | { kind: "npr"; n: number; r: number; exactDisplay: string }
  | { kind: "ncr"; n: number; r: number; exactDisplay: string }
  | { kind: "single"; n: number; exactDisplay: string };

export function parseFactCombPayload(payload: string): FactCombSpec | null {
  const p = payload.trim().split("|");
  if (p[0] !== "fact") return null;
  if (p[1] === "ratio" && p.length >= 5) {
    const [n, k] = p.slice(2, 4).map(Number);
    if (!Number.isInteger(n) || !Number.isInteger(k) || n < 0 || k < 0) return null;
    return { kind: "ratio", n, k, exactDisplay: p.slice(4).join("|") };
  }
  if (p[1] === "ratio2" && p.length >= 6) {
    const [n, a, b] = p.slice(2, 5).map(Number);
    if (![n, a, b].every((v) => Number.isInteger(v) && v >= 0)) return null;
    return { kind: "ratio2", n, a, b, exactDisplay: p.slice(5).join("|") };
  }
  if ((p[1] === "npr" || p[1] === "ncr") && p.length >= 5) {
    const [n, r] = p.slice(2, 4).map(Number);
    if (!Number.isInteger(n) || !Number.isInteger(r) || n < 0 || r < 0 || r > n) return null;
    return { kind: p[1], n, r, exactDisplay: p.slice(4).join("|") };
  }
  if (p[1] === "single" && p.length >= 4) {
    const n = Number(p[2]);
    if (!Number.isInteger(n) || n < 0) return null;
    return { kind: "single", n, exactDisplay: p.slice(3).join("|") };
  }
  return null;
}

function formatDescRange(hi: number, loExclusive: number): string {
  const count = hi - loExclusive;
  if (count <= 0) return "1";
  if (count <= 5) {
    const arr: number[] = [];
    for (let x = hi; x > loExclusive; x--) arr.push(x);
    return arr.join(" × ");
  }
  return `${hi} × ${hi - 1} × … × ${loExclusive + 1}`;
}

function clipMiddle(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  const keep = Math.max(4, Math.floor((maxLen - 1) / 2));
  return `${text.slice(0, keep)}…${text.slice(text.length - keep)}`;
}

export function computeFactComb(spec: FactCombSpec): {
  origText: string;
  formulaText: string;
  numKeep: string;
  denKeep: string;
  cancelTag: string | null;
  cancelInNum: boolean;
  cancelInDen: boolean;
  afterCancelText: string;
  steps: SimpleSpotlightStep[];
  exactDisplay: string;
} {
  const exact = spec.exactDisplay;
  if (spec.kind === "single") {
    const origText = `${spec.n}!`;
    const expanded = formatDescRange(spec.n, 0);
    return {
      origText,
      formulaText: `${spec.n}! = ${expanded}`,
      numKeep: expanded,
      denKeep: "",
      cancelTag: null,
      cancelInNum: false,
      cancelInDen: false,
      afterCancelText: `${expanded} = ${clipMiddle(exact, 22)}`,
      exactDisplay: exact,
      steps: [
        { caption: `Faktorial ${spec.n}! berarti hasil kali berurutan dari ${spec.n} turun sampai 1.` },
        { caption: `Urai perkaliannya: ${expanded}.`, pill: "urai" },
        { caption: `Kalikan semua faktornya sehingga didapat ${spec.n}! = ${exact}.` },
      ],
    };
  }

  if (spec.kind === "ratio") {
    const origText = `${spec.n}! / ${spec.k}!`;
    if (spec.n === spec.k) {
      return {
        origText,
        formulaText: `${spec.n}! / ${spec.k}!`,
        numKeep: "",
        denKeep: "",
        cancelTag: `${spec.n}!`,
        cancelInNum: true,
        cancelInDen: true,
        afterCancelText: `1 / 1 = 1`,
        exactDisplay: exact,
        steps: [
          { caption: `Pembilang dan penyebut identik: ${spec.n}! / ${spec.k}!.` },
          { caption: `Tulis faktor yang sama atas dan bawah: ${spec.n}! di pembilang dan ${spec.k}! di penyebut.` },
          { caption: `Coret ${spec.n}! di pembilang dan penyebut sekaligus.`, pill: `coret ${spec.n}!` },
          { caption: `Tersisa 1 / 1 = ${exact}.` },
        ],
      };
    }
    if (spec.n > spec.k) {
      const keep = formatDescRange(spec.n, spec.k);
      return {
        origText,
        formulaText: `${spec.n}! / ${spec.k}!`,
        numKeep: keep,
        denKeep: "",
        cancelTag: `${spec.k}!`,
        cancelInNum: true,
        cancelInDen: true,
        afterCancelText: `${keep} = ${clipMiddle(exact, 20)}`,
        exactDisplay: exact,
        steps: [
          { caption: `Bandingkan pembilang (${spec.n}!) dan penyebut (${spec.k}!): hentikan uraian di ${spec.k}!.` },
          { caption: `Urai pembilang hingga bertemu penyebut: ${spec.n}! = ${keep} × ${spec.k}!.`, pill: `berhenti di ${spec.k}!` },
          { caption: `Coret ${spec.k}! di atas dan di bawah tanpa perlu menghitung ${spec.n}! secara penuh.`, pill: `coret ${spec.k}!` },
          { caption: `Kalikan faktor yang tersisa: ${keep} = ${exact}.` },
        ],
      };
    }
    const keep = formatDescRange(spec.k, spec.n);
    return {
      origText,
      formulaText: `${spec.n}! / ${spec.k}!`,
      numKeep: "",
      denKeep: keep,
      cancelTag: `${spec.n}!`,
      cancelInNum: true,
      cancelInDen: true,
      afterCancelText: `1 / (${keep}) = ${clipMiddle(exact, 20)}`,
      exactDisplay: exact,
      steps: [
        { caption: `Penyebut (${spec.k}!) lebih besar daripada pembilang (${spec.n}!).` },
        { caption: `Urai penyebut sampai bertemu ${spec.n}!: ${spec.k}! = ${keep} × ${spec.n}!.`, pill: `berhenti di ${spec.n}!` },
        { caption: `Coret ${spec.n}! di pembilang dan penyebut.`, pill: `coret ${spec.n}!` },
        { caption: `Tersisa 1 / (${keep}) = ${exact}.` },
      ],
    };
  }

  if (spec.kind === "npr") {
    const diff = spec.n - spec.r;
    const origText = `P(${spec.n}, ${spec.r})`;
    const formulaText = `P(${spec.n}, ${spec.r}) = ${spec.n}! / ${diff}!`;
    const keep = spec.r === 0 ? "1" : formatDescRange(spec.n, diff);
    return {
      origText,
      formulaText,
      numKeep: spec.r === 0 ? "" : keep,
      denKeep: "",
      cancelTag: `${diff}!`,
      cancelInNum: true,
      cancelInDen: true,
      afterCancelText: `${keep} = ${clipMiddle(exact, 20)}`,
      exactDisplay: exact,
      steps: [
        { caption: `Rumus permutasi: P(${spec.n}, ${spec.r}) = ${spec.n}! / (${spec.n} − ${spec.r})! = ${spec.n}! / ${diff}!.` },
        {
          caption:
            spec.r === 0
              ? `Pembilang dan penyebut sama-sama ${diff}!.`
              : `Urai ${spec.n}! sampai bertemu ${diff}!: ${keep} × ${diff}!.`,
          pill: `henti di ${diff}!`,
        },
        { caption: `Coret ${diff}! di pembilang dan penyebut.`, pill: `coret ${diff}!` },
        { caption: `Hitung perkalian tersisa: ${keep} = ${exact}.` },
      ],
    };
  }

  // `ncr` or `ratio2`: n! / (a! * b!)
  const a = spec.kind === "ncr" ? spec.r : spec.a;
  const b = spec.kind === "ncr" ? spec.n - spec.r : spec.b;
  const big = Math.max(a, b);
  const small = Math.min(a, b);
  const origText = spec.kind === "ncr" ? `C(${spec.n}, ${spec.r})` : `${spec.n}! / (${a}! × ${b}!)`;
  const formulaText =
    spec.kind === "ncr"
      ? `C(${spec.n}, ${spec.r}) = ${spec.n}! / (${small}! × ${big}!)`
      : `${spec.n}! / (${small}! × ${big}!)`;

  if (spec.n >= big) {
    const keep = spec.n === big ? "" : formatDescRange(spec.n, big);
    const smallExp = small <= 1 ? "1" : formatDescRange(small, 0);
    const denKeep = small <= 1 ? "" : `${small}!`;
    const afterCancelText =
      small <= 1
        ? `${keep || "1"} = ${clipMiddle(exact, 20)}`
        : `(${keep || "1"}) / (${smallExp}) = ${clipMiddle(exact, 18)}`;
    return {
      origText,
      formulaText,
      numKeep: keep,
      denKeep,
      cancelTag: `${big}!`,
      cancelInNum: true,
      cancelInDen: true,
      afterCancelText,
      exactDisplay: exact,
      steps: [
        {
          caption:
            spec.kind === "ncr"
              ? `Rumus kombinasi: C(${spec.n}, ${spec.r}) = ${spec.n}! / (${spec.r}! × ${spec.n - spec.r}!).`
              : `Bentuk faktorial: ${origText}. Pilih faktorial terbesar di penyebut (${big}!) untuk dicoret.`,
        },
        {
          caption:
            spec.n === big
              ? `Pembilang sudah sama dengan ${big}!, langsung sejajarkan di atas ${big}!.`
              : `Urai ${spec.n}! hingga bertemu ${big}!: ${keep} × ${big}!.`,
          pill: `pilih ${big}!`,
        },
        { caption: `Coret ${big}! di pembilang dan penyebut sekaligus.`, pill: `coret ${big}!` },
        {
          caption:
            small <= 1
              ? `Penyebut tersisa ${small}! = 1, sehingga hasil akhirnya ${exact}.`
              : `Sederhanakan sisanya: (${keep || "1"}) / (${smallExp}) = ${exact}.`,
        },
      ],
    };
  }

  // Fallback when n < big in ratio2 (`5! / (3! * 7!)`): cancel n! against big!
  const denBigKeep = formatDescRange(big, spec.n);
  const denKeep = `${small}! × ${denBigKeep}`;
  return {
    origText,
    formulaText,
    numKeep: "",
    denKeep,
    cancelTag: `${spec.n}!`,
    cancelInNum: true,
    cancelInDen: true,
    afterCancelText: `1 / (${denKeep}) = ${clipMiddle(exact, 18)}`,
    exactDisplay: exact,
    steps: [
      { caption: `Penyebut memuat ${big}! yang lebih besar daripada pembilang (${spec.n}!).` },
      { caption: `Urai ${big}! menjadi ${denBigKeep} × ${spec.n}! agar cocok dengan pembilang.`, pill: `urai ${big}!` },
      { caption: `Coret ${spec.n}! di pembilang dan penyebut.`, pill: `coret ${spec.n}!` },
      { caption: `Sederhanakan sisanya menjadi ${exact}.` },
    ],
  };
}

export function renderFactCombSpotlightHtml(
  spec: FactCombSpec,
  stepIdx: number,
  showAll: boolean,
): string {
  const c = computeFactComb(spec);
  const clamped = Math.max(0, Math.min(c.steps.length - 1, stepIdx));
  const W = 420;
  let svg = "";

  if (spec.kind === "single") {
    const showExp = showAll || clamped >= 1;
    const showRes = showAll || clamped >= 2;
    const H = showRes ? 170 : showExp ? 118 : 66;
    svg += `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" class="math-svg frac-spotlight-svg">`;
    svg += `<rect x="20" y="12" width="${W - 40}" height="38" rx="10" fill="var(--surface)" stroke="var(--vector-cyan)" stroke-width="1.5"/>`;
    svg += `<text x="${W / 2}" y="36" text-anchor="middle" font-size="15" font-weight="700" font-family="var(--font-mono)" fill="var(--ink-text)">${escHtml(c.origText)}</text>`;
    if (showExp) {
      svg += `<rect x="20" y="64" width="${W - 40}" height="38" rx="10" fill="rgba(245,158,11,0.12)" stroke="#f59e0b" stroke-width="1.5"/>`;
      svg += `<text x="${W / 2}" y="88" text-anchor="middle" font-size="13" font-weight="700" font-family="var(--font-mono)" fill="#f59e0b">${escHtml(c.numKeep)}</text>`;
    }
    if (showRes) {
      svg += `<rect x="20" y="116" width="${W - 40}" height="40" rx="10" fill="rgba(16,185,129,0.16)" stroke="#10b981" stroke-width="1.8"/>`;
      svg += `<text x="${W / 2}" y="141" text-anchor="middle" font-size="15" font-weight="700" font-family="var(--font-mono)" fill="#10b981">= ${escHtml(clipMiddle(c.exactDisplay, 28))}</text>`;
    }
    svg += `</svg>`;
  } else {
    const showExpand = showAll || clamped >= 1;
    const showCancel = showAll || clamped >= 2;
    const showRes = showAll || clamped >= 3;
    const H = showRes ? 236 : showExpand ? 176 : 68;
    const tagText = c.cancelTag ?? "";
    const pillW = Math.max(44, Math.min(84, tagText.length * 10 + 18));
    const pillX = showCancel ? 274 : 284;
    const keepRightX = pillX - 18;
    const barLeft = 24;
    const barRight = showCancel ? 344 : 396;
    const fracMidY = 114;

    svg += `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" class="math-svg frac-spotlight-svg">`;

    // Top formula pill
    const fDim = !showAll && clamped >= 1;
    svg += `<g class="${fDim ? "svg-dimmed" : ""}">`;
    svg += `<rect x="18" y="12" width="${W - 36}" height="38" rx="10" fill="var(--surface)" stroke="var(--vector-cyan)" stroke-width="1.5"/>`;
    svg += `<text x="${W / 2}" y="36" text-anchor="middle" font-size="13.5" font-weight="700" font-family="var(--font-mono)" fill="var(--ink-text)">${escHtml(c.formulaText)}</text>`;
    svg += `</g>`;

    if (showExpand) {
      const mDim = !showAll && clamped >= 3;
      svg += `<g class="${mDim ? "svg-dimmed" : ""}">`;
      // Fraction container
      svg += `<rect x="18" y="64" width="${W - 36}" height="100" rx="11" fill="var(--surface)" stroke="${showCancel ? "#ef4444" : "#f59e0b"}" stroke-width="1.4"/>`;
      // Fraction rule
      svg += `<line x1="${barLeft + 10}" y1="${fracMidY}" x2="${barRight - 8}" y2="${fracMidY}" stroke="var(--ink-text)" stroke-width="1.8" stroke-linecap="round"/>`;

      // Numerator
      if (c.numKeep) {
        const fs = c.numKeep.length > 22 ? 11.5 : 13;
        svg += `<text x="${keepRightX}" y="97" text-anchor="end" font-size="${fs}" font-weight="700" font-family="var(--font-mono)" fill="var(--vector-cyan)">${escHtml(c.numKeep)} ×</text>`;
      }
      if (c.cancelInNum && tagText) {
        svg += `<rect x="${pillX}" y="76" width="${pillW}" height="28" rx="8" fill="${showCancel ? "rgba(239,68,68,0.14)" : "rgba(245,158,11,0.16)"}" stroke="${showCancel ? "#ef4444" : "#f59e0b"}" stroke-width="1.5"/>`;
        svg += `<text x="${pillX + pillW / 2}" y="95" text-anchor="middle" font-size="13.5" font-weight="700" font-family="var(--font-mono)" fill="${showCancel ? "#f87171" : "#f59e0b"}">${escHtml(tagText)}</text>`;
      }

      // Denominator
      if (c.denKeep) {
        const fs = c.denKeep.length > 22 ? 11.5 : 13;
        svg += `<text x="${keepRightX}" y="144" text-anchor="end" font-size="${fs}" font-weight="700" font-family="var(--font-mono)" fill="var(--ink-text)">${escHtml(c.denKeep)} ×</text>`;
      }
      if (c.cancelInDen && tagText) {
        svg += `<rect x="${pillX}" y="124" width="${pillW}" height="28" rx="8" fill="${showCancel ? "rgba(239,68,68,0.14)" : "rgba(245,158,11,0.16)"}" stroke="${showCancel ? "#ef4444" : "#f59e0b"}" stroke-width="1.5"/>`;
        svg += `<text x="${pillX + pillW / 2}" y="143" text-anchor="middle" font-size="13.5" font-weight="700" font-family="var(--font-mono)" fill="${showCancel ? "#f87171" : "#f59e0b"}">${escHtml(tagText)}</text>`;
      }

      // Red diagonal cancellation slashes
      if (showCancel && tagText) {
        svg += `<line x1="${pillX + 4}" y1="101" x2="${pillX + pillW - 4}" y2="79" stroke="#ef4444" stroke-width="2.6" stroke-linecap="round"/>`;
        svg += `<line x1="${pillX + 4}" y1="149" x2="${pillX + pillW - 4}" y2="127" stroke="#ef4444" stroke-width="2.6" stroke-linecap="round"/>`;
        // Compact right-side badge
        const bx = pillX + pillW + 8;
        const bw = Math.max(44, W - 26 - bx);
        svg += `<rect x="${bx}" y="102" width="${bw}" height="24" rx="12" fill="rgba(239,68,68,0.16)" stroke="#ef4444" stroke-width="1.2"/>`;
        svg += `<text x="${bx + bw / 2}" y="118" text-anchor="middle" font-size="10.5" font-weight="700" fill="#f87171">coret!</text>`;
      }
      svg += `</g>`;
    }

    if (showRes) {
      const resFs = c.afterCancelText.length > 34 ? 11.5 : 13.5;
      svg += `<rect x="18" y="180" width="${W - 36}" height="42" rx="10" fill="rgba(16,185,129,0.16)" stroke="#10b981" stroke-width="1.8"/>`;
      svg += `<text x="${W / 2}" y="206" text-anchor="middle" font-size="${resFs}" font-weight="700" font-family="var(--font-mono)" fill="#10b981">${escHtml(c.afterCancelText)}</text>`;
    }

    svg += `</svg>`;
  }

  const isFinished = showAll || clamped === c.steps.length - 1;
  const resultPill = isFinished
    ? `<div class="prime-tree-result">${escHtml(c.origText)} = <strong>${escHtml(c.exactDisplay)}</strong></div>`
    : "";
  const detailList = showAll
    ? `<div class="carry-micro-list">${c.steps
        .map(
          (st, i) => `
          <div class="carry-micro-step">
            <span class="carry-step-num">${i + 1}</span>
            <span class="carry-step-txt">${escHtml(st.caption)}</span>
            ${st.pill ? `<span class="carry-pill">${escHtml(st.pill)}</span>` : ""}
          </div>`,
        )
        .join("")}</div>`
    : "";

  return `
    <div class="carry-breakdown-box">
      <div class="carry-svg-wrap">${svg}</div>
      ${resultPill}
      ${detailList}
    </div>
  `;
}


// ============================================================================
// 6. Indonesian Sengkedan Table Spotlight (`nt_sengkedan`)
//    `gcd(24, 36)`, `lcm(12, 18)`, `FPB(24, 36)`, `KPK(12, 18)`
// ============================================================================

export interface SengkedanRow {
  divLabel: string;
  divPretty: string;
  curA: string;
  curB: string;
  shared: boolean;
}

export interface SengkedanSpec {
  mode: "fpb" | "kpk";
  a0: string;
  b0: string;
  fpb: string;
  kpk: string;
  rows: SengkedanRow[];
}

function formatDivLabelPretty(lbl: string): string {
  const m = lbl.match(/^(\d+)\^(\d+)$/);
  if (!m) return lbl;
  const supMap: Record<string, string> = {
    "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴",
    "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹",
  };
  const sup = m[2].replace(/\d/g, (d) => supMap[d] ?? d);
  return `${m[1]}${sup}`;
}

export function parseSengkedanPayload(payload: string): SengkedanSpec | null {
  const p = payload.trim().split("|");
  if (p[0] !== "sengkedan" || p.length < 7) return null;
  const mode = p[1] === "kpk" ? "kpk" : "fpb";
  const a0 = p[2];
  const b0 = p[3];
  const fpb = p[4];
  const kpk = p[5];
  const rawRows = p[6].trim();
  const rows: SengkedanRow[] = rawRows
    ? rawRows
        .split(";")
        .map((chunk) => {
          const cols = chunk.split(",");
          if (cols.length < 4) return null;
          return {
            divLabel: cols[0],
            divPretty: formatDivLabelPretty(cols[0]),
            curA: cols[1],
            curB: cols[2],
            shared: cols[3] === "1",
          };
        })
        .filter((x): x is SengkedanRow => x !== null)
    : [];
  return { mode, a0, b0, fpb, kpk, rows };
}

export function computeSengkedan(spec: SengkedanSpec): {
  origText: string;
  targetDisplay: string;
  steps: SimpleSpotlightStep[];
} {
  const origText = spec.mode === "kpk" ? `KPK(${spec.a0}, ${spec.b0})` : `FPB(${spec.a0}, ${spec.b0})`;
  const targetDisplay = spec.mode === "kpk" ? spec.kpk : spec.fpb;
  const steps: SimpleSpotlightStep[] = [
    { caption: `Susun tabel sengkedan untuk ${spec.a0} dan ${spec.b0}.` },
  ];

  for (let i = 0; i < spec.rows.length; i++) {
    const r = spec.rows[i];
    const nextA = i + 1 < spec.rows.length ? spec.rows[i + 1].curA : "1";
    const nextB = i + 1 < spec.rows.length ? spec.rows[i + 1].curB : "1";
    const tag = r.shared ? `bagi keduanya (${r.divPretty})` : `bagi salah satu`;
    const detail = r.shared
      ? `Bagi keduanya dengan ${r.divPretty}: (${r.curA}, ${r.curB}) → (${nextA}, ${nextB}). Tandai hijau untuk FPB.`
      : `Bagi dengan ${r.divPretty}: (${r.curA}, ${r.curB}) → (${nextA}, ${nextB}). Angka yang tidak habis tetap turun.`;
    steps.push({ caption: detail, pill: tag });
  }

  const sharedFactors = spec.rows.filter((r) => r.shared).map((r) => r.divPretty);
  const allFactors = spec.rows.map((r) => r.divPretty);
  const fpbChain = sharedFactors.length > 0 ? sharedFactors.join(" × ") : "1";
  const kpkChain = allFactors.length > 0 ? allFactors.join(" × ") : "1";
  steps.push({
    caption:
      sharedFactors.length > 0
        ? `FPB = hasil kali pembagi hijau (${fpbChain} = ${spec.fpb}); KPK = semua pembagi (${kpkChain} = ${spec.kpk}).`
        : `Tidak ada pembagi bersama → FPB = 1; KPK = semua pembagi (${kpkChain} = ${spec.kpk}).`,
  });

  return { origText, targetDisplay, steps };
}

export function renderSengkedanSpotlightHtml(
  spec: SengkedanSpec,
  stepIdx: number,
  showAll: boolean,
): string {
  const c = computeSengkedan(spec);
  const clamped = Math.max(0, Math.min(c.steps.length - 1, stepIdx));
  const revealedDivs = showAll ? spec.rows.length : Math.min(spec.rows.length, clamped);
  const showSummary = showAll || clamped >= c.steps.length - 1;

  const W = 420;
  const headerY = 30;
  const rowH = 34;
  const firstRowY = 62;
  const totalNumberRows = revealedDivs + 1;
  const tableBottomY = firstRowY + (totalNumberRows - 1) * rowH + 14;
  const H = showSummary ? tableBottomY + 66 : tableBottomY + 14;

  const divCx = 56;
  const spineX = 104;
  const midX = 256;
  const colACx = 180;
  const colBCx = 332;

  const maxDigits = Math.max(spec.a0.length, spec.b0.length);
  const numFs = maxDigits > 10 ? 11 : maxDigits > 7 ? 12.5 : 14.5;

  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" class="math-svg frac-spotlight-svg">`;

  // Column headers
  svg += `<text x="${divCx}" y="${headerY}" text-anchor="middle" font-size="10" font-weight="700" fill="var(--ink-muted)">PEMBAGI</text>`;
  svg += `<text x="${colACx}" y="${headerY}" text-anchor="middle" font-size="10" font-weight="700" fill="var(--ink-muted)">BIL. A</text>`;
  svg += `<text x="${colBCx}" y="${headerY}" text-anchor="middle" font-size="10" font-weight="700" fill="var(--ink-muted)">BIL. B</text>`;
  svg += `<line x1="18" y1="${headerY + 8}" x2="${W - 18}" y2="${headerY + 8}" stroke="var(--line, rgba(148,163,184,0.35))" stroke-width="1.5"/>`;

  // Vertical spine & subtle middle guide
  svg += `<line x1="${spineX}" y1="${headerY - 12}" x2="${spineX}" y2="${tableBottomY}" stroke="var(--ink-text)" stroke-width="1.8"/>`;
  svg += `<line x1="${midX}" y1="${headerY + 8}" x2="${midX}" y2="${tableBottomY}" stroke="var(--line, rgba(148,163,184,0.28))" stroke-width="1" stroke-dasharray="3 3"/>`;

  // Draw each number row + active divisor badge
  for (let i = 0; i < totalNumberRows; i++) {
    const y = firstRowY + i * rowH;
    const isFinalOnes = i === spec.rows.length;
    const valA = isFinalOnes ? "1" : spec.rows[i].curA;
    const valB = isFinalOnes ? "1" : spec.rows[i].curB;
    const prevA = i > 0 ? spec.rows[i - 1].curA : null;
    const prevB = i > 0 ? spec.rows[i - 1].curB : null;
    const aUnchanged = prevA !== null && prevA === valA;
    const bUnchanged = prevB !== null && prevB === valB;

    const isActiveRow = !showAll && i === revealedDivs && !showSummary;
    if (i < revealedDivs) {
      const r = spec.rows[i];
      const pillW = Math.max(30, r.divPretty.length * 10 + 14);
      const isLatestDiv = !showAll && i === revealedDivs - 1 && !showSummary;
      if (r.shared) {
        svg += `<rect x="${spineX + 2}" y="${y - 17}" width="${W - spineX - 20}" height="24" rx="6" fill="rgba(16,185,129,${isLatestDiv ? "0.14" : "0.07"})"/>`;
        svg += `<rect x="${divCx - pillW / 2}" y="${y - 16}" width="${pillW}" height="22" rx="11" fill="rgba(16,185,129,0.22)" stroke="#10b981" stroke-width="${isLatestDiv ? "2" : "1.5"}"/>`;
        svg += `<text x="${divCx}" y="${y - 1}" text-anchor="middle" font-size="12.5" font-weight="800" font-family="var(--font-mono)" fill="#10b981">${escHtml(r.divPretty)}</text>`;
      } else {
        svg += `<rect x="${divCx - pillW / 2}" y="${y - 16}" width="${pillW}" height="22" rx="8" fill="rgba(29,168,235,0.12)" stroke="rgba(29,168,235,0.55)" stroke-width="1.3"/>`;
        svg += `<text x="${divCx}" y="${y - 1}" text-anchor="middle" font-size="12.5" font-weight="700" font-family="var(--font-mono)" fill="var(--vector-cyan)">${escHtml(r.divPretty)}</text>`;
      }
      // Horizontal step line under row i
      svg += `<line x1="18" y1="${y + 11}" x2="${W - 18}" y2="${y + 11}" stroke="var(--line, rgba(148,163,184,0.28))" stroke-width="1"/>`;
    }

    const fillA = isFinalOnes
      ? "#10b981"
      : isActiveRow
        ? "var(--vector-cyan)"
        : "var(--ink-text)";
    const fillB = isFinalOnes
      ? "#10b981"
      : isActiveRow
        ? "var(--vector-cyan)"
        : "var(--ink-text)";
    svg += `<text x="${colACx}" y="${y}" text-anchor="middle" font-size="${numFs}" font-weight="700" font-family="var(--font-mono)" fill="${fillA}" opacity="${aUnchanged ? "0.58" : "1"}">${escHtml(valA)}</text>`;
    svg += `<text x="${colBCx}" y="${y}" text-anchor="middle" font-size="${numFs}" font-weight="700" font-family="var(--font-mono)" fill="${fillB}" opacity="${bUnchanged ? "0.58" : "1"}">${escHtml(valB)}</text>`;
  }

  // Bottom FPB & KPK summary pills
  if (showSummary) {
    const sy = tableBottomY + 12;
    const fpbActive = spec.mode === "fpb";
    const kpkActive = spec.mode === "kpk";
    svg += `<rect x="18" y="${sy}" width="184" height="42" rx="10" fill="${fpbActive ? "rgba(16,185,129,0.2)" : "rgba(16,185,129,0.09)"}" stroke="#10b981" stroke-width="${fpbActive ? "2" : "1.2"}"/>`;
    svg += `<text x="110" y="${sy + 15}" text-anchor="middle" font-size="10" font-weight="700" fill="#10b981">FPB (lingkaran hijau)</text>`;
    svg += `<text x="110" y="${sy + 33}" text-anchor="middle" font-size="13.5" font-weight="800" font-family="var(--font-mono)" fill="#10b981">${escHtml(clipMiddle(spec.fpb, 16))}</text>`;

    svg += `<rect x="218" y="${sy}" width="184" height="42" rx="10" fill="${kpkActive ? "rgba(29,168,235,0.2)" : "rgba(29,168,235,0.09)"}" stroke="#0284c7" stroke-width="${kpkActive ? "2" : "1.2"}"/>`;
    svg += `<text x="310" y="${sy + 15}" text-anchor="middle" font-size="10" font-weight="700" fill="#38bdf8">KPK (semua pembagi)</text>`;
    svg += `<text x="310" y="${sy + 33}" text-anchor="middle" font-size="13.5" font-weight="800" font-family="var(--font-mono)" fill="#38bdf8">${escHtml(clipMiddle(spec.kpk, 16))}</text>`;
  }

  svg += `</svg>`;

  const isFinished = showAll || clamped === c.steps.length - 1;
  const resultPill = isFinished
    ? `<div class="prime-tree-result">${escHtml(c.origText)} = <strong>${escHtml(c.targetDisplay)}</strong></div>`
    : "";
  const detailList = showAll
    ? `<div class="carry-micro-list">${c.steps
        .map(
          (st, i) => `
          <div class="carry-micro-step">
            <span class="carry-step-num">${i + 1}</span>
            <span class="carry-step-txt">${escHtml(st.caption)}</span>
            ${st.pill ? `<span class="carry-pill">${escHtml(st.pill)}</span>` : ""}
          </div>`,
        )
        .join("")}</div>`
    : "";

  return `
    <div class="carry-breakdown-box">
      <div class="carry-svg-wrap">${svg}</div>
      ${resultPill}
      ${detailList}
    </div>
  `;
}


// ============================================================================
// 7. Visual Percentage & Discount/Tax Proportion Bar (`pct_visual`)
//    `25% * 800`, `200 * (1 - 15%)`, `150 * (1 + 10%)`
// ============================================================================

export interface PercentOpSpec {
  mode: "of" | "discount" | "markup";
  pctStr: string;
  baseStr: string;
  deltaStr: string;
  finalStr: string;
}

export function parsePercentPayload(payload: string): PercentOpSpec | null {
  const p = payload.trim().split("|");
  if (p[0] !== "pct" || p.length < 6) return null;
  const mode = p[1] === "discount" ? "discount" : p[1] === "markup" ? "markup" : "of";
  return {
    mode,
    pctStr: p[2],
    baseStr: p[3],
    deltaStr: p[4],
    finalStr: p[5],
  };
}

export function computePercentOp(spec: PercentOpSpec): {
  origText: string;
  pctNum: number;
  steps: SimpleSpotlightStep[];
  exactDisplay: string;
} {
  const pctNum = Number(spec.pctStr);
  const origText =
    spec.mode === "discount"
      ? `${spec.baseStr} × (1 − ${spec.pctStr}%)`
      : spec.mode === "markup"
        ? `${spec.baseStr} × (1 + ${spec.pctStr}%)`
        : `${spec.pctStr}% × ${spec.baseStr}`;

  const steps: SimpleSpotlightStep[] = [];
  if (spec.mode === "of") {
    steps.push({ caption: `Nilai penuh 100% adalah ${spec.baseStr}. Kita akan mengambil porsi sebesar ${spec.pctStr}%.` });
    steps.push({
      caption: `Ubah persen ke pecahan per seratus: ${spec.pctStr}% = ${spec.pctStr}/100, lalu kalikan dengan ${spec.baseStr}.`,
      pill: `${spec.pctStr}/100`,
    });
    steps.push({ caption: `Bagian ${spec.pctStr}% dari ${spec.baseStr} bernilai ${spec.deltaStr}.` });
  } else if (spec.mode === "discount") {
    const remPct = Math.round((100 - pctNum) * 10000) / 10000;
    steps.push({ caption: `Harga/nilai awal 100% adalah ${spec.baseStr}, mendapat potongan diskon ${spec.pctStr}%.` });
    steps.push({
      caption: `Hitung besar potongan: (${spec.pctStr}/100) × ${spec.baseStr} = ${spec.deltaStr}.`,
      pill: `−${spec.deltaStr}`,
    });
    steps.push({
      caption: `Kurangi nilai awal dengan potongan (tersisa ${remPct}%): ${spec.baseStr} − ${spec.deltaStr} = ${spec.finalStr}.`,
      pill: `${remPct}%`,
    });
  } else {
    const totPct = Math.round((100 + pctNum) * 10000) / 10000;
    steps.push({ caption: `Nilai awal 100% adalah ${spec.baseStr}, ditambah kenaikan/pajak sebesar ${spec.pctStr}%.` });
    steps.push({
      caption: `Hitung besar tambahan: (${spec.pctStr}/100) × ${spec.baseStr} = ${spec.deltaStr}.`,
      pill: `+${spec.deltaStr}`,
    });
    steps.push({
      caption: `Jumlahkan nilai awal dengan tambahan (total ${totPct}%): ${spec.baseStr} + ${spec.deltaStr} = ${spec.finalStr}.`,
      pill: `${totPct}%`,
    });
  }

  return { origText, pctNum, steps, exactDisplay: spec.finalStr };
}

export function renderPercentSpotlightHtml(
  spec: PercentOpSpec,
  stepIdx: number,
  showAll: boolean,
): string {
  const c = computePercentOp(spec);
  const clamped = Math.max(0, Math.min(c.steps.length - 1, stepIdx));
  const showDelta = showAll || clamped >= 1;
  const showFinal = showAll || clamped >= 2;

  const W = 440;
  const H = showFinal ? 216 : showDelta ? 168 : 132;
  const barX = 28;
  const barY = 76;
  const barW = 384;
  const barH = 42;

  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" class="math-svg frac-spotlight-svg">`;

  // Header expression pill
  svg += `<rect x="20" y="10" width="${W - 40}" height="34" rx="9" fill="var(--surface)" stroke="var(--vector-cyan)" stroke-width="1.4"/>`;
  svg += `<text x="${W / 2}" y="32" text-anchor="middle" font-size="13.5" font-weight="700" font-family="var(--font-mono)" fill="var(--ink-text)">${escHtml(c.origText)}</text>`;

  // Bar background
  svg += `<rect x="${barX}" y="${barY}" width="${barW}" height="${barH}" rx="9" fill="rgba(148,163,184,0.12)" stroke="var(--line, rgba(148,163,184,0.4))" stroke-width="1.4"/>`;

  const p = Number.isFinite(c.pctNum) ? c.pctNum : 0;

  if (spec.mode === "of") {
    const scaleMax = p > 100 ? p : 100;
    const baseW = Math.round((100 / scaleMax) * barW);
    const partW = Math.max(18, Math.min(barW, Math.round((p / scaleMax) * barW)));
    // Ticks
    svg += `<text x="${barX}" y="${barY - 8}" text-anchor="start" font-size="10" font-weight="700" fill="var(--ink-muted)">0%</text>`;
    svg += `<text x="${barX + baseW}" y="${barY - 8}" text-anchor="end" font-size="10" font-weight="700" fill="var(--ink-muted)">100% (${escHtml(spec.baseStr)})</text>`;
    if (p > 100) {
      svg += `<line x1="${barX + baseW}" y1="${barY}" x2="${barX + baseW}" y2="${barY + barH}" stroke="var(--ink-text)" stroke-width="1.5" stroke-dasharray="3 2"/>`;
    }
    // Highlighted portion
    svg += `<rect x="${barX}" y="${barY}" width="${partW}" height="${barH}" rx="9" fill="rgba(29,168,235,0.28)" stroke="#0284c7" stroke-width="1.8"/>`;
    if (partW >= 54) {
      svg += `<text x="${barX + partW / 2}" y="${barY + 25}" text-anchor="middle" font-size="12.5" font-weight="800" font-family="var(--font-mono)" fill="#38bdf8">${escHtml(spec.pctStr)}%</text>`;
    } else {
      svg += `<text x="${barX + partW + 8}" y="${barY + 25}" text-anchor="start" font-size="12" font-weight="800" font-family="var(--font-mono)" fill="#38bdf8">${escHtml(spec.pctStr)}%</text>`;
    }
  } else if (spec.mode === "discount") {
    const remPct = Math.max(0, Math.round((100 - p) * 10000) / 10000);
    const cutW = Math.max(22, Math.min(barW - 22, Math.round((p / 100) * barW)));
    const keepW = barW - cutW;
    svg += `<text x="${barX}" y="${barY - 8}" text-anchor="start" font-size="10" font-weight="700" fill="#10b981">bayar ${remPct}%</text>`;
    svg += `<text x="${barX + barW}" y="${barY - 8}" text-anchor="end" font-size="10" font-weight="700" fill="#f59e0b">diskon −${escHtml(spec.pctStr)}% (dari ${escHtml(spec.baseStr)})</text>`;
    // Keep portion (emerald)
    svg += `<rect x="${barX}" y="${barY}" width="${keepW}" height="${barH}" rx="8" fill="rgba(16,185,129,0.22)" stroke="#10b981" stroke-width="1.8"/>`;
    if (keepW >= 62) {
      svg += `<text x="${barX + keepW / 2}" y="${barY + 25}" text-anchor="middle" font-size="12.5" font-weight="800" font-family="var(--font-mono)" fill="#10b981">${showFinal ? escHtml(spec.finalStr) : `${remPct}%`}</text>`;
    }
    // Cut portion (amber/rose)
    svg += `<rect x="${barX + keepW}" y="${barY}" width="${cutW}" height="${barH}" rx="8" fill="rgba(245,158,11,0.22)" stroke="#f59e0b" stroke-width="1.6" stroke-dasharray="4 2"/>`;
    if (cutW >= 54) {
      svg += `<text x="${barX + keepW + cutW / 2}" y="${barY + 25}" text-anchor="middle" font-size="11.5" font-weight="800" font-family="var(--font-mono)" fill="#fbbf24">${showDelta ? `−${escHtml(spec.deltaStr)}` : `−${escHtml(spec.pctStr)}%`}</text>`;
    }
  } else {
    // Markup: base 100% + extension +p%
    const totPct = Math.round((100 + p) * 10000) / 10000;
    const baseW = Math.max(80, Math.min(barW - 44, Math.round((100 / totPct) * barW)));
    const extW = barW - baseW;
    svg += `<text x="${barX}" y="${barY - 8}" text-anchor="start" font-size="10" font-weight="700" fill="#38bdf8">awal 100% (${escHtml(spec.baseStr)})</text>`;
    svg += `<text x="${barX + barW}" y="${barY - 8}" text-anchor="end" font-size="10" font-weight="700" fill="#fbbf24">+${escHtml(spec.pctStr)}% (total ${totPct}%)</text>`;
    svg += `<rect x="${barX}" y="${barY}" width="${baseW}" height="${barH}" rx="8" fill="rgba(29,168,235,0.22)" stroke="#0284c7" stroke-width="1.8"/>`;
    svg += `<text x="${barX + baseW / 2}" y="${barY + 25}" text-anchor="middle" font-size="12.5" font-weight="800" font-family="var(--font-mono)" fill="#38bdf8">${escHtml(spec.baseStr)}</text>`;
    svg += `<rect x="${barX + baseW}" y="${barY}" width="${extW}" height="${barH}" rx="8" fill="rgba(245,158,11,0.24)" stroke="#f59e0b" stroke-width="1.6"/>`;
    if (extW >= 46) {
      svg += `<text x="${barX + baseW + extW / 2}" y="${barY + 25}" text-anchor="middle" font-size="11.5" font-weight="800" font-family="var(--font-mono)" fill="#fbbf24">${showDelta ? `+${escHtml(spec.deltaStr)}` : `+${escHtml(spec.pctStr)}%`}</text>`;
    }
  }

  // Calculation breakdown rows
  if (showDelta) {
    svg += `<text x="${W / 2}" y="146" text-anchor="middle" font-size="12.5" font-weight="700" font-family="var(--font-mono)" fill="#f59e0b">(${escHtml(spec.pctStr)} / 100) × ${escHtml(spec.baseStr)} = ${escHtml(spec.deltaStr)}</text>`;
  }
  if (showFinal) {
    const finalExpr =
      spec.mode === "discount"
        ? `${spec.baseStr} − ${spec.deltaStr} = ${spec.finalStr}`
        : spec.mode === "markup"
          ? `${spec.baseStr} + ${spec.deltaStr} = ${spec.finalStr}`
          : `= ${spec.finalStr}`;
    svg += `<rect x="36" y="164" width="${W - 72}" height="38" rx="10" fill="rgba(16,185,129,0.16)" stroke="#10b981" stroke-width="1.8"/>`;
    svg += `<text x="${W / 2}" y="188" text-anchor="middle" font-size="14" font-weight="800" font-family="var(--font-mono)" fill="#10b981">${escHtml(finalExpr)}</text>`;
  }

  svg += `</svg>`;

  const isFinished = showAll || clamped === c.steps.length - 1;
  const resultPill = isFinished
    ? `<div class="prime-tree-result">${escHtml(c.origText)} = <strong>${escHtml(spec.finalStr)}</strong></div>`
    : "";
  const detailList = showAll
    ? `<div class="carry-micro-list">${c.steps
        .map(
          (st, i) => `
          <div class="carry-micro-step">
            <span class="carry-step-num">${i + 1}</span>
            <span class="carry-step-txt">${escHtml(st.caption)}</span>
            ${st.pill ? `<span class="carry-pill">${escHtml(st.pill)}</span>` : ""}
          </div>`,
        )
        .join("")}</div>`
    : "";

  return `
    <div class="carry-breakdown-box">
      <div class="carry-svg-wrap">${svg}</div>
      ${resultPill}
      ${detailList}
    </div>
  `;
}

// ============================================================================
// 8. Finite Sigma & Product Series Expansion Spotlight (`series_expand`)
//    `\sum_{i=1}^{5} i^2`, `\prod_{k=1}^{5} k`, `\sum_{i=1}^{100} i`
// ============================================================================

export interface SeriesExpandTerm {
  isEllipsis: boolean;
  index: number;
  valueStr: string;
  runningStr: string;
}

export interface SeriesExpandSpec {
  kind: "sum" | "prod";
  variable: string;
  start: number;
  end: number;
  count: number;
  bodyPlain: string;
  totalPlain: string;
  terms: SeriesExpandTerm[];
}

export function parseSeriesPayload(payload: string): SeriesExpandSpec | null {
  const p = payload.trim().split("|");
  if (p[0] !== "series" || p.length < 9) return null;
  const kind = p[1] === "prod" ? "prod" : "sum";
  const variable = p[2] || "i";
  const start = Number(p[3]);
  const end = Number(p[4]);
  const count = Number(p[5]);
  if (![start, end, count].every(Number.isInteger) || count < 1) return null;
  const bodyPlain = p[6];
  const totalPlain = p[7];
  const rawTerms = p.slice(8).join("|").trim();
  const terms: SeriesExpandTerm[] = rawTerms
    ? rawTerms
        .split(";")
        .map((chunk): SeriesExpandTerm | null => {
          if (chunk === "...") {
            return { isEllipsis: true, index: 0, valueStr: "…", runningStr: "…" };
          }
          const cols = chunk.split(",");
          if (cols.length < 3) return null;
          const idx = Number(cols[0]);
          if (!Number.isInteger(idx)) return null;
          return { isEllipsis: false, index: idx, valueStr: cols[1], runningStr: cols[2] };
        })
        .filter((x): x is SeriesExpandTerm => x !== null)
    : [];
  if (terms.length === 0) return null;
  return { kind, variable, start, end, count, bodyPlain, totalPlain, terms };
}

export function computeSeriesExpand(spec: SeriesExpandSpec): {
  origText: string;
  opSym: string;
  steps: SimpleSpotlightStep[];
  exactDisplay: string;
} {
  const sym = spec.kind === "prod" ? "Π" : "Σ";
  const opSym = spec.kind === "prod" ? "×" : "+";
  const origText = `${sym}(${spec.variable}=${spec.start}..${spec.end}) ${spec.bodyPlain}`;

  const steps: SimpleSpotlightStep[] = [
    {
      caption: `Notasi ${spec.kind === "prod" ? "produk (Π)" : "sigma (Σ)"} menjalankan ${spec.variable} dari ${spec.start} sampai ${spec.end} (${spec.count} suku).`,
      pill: `${spec.count} suku`,
    },
  ];

  const concreteTerms = spec.terms.filter((t) => !t.isEllipsis);
  const preview = spec.terms
    .map((t) => (t.isEllipsis ? "…" : t.valueStr))
    .join(` ${opSym} `);
  steps.push({
    caption: `Substitusikan tiap indeks ke ${spec.bodyPlain}: ${preview}.`,
    pill: "substitusi",
  });

  const runningChain = spec.terms
    .map((t) => (t.isEllipsis ? "…" : t.runningStr))
    .join(" → ");
  steps.push({
    caption:
      spec.kind === "prod"
        ? `Kalikan bertahap dari kiri ke kanan (hasil kali berjalan): ${runningChain}.`
        : `Jumlahkan bertahap dari kiri ke kanan (total berjalan): ${runningChain}.`,
    pill: spec.kind === "prod" ? "kalikan" : "jumlahkan",
  });

  const lastRunning = concreteTerms[concreteTerms.length - 1]?.runningStr ?? spec.totalPlain;
  steps.push({
    caption: `Nilai eksak ${origText} = ${spec.totalPlain}${lastRunning !== spec.totalPlain ? "" : ""}.`,
  });

  return { origText, opSym, steps, exactDisplay: spec.totalPlain };
}

export function renderSeriesSpotlightHtml(
  spec: SeriesExpandSpec,
  stepIdx: number,
  showAll: boolean,
): string {
  const c = computeSeriesExpand(spec);
  const clamped = Math.max(0, Math.min(c.steps.length - 1, stepIdx));
  const showTerms = showAll || clamped >= 1;
  const showAccum = showAll || clamped >= 2;
  const showFinal = showAll || clamped >= 3;

  const W = 440;
  // Split term capsules into rows of up to 4 items so mobile width stays crisp <= 440px.
  const maxPerRow = 4;
  const termRows: SeriesExpandTerm[][] = [];
  for (let i = 0; i < spec.terms.length; i += maxPerRow) {
    termRows.push(spec.terms.slice(i, i + maxPerRow));
  }
  const termBlockH = showTerms ? termRows.length * 54 + 6 : 0;
  const accumY = 58 + termBlockH + 8;
  const finalY = accumY + (showAccum ? 52 : 0);
  const H = (showFinal ? finalY + 52 : showAccum ? accumY + 48 : showTerms ? 58 + termBlockH + 8 : 58);

  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" class="math-svg frac-spotlight-svg">`;

  // Header expression pill
  svg += `<rect x="18" y="10" width="${W - 36}" height="36" rx="10" fill="var(--surface)" stroke="var(--vector-cyan)" stroke-width="1.5"/>`;
  const hdrFs = c.origText.length > 34 ? 11.5 : 13.5;
  svg += `<text x="${W / 2}" y="33" text-anchor="middle" font-size="${hdrFs}" font-weight="700" font-family="var(--font-mono)" fill="var(--ink-text)">${escHtml(c.origText)}</text>`;

  // Term capsules grid
  if (showTerms) {
    const dimTerms = !showAll && clamped >= 3;
    svg += `<g class="${dimTerms ? "svg-dimmed" : ""}">`;
    let globalIdx = 0;
    for (let r = 0; r < termRows.length; r++) {
      const row = termRows[r];
      const y = 58 + r * 54;
      const boxW = Math.min(84, Math.floor((W - 36 - (row.length - 1) * 18) / row.length));
      const rowTotalW = row.length * boxW + (row.length - 1) * 18;
      const startX = Math.round((W - rowTotalW) / 2);

      for (let j = 0; j < row.length; j++) {
        const t = row[j];
        const x = startX + j * (boxW + 18);
        if (t.isEllipsis) {
          svg += `<rect x="${x}" y="${y + 6}" width="${boxW}" height="34" rx="8" fill="rgba(148,163,184,0.12)" stroke="var(--line, rgba(148,163,184,0.35))" stroke-width="1.2" stroke-dasharray="3 2"/>`;
          svg += `<text x="${x + boxW / 2}" y="${y + 28}" text-anchor="middle" font-size="14" font-weight="700" fill="var(--ink-muted)">…</text>`;
        } else {
          const valDisp = clipMiddle(t.valueStr, 9);
          const vFs = valDisp.length > 6 ? 11.5 : 13.5;
          svg += `<rect x="${x}" y="${y}" width="${boxW}" height="44" rx="9" fill="rgba(29,168,235,0.12)" stroke="#0284c7" stroke-width="1.4"/>`;
          svg += `<text x="${x + boxW / 2}" y="${y + 15}" text-anchor="middle" font-size="9.5" font-weight="700" fill="#38bdf8">${escHtml(spec.variable)}=${t.index}</text>`;
          svg += `<text x="${x + boxW / 2}" y="${y + 34}" text-anchor="middle" font-size="${vFs}" font-weight="800" font-family="var(--font-mono)" fill="var(--ink-text)">${escHtml(valDisp)}</text>`;
        }
        // Operator between adjacent boxes (and at row wrap)
        const hasNext = globalIdx < spec.terms.length - 1;
        if (hasNext && j < row.length - 1) {
          svg += `<text x="${x + boxW + 9}" y="${y + 27}" text-anchor="middle" font-size="13" font-weight="800" fill="#f59e0b">${c.opSym}</text>`;
        }
        globalIdx++;
      }
    }
    svg += `</g>`;
  }

  // Running accumulator strip
  if (showAccum) {
    const chain = spec.terms
      .map((t) => (t.isEllipsis ? "…" : clipMiddle(t.runningStr, 8)))
      .join(" → ");
    const accLabel = spec.kind === "prod" ? "Hasil kali berjalan" : "Jumlah berjalan";
    const chainFs = chain.length > 42 ? 10 : chain.length > 32 ? 11 : 12;
    svg += `<rect x="18" y="${accumY}" width="${W - 36}" height="40" rx="9" fill="rgba(245,158,11,0.12)" stroke="#f59e0b" stroke-width="1.4"/>`;
    svg += `<text x="${W / 2}" y="${accumY + 14}" text-anchor="middle" font-size="9.5" font-weight="700" fill="#fbbf24">${accLabel}</text>`;
    svg += `<text x="${W / 2}" y="${accumY + 31}" text-anchor="middle" font-size="${chainFs}" font-weight="700" font-family="var(--font-mono)" fill="#f59e0b">${escHtml(clipMiddle(chain, 50))}</text>`;
  }

  // Final result pill
  if (showFinal) {
    svg += `<rect x="28" y="${finalY}" width="${W - 56}" height="40" rx="10" fill="rgba(16,185,129,0.16)" stroke="#10b981" stroke-width="1.8"/>`;
    svg += `<text x="${W / 2}" y="${finalY + 25}" text-anchor="middle" font-size="14.5" font-weight="800" font-family="var(--font-mono)" fill="#10b981">= ${escHtml(clipMiddle(spec.totalPlain, 30))}</text>`;
  }

  svg += `</svg>`;

  const isFinished = showAll || clamped === c.steps.length - 1;
  const resultPill = isFinished
    ? `<div class="prime-tree-result">${escHtml(c.origText)} = <strong>${escHtml(spec.totalPlain)}</strong></div>`
    : "";
  const detailList = showAll
    ? `<div class="carry-micro-list">${c.steps
        .map(
          (st, i) => `
          <div class="carry-micro-step">
            <span class="carry-step-num">${i + 1}</span>
            <span class="carry-step-txt">${escHtml(st.caption)}</span>
            ${st.pill ? `<span class="carry-pill">${escHtml(st.pill)}</span>` : ""}
          </div>`,
        )
        .join("")}</div>`
    : "";

  return `
    <div class="carry-breakdown-box">
      <div class="carry-svg-wrap">${svg}</div>
      ${resultPill}
      ${detailList}
    </div>
  `;
}
