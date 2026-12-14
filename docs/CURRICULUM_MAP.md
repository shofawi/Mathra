# Mathra v0.2.9: Peta Kurikulum, Audit Arsitektur, & Utang Teknis

Dokumen ini merupakan hasil audit faktual berbasis kode terhadap repositori Mathra pada rilis `v0.2.9` (`Mathra-Cosmos-v0.2.9`). Seluruh status di bawah diverifikasi langsung terhadap `crates/mathra-core/src/` dan `app/src/`.

---

## 1. Inventarisasi Arsitektur & Utang Teknis (`mathra-core` & `app/src`)

### 1.1 Inventarisasi Solver & Router Aktif (`crates/mathra-core/src/`)

| Modul | Domain / Solver Aktif | Output & Visual | `Dari mana?` (`sub_steps`) |
| :--- | :--- | :--- | :--- |
| `methods/` (9 submodul, semua < 1.500 LOC) | Router utama (`router.rs`), KABATAKU & FPB (`arithmetic.rs`), Kuadrat & Linear (`algebra.rs`), Polinomial Horner (`polynomial.rs`), Determinan 2×2 & Sarrus 3×3 & Invers Adjoin 2×2 (`matrix.rs`), Operasi dasar/akar/pangkat/log/persen (`spotlight.rs`), Faktorial/Sengkedan/Deret/Lingkaran Satuan (`discrete_trig.rs`), tipe bersama (`mod.rs`), dan unit test (`tests.rs`) | `StepsList`, `MatrixVisual`, Spotlight SVG | Kuadrat (Faktor, Melengkapkan), Polinomial Derajat 3–4 (Horner), KABATAKU Pecahan, Sarrus 3×3, Invers Adjoin 2×2, `sqrt_simplify`, `exp_laws`, `log_laws` |
| `calculus.rs` | Turunan ke-1 & ke-2 (`diff_raw` + `poly_gcd`), Titik Stasioner, Integral Tak Tentu (Direct, Invers Trig, Substitusi, Parsial LIATE), Integral Tentu (FTC + *Plan Propagation* + Gauss-Kronrod 15 + Riemann), Limit (substitusi, L'Hôpital `0/0`, limit $\pm\infty$) | `IntegralVisual` (kurva singgung, stasioner, Riemann, limit), `StepsList` | Turunan (bagi, kali, rantai), Integral Tentu & Parsial, Limit L'Hôpital, Titik Stasioner |
| `equation.rs` | Persamaan Linear 1 variabel, Kuadrat eksak (`ExactValue` radikal + Rumus ABC), Polinomial Derajat 3–4 eksak (Teorema Akar Rasional + Deflasi Horner), Relasi Linear multi-variabel, fallback numerik Brent `[-100, 100]` | `EquationOutcome`, `StepsList` | Kuadrat Rumus ABC (diskriminan, akar, pemisahan $x_1, x_2$), Polinomial Derajat 3–4 (uji $P(r) = 0$ dan baris Horner) |
| `system.rs` | SPLDV (Eliminasi, Substitusi, Campuran, Cramer, Gauss-Jordan), SPLTV 3×3 (Cramer, Gauss-Jordan), RREF Matriks, Isolasi variabel | `AlgebraVisual` (SPLDV/SPLTV/OBE) | Eliminasi, Substitusi, Campuran, Cramer 2×2 & 3×3, OBE Gauss-Jordan/RREF |
| `inequality.rs` | Pertidaksamaan Linear, Berantai ($a < bx + c \le d$), Kuadrat, dan Rasional ($\frac{P(x)}{Q(x)} \;\text{op}\; c$ dengan syarat domain $Q(x) \neq 0$), garis bilangan 1 hingga 4 titik kritis | `InequalityVisual` | Berantai (pembagian pecahan/pembalikan tanda), Kuadrat & Rasional (pembuat nol, kutub penyebut terbuka, uji tanda titik sampel per selang) |
| `linalg.rs` | Nilai Eigen 2×2 (eksak + kompleks) & $n \times n$ (numerik), Dekomposisi LU (`PA = LU`), SVD + Rank + Bilangan Kondisi $\kappa(A)$, Modified Gram-Schmidt | `StepsList` | Nilai Eigen 2×2, Gram-Schmidt (dot, proyeksi, norma), SVD $\kappa(A)$ |
| `ode_num.rs` | ODE Orde 1 (Runge-Kutta RK4 + medan arah), Akar Non-Linear (Newton-Raphson + grafik pantulan), Uji-t 1 Sampel | `IntegralVisual` (`OdeRk4Field`, `NewtonBounce`) | RK4 (5 baris $k_1 \dots k_4$ + rata-rata), Newton-Raphson (3 baris/iterasi) |
| `number_theory.rs` | Faktorisasi Prima (Pohon Faktor), Algoritma Euclid Diperluas (`egcd` / Bézout), Invers Modulo (`modinv`), Faktorial, `ncr`, `npr` | `AlgebraVisual` (`FactorTree`, `EuclidLadder`) | Substitusi balik identitas Bézout pada `egcd` |
| `senior_high.rs` | Program Linear 2D (`proglin`), Fungsi Komposisi & Invers (`komposisi`, `invers`), Bilangan Kompleks & Bidang Argand (`kompleks`), Binomial & Teorema Bayes (`binomial`, `bayes`) | `HumanVisual` / SMA SVG | Uji titik pojok Proglin, substitusi Komposisi & Invers, perkalian sekawan & modulus Kompleks, faktor Binomial & cabang Bayes |
| `human_methods.rs` | Horner (`horner` / bagi polinomial), Segitiga Pascal `(u+v)^n`, Nilai Mutlak linear `\|ax+b\| op c`, Barisan/Deret (`aritmetika`, `geometri`, `deret`), Tabel Kebenaran Logika | `HumanVisual` (tabel/busur/pohon) | Visual mandiri (belum perlu `sub_steps` kecuali ekspansi lanjutan) |
| `junior_high.rs` & `elementary.rs` | Himpunan/Venn, Transformasi Geometri 2D, Sudut Lingkaran & Kesebangunan; Perbandingan & Skala, Sudut Jam, Diagram Lingkaran SD, Perkalian Kisi (*Lattice*) | Visual SVG mandiri | Visual mandiri |
| `stats.rs`, `geometry.rs`, `units.rs`, `radix.rs`, `plotter.rs` | Statistik Welford, Box Plot, Histogram, Distribusi Normal, Regresi Polinomial; Vektor & Segmen 2D; Konversi & Hitung Satuan SI; Biner/Oktal/Heksa & Bitwise; Plotter adaptif `f(x)` + akar/perpotongan | Widget interaktif & Tab Grafik | Widget interaktif |
| `generator/` (14 topik) | `kabataku`, `pecahan`, `linear`, `kuadrat`, `spldv`, `eksponen_log`, `turunan_dasar`, `biner_bitwise`, `integral_dasar`, `matriks_det`, `kombinatorika`, `statistika_dasar`, `pertidaksamaan`, `limit_dasar` | Sektor Latihan (Orbital/Dual-Hub) + `Buka di Papan ↗` | Terhubung ke solver Papan Utama |

---

### 1.2 Audit Kesiapan AST, `ExactValue`, & Simplifier Inti (Bottleneck Ekspansi)

1. **Multi-Variabel & Turunan Parsial (`expr.rs`, `calculus.rs`):**
   - **Kesiapan:** `enum Expr` (`expr.rs:82`) dan `diff_raw` (`calculus.rs:1212`) **sudah** mendukung ekspresi multi-variabel secara internal (setiap `Expr::Var(name)` selain `var` diturunkan menjadi `0`).
   - **Bottleneck:** `parse_calculus_query` (`calculus.rs:322`) hanya mem-parse `\frac{d}{dx}` dan `d/dx`, belum mengenali `\frac{\partial}{\partial x}` atau `\partial/\partial x`. Selain itu, `build_derivative_tangent_visual` mengasumsikan fungsi 1 variabel sehingga turunan parsial perlu fallback bersih ke `StepsList` saat variabel bebas lain hadir.
2. **Nilai Mutlak & Fungsi Bersyarat / Piecewise (`expr.rs`, `human_methods.rs`, `calculus.rs`):**
   - **Kesiapan:** Parser `expr.rs` mendukung `|x|` dan `abs(x)` sebagai `Expr::Call { name: "abs", .. }`.
   - **Bottleneck:** `Expr` **belum memiliki varian `Piecewise` / ekspresi bersyarat**. Solver nilai mutlak di `human_methods.rs` (`split_abs_relation`, baris 781) menggunakan pemecahan string khusus yang hanya menerima bentuk tunggal `|ax + b| op c` (gagal pada `2|x - 3| + 1 = 7`, `|x - 1| + |x + 2| = 5`, atau `|x^2 - 4| <= 3`). Turunan/integral dari `abs(...)` juga belum memiliki cabang piecewise.
3. **Persamaan Transendental & Solusi Periodik Trigonometri (`equation.rs`, `expr.rs`, `exact.rs`):**
   - **Kemajuan `v0.2.9`:** `solve_equation_str` kini mendukung polinomial derajat 3–4 berakar rasional secara eksak lewat Teorema Akar Rasional + Deflasi Horner (`EquationOutcome::Polynomial`).
   - **Bottleneck tersisa:** Persamaan eksponen ($2^{x+1} = 16$), persamaan logaritma ($\log(x - 1) = 2$), persamaan rasional ($\frac{1}{x} + \frac{1}{x+2} = 1$), persamaan irasional ($\sqrt{2x + 3} = x$), dan persamaan trigonometri ($\sin(x) = \frac{1}{2}$) masih jatuh ke `EquationOutcome::NumericRoots` (pencarian akar Brent pada $[-100, 100]$, tanpa langkah eksak).
   - **Tipe Solusi Periodik:** `EquationOutcome` (`equation.rs`) **belum memiliki varian** untuk himpunan solusi periodik seperti $x = \frac{\pi}{6} + 2k\pi$ atau $x = 30^\circ + k \cdot 360^\circ$.
   - **Fungsi Parser Terbatas (`expr.rs:736-910`):** Hanya mendukung `sin`, `cos`, `tan`, `asin`, `acos`, `atan`, `ln`, `log`/`log10`, `exp`, `sqrt`, `abs`, `floor`, `ceil`. Belum ada `log_a(b)` (basis sebarang), fungsi sekunder trigonometri (`sec`, `csc`, `cot`), maupun fungsi hiperbolik (`sinh`, `cosh`, `tanh`).
   - **Bilangan Kompleks Terpisah dari `ExactValue`:** `ExactValue` (`exact.rs:41`) hanya punya `Rational`, `Radical`, `Decimal`, `Matrix` (belum ada varian `Complex`), sehingga bilangan kompleks hanya hidup terisolasi di `ExactComplex` (`senior_high.rs:875`) dan tidak bisa berinteraksi bebas di DAG kartu Papan Utama atau akar kuadrat kompleks.
4. **Pelacakan Syarat Domain (*Domain Constraint Tracking*):**
   - **Kemajuan `v0.2.9`:** Pertidaksamaan rasional di `inequality.rs` sudah menerapkan syarat penyebut $Q(x) \neq 0$ secara ketat (kutub selalu terbuka).
   - **Bottleneck tersisa:** Belum ada tipe `DomainConstraint` terpadu (misal $x > 0$ untuk numerus $\log/\ln$, $h(x) \ge 0$ untuk akar genap) pada `EquationOutcome` dan `MethodStepsOutput` untuk menyaring akar palsu (*extraneous roots*) pada persamaan logaritma dan irasional.
5. **Pertidaksamaan Irasional & Derajat Tinggi (`inequality.rs`):**
   - **Kemajuan `v0.2.9`:** `inequality.rs` kini menangani pertidaksamaan linear, berantai ($a < bx + c \le d$), kuadrat, dan rasional ($\frac{P(x)}{Q(x)} \;\text{op}\; c$ berderajat $\le 2$).
   - **Bottleneck tersisa:** Pertidaksamaan irasional ($\sqrt{x + 2} < x$) dan polinomial derajat $\ge 3$ belum ditangani.
6. **Integral Lanjutan (`calculus.rs`):**
   - `AntiderivPlan` (`calculus.rs:1596`) mendukung `Direct`, `InverseTrig`, `Substitution`, dan `ByParts`, tetapi belum mendukung **pecahan parsial** (*partial fractions*, misal $\int \frac{1}{x^2 - 1}\,dx$), substitusi trigonometri ($\sqrt{a^2 - x^2}$), limit sepihak ($x \to 0^+$, $x \to 0^-$), maupun integral tak wajar ($\int_1^{\infty} \frac{1}{x^2}\,dx$).

---

### 1.3 Audit Ukuran File (LOC), Monolit, & Risiko *Router Collision*

Total kode sumber: **`crates/mathra-core/src/` = 44.353 LOC**, **`app/src/` = 51.684 LOC**.

#### File Monolit (> 1.500 LOC)

*(Catatan `v0.2.9`: `methods.rs` 5.995 LOC sudah tuntas dipecah menjadi 9 submodul di bawah `crates/mathra-core/src/methods/`, masing-masing < 1.500 LOC.)*

| Lokasi | File | LOC | Masalah Modularitas |
| :--- | :--- | ---: | :--- |
| Rust | `crates/mathra-core/src/calculus.rs` | 6.889 | Menggabungkan parser kueri kalkulus, simplifier aljabar, `poly_gcd`, turunan, integral simbolik, kuadratur numerik, limit, dan pembuat visual SVG trace dalam 1 file. |
| Rust | `crates/mathra-core/src/expr.rs` | 4.402 | Menggabungkan AST, tokenizer, parser LaTeX/MathLive, pretty-printer, evaluator eksak & `f64`, serta ekstraktor pola (`extract_log_law`, `extract_exponent_law`, dll.). |
| Rust | `crates/mathra-core/src/system.rs` | 2.518 | Parser SPLDV/SPLTV, solver RREF, 5 generator metode, dan builder visual. |
| Rust | `crates/mathra-core/src/inequality.rs` | 2.371 | Kini mencakup linear, berantai, kuadrat, dan rasional beserta `Poly2`/`RatPoly2`; kandidat split ringan saat perluasan irasional/derajat tinggi. |
| Rust | `crates/mathra-core/src/human_methods.rs` | 1.881 | 5 metode independen (Horner, Pascal, Nilai Mutlak, Barisan Gauss, Tabel Kebenaran) plus dispatcher sekolah. |
| Rust | `crates/mathra-core/src/senior_high.rs` | 1.770 | 4 domain SMA independen (Proglin, Fungsi, Kompleks, Binomial/Bayes). |
| Frontend | `app/src/styles.css` | 12.413 | Seluruh tema, papan, grafik, widget, skin, modal, dan Sektor Latihan berada dalam 1 berkas CSS. |
| Frontend | `app/src/main.ts` | 7.450 | Orkestrasi papan, event listener, rendering kartu, Studio Grafik, drawer, dan seluruh state aplikasi menumpuk di 1 file. |
| Frontend | `app/src/explainer.ts` | 4.657 | Menggabungkan 10+ engine visual Spotlight SD–SMP (Porogapit, Bersusun, Pecahan, Akar, Pangkat, Log, Faktorial, Deret). |
| Frontend | `app/src/ui/practiceSector.ts` | 3.534 | Tata letak orbital, fisika probe, kamera 2-layer, callout bubble, keypad latihan, dan evaluasi dalam 1 file. |
| Frontend | `app/src/svg/algebraMatrix.ts` | 1.903 | Renderer SVG aljabar, matriks, pertidaksamaan, SPLDV/SPLTV, dan Euclid. |
| Frontend | `app/src/bridge.ts` | 1.581 | Tipe kontrak IPC penuh dan wrapper Tauri/web fallback. |

#### Status Pengamanan *Router Collision* & Jaring Verifikasi (`v0.2.9`)
- Suite `crates/mathra-core/tests/anti_collision_benchmark.rs` kini menutup **seluruh 16+ detektor prefix sekolah/human** beserta kasus batas (`invers(...)` vs `inv(...)`, variabel `p, q, r` vs logika, indeks `i` di sigma vs `kompleks(...)`, `|x - 3| < 5`, pertidaksamaan berantai/rasional, dan polinomial derajat 3–4).
- Ditambah jaring verifikasi berlapis di `.github/workflows/ci.yml`: Oracle Plug-Back (`math_oracle_invariants.rs`), Parser Fuzz Guard (`parser_fuzz_guard.rs`), KaTeX Strict Render & IPC Contract Gate (`verify_katex_strict.mjs` > 4.000 cek ketat), dan Golden User Journeys + Multi-Viewport Layout Guard `1280x800` & `360x800` (`verify_ui_journeys.mjs`).
- Catatan tersisa: bentuk nilai mutlak berskala/ganda seperti `2|x - 3| < 5` atau `|x - 1| + |x + 2| = 5` masih menunggu dukungan `Piecewise` penuh.

---

## 2. Audit UX Input, Studio Grafik, & Sektor Latihan (`app/src/`)

### 2.1 Kesenjangan Papan Utama vs. Sektor Latihan (14 Topik)
Sektor Latihan kini memiliki **14 topik** berbasis *backward generation* di `crates/mathra-core/src/generator/topics/`:
`kabataku`, `pecahan`, `linear`, `kuadrat`, `spldv`, `eksponen_log`, `turunan_dasar`, `biner_bitwise`, `integral_dasar`, `matriks_det`, `kombinatorika`, `statistika_dasar`, **`pertidaksamaan`**, dan **`limit_dasar`**.

**Topik prioritas berikutnya yang solver Papan Utama-nya sudah matang & siap dibuatkan generator konstruktif mundur:**
1. **Barisan & Deret Aritmetika/Geometri (`human_methods.rs`):** Konstruksi mundur dari $(a, b, n)$ atau $(a, r, n)$ sangat bersih dengan miskonsepsi pedagogis klasik (lupa $n - 1$, salah rumus $S_n$).
2. **Trigonometri Sudut Istimewa (`expr.rs` & `methods/discrete_trig.rs`):** Sudah punya evaluasi radikal eksak untuk kelipatan $15^\circ / 30^\circ / 45^\circ$ dan visual Lingkaran Satuan.
3. **Invers Matriks 2×2 & Nilai Eigen 2×2 (`methods/matrix.rs`, `linalg.rs`):** Konstruksi mundur matriks unimodular ($\det = \pm 1, \pm 2$) atau matriks segitiga/simetris untuk eigen bulat eksak.
4. **Fungsi Komposisi & Invers Linear/Rasional (`senior_high.rs`):** Mudah dibentuk mundur dengan miskonsepsi urutan $(f \circ g)$ vs $(g \circ f)$ dan lupa membalik tanda pada invers.
5. **Bilangan Kompleks & Peluang Binomial/Bayes (`senior_high.rs`):** Siap langsung dibuatkan *backward generator* eksak berbasis `RBig`.

### 2.2 Status *Discoverability* & Normalisasi Input (`v0.2.9`)
1. **Keypad 6 Tab & Panel `Templat` (`appTemplate.ts`, `keypadTemplates.ts`):**
   - Sudah dilengkapi tombol inti yang sebelumnya hilang: integral tak tentu (`\int #0\,dx`), simbol tak hingga (`\infty`), pola ODE (`y' = #0`), faktorial (`!`), kombinasi (`ncr`), permutasi (`npr`), dan `egcd`.
   - Tab ke-6 **`Templat`** menyediakan pencarian cepat + filter jenjang (`SD`, `SMP`, `SMA`, `Kuliah`) untuk 23 perintah fungsi kustom (`proglin`, `komposisi`, `invers`, `kompleks`, `binomial`, `bayes`, `aritmetika`, `geometri`, `deret`, `horner`, `himpunan`, `translasi`, `refleksi`, `rotasi`, `dilatasi`, `sudutlingkaran`, `sebangun`, `senilai`, `skala`, `jam`, `diagram`, `kisi`, dan tabel kebenaran `(p AND q) -> r`).
   - Celah tersisa: belum ada *inline autocomplete* saat mengetik langsung di `math-input`.
2. **Normalisasi `clipboardAndExport.ts`:**
   - Kini mendukung pembatas `$...$`/`$$...$$`, array matriks `[[...]]`, simbol Unicode (`×`, `÷`, `−`, `²`), sistem persamaan multi-baris `\begin{cases}...\end{cases}` $\to$ `;`, dan limit teks polos `lim_{x -> a}`, `lim_{x -> inf}`, `lim_{x -> -inf}`, `lim(x->inf)` $\to$ `\lim_{x \to ...}` dengan guard ketat untuk JSON dan panah non-limit.
   - **Yang belum dinormalisasi:** logaritma berbasis `\log_{2}(8)` (menunggu dukungan parser di Rust) dan notasi turunan aksen `f'(x)` dari salin-tempel web.
3. **Kesenjangan Studio Grafik (`panel-graph` & `plotter.rs`):**
   - Saat ini hanya mendukung grafik eksplisit $y = f(x)$ dengan slider parameter, deteksi akar/perpotongan, trace, titik `A·B`, dan vektor 2D.
   - **Belum didukung:** kurva implisit $F(x, y) = 0$ (lingkaran, elips, hiperbola), arsiran pertidaksamaan 2D ($y \le 2x + 1$), kurva parametrik $(x(t), y(t))$, koordinat polar $r(\theta)$, dan plot permukaan 3D $z = f(x, y)$.

---

## 3. Matriks Cakupan Kurikulum 5 Dimensi (SMP, SMA, & Kuliah Dasar)

**Legenda Status:**
- `[x]` Lengkap & terverifikasi
- `[~]` Parsial (kekurangan spesifik dijelaskan di kolom Keterangan Celah)
- `[ ]` Belum ada
- `[-]` Tidak relevan untuk topik tersebut

| Jenjang | Topik | Input/UI | Exact Solver | Dari mana? / Visual | Grafik | Sektor Latihan | Keterangan Celah |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| **SMP** | Bilangan Bulat, Pecahan, & Operasi KABATAKU | `[x]` | `[x]` | `[x]` | `[-]` | `[x]` | Lengkap (Porogapit bulat/desimal, Operasi Pecahan KaTeX, `sub_steps` pecahan di KABATAKU). |
| **SMP** | FPB, KPK, & Faktorisasi Prima | `[x]` | `[x]` | `[x]` | `[-]` | `[ ]` | Tombol `egcd` kini ada di tab `f(x)` Keypad; belum ada topik latihan khusus FPB/KPK. |
| **SMP** | Perbandingan Senilai, Berbalik Nilai, & Skala | `[x]` | `[x]` | `[x]` | `[-]` | `[ ]` | Templat `senilai(...)` dan `skala(...)` kini langsung tersedia di tab `Templat` Keypad; belum ada di Sektor Latihan. |
| **SMP** | Bentuk Aljabar, Ekspansi, & Pemfaktoran Dasar | `[x]` | `[x]` | `[x]` | `[-]` | `[ ]` | Kini mendukung pemfaktoran kuadrat, distributif, dan polinomial derajat 3–4 berakar rasional via Horner. |
| **SMP** | Persamaan Linear 1 Variabel (PLSV) | `[x]` | `[x]` | `[x]` | `[x]` | `[x]` | Lengkap (`linear_transpose`, `linear_balance`, dan topik latihan `linear`). |
| **SMP** | Pertidaksamaan Linear 1 Variabel (PtLSV) | `[x]` | `[x]` | `[x]` | `[~]` | `[x]` | Lengkap (1 operator & berantai `a < bx + c <= d`, garis bilangan, `sub_steps`, dan topik latihan `pertidaksamaan`). |
| **SMP** | Himpunan & Diagram Venn | `[x]` | `[x]` | `[x]` | `[-]` | `[ ]` | Templat `himpunan(...)` tersedia di tab `Templat` Keypad; baru 2–3 himpunan; belum ada di Sektor Latihan. |
| **SMP** | Persamaan Garis Lurus & Gradien | `[~]` | `[~]` | `[~]` | `[x]` | `[ ]` | Garis lurus bisa diplot dan dianalisis lewat widget `Vektor & Geometri 2D`, tetapi belum ada solver teks langsung untuk "persamaan garis melalui 2 titik / sejajar / tegak lurus". |
| **SMP** | Sistem Persamaan Linear 2 Variabel (SPLDV) | `[x]` | `[x]` | `[x]` | `[~]` | `[x]` | 5 metode + `sub_steps` lengkap dan tempel `\begin{cases}` otomatis terkonversi ke `;`; grafik potong 2 garis belum otomatis terhubung dari kartu SPLDV. |
| **SMP** | Teorema Pythagoras & Bangun Datar 2D | `[x]` | `[x]` | `[x]` | `[-]` | `[ ]` | Lengkap di widget `plane2d` (3 mode Pythagoras + 5 bangun), belum ada di Sektor Latihan. |
| **SMP** | Bangun Ruang Sisi Datar & Lengkung (3D) | `[x]` | `[x]` | `[x]` | `[-]` | `[ ]` | Lengkap di widget `solid3d` (7 bangun 3D putar 360°), belum ada di Sektor Latihan. |
| **SMP** | Sudut Lingkaran & Kesebangunan | `[x]` | `[x]` | `[x]` | `[-]` | `[ ]` | Templat `sudutlingkaran(...)` & `sebangun(...)` tersedia di tab `Templat` Keypad; belum ada di Sektor Latihan. |
| **SMP** | Transformasi Geometri 2D | `[x]` | `[x]` | `[x]` | `[~]` | `[ ]` | Templat translasi/refleksi/rotasi/dilatasi tersedia di tab `Templat` Keypad & SVG kartu; belum mendukung transformasi kurva/poligon di Studio Grafik. |
| **SMP** | Pangkat Bulat & Penyederhanaan Akar | `[x]` | `[x]` | `[x]` | `[x]` | `[x]` | Lengkap (`exp_laws`, `sqrt_simplify`, `rad_ops`, pangkat datar `8^9`, latihan `eksponen_log`). |
| **SMP** | Statistika Deskriptif (Mean, Median, Modus, Kuartil) | `[x]` | `[x]` | `[x]` | `[x]` | `[~]` | Widget lengkap (Box Plot, Histogram, Mean/SD); Sektor Latihan (`statistika_dasar`) baru menguji Mean/Median dasar, belum simpangan baku/data berkelompok. |
| **SMA** | Persamaan & Pertidaksamaan Nilai Mutlak | `[x]` | `[~]` | `[~]` | `[x]` | `[ ]` | Hanya bentuk linear tunggal `\|ax + b\| op c` (`human_methods.rs`); gagal pada dua nilai mutlak `\|x-1\| + \|x+2\| = 5` atau bentuk kuadrat; belum ada di Latihan. |
| **SMA** | Persamaan Kuadrat & Fungsi Kuadrat | `[x]` | `[x]` | `[x]` | `[x]` | `[x]` | Lengkap (Pemfaktoran, Melengkapkan Kuadrat, Rumus ABC + `sub_steps` radikal eksak, plot parabola, latihan `kuadrat`). |
| **SMA** | Pertidaksamaan Kuadrat & Rasional/Irasional | `[x]` | `[~]` | `[x]` | `[~]` | `[x]` | Kuadrat dan rasional ($\frac{P(x)}{Q(x)} \;\text{op}\; c$ dengan syarat $Q(x) \neq 0$, kutub terbuka, garis bilangan 3+ titik, dan `sub_steps`) sudah lengkap beserta topik latihan `pertidaksamaan`; pertidaksamaan irasional & derajat $\ge 3$ belum ada. |
| **SMA** | SPLTV 3 Variabel | `[x]` | `[x]` | `[x]` | `[-]` | `[ ]` | Cramer 3×3 & Gauss-Jordan + `sub_steps` lengkap serta tempel `\begin{cases}` 3 baris otomatis terkonversi ke `;`; belum ada di Latihan. |
| **SMA** | Program Linear 2 Variabel (DHP & Titik Pojok) | `[x]` | `[x]` | `[x]` | `[~]` | `[ ]` | Solver eksak + visual DHP + `sub_steps` titik pojok + templat `proglin(...)` di tab `Templat` Keypad; belum terintegrasi arsiran di Studio Grafik. |
| **SMA** | Eksponen & Logaritma (Sifat vs. Persamaan) | `[~]` | `[~]` | `[~]` | `[x]` | `[x]` | **Baru sifat logaritma basis 10 & `ln`** (`log_laws`) serta evaluasi numerik; **belum ada `log_a(b)` basis sebarang, belum ada solver eksak persamaan/pertidaksamaan eksponen ($2^x = 8$) & logaritma ($\log(x-1)=2$) beserta syarat numerus $> 0$**. |
| **SMA** | Fungsi Komposisi & Fungsi Invers | `[x]` | `[~]` | `[x]` | `[~]` | `[ ]` | Templat `komposisi(...)`/`invers(...)` tersedia di tab `Templat` Keypad; invers baru mendukung bentuk linear & pecahan linear (belum kuadrat/akar/eksponen); belum ada di Latihan. |
| **SMA** | Barisan & Deret (Aritmetika, Geometri, Sigma) | `[x]` | `[x]` | `[x]` | `[-]` | `[ ]` | Templat `aritmetika`/`geometri`/`deret` tersedia di tab `Templat` Keypad & `\sum` di Kalkulus; belum ada deret geometri tak hingga $S_\infty = \frac{a}{1-r}$ otomatis dan belum ada di Latihan. |
| **SMA** | Trigonometri (Sudut Istimewa, Identitas, Persamaan) | `[~]` | `[~]` | `[~]` | `[x]` | `[ ]` | Sudut istimewa & Lingkaran Satuan eksak, grafik gelombang lengkap; **belum ada `sec`/`csc`/`cot`, belum ada penyederhanaan identitas trigonometri, dan persamaan trigonometri ($\sin x = \frac{1}{2}$) jatuh ke akar numerik tanpa solusi periodik $+ 2k\pi$**; belum ada di Latihan. |
| **SMA** | Polinomial (Horner, Teorema Sisa, Pemfaktoran) | `[x]` | `[x]` | `[x]` | `[x]` | `[ ]` | Horner, Segitiga Pascal, dan pemfaktoran persamaan derajat 3–4 berakar rasional (Teorema Akar Rasional + Deflasi Horner + `sub_steps`) sudah lengkap; pembagi kuadrat dan topik latihan polinomial belum ada. |
| **SMA** | Irisan Kerucut (Lingkaran, Elips, Parabola, Hiperbola) | `[ ]` | `[ ]` | `[ ]` | `[ ]` | `[ ]` | **Belum ada** (butuh dukungan grafik implisit $F(x,y)=0$ dan solver bentuk baku pusat/fokus/asymptot). |
| **SMA** | Matriks (Operasi, Determinan 2×2/3×3, Invers 2×2/3×3) | `[x]` | `[x]` | `[x]` | `[-]` | `[~]` | Determinan 2×2/3×3, Invers Adjoin 2×2, dan OBE RREF lengkap dengan `sub_steps`; **invers 3×3 langkah adjoin/kofaktor belum terpisah** (baru lewat RREF/evaluasi langsung); Sektor Latihan (`matriks_det`) baru menguji determinan. |
| **SMA** | Vektor 2D & 3D | `[~]` | `[~]` | `[~]` | `[x]` | `[ ]` | Vektor 2D lengkap di widget (`dot`, proyeksi, sudut, panjang akar eksak), tetapi **vektor 3D (dot, cross product $\vec{u} \times \vec{v}$, sudut ruang)** belum ada. |
| **SMA** | Kombinatorika, Peluang Binomial, & Teorema Bayes | `[x]` | `[x]` | `[x]` | `[-]` | `[~]` | Tombol `!`, `nCr`, `nPr` ada di tab `f(x)` dan templat `binomial`/`bayes` ada di tab `Templat`; Sektor Latihan (`kombinatorika`) baru menguji faktorial/permutasi/kombinasi (belum Binomial/Bayes). |
| **SMA** | Bilangan Kompleks & Bidang Argand | `[x]` | `[~]` | `[x]` | `[~]` | `[ ]` | Templat `kompleks(...)` tersedia di tab `Templat` Keypad dengan visual Argand + `sub_steps` sekawan, tetapi masih terpisah dari `ExactValue` (belum dipakai di persamaan kuadrat $D < 0$); belum ada di Latihan. |
| **SMA** | Limit Fungsi Aljabar, Trigonometri, & Tak Hingga | `[x]` | `[x]` | `[x]` | `[x]` | `[x]` | Lengkap: tombol `\infty` di tab Kalkulus, normalisasi `lim_{x -> inf}` & `lim(x->inf)`, limit titik + L'Hôpital `0/0` + $\pm\infty$, dan topik latihan `limit_dasar` (limit sepihak $a^+/a^-$ belum ada). |
| **SMA** | Turunan Fungsi & Aplikasi (Garis Singgung, Stasioner) | `[x]` | `[x]` | `[x]` | `[x]` | `[x]` | Lengkap (aturan pangkat/kali/bagi/rantai, `poly_gcd`, garis singgung, titik stasioner + `sub_steps`, latihan `turunan_dasar`). |
| **SMA** | Integral Tak Tentu & Tentu (Dasar, Substitusi) | `[x]` | `[x]` | `[x]` | `[x]` | `[x]` | Lengkap: tombol `\int dx` tak tentu dan `\int_a^b` tentu tersedia di tab Kalkulus, FTC + pergeseran batas + Riemann, latihan `integral_dasar`. |
| **SMA** | Logika Proposisi & Tabel Kebenaran | `[x]` | `[x]` | `[x]` | `[-]` | `[ ]` | Solver + visual tabel kebenaran lengkap dan templat `(p AND q) -> r` tersedia di tab `Templat` Keypad; belum ada di Latihan. |
| **Kuliah** | Teknik Integrasi Lanjut (Parsial, Pecahan Parsial, Subst. Trig) | `[~]` | `[~]` | `[~]` | `[x]` | `[ ]` | **Integral Parsial (LIATE)** sudah lengkap + `sub_steps`; **pecahan parsial (*partial fractions*), substitusi trigonometri, dan integral tak wajar ($\int_1^\infty$)** belum ada. |
| **Kuliah** | Kalkulus Multivariabel (Turunan Parsial, Gradien, Integral Lipat) | `[ ]` | `[~]` | `[ ]` | `[ ]` | `[ ]` | `diff_raw` di Rust sudah bisa menurunkan terhadap 1 variabel sambil menahan variabel lain konstan, tetapi **parser `\partial/\partial x`, vektor gradien $\nabla f$, integral lipat dua, dan plot 3D belum ada**. |
| **Kuliah** | Deret Taylor / Maclaurin & Uji Konvergensi Deret | `[ ]` | `[ ]` | `[ ]` | `[ ]` | `[ ]` | **Belum ada** (yang tersedia saat ini hanya ekspansi `\sum` dan `\prod` berhingga). |
| **Kuliah** | Aljabar Linear Lanjut (Eigen, LU, SVD, Gram-Schmidt) | `[x]` | `[x]` | `[x]` | `[-]` | `[ ]` | Lengkap dengan `sub_steps` (Eigen 2×2 eksak, LU, SVD + $\kappa(A)$, Gram-Schmidt); eigen 3×3 baru numerik; belum ada ruang nol/basis kolom eksplisit dan belum ada di Latihan. |
| **Kuliah** | Persamaan Diferensial Biasa (ODE Orde 1 & 2) | `[x]` | `[~]` | `[x]` | `[x]` | `[ ]` | Tombol `y' =` tersedia di tab Kalkulus, **RK4 numerik + medan arah** lengkap dengan `sub_steps`; **solusi simbolik ODE (terpisah, linear faktor integrasi, orde 2 koefisien konstan)** belum ada. |
| **Kuliah** | Metode Numerik (Newton-Raphson, Biseksi, Regresi) | `[x]` | `[x]` | `[x]` | `[x]` | `[ ]` | Newton-Raphson + grafik pantulan + `sub_steps`, Gauss-Kronrod 15, dan Regresi Polinomial widget sudah ada; belum ada Biseksi/Secant/Simpson terpisah. |
| **Kuliah** | Statistika Inferensial (Normal Z, Uji-t, Regresi) | `[x]` | `[x]` | `[x]` | `[x]` | `[ ]` | Lengkap di 5 widget statistika (`summary`, `normal`, `ttest`, `regression`, `pie`), belum ada Uji Chi-Kuadrat/ANOVA dan belum ada di Latihan. |
| **Kuliah** | Teori Bilangan & Sistem Bilangan (Euclid, ModInv, Biner/Bitwise) | `[x]` | `[x]` | `[x]` | `[-]` | `[~]` | Tombol `egcd` tersedia di tab `f(x)`, `egcd` (Bézout + `sub_steps`), `modinv`, faktorisasi prima, dan Lab Biner/Bitwise lengkap; Sektor Latihan baru mencakup `biner_bitwise`. |

---

## 4. Temuan Paling Krusial & Rencana 3 Rilis Berikutnya

### 4.1 Top 5 Blind Spots (Prioritas Paling Berisiko / Paling Menghambat)

1. **Celah *Discoverability* & Sintaks Tersembunyi di UI (`appTemplate.ts`, `clipboardAndExport.ts`):**
   Mathra sudah punya 15+ solver kuat di Rust (`proglin`, `komposisi`, `invers`, `kompleks`, `binomial`, `bayes`, `himpunan`, `aritmetika`, `horner`, `egcd`, `y' = ...`), tetapi pengguna baru tidak bisa menemukannya dari Keypad karena semuanya memakai sintaks fungsi teks kustom tanpa tombol templat, tanpa *slash-command*/*autocomplete*, dan bahkan tombol `\int` tak tentu serta `\infty` belum ada di tab Kalkulus. Tempel `\begin{cases}...\end{cases}` dari buku/chat juga belum otomatis dikonversi ke `;`.
2. **Bottleneck Solver Persamaan & Pertidaksamaan Non-Kuadrat + Absennya *Domain Constraint* (`equation.rs`, `inequality.rs`, `expr.rs`):**
   Begitu siswa SMA memasukkan persamaan logaritma ($\log_2(x - 1) = 3$), eksponen ($2^{x+1} = 16$), rasional ($\frac{1}{x} + \frac{1}{x+2} = 1$), irasional ($\sqrt{x + 2} = x$), polinomial kubik ($x^3 - 6x^2 + 11x - 6 = 0$), trigonometri ($\sin x = \frac{1}{2}$), atau pertidaksamaan rasional ($\frac{x-1}{x+2} \ge 0$), mesin langsung jatuh ke `NumericRoots` tanpa langkah eksak atau menolak input, karena `equation.rs` berhenti di `QuadPoly`, `expr.rs` belum punya `log_a(b)`, dan belum ada sistem pelacakan syarat domain (numerus $> 0$, penyebut $\neq 0$, akar $\ge 0$) untuk membuang akar palsu.
3. **Utang Monolit Kritis di 4 File Inti (`calculus.rs` 6.886 LOC, `methods.rs` 5.995 LOC, `main.ts` 7.388 LOC, `styles.css` 12.276 LOC):**
   Keempat file ini sudah jauh melewati batas aman keterpeliharaan. Menambah materi SMA–Kuliah baru (misal persamaan log/trigo, pecahan parsial, atau turunan parsial) langsung ke `methods.rs` dan `calculus.rs` akan mempercepat regresi dan memperberat waktu kompilasi inkremental.
4. **Cakupan Uji *Anti-Collision* Belum Menutup 15+ Detektor Prefix (`methods.rs`, `anti_collision_benchmark.rs`):**
   `available_methods` mengandalkan urutan 15+ `if ... return` prefix string sebelum router inti, sementara `anti_collision_benchmark.rs` baru menguji 6 rute inti. Setiap penambahan sintaks baru (seperti `\partial`, `log_a`, atau pertidaksamaan rasional/mutlak umum) berisiko mencuri rute lama secara diam-diam tanpa tertangkap CI.
5. **Studio Grafik Masih Terbatas pada $y = f(x)$ Eksplisit (`plotter.rs`, `panel-graph`):**
   Topik penting SMA–Kuliah seperti Irisan Kerucut ($x^2 + y^2 = 25$, elips, hiperbola), arsiran pertidaksamaan 2D ($y \le 2x + 1$), kurva parametrik/polar, dan grafik fungsi implisit belum bisa digambar di tab Grafik, sehingga membatasi kekuatan visual Mathra dibanding alat grafik modern.

---

### 4.2 Peta 3 Rilis Berikutnya (`v0.2.9`, `v0.2.10`, `v0.3.0`)

Urutan rilis dirancang dari **risiko terendah + pengungkit UX terbesar** terlebih dahulu, diikuti **Architectural Enabler** sebelum ekspansi materi berat agar kode tetap stabil dan bersih.

#### Rilis 1: `v0.2.9` — *Discoverability*, Perapian Router, & Klaster Aljabar/Limit SMA (**Selesai**)
- **Status:** **Selesai di `v0.2.9` (`Mathra-Cosmos-v0.2.9`)**
- **Ringkasan realisasi:**

| Jenis | Lingkup Utama | File Utama yang Disentuh |
| :--- | :--- | :--- |
| **Architectural Enabler** | 1) Matriks `anti_collision_benchmark.rs` diperluas menutup seluruh 16+ rute prefix + Oracle Plug-Back (`math_oracle_invariants.rs`), Parser Fuzz Guard (`parser_fuzz_guard.rs`), KaTeX Strict Gate (`verify_katex_strict.mjs`), Layout Guard `1280x800` & `360x800` (`verify_ui_journeys.mjs`), serta workflow CI otomatis (`.github/workflows/ci.yml`).<br>2) `methods.rs` (5.995 LOC) dipecah menjadi 9 submodul di bawah `crates/mathra-core/src/methods/` (semua < 1.500 LOC) tanpa mengubah API publik.<br>3) Upgrade UX Input: tombol `\int dx` tak tentu, `\infty`, `y' =`, `!`, `nCr`/`nPr`, `egcd`, tab **`Templat`** untuk 23 fungsi kustom, serta normalisasi `\begin{cases}...\end{cases}` $\to$ `;` dan `lim_{x -> inf}` / `lim(x->inf)` $\to$ `\lim_{x \to \infty}`. | `crates/mathra-core/src/methods/`, `crates/mathra-core/tests/{anti_collision_benchmark.rs, math_oracle_invariants.rs, parser_fuzz_guard.rs}`, `.github/workflows/ci.yml`, `app/src/ui/{appTemplate.ts, keypadTemplates.ts}`, `app/src/io/clipboardAndExport.ts`, `app/src/main.ts` |
| **Curriculum Cluster** | 1) **Pertidaksamaan Berantai & Rasional** ($a < bx + c \le d$ dan $\frac{P(x)}{Q(x)} \;\text{op}\; c$) dengan syarat domain $Q(x) \neq 0$, kutub terbuka, garis bilangan 3+ titik kritis, dan `sub_steps` titik uji.<br>2) **Polinomial Derajat 3–4 Eksak (Teorema Akar Rasional + Deflasi Horner)** dengan `sub_steps` uji $P(r)=0$ dan baris Horner.<br>3) **Sektor Latihan (+2 topik baru, total 14 topik):** `pertidaksamaan` dan `limit_dasar`. | `crates/mathra-core/src/inequality.rs`, `crates/mathra-core/src/equation.rs`, `crates/mathra-core/src/methods/polynomial.rs`, `crates/mathra-core/src/generator/topics/{pertidaksamaan.rs, limit_dasar.rs}`, `app/src/ui/practiceSector.ts` |

---

#### Rilis 2: `v0.2.10` — *Domain Tracking*, Logaritma Basis Sebarang, & Klaster Eksponen/Log/Trigo SMA
- **Alasan urutan:** Setelah `methods.rs` modular dan anti-collision terkunci, kita memasang fondasi *Domain Constraint* dan parser `log_a(b)` / solusi periodik agar seluruh klaster Eksponen–Logaritma–Trigonometri SMA menjadi 100% eksak tanpa akar palsu.
- **Estimasi risiko teknis:** **Sedang**

| Jenis | Lingkup Utama | File Utama yang Disentuh |
| :--- | :--- | :--- |
| **Architectural Enabler** | 1) Tambahkan dukungan parser & evaluator eksak untuk `log_a(b)` (`\log_{a}(b)`) dan fungsi sekunder `sec`, `csc`, `cot` di `expr.rs`.<br>2) Tambahkan tipe `DomainConstraint` ringan di `equation.rs` / `inequality.rs` untuk memverifikasi numerus $> 0$, penyebut $\neq 0$, dan radikan $\ge 0$ (memfilter akar palsu otomatis + menampilkannya di `sub_steps`).<br>3) Tambahkan varian `EquationOutcome::Periodic` untuk himpunan solusi trigonometri ($x = \alpha + 2k\pi$ / $+ k \cdot 360^\circ$).<br>4) Pecah `calculus.rs` (6.886 LOC) menjadi `calculus/{mod.rs, simplify.rs, diff.rs, integrate.rs, limit.rs, visual.rs}`. | `crates/mathra-core/src/expr.rs`, `crates/mathra-core/src/equation.rs`, `crates/mathra-core/src/calculus.rs` -> `calculus/` |
| **Curriculum Cluster** | 1) **Persamaan Eksponen, Logaritma, & Irasional Eksak** (misal $2^{2x-1} = 32$, $\log_2(x - 1) + \log_2(x + 1) = 3$, $\sqrt{2x + 3} = x$) lengkap dengan `sub_steps` *Show-Before-Eval* dan uji syarat domain.<br>2) **Persamaan Trigonometri Dasar** ($\sin(ax + b) = c$, $\cos(ax + b) = c$, $\tan(ax + b) = c$ pada sudut istimewa) lengkap dengan `sub_steps` kuadran dan solusi periodik.<br>3) **Sektor Latihan (+2 topik baru):** `barisan_deret` (Aritmetika & Geometri) dan `trigonometri_dasar` (Sudut Istimewa & Persamaan Dasar). | `crates/mathra-core/src/equation.rs`, `crates/mathra-core/src/methods/`, `crates/mathra-core/src/generator/topics/{barisan_deret.rs, trigonometri_dasar.rs}` |

---

#### Rilis 3: `v0.3.0` — Studio Grafik Implisit/Irisan Kerucut & Klaster Kalkulus Kuliah
- **Alasan urutan:** Lompatan arsitektur terbesar (grafik implisit + modularisasi frontend `main.ts` & `styles.css` + teknik kalkulus kuliah) ditempatkan pada minor version `v0.3.0` setelah seluruh fondasi kurikulum SMA tuntas.
- **Estimasi risiko teknis:** **Tinggi** (melibatkan renderer plotter implisit *marching squares*, modularisasi `main.ts`/`styles.css`, dan algoritma integrasi pecahan parsial + turunan parsial)

| Jenis | Lingkup Utama | File Utama yang Disentuh |
| :--- | :--- | :--- |
| **Architectural Enabler** | 1) **Plotter Implisit & Arsiran Pertidaksamaan 2D** di `plotter.rs` (*marching squares* adaptif ringan untuk $F(x, y) = 0$ dan $F(x, y) \le 0$) + dukungan di Studio Grafik (`panel-graph`).<br>2) **Parser `\frac{\partial}{\partial x}`** di `calculus/mod.rs` yang memanfaatkan `diff_raw` multi-variabel yang sudah ada.<br>3) Pecah monolit frontend `main.ts` (7.388 LOC) ke modul terpisah (`boardController.ts`, `graphController.ts`, `cardActions.ts`) dan pecah `styles.css` (12.276 LOC) per domain via Vite CSS imports. | `crates/mathra-core/src/plotter.rs`, `crates/mathra-core/src/calculus/`, `app/src/main.ts`, `app/src/canvas3Layer.ts`, `app/src/styles/` |
| **Curriculum Cluster** | 1) **Irisan Kerucut 2D** (Lingkaran, Elips, Parabola, Hiperbola: ubah bentuk umum ke bentuk baku lewat melengkapkan kuadrat + `sub_steps`, pusat, jari-jari/fokus, dan plot langsung di Studio Grafik implisit).<br>2) **Teknik Integrasi Pecahan Parsial & Limit Sepihak** ($\int \frac{px + q}{(x - a)(x - b)}\,dx$ dengan `sub_steps` penentuan koefisien $A, B$, serta $\lim_{x \to a^+ / a^-}$).<br>3) **Turunan Parsial & Gradien $\nabla f(x, y)$** lengkap dengan `sub_steps` aturan menahan variabel lain konstan.<br>4) **Sektor Latihan (+2 topik baru):** `matriks_invers_eigen` (Invers & Eigen 2×2) dan `fungsi_komposisi_invers`. | `crates/mathra-core/src/calculus/`, `crates/mathra-core/src/geometry.rs`, `crates/mathra-core/src/generator/topics/{matriks_invers_eigen.rs, fungsi_komposisi_invers.rs}` |
