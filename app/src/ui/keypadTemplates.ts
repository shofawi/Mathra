// Daftar templat cepat untuk perintah sintaks khusus di tab "Templat" Keypad.

export type KeypadTemplateLevel = "SD" | "SMP" | "SMA" | "Kuliah";

export interface KeypadTemplateItem {
  id: string;
  key: string;
  title: string;
  level: KeypadTemplateLevel;
  hint: string;
  pattern: string;
  keywords: string[];
}

export const KEYPAD_CUSTOM_TEMPLATES: readonly KeypadTemplateItem[] = [
  // SMA
  {
    id: "tpl_proglin",
    key: "proglin",
    title: "Program linear",
    level: "SMA",
    hint: "Cari nilai maks atau min dari kendala linear",
    pattern: "proglin(max: 5*x + 4*y, x + y <= 6, 2*x + y <= 8)",
    keywords: ["proglin", "program linear", "maksimum", "minimum", "titik pojok", "kendala"],
  },
  {
    id: "tpl_komposisi",
    key: "komposisi",
    title: "Komposisi fungsi",
    level: "SMA",
    hint: "Gabungkan dua fungsi menjadi (f o g)(x)",
    pattern: "komposisi(2*x + 3, x^2 - 1)",
    keywords: ["komposisi", "fungsi", "fog", "gof"],
  },
  {
    id: "tpl_invers",
    key: "invers",
    title: "Fungsi invers",
    level: "SMA",
    hint: "Cari balikan fungsi f^-1(x)",
    pattern: "invers((2*x + 1)/(x - 3))",
    keywords: ["invers", "fungsi balikan", "pecahan linear"],
  },
  {
    id: "tpl_kompleks",
    key: "kompleks",
    title: "Bilangan kompleks",
    level: "SMA",
    hint: "Hitung operasi imajiner dan bidang Argand",
    pattern: "kompleks((3 + 4*i)/(1 - 2*i))",
    keywords: ["kompleks", "imajiner", "argand", "sekawan"],
  },
  {
    id: "tpl_binomial",
    key: "binomial",
    title: "Peluang binomial",
    level: "SMA",
    hint: "Peluang k sukses dari n percobaan",
    pattern: "binomial(5, 2, 0.4)",
    keywords: ["binomial", "peluang", "distribusi", "sukses"],
  },
  {
    id: "tpl_bayes",
    key: "bayes",
    title: "Teorema Bayes",
    level: "SMA",
    hint: "Peluang bersyarat lewat pohon kejadian",
    pattern: "bayes(0.02, 0.95, 0.05)",
    keywords: ["bayes", "peluang bersyarat", "pohon peluang"],
  },
  {
    id: "tpl_aritmetika",
    key: "aritmetika",
    title: "Barisan aritmetika",
    level: "SMA",
    hint: "Cari suku ke-n dan jumlah deret beda tetap",
    pattern: "aritmetika(3, 4, 10)",
    keywords: ["aritmetika", "barisan", "beda", "suku"],
  },
  {
    id: "tpl_geometri",
    key: "geometri",
    title: "Barisan geometri",
    level: "SMA",
    hint: "Cari suku ke-n dan jumlah deret rasio tetap",
    pattern: "geometri(2, 3, 5)",
    keywords: ["geometri", "barisan", "rasio", "suku"],
  },
  {
    id: "tpl_geometri_inf",
    key: "geometri_inf",
    title: "Deret geometri tak hingga",
    level: "SMA",
    hint: "Hitung jumlah tak hingga S = a / (1 - r) untuk |r| < 1",
    pattern: "geometri(12, 1/2, inf)",
    keywords: ["geometri", "tak hingga", "konvergen", "divergen", "inf", "deret"],
  },
  {
    id: "tpl_deret",
    key: "deret",
    title: "Jumlah deret",
    level: "SMA",
    hint: "Baca pola barisan lalu jumlahkan sukunya",
    pattern: "deret(2, 5, 8, 11)",
    keywords: ["deret", "jumlah", "gauss", "pola"],
  },
  {
    id: "tpl_horner",
    key: "horner",
    title: "Pembagian Horner",
    level: "SMA",
    hint: "Bagi polinomial dengan (x - k) secara cepat",
    pattern: "horner(x^3 - 2x^2 + 3x - 4, 2)",
    keywords: ["horner", "polinomial", "suku banyak", "sisa bagi"],
  },
  {
    id: "tpl_jika_recip",
    key: "jika_resiprokal",
    title: "Jika resiprokal (cara cepat)",
    level: "SMA",
    hint: "Cari x^2 + 1/x^2 langsung dari x + 1/x tanpa mencari akar",
    pattern: "jika(x + 1/x = 4, x^2 + 1/x^2)",
    keywords: ["jika", "resiprokal", "identitas", "diketahui", "cari nilai", "kuadrat"],
  },
  {
    id: "tpl_jika_chain",
    key: "jika_berantai",
    title: "Jika berantai (2 syarat)",
    level: "SMA",
    hint: "Substitusi berantai dua syarat dengan cabang akar plus-minus",
    pattern: "jika(m^2 = 64 ; m + m*n = 64, n^2)",
    keywords: ["jika", "berantai", "cabang", "diketahui", "cari nilai", "syarat"],
  },
  {
    id: "tpl_ellipsis_gauss",
    key: "deret_gauss",
    title: "Deret Gauss elipsis (...)",
    level: "SMP",
    hint: "Jumlahkan deret aritmetika panjang dengan pasangan ujung Gauss",
    pattern: "2018 + 2019 + 2020 + ... + 2048",
    keywords: ["deret", "elipsis", "gauss", "aritmetika", "titik tiga", "dots"],
  },
  {
    id: "tpl_ellipsis_tele",
    key: "deret_teleskopik",
    title: "Deret teleskopik (...)",
    level: "SMA",
    hint: "Pecah pecahan berurutan agar suku di tengah saling mencoret",
    pattern: "1/(1*2) + 1/(2*3) + ... + 1/(99*100)",
    keywords: ["deret", "teleskopik", "pecahan", "elipsis", "saling mencoret"],
  },

  // SMP
  {
    id: "tpl_himpunan",
    key: "himpunan",
    title: "Himpunan & Venn",
    level: "SMP",
    hint: "Irisan, gabungan, dan selisih dua himpunan",
    pattern: "himpunan(A={1,2,3}, B={2,3,4})",
    keywords: ["himpunan", "venn", "irisan", "gabungan"],
  },
  {
    id: "tpl_translasi",
    key: "translasi",
    title: "Translasi 2D",
    level: "SMP",
    hint: "Geser titik (x, y) sejauh (a, b)",
    pattern: "translasi((2, 3), (4, -1))",
    keywords: ["translasi", "transformasi", "geser", "koordinat"],
  },
  {
    id: "tpl_refleksi",
    key: "refleksi",
    title: "Refleksi 2D",
    level: "SMP",
    hint: "Cerminkan titik terhadap sumbu x atau y",
    pattern: "refleksi((3, 5), x)",
    keywords: ["refleksi", "pencerminan", "transformasi"],
  },
  {
    id: "tpl_rotasi",
    key: "rotasi",
    title: "Rotasi 2D",
    level: "SMP",
    hint: "Putar titik dengan sudut tertentu",
    pattern: "rotasi((2, 1), 90)",
    keywords: ["rotasi", "putar", "transformasi", "sudut"],
  },
  {
    id: "tpl_dilatasi",
    key: "dilatasi",
    title: "Dilatasi 2D",
    level: "SMP",
    hint: "Perbesar atau perkecil titik dengan faktor skala",
    pattern: "dilatasi((2, 3), 2)",
    keywords: ["dilatasi", "skala", "transformasi"],
  },
  {
    id: "tpl_sudutlingkaran",
    key: "sudutlingkaran",
    title: "Sudut lingkaran",
    level: "SMP",
    hint: "Hitung sudut pusat dan sudut keliling",
    pattern: "sudutlingkaran(pusat=80)",
    keywords: ["sudutlingkaran", "lingkaran", "sudut pusat", "keliling"],
  },
  {
    id: "tpl_sebangun",
    key: "sebangun",
    title: "Kesebangunan",
    level: "SMP",
    hint: "Cari panjang sisi yang belum diketahui",
    pattern: "sebangun(6 -> 9, 4 -> ?)",
    keywords: ["sebangun", "kesebangunan", "segitiga", "perbandingan sisi"],
  },

  // SD
  {
    id: "tpl_senilai",
    key: "senilai",
    title: "Perbandingan senilai",
    level: "SD",
    hint: "Hitung nilai sebanding memakai kali silang",
    pattern: "senilai(3 -> 12000, 5 -> ?)",
    keywords: ["senilai", "perbandingan", "kali silang", "harga"],
  },
  {
    id: "tpl_skala",
    key: "skala",
    title: "Skala peta",
    level: "SD",
    hint: "Hitung jarak sebenarnya dari skala dan jarak peta",
    pattern: "skala(1:500000, jp=4)",
    keywords: ["skala", "peta", "jarak"],
  },
  {
    id: "tpl_jam",
    key: "jam",
    title: "Sudut jarum jam",
    level: "SD",
    hint: "Cari sudut terkecil antara jarum jam dan menit",
    pattern: "jam(03:30)",
    keywords: ["jam", "sudut", "waktu", "jarum"],
  },
  {
    id: "tpl_diagram",
    key: "diagram",
    title: "Diagram lingkaran",
    level: "SD",
    hint: "Ubah data ke persen dan besar sudut lingkaran",
    pattern: "diagram(IPA=30, IPS=20, MTK=50)",
    keywords: ["diagram", "lingkaran", "persen", "data"],
  },
  {
    id: "tpl_kisi",
    key: "kisi",
    title: "Perkalian kisi",
    level: "SD",
    hint: "Kali dua bilangan memakai tabel kisi",
    pattern: "kisi(23, 14)",
    keywords: ["kisi", "lattice", "perkalian"],
  },

  // Kuliah & Irisan Kerucut
  {
    id: "tpl_conic_circle",
    key: "conic_circle",
    title: "Lingkaran (Irisan Kerucut)",
    level: "SMA",
    hint: "Ubah ke bentuk baku lalu cari pusat dan jari-jari",
    pattern: "x^2 + y^2 - 4x + 6y - 12 = 0",
    keywords: ["irisan kerucut", "lingkaran", "pusat", "jari-jari", "conic"],
  },
  {
    id: "tpl_conic_ellipse",
    key: "conic_ellipse",
    title: "Elips (Irisan Kerucut)",
    level: "SMA",
    hint: "Cari pusat, sumbu mayor-minor, puncak, dan fokus elips",
    pattern: "9x^2 + 4y^2 - 36x + 8y + 4 = 0",
    keywords: ["irisan kerucut", "elips", "fokus", "eksentrisitas", "conic"],
  },
  {
    id: "tpl_conic_hyperbola",
    key: "conic_hyperbola",
    title: "Hiperbola (Irisan Kerucut)",
    level: "SMA",
    hint: "Cari pusat, fokus, puncak, dan garis asimtot hiperbola",
    pattern: "x^2 - y^2 = 4",
    keywords: ["irisan kerucut", "hiperbola", "asimtot", "fokus", "conic"],
  },
  {
    id: "tpl_conic_parabola",
    key: "conic_parabola",
    title: "Parabola (Irisan Kerucut)",
    level: "SMA",
    hint: "Cari puncak, fokus, dan garis direktriks parabola",
    pattern: "y^2 - 4y - 8x + 12 = 0",
    keywords: ["irisan kerucut", "parabola", "direktriks", "fokus", "conic"],
  },
  {
    id: "tpl_partial_deriv",
    key: "partial",
    title: "Turunan parsial",
    level: "Kuliah",
    hint: "Turunkan terhadap satu variabel sambil menahan variabel lain tetap",
    pattern: "partial(x^2*y + sin(x*y), x)",
    keywords: ["parsial", "turunan parsial", "partial", "multivariabel", "kalkulus"],
  },
  {
    id: "tpl_gradient",
    key: "grad",
    title: "Vektor gradien",
    level: "Kuliah",
    hint: "Susun vektor semua turunan parsial fungsi multivariabel",
    pattern: "grad(x^2*y + y^3)",
    keywords: ["gradien", "grad", "nabla", "vektor", "multivariabel", "kalkulus"],
  },
  {
    id: "tpl_partial_fractions",
    key: "partial_fractions",
    title: "Integral pecahan parsial",
    level: "Kuliah",
    hint: "Pecah fungsi rasional berfaktor linear lalu integralkan tiap suku",
    pattern: "\\int \\frac{2x + 3}{x^2 - x - 2} dx",
    keywords: ["pecahan parsial", "integral", "rasional", "partial fractions", "kalkulus"],
  },
  {
    id: "tpl_limit_right",
    key: "limit_right",
    title: "Limit kanan (x → a+)",
    level: "Kuliah",
    hint: "Amati nilai fungsi saat x mendekati titik dari sebelah kanan",
    pattern: "\\lim_{x \\to 2^{+}} \\frac{1}{x - 2}",
    keywords: ["limit sepihak", "limit kanan", "asimtot", "one-sided", "kalkulus"],
  },
  {
    id: "tpl_limit_left",
    key: "limit_left",
    title: "Limit kiri (x → a-)",
    level: "Kuliah",
    hint: "Amati nilai fungsi saat x mendekati titik dari sebelah kiri",
    pattern: "\\lim_{x \\to 3^{-}} \\frac{|x - 3|}{x - 3}",
    keywords: ["limit sepihak", "limit kiri", "mutlak", "one-sided", "kalkulus"],
  },
  {
    id: "tpl_logika",
    key: "truth_table",
    title: "Tabel kebenaran",
    level: "Kuliah",
    hint: "Uji nilai benar dan salah proposisi logika",
    pattern: "(p AND q) -> r",
    keywords: ["logika", "tabel kebenaran", "and", "or", "implikasi", "proposisi"],
  },
];

export function filterKeypadTemplates(
  query: string,
  level: KeypadTemplateLevel | "Semua" = "Semua",
): KeypadTemplateItem[] {
  const q = query.trim().toLowerCase();
  return KEYPAD_CUSTOM_TEMPLATES.filter((item) => {
    if (level !== "Semua" && item.level !== level) return false;
    if (!q) return true;
    return (
      item.title.toLowerCase().includes(q) ||
      item.key.toLowerCase().includes(q) ||
      item.hint.toLowerCase().includes(q) ||
      item.pattern.toLowerCase().includes(q) ||
      item.level.toLowerCase().includes(q) ||
      item.keywords.some((kw) => kw.includes(q))
    );
  });
}
