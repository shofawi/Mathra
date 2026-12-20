# Mathra v0.3.2: Peta Kurikulum, Audit Arsitektur, & Utang Teknis

Dokumen ini merupakan hasil audit faktual berbasis kode terhadap repositori Mathra pada rilis `v0.3.2` (`Mathra-Cosmos-v0.3.2 · Cosmos Prover`). Seluruh status di bawah diverifikasi langsung terhadap `crates/mathra-core/src/` dan `app/src/`.

---

## 1. Inventarisasi Arsitektur & Utang Teknis (`mathra-core` & `app/src`)

### 1.1 Inventarisasi Solver & Router Aktif (`crates/mathra-core/src/`)

| Modul | Domain / Solver Aktif | Output & Visual | `Dari mana?` (`sub_steps`) |
| :--- | :--- | :--- | :--- |
| `methods/` (12 submodul, semua < 1.500 LOC) | Router modular (`router/` 4 submodul), KABATAKU & FPB (`arithmetic.rs`), Kuadrat & Linear (`algebra.rs`), Polinomial Horner (`polynomial.rs`), Determinan 2×2 & Sarrus 3×3 & Invers Adjoin 2×2 (`matrix.rs`), Operasi dasar/akar/pangkat/log/persen (`spotlight.rs`), Faktorial/Sengkedan/Deret/Lingkaran Satuan (`discrete_trig.rs`), tipe bersama (`mod.rs`), dan unit test (`tests.rs`) | `StepsList`, `MatrixVisual`, Spotlight SVG | Kuadrat (Faktor, Melengkapkan), Linear mentah & simetri, Polinomial Derajat 3–4 (Horner), KABATAKU Pecahan, Sarrus 3×3, Invers Adjoin 2×2, `sqrt_simplify`, `exp_laws`, `log_laws` |
| `calculus/` (12 submodul, semua < 1.500 LOC) | Kueri (`query.rs`), simplifier & `poly_gcd` (`simplify.rs`), turunan ke-1/ke-2 & stasioner (`diff.rs`), turunan parsial & vektor gradien $\nabla f$ (`partial.rs`), integral tak tentu Direct/Invers Trig/Substitusi/Parsial LIATE (`integrate_symbolic.rs`), dekomposisi pecahan parsial (`partial_fractions.rs`), integral tentu prioritas FTC + *Plan Propagation* + `integral_substeps.rs` + Gauss-Kronrod 15 + Riemann (`integrate_definite.rs`), limit 2 sisi, sepihak ($a^+/a^-$), L'Hôpital, & $\pm\infty$ (`limit.rs`), visual SVG trace (`visual.rs`), `mod.rs`, dan `tests.rs` | `IntegralVisual` (kurva singgung, stasioner, Riemann, limit), `StepsList` | Turunan (bagi, kali, rantai, `sec`/`csc`/`cot`, `log_a`, parsial, gradien), Integral Tentu FTC, Parsial & Pecahan Parsial, Limit L'Hôpital & Sepihak, Titik Stasioner |
| `conic/` (2 submodul, semua < 1.500 LOC) | Klasifikasi irisan kerucut 2D $Ax^2 + Cy^2 + Dx + Ey + F = 0$ (`mod.rs`), solver eksak Lingkaran, Elips, Hiperbola, Parabola horizontal/vertikal, serta kasus degenerat/himpunan kosong (`solvers.rs`) | `StepsList` + `Plot di Grafik` implisit | Melengkapkan kuadrat, pusat/puncak, fokus $c$, eksentrisitas $e$, asimtot, dan garis direktriks |
| `equation/` (6 submodul, semua < 1.500 LOC) | Linear 1 variabel, Kuadrat eksak (`ExactValue` radikal + Rumus ABC), Polinomial Derajat 3–4 eksak (`poly.rs`: Teorema Akar Rasional + Deflasi Horner), Persamaan Eksponen & Logaritma basis sebarang (`exp_log.rs`), Persamaan Irasional & Trigonometri periodik (`radical_trig.rs`), pelacakan syarat domain & penyaring akar palsu (`domain.rs`), `mod.rs`, dan `tests.rs` | `EquationOutcome` (termasuk `Periodic` & `DomainConstraint`), `StepsList` | Kuadrat ABC, Polinomial Derajat 3–4 Horner, Eksponen, Logaritma (uji numerus $> 0$), Irasional (uji akar palsu), Trigonometri kuadran & solusi periodik |
| `system.rs` | SPLDV (Eliminasi, Substitusi, Campuran, Cramer, Gauss-Jordan), SPLTV 3×3 (Cramer, Gauss-Jordan), RREF Matriks, Isolasi variabel | `AlgebraVisual` (SPLDV/SPLTV/OBE) | Eliminasi, Substitusi, Campuran, Cramer 2×2 & 3×3, OBE Gauss-Jordan/RREF |
| `inequality.rs` | Pertidaksamaan Linear, Berantai ($a < bx + c \le d$), Kuadrat, dan Rasional ($\frac{P(x)}{Q(x)} \;\text{op}\; c$ dengan syarat domain $Q(x) \neq 0$), garis bilangan 1 hingga 4 titik kritis | `InequalityVisual` | Berantai (pembagian pecahan/pembalikan tanda), Kuadrat & Rasional (pembuat nol, kutub penyebut terbuka, uji tanda titik sampel per selang) |
| `linalg.rs` | Nilai Eigen 2×2 (eksak + kompleks) & $n \times n$ (numerik), Dekomposisi LU (`PA = LU`), SVD + Rank + Bilangan Kondisi $\kappa(A)$, Modified Gram-Schmidt | `StepsList` | Nilai Eigen 2×2, Gram-Schmidt (dot, proyeksi, norma), SVD $\kappa(A)$ |
| `ode_num.rs` | ODE Orde 1 (Runge-Kutta RK4 + medan arah), Akar Non-Linear (Newton-Raphson + grafik pantulan), Uji-t 1 Sampel | `IntegralVisual` (`OdeRk4Field`, `NewtonBounce`) | RK4 (5 baris $k_1 \dots k_4$ + rata-rata), Newton-Raphson (3 baris/iterasi) |
| `number_theory.rs` | Faktorisasi Prima (Pohon Faktor), Algoritma Euclid Diperluas (`egcd` / Bézout), Invers Modulo (`modinv`), Faktorial, `ncr`, `npr` | `AlgebraVisual` (`FactorTree`, `EuclidLadder`) | Substitusi balik identitas Bézout pada `egcd` |
| `senior_high.rs` (1.440 LOC) & `proglin/` (4 submodul, semua < 1.500 LOC) | Program Linear 2D eksak (`proglin/`: Uji Titik Pojok & Garis Selidik, daerah kosong/tak terbatas/solusi berganda, variabel bebas), Fungsi Komposisi & Invers (`komposisi`, `invers`), Bilangan Kompleks & Bidang Argand (`kompleks`), Binomial & Teorema Bayes (`binomial`, `bayes`) | `HumanVisual` / SMA SVG + `Lihat Daerah di Grafik ↗` | Uji titik pojok & garis selidik Proglin, substitusi Komposisi & Invers, perkalian sekawan & modulus Kompleks, faktor Binomial & cabang Bayes |
| `proof/` (4 submodul, semua < 1.000 LOC) | Pembuktian identitas simbolik (`buktikan(lhs, rhs)`): aljabar, trigonometri (Pythagoras, sudut rangkap, kebalikan), rasional/akar dengan status `Terbukti`, `Terbantahkan` (counterexample), dan `Cocok secara numerik` | `StepsList` + kartu `Buktikan` | Transformasi ruas demi ruas dan contoh penyangkal numerik |
| `piecewise/` (4 submodul, semua < 1.000 LOC) | Analisis Fungsi Sebagian (`piecewise(...)` 2–8 cabang + `jika(f(x)=piecewise(...), f(c))`): interval eksak `RBig`, evaluasi titik, deteksi irisan domain, dan uji kontinuitas batas | `StepsList` + kartu `Fungsi Sebagian` + `Lihat di Grafik ↗` (`●`/`○`) | Limit kiri, limit kanan, dan nilai titik di setiap batas |
| `human_methods.rs` | Horner (`horner` / bagi polinomial), Segitiga Pascal `(u+v)^n`, Nilai Mutlak linear `\|ax+b\| op c`, Barisan/Deret (`aritmetika`, `geometri`, `deret`, termasuk deret geometri tak hingga $S_\infty = \frac{a}{1-r}$ saat $\|r\| < 1$), Tabel Kebenaran Logika | `HumanVisual` (tabel/busur/pohon) | Deret geometri tak hingga ($S_\infty$, syarat $\|r\| < 1$) + visual mandiri |
| `junior_high.rs` & `elementary.rs` | Himpunan/Venn, Transformasi Geometri 2D, Sudut Lingkaran & Kesebangunan; Perbandingan & Skala, Sudut Jam, Diagram Lingkaran SD, Perkalian Kisi (*Lattice*) | Visual SVG mandiri | Visual mandiri |
| `stats.rs`, `geometry.rs`, `units.rs`, `radix.rs`, `plotter/` (4 submodul, semua < 1.500 LOC) | Statistik Welford, Box Plot, Histogram, Distribusi Normal, Regresi Polinomial; Vektor & Segmen 2D; Konversi & Hitung Satuan SI; Biner/Oktal/Heksa & Bitwise; Plotter eksplisit `f(x)` (`explicit.rs`) + implisit *marching squares* $F(x,y)=0$ & arsiran pertidaksamaan 2D (`implicit.rs`) | Widget interaktif & Tab Grafik (eksplisit, implisit, arsiran 2D) | Widget interaktif |
| `conditional/` (4 submodul, semua < 1.500 LOC) | Mesin `jika(...)` multi-jalur: identitas resiprokal/simetris/blok/rasio (`identities.rs`, termasuk catatan domain $\mathbb{C}$), substitusi berantai $\pm$ dengan filter domain & cabang aproksimasi `\approx` bebas pecahan palsu (`branching.rs`), parser & utilitas (`mod.rs`), unit test (`tests.rs`) | `StepsList`, kartu Papan `Jika`/`Cari` | Penjabaran identitas kuadrat/kubik, cek diskriminan kompleks, rincian cabang sah & cabang gugur |
| `ellipsis_series.rs` (840 LOC) | Deret bertitik tiga eksplisit (`...`, `…`, `\dots`, `\cdots`, `\ldots`): teleskopik (termasuk $d > 1$), aritmetika Gauss (naik & turun), geometri berhingga dengan batas anti-OOM | `StepsList` | Pecahan parsial saling mencoret, jumlah suku $n = \frac{u_n - u_1}{b} + 1$, pasangan ujung Gauss |
| `shortcuts/` (5 submodul, semua < 1.500 LOC) | 12 trik hitung cepat TIU/UTBK/Sekolah berdampingan dengan cara standar: eksponen basis sama (termasuk `2^200 + 2^200`), selisih kuadrat, pemisalan berdekatan, kuadrat sempurna, distributif (`algebraic.rs`); kali 11, puluhan sama satuan 10/akhiran 5, nilai tengah, Nikhilam 100/1000, kompensasi 99/9-9-9-10, $\times/\div 5,25,125$, persen TIU & komutatif (`mental_arith.rs`); akar bersarang ganda (`UBig::sqrt`) & blok digit $\sqrt{n}$/$\sqrt[3]{n}$ (`radicals.rs`); dispatcher (`mod.rs`) & `tests.rs` | `StepsList` (prioritas #1 bersama metode standar) | Peringatan miskonsepsi eksponen, *carry*/pinjam Nikhilam & kali 11, pecahan istimewa TIU, uji $d(d+1)$ & pasangan digit kubik |
| `generator/` (20 topik) | `kabataku`, `pecahan`, `linear`, `kuadrat`, `spldv`, `eksponen_log`, `turunan_dasar`, `biner_bitwise`, `integral_dasar`, `matriks_det`, `kombinatorika`, `statistika_dasar`, `pertidaksamaan`, `limit_dasar`, `barisan_deret`, `trigonometri_dasar`, `matriks_invers_eigen`, `fungsi_komposisi_invers`, `aljabar_hots`, `hitung_cepat_tiu` | Sektor Latihan (Orbital/Dual-Hub) + `Buka di Papan ↗` | Terhubung ke solver Papan Utama |

---

### 1.2 Audit Kesiapan AST, `ExactValue`, & Simplifier Inti (Bottleneck Ekspansi)

1. **Multi-Variabel & Turunan Parsial (`expr.rs`, `calculus/partial.rs`):**
   - **Kemajuan `v0.3.0`:** Parser dan solver penuh untuk turunan parsial (`\frac{\partial}{\partial x}`, `\frac{\partial}{\partial y}`, `partial(f, x)`) serta vektor gradien (`\nabla f`, `grad(f)`) 2D/3D kini aktif di `calculus/partial.rs` dengan urutan variabel kanonis (`x, y, z, ...`), `sub_steps`, dan output `StepsList` bersih tanpa fallback rusak.
   - **Bottleneck tersisa:** Integral lipat dua/tiga dan plot permukaan 3D $z = f(x, y)$ belum tersedia.
2. **Nilai Mutlak & Fungsi Bersyarat / Piecewise (`expr.rs`, `piecewise/`, `human_methods.rs`):**
   - **Kemajuan `v0.3.2`:** Modul `piecewise/` kini menangani fungsi sebagian 2–8 cabang lengkap dengan interval `RBig`, evaluasi titik, uji kontinuitas batas, dan plot grafik domain terbatas dengan titik penuh (`●`) serta kosong (`○`).
   - **Bottleneck tersisa:** `Expr` inti belum memiliki varian `Piecewise` bawaan untuk integrasi/turunan langsung, dan solver nilai mutlak di `human_methods.rs` masih terbatas pada bentuk tunggal `|ax + b| op c`.
3. **Persamaan Transendental & Solusi Periodik Trigonometri (`equation/`, `expr.rs`, `exact.rs`):**
   - **Kemajuan `v0.2.10`:**
     * Parser, evaluator eksak, turunan, dan pretty-printer kini mendukung **`log_a(b)`** (`\log_{a}(b)`, basis sebarang rasional eksak) dan fungsi sekunder trigonometri **`sec`, `csc`, `cot`**.
     * `equation/` kini memiliki **`DomainConstraint`** (`equation/domain.rs`), **`EquationOutcome::Periodic`**, serta solver eksak untuk **persamaan eksponen, persamaan logaritma (termasuk saringan numerus $> 0$), persamaan irasional (saringan akar palsu), dan persamaan trigonometri dasar** (solusi periodik RAD/DEG + `sub_steps`).
   - **Bottleneck tersisa:** Persamaan rasional umum ($\frac{1}{x} + \frac{1}{x+2} = 1$), persamaan transendental campuran ($e^x = x + 2$), fungsi hiperbolik (`sinh`, `cosh`, `tanh`), serta penyatuan bilangan kompleks ke dalam `ExactValue` (`exact.rs` masih terpisah dari `ExactComplex` di `senior_high.rs`).
4. **Pelacakan Syarat Domain (*Domain Constraint Tracking*):**
   - **Kemajuan `v0.2.10`:** `DomainConstraint` terpadu kini aktif di `equation/` (menyaring numerus $\log/\ln > 0$, basis $> 0 \land \neq 1$, dan radikan akar genap $\ge 0$ beserta catatan penolakan akar palsu di `sub_steps`) melengkapi syarat penyebut $Q(x) \neq 0$ di `inequality.rs`.
   - **Bottleneck tersisa:** Belum menyentuh pertidaksamaan logaritma/irasional maupun penyederhanaan domain global lintas langkah kalkulus.
5. **Pertidaksamaan Irasional & Derajat Tinggi (`inequality.rs`):**
   - **Kemajuan `v0.2.9`:** `inequality.rs` menangani pertidaksamaan linear, berantai ($a < bx + c \le d$), kuadrat, dan rasional ($\frac{P(x)}{Q(x)} \;\text{op}\; c$ berderajat $\le 2$).
   - **Bottleneck tersisa:** Pertidaksamaan irasional ($\sqrt{x + 2} < x$), logaritma, dan polinomial derajat $\ge 3$ belum ditangani.
6. **Integral Lanjutan & Limit Sepihak (`calculus/`):**
   - **Kemajuan `v0.3.0`:** `AntiderivPlan::PartialFractions` (`calculus/partial_fractions.rs`) kini menyelesaikan integral pecahan parsial eksak (2 atau 3 faktor linear berbeda, faktor linear berulang, dan pecahan tak sejati dengan pembagian polinomial lebih dulu) baik tak tentu maupun tentu (FTC + `sub_steps`). `calculus/limit.rs` juga mendukung limit sepihak ($a^+$ dan $a^-$) untuk nilai mutlak, asimtot vertikal ($\pm\infty$), dan batas domain real (`sqrt`, `ln`).
   - **Bottleneck tersisa:** Substitusi trigonometri ($\sqrt{a^2 - x^2}$), penyebut kuadrat tak terfaktor ($x^2 + bx + c$ dengan $D < 0$), dan integral tak wajar ($\int_1^{\infty} \frac{1}{x^2}\,dx$) belum ditangani.

---

### 1.3 Audit Ukuran File (LOC), Monolit, & Risiko *Router Collision*

Total kode sumber: **`crates/mathra-core/src/` = 73.145 LOC** (100 file), **`app/src/` = 47.513 LOC TS (72 file) + 14.219 LOC CSS (16 file)**.

#### File Monolit (> 1.500 LOC) — Terkunci *Zero-Growth Ratchet*

*(Catatan modularisasi: seluruh modul inti dan modul baru dijaga otomatis oleh **LOC Guard <= 1.500 LOC** di `frontend_unit_tests.mjs`, termasuk `methods/router/`, `proglin/`, `proof/`, `piecewise/`, `calculus/`, `equation/`, `conditional/`, `shortcuts/`, `plotter/`, `conic/`, `senior_high.rs` 1.440 LOC, `canvas3Layer.ts` 1.446 LOC, `app/src/controllers/`, dan `app/src/styles/` 16 berkas. Hanya 8 berkas warisan di bawah yang diizinkan > 1.500 LOC dengan plafon ratchet nol-pertumbuhan.)*

| Lokasi | File | LOC | Masalah Modularitas |
| :--- | :--- | ---: | :--- |
| Rust | `crates/mathra-core/src/expr.rs` | 4.890 | Menggabungkan AST, tokenizer, parser LaTeX/MathLive (termasuk `log_a(b)`, `sec`/`csc`/`cot`, `cbrt`, `root`), pretty-printer, evaluator eksak & `f64`, serta ekstraktor pola (`extract_log_law`, `extract_exponent_law`, dll.). |
| Rust | `crates/mathra-core/src/system.rs` | 2.519 | Parser SPLDV/SPLTV, solver RREF, 5 generator metode, dan builder visual. |
| Rust | `crates/mathra-core/src/inequality.rs` | 2.372 | Mencakup linear, berantai, kuadrat, dan rasional beserta `Poly2`/`RatPoly2`; kandidat split ringan saat perluasan irasional/derajat tinggi. |
| Rust | `crates/mathra-core/src/human_methods.rs` | 2.043 | 5 metode independen (Horner, Pascal, Nilai Mutlak, Barisan/Deret + $S_\infty$, Tabel Kebenaran) plus dispatcher sekolah. |
| Frontend | `app/src/explainer.ts` | 4.657 | Menggabungkan 10+ engine visual Spotlight SD–SMP (Porogapit, Bersusun, Pecahan, Akar, Pangkat, Log, Faktorial, Deret). |
| Frontend | `app/src/ui/practiceSector.ts` | 3.608 | Tata letak orbital, fisika probe, kamera 2-layer, callout bubble, keypad latihan, dan evaluasi dalam 1 file. |
| Frontend | `app/src/svg/algebraMatrix.ts` | 1.903 | Renderer SVG aljabar, matriks, pertidaksamaan, SPLDV/SPLTV, dan Euclid. |
| Frontend | `app/src/bridge.ts` | 1.775 | Tipe kontrak IPC penuh dan wrapper Tauri/web fallback. |

#### Status Pengamanan *Router Collision* & Jaring Verifikasi (`v0.3.2`)
- Suite `crates/mathra-core/tests/anti_collision_benchmark.rs` menutup **seluruh 18+ detektor prefix sekolah/human** beserta kasus batas (`proglin`, `buktikan`, `piecewise`, `jika(...)`, deret elipsis `...`, `komposisi`, `invers`, `bayes`, `kompleks`, `binomial`, 12 trik hitung cepat TIU/UTBK, dan seluruh rute persamaan/kalkulus/irisan kerucut).
- Jaring verifikasi berlapis di `.github/workflows/ci.yml`: **244 tes Rust** termasuk Universal Pedagogical Output Linter (detektor rantai `=` keliru, anti-false-precision `\approx`, dan format guard), **67 unit test frontend** + **LOC Guard & zero-growth ratchet**, **KaTeX Strict Gate** (8.589 cek di 368 output solver & 120 soal latihan, 0 error), **Smoke Benchmark 80 kartu** (`p95 ~1,5 ms`), serta **Chromium CDP Golden Journeys + Visual Widget Geometry Sweep Layar Penuh `150%`** (`1280×800` & `360×800`) dan Guard Retensi Kartu.
- Catatan tersisa: bentuk nilai mutlak berskala/ganda seperti `2|x - 3| < 5` atau `|x - 1| + |x + 2| = 5` masih menunggu perluasan solver nilai mutlak.

---

## 2. Audit UX Input, Studio Grafik, & Sektor Latihan (`app/src/`)

### 2.1 Kesenjangan Papan Utama vs. Sektor Latihan (20 Topik)
Sektor Latihan kini memiliki **20 topik** berbasis *backward generation* di `crates/mathra-core/src/generator/topics/`:
`kabataku`, `pecahan`, `linear`, `kuadrat`, `spldv`, `eksponen_log`, `turunan_dasar`, `biner_bitwise`, `integral_dasar`, `matriks_det`, `kombinatorika`, `statistika_dasar`, `pertidaksamaan`, `limit_dasar`, `barisan_deret`, `trigonometri_dasar`, `matriks_invers_eigen`, `fungsi_komposisi_invers`, **`aljabar_hots`**, dan **`hitung_cepat_tiu`**.

**Topik prioritas berikutnya yang solver Papan Utama-nya sudah matang & siap dibuatkan generator konstruktif mundur:**
1. **Irisan Kerucut 2D (`conic/`):** Konstruksi mundur lingkaran, elips, hiperbola, dan parabola dari pusat/puncak, jari-jari, atau fokus bulat bersih.
2. **Bilangan Kompleks & Peluang Binomial/Bayes (`senior_high.rs`):** Siap langsung dibuatkan *backward generator* eksak berbasis `RBig`.
3. **Polinomial & Teorema Sisa / Horner (`equation/poly.rs`, `human_methods.rs`):** Konstruksi mundur dari faktor akar rasional bulat $(x - r_1)(x - r_2)(x - r_3)$.
4. **Turunan Parsial & Gradien (`calculus/partial.rs`):** Polinomial 2 variabel dengan turunan parsial dan gradien evaluasi di titik $(x_0, y_0)$.

### 2.2 Status *Discoverability* & Normalisasi Input (`v0.3.2`)
1. **Composer Multi-Baris Ergonomis & Keypad 6 Tab (`composerModel.ts`, `composerController.ts`, `appTemplate.ts`, `keypadTemplates.ts`):**
   - Composer menyediakan kotak soal lebar penuh, zoom `A−` / `A+` (tersimpan di `localStorage`), mode fokus (`⤢`), tombol `+ Baris` (menyusun sistem tanpa `;`), tombol `+ Cari nilai` (hingga 8 target untuk `jika(...)`), deteksi otomatis **Proglin (`Maks`/`Min`)**, **Buktikan**, dan **Fungsi Sebagian**, serta panel `⌨ abc` bawaan Latin & Yunani yang mencegah keyboard ganda di Android tanpa mengganggu keyboard fisik desktop.
   - Dilengkapi tombol inti Kalkulus & aljabar termasuk `\int dx`, `\infty`, `y' =`, `∂/∂x`, `∂/∂y`, `∇f`, `!`, `nCr`, `nPr`, dan `egcd`.
   - Tab ke-6 **`Templat`** menyediakan pencarian cepat + filter jenjang (`SD`, `SMP`, `SMA`, `Kuliah`) untuk **46** templat cepat (termasuk Proglin, `buktikan(...)`, `piecewise(...)`, `jika(...)`, deret elipsis, dan trik hitung cepat TIU/UTBK).
   - Celah tersisa: belum ada *inline autocomplete* saat mengetik langsung di `math-input`.
2. **Normalisasi `clipboardAndExport.ts`:**
   - Kini mendukung pembatas `$...$`/`$$...$$`, array matriks `[[...]]`, simbol Unicode (`×`, `÷`, `−`, `²`), `\begin{cases}...\end{cases}` $\to$ `;`, limit teks polos & sepihak (`lim_{x -> 2+}`, `lim_{x -> 3-}`, `lim_{x -> inf}`), `log_a(b)`, `sec`/`csc`/`cot`, serta notasi turunan parsial/gradien (`∂/∂x`, `\partial/\partial y`, `∇`) dengan guard ketat untuk JSON dan `d/dx`.
   - **Yang belum dinormalisasi:** notasi turunan aksen `f'(x)` dari salin-tempel web.
3. **Status Studio Grafik (`panel-graph`, `plotter/`, `implicitPlot.ts`):**
   - Kini mendukung grafik eksplisit $y = f(x)$ (slider parameter, deteksi akar/perpotongan, trace, titik `A·B`, vektor 2D), **kurva implisit $F(x, y) = 0$** (lingkaran, elips, hiperbola, parabola, dan kurva non-linear), **arsiran pertidaksamaan 2D** ($y \le 2x + 1$, $x^2 + y^2 \le 9$, garis batas solid/putus-putus), preset cepat, serta aksi `Plot di Grafik` langsung dari kartu Papan.
   - **Belum didukung:** kurva parametrik $(x(t), y(t))$, koordinat polar $r(\theta)$, dan plot permukaan 3D $z = f(x, y)$.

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
| **SMP** | Pertidaksamaan Linear 1 Variabel (PtLSV) | `[x]` | `[x]` | `[x]` | `[x]` | `[x]` | Lengkap (1 operator & berantai `a < bx + c <= d`, garis bilangan, arsiran 2D di Studio Grafik, `sub_steps`, dan topik latihan `pertidaksamaan`). |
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
| **SMA** | Program Linear 2 Variabel (DHP & Titik Pojok) | `[x]` | `[x]` | `[x]` | `[x]` | `[ ]` | Lengkap end-to-end: toggle `Maks`/`Min` di Composer, solver eksak `RBig` (Titik Pojok & Garis Selidik, daerah kosong/tak terbatas/solusi berganda, variabel bebas) di `proglin/`, serta tombol `Lihat Daerah di Grafik ↗` ke Studio Grafik 2D; belum ada di Sektor Latihan. |
| **SMA** | Eksponen & Logaritma (Sifat & Persamaan) | `[x]` | `[x]` | `[x]` | `[x]` | `[x]` | Lengkap: `log_a(b)` basis sebarang eksak, `exp_laws`/`log_laws`, solver eksak persamaan eksponen & logaritma beserta `DomainConstraint` numerus $> 0$ & penyaringan akar palsu di `sub_steps`, serta topik latihan `eksponen_log`. |
| **SMA** | Persamaan Irasional (Bentuk Akar) | `[x]` | `[x]` | `[x]` | `[x]` | `[ ]` | Solver eksak bentuk akar ($\sqrt{ax+b} = c$, $\sqrt{ax+b} = px+q$, $\sqrt{u} = \sqrt{v}$) dengan syarat radikan $\ge 0$ & uji akar palsu di `sub_steps`; belum ada topik latihan khusus irasional. |
| **SMA** | Fungsi Komposisi & Fungsi Invers | `[x]` | `[~]` | `[x]` | `[~]` | `[x]` | Templat `komposisi(...)`/`invers(...)` tersedia di tab `Templat` Keypad dan kini tercakup di Sektor Latihan (`fungsi_komposisi_invers`); invers baru mendukung bentuk linear & pecahan linear (belum kuadrat/akar/eksponen). |
| **SMA** | Barisan & Deret (Aritmetika, Geometri, $S_\infty$, Sigma) | `[x]` | `[x]` | `[x]` | `[-]` | `[x]` | Lengkap: templat `aritmetika`/`geometri`/`deret` + deret geometri tak hingga $S_\infty = \frac{a}{1-r}$ (syarat $\|r\| < 1$ + `sub_steps`), `\sum` di Kalkulus, dan topik latihan `barisan_deret`. |
| **SMA** | Trigonometri (Sudut Istimewa, Sekunder, Persamaan, Pembuktian) | `[x]` | `[x]` | `[x]` | `[x]` | `[x]` | Lengkap untuk sudut istimewa, `sec`/`csc`/`cot`, Lingkaran Satuan, persamaan trigonometri dasar (`EquationOutcome::Periodic`, RAD/DEG), pembuktian identitas via `buktikan(...)` (`proof/`), dan topik latihan `trigonometri_dasar`. |
| **SMA** | Polinomial (Horner, Teorema Sisa, Pemfaktoran) | `[x]` | `[x]` | `[x]` | `[x]` | `[ ]` | Horner, Segitiga Pascal, dan pemfaktoran persamaan derajat 3–4 berakar rasional (Teorema Akar Rasional + Deflasi Horner + `sub_steps`) sudah lengkap; pembagi kuadrat dan topik latihan polinomial belum ada. |
| **SMA** | Irisan Kerucut (Lingkaran, Elips, Parabola, Hiperbola) | `[x]` | `[x]` | `[x]` | `[x]` | `[ ]` | Lengkap di Papan (`conic/`: bentuk baku melengkapkan kuadrat, pusat/puncak, jari-jari, fokus, eksentrisitas, asimtot, direktriks + `sub_steps`), 4 templat Keypad, dan plot langsung di Studio Grafik implisit; belum ada topik latihan khusus irisan kerucut. |
| **SMA** | Matriks (Operasi, Determinan 2×2/3×3, Invers 2×2/3×3) | `[x]` | `[x]` | `[x]` | `[-]` | `[x]` | Determinan 2×2/3×3, Invers Adjoin 2×2, dan OBE RREF lengkap dengan `sub_steps`; Sektor Latihan mencakup determinan (`matriks_det`) dan invers 2×2 (`matriks_invers_eigen`); invers 3×3 langkah adjoin/kofaktor belum terpisah dari RREF. |
| **SMA** | Vektor 2D & 3D | `[~]` | `[~]` | `[~]` | `[x]` | `[ ]` | Vektor 2D lengkap di widget (`dot`, proyeksi, sudut, panjang akar eksak), tetapi **vektor 3D (dot, cross product $\vec{u} \times \vec{v}$, sudut ruang)** belum ada. |
| **SMA** | Kombinatorika, Peluang Binomial, & Teorema Bayes | `[x]` | `[x]` | `[x]` | `[-]` | `[~]` | Tombol `!`, `nCr`, `nPr` ada di tab `f(x)` dan templat `binomial`/`bayes` ada di tab `Templat`; Sektor Latihan (`kombinatorika`) baru menguji faktorial/permutasi/kombinasi (belum Binomial/Bayes). |
| **SMA** | Bilangan Kompleks & Bidang Argand | `[x]` | `[~]` | `[x]` | `[~]` | `[ ]` | Templat `kompleks(...)` tersedia di tab `Templat` Keypad dengan visual Argand + `sub_steps` sekawan, tetapi masih terpisah dari `ExactValue` (belum dipakai di persamaan kuadrat $D < 0$); belum ada di Latihan. |
| **SMA** | Limit Fungsi Aljabar, Trigonometri, Sepihak, & Tak Hingga | `[x]` | `[x]` | `[x]` | `[x]` | `[x]` | Lengkap: tombol `\infty`, templat limit kanan/kiri, normalisasi `lim_{x -> 2+}`/`lim_{x -> inf}`, limit 2 sisi, limit sepihak ($a^+/a^-$, nilai mutlak, asimtot vertikal $\pm\infty$, batas domain real), L'Hôpital `0/0`, $\pm\infty$, dan topik latihan `limit_dasar`. |
| **SMA** | Turunan Fungsi & Aplikasi (Garis Singgung, Stasioner) | `[x]` | `[x]` | `[x]` | `[x]` | `[x]` | Lengkap (aturan pangkat/kali/bagi/rantai, `poly_gcd`, garis singgung, titik stasioner + `sub_steps`, latihan `turunan_dasar`). |
| **SMA** | Integral Tak Tentu & Tentu (Dasar, Substitusi) | `[x]` | `[x]` | `[x]` | `[x]` | `[x]` | Lengkap: tombol `\int dx` tak tentu dan `\int_a^b` tentu tersedia di tab Kalkulus, FTC + pergeseran batas + Riemann, latihan `integral_dasar`. |
| **SMA** | Logika Proposisi & Tabel Kebenaran | `[x]` | `[x]` | `[x]` | `[-]` | `[ ]` | Solver + visual tabel kebenaran lengkap dan templat `(p AND q) -> r` tersedia di tab `Templat` Keypad; belum ada di Latihan. |
| **Kuliah** | Teknik Integrasi Lanjut (Parsial, Pecahan Parsial, Subst. Trig) | `[x]` | `[~]` | `[x]` | `[x]` | `[ ]` | **Integral Parsial (LIATE)** dan **Pecahan Parsial** (faktor linear berbeda, berulang, dan pecahan tak sejati, tak tentu maupun tentu + `sub_steps` & cek FTC) sudah lengkap; substitusi trigonometri & integral tak wajar ($\int_1^\infty$) belum ada. |
| **Kuliah** | Kalkulus Multivariabel (Turunan Parsial, Gradien, Integral Lipat) | `[x]` | `[~]` | `[x]` | `[ ]` | `[ ]` | **Turunan Parsial** (`\partial/\partial x`, `partial(...)`) dan **Vektor Gradien** ($\nabla f$, `grad(...)`) 2D/3D sudah lengkap dengan `sub_steps`, tombol Keypad `∂/∂x`, `∂/∂y`, `∇f`, dan normalisasi tempel; integral lipat dua & plot 3D belum ada. |
| **Kuliah** | Deret Taylor / Maclaurin & Uji Konvergensi Deret | `[ ]` | `[ ]` | `[ ]` | `[ ]` | `[ ]` | **Belum ada** (yang tersedia saat ini hanya ekspansi `\sum` dan `\prod` berhingga). |
| **Kuliah** | Aljabar Linear Lanjut (Eigen, LU, SVD, Gram-Schmidt) | `[x]` | `[x]` | `[x]` | `[-]` | `[~]` | Lengkap dengan `sub_steps` (Eigen 2×2 eksak, LU, SVD + $\kappa(A)$, Gram-Schmidt); nilai eigen 2×2 dan invers kini tercakup di Sektor Latihan (`matriks_invers_eigen`); eigen 3×3 masih numerik dan ruang nol/basis kolom belum terpisah. |
| **Kuliah** | Persamaan Diferensial Biasa (ODE Orde 1 & 2) | `[x]` | `[~]` | `[x]` | `[x]` | `[ ]` | Tombol `y' =` tersedia di tab Kalkulus, **RK4 numerik + medan arah** lengkap dengan `sub_steps`; **solusi simbolik ODE (terpisah, linear faktor integrasi, orde 2 koefisien konstan)** belum ada. |
| **Kuliah** | Metode Numerik (Newton-Raphson, Biseksi, Regresi) | `[x]` | `[x]` | `[x]` | `[x]` | `[ ]` | Newton-Raphson + grafik pantulan + `sub_steps`, Gauss-Kronrod 15, dan Regresi Polinomial widget sudah ada; belum ada Biseksi/Secant/Simpson terpisah. |
| **Kuliah** | Statistika Inferensial (Normal Z, Uji-t, Regresi) | `[x]` | `[x]` | `[x]` | `[x]` | `[ ]` | Lengkap di 5 widget statistika (`summary`, `normal`, `ttest`, `regression`, `pie`), belum ada Uji Chi-Kuadrat/ANOVA dan belum ada di Latihan. |
| **Kuliah** | Teori Bilangan & Sistem Bilangan (Euclid, ModInv, Biner/Bitwise) | `[x]` | `[x]` | `[x]` | `[-]` | `[~]` | Tombol `egcd` tersedia di tab `f(x)`, `egcd` (Bézout + `sub_steps`), `modinv`, faktorisasi prima, dan Lab Biner/Bitwise lengkap; Sektor Latihan baru mencakup `biner_bitwise`. |

---

## 4. Temuan Paling Krusial & Rencana 3 Rilis Berikutnya

### 4.1 Status Top 5 Blind Spots (Audit Awal vs. Kondisi Terkini)

1. **[Tuntas di `v0.2.9`–`v0.3.0`] Celah *Discoverability* & Sintaks Tersembunyi di UI (`appTemplate.ts`, `keypadTemplates.ts`, `clipboardAndExport.ts`):**
   Tombol inti (`\int dx`, `\infty`, `y' =`, `∂/∂x`, `∂/∂y`, `∇f`, `!`, `nCr`/`nPr`, `egcd`), tab **`Templat`** untuk 34 fungsi/pola siap pakai, serta normalisasi `\begin{cases}`, `lim_{x -> 2+}`/`lim_{x -> inf}`, `log_a(b)`, `sec`/`csc`/`cot`, dan `∂/∂x`/`∇` kini tersedia. Sisa kecil: *inline autocomplete* di `math-input` dan notasi `f'(x)`.
2. **[Tuntas di `v0.2.9`–`v0.2.10`] Bottleneck Solver Persamaan & Pertidaksamaan Non-Kuadrat + *Domain Constraint* (`equation/`, `inequality.rs`, `expr.rs`):**
   Polinomial derajat 3–4, pertidaksamaan berantai/rasional, `log_a(b)`, `sec`/`csc`/`cot`, `DomainConstraint` + penyaringan akar palsu, `EquationOutcome::Periodic`, dan solver eksak eksponen/logaritma/irasional/trigonometri dasar kini aktif. Sisa kecil: persamaan rasional umum, pertidaksamaan irasional/logaritma, dan `ExactValue::Complex`.
3. **[Tuntas di `v0.2.9`–`v0.3.0`] Utang Monolit Kritis di 4 File Inti:**
   Seluruh 4 monolit utama plus `equation.rs` dan `plotter.rs` sudah tuntas dipecah ke submodul < 1.500 LOC (`methods/`, `calculus/`, `equation/`, `plotter/`, `conic/`, `app/src/controllers/`, dan `app/src/styles/`). Sisa monolit sekunder yang layak dipantau: `expr.rs` (4.849 LOC), `explainer.ts` (4.657 LOC), dan `practiceSector.ts` (3.586 LOC).
4. **[Tuntas di `v0.2.9`–`v0.3.0`] Cakupan Uji *Anti-Collision* & Jaring Verifikasi CI:**
   `anti_collision_benchmark.rs` menutup seluruh 16+ detektor prefix bersama Oracle Plug-Back & Numerik (termasuk irisan kerucut, parsial/gradien, pecahan parsial, dan limit sepihak), Fuzz Guard, KaTeX Strict Gate (5.347 cek), dan Layout Guard Multi-Viewport (`ci.yml`).
5. **[Tuntas di `v0.3.0`] Studio Grafik Kini Mendukung Kurva Implisit & Arsiran Pertidaksamaan 2D (`plotter/`, `implicitPlot.ts`, `graphController.ts`):**
   Irisan Kerucut ($x^2 + y^2 = 25$, elips, hiperbola, parabola), kurva implisit umum $F(x, y) = 0$, serta arsiran pertidaksamaan 2D ($y \le 2x + 1$, $x^2 + y^2 \le 9$) kini langsung tergambar mulus di Studio Grafik lewat *marching squares* adaptif; pengembangan selanjutnya bisa mengarah ke kurva parametrik/polar dan plot 3D.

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

#### Rilis 2: `v0.2.10` — *Domain Tracking*, Logaritma Basis Sebarang, & Klaster Eksponen/Log/Trigo SMA (**Selesai**)
- **Status:** **Selesai di `v0.2.10` (`Mathra-Cosmos-v0.2.10`)**
- **Ringkasan realisasi:**

| Jenis | Lingkup Utama | File Utama yang Disentuh |
| :--- | :--- | :--- |
| **Architectural Enabler** | 1) Parser, evaluator eksak, turunan, dan normalisasi input untuk **`log_a(b)`** (`\log_{a}(b)`) dan fungsi sekunder **`sec`, `csc`, `cot`** di `expr.rs`, `calculus/diff.rs`, dan `clipboardAndExport.ts`.<br>2) Tipe **`DomainConstraint`** (`equation/domain.rs`) dan **`EquationOutcome::Periodic`** untuk validasi numerus $> 0$, basis logaritma, radikan $\ge 0$, penyaringan akar palsu otomatis, dan himpunan solusi periodik RAD/DEG.<br>3) `calculus.rs` (6.889 LOC) dipecah menjadi 9 submodul di bawah `crates/mathra-core/src/calculus/` dan `equation.rs` dipecah menjadi 6 submodul di bawah `crates/mathra-core/src/equation/` (semua < 1.500 LOC). | `crates/mathra-core/src/expr.rs`, `crates/mathra-core/src/calculus/`, `crates/mathra-core/src/equation/`, `app/src/io/clipboardAndExport.ts` |
| **Curriculum Cluster** | 1) **Persamaan Eksponen, Logaritma, & Irasional Eksak** ($2^{2x-1} = 32$, $\log_2(x - 1) + \log_2(x + 1) = 3$, $\sqrt{2x + 3} = x$) lengkap dengan `sub_steps` *Show-Before-Eval* dan uji syarat domain.<br>2) **Persamaan Trigonometri Dasar** ($\sin(ax + b) = c$, $\cos(ax + b) = c$, $\tan(ax + b) = c$ pada sudut istimewa) lengkap dengan `sub_steps` kuadran dan solusi periodik.<br>3) **Deret Geometri Tak Hingga $S_\infty$** dengan cek syarat konvergensi $\|r\| < 1$.<br>4) **Sektor Latihan (+2 topik baru, total 16 topik):** `barisan_deret` dan `trigonometri_dasar`. | `crates/mathra-core/src/equation/{exp_log.rs, radical_trig.rs, domain.rs}`, `crates/mathra-core/src/human_methods.rs`, `crates/mathra-core/src/generator/topics/{barisan_deret.rs, trigonometri_dasar.rs}`, `app/src/ui/{practiceSector.ts, keypadTemplates.ts}` |

---

#### Rilis 3: `v0.3.0` — Studio Grafik Implisit/Irisan Kerucut & Klaster Kalkulus Kuliah (**Selesai**)
- **Status:** **Selesai di `v0.3.0` (`Mathra-Cosmos-v0.3.0`)**
- **Ringkasan realisasi:**

| Jenis | Lingkup Utama | File Utama yang Disentuh |
| :--- | :--- | :--- |
| **Architectural Enabler** | 1) Monolit frontend `main.ts` (7.450 LOC) dipecah menjadi composition root `main.ts` (64 LOC) + 10 modul di `app/src/controllers/` dan `styles.css` (12.413 LOC) dipecah menjadi 11 berkas di `app/src/styles/` (semua < 1.500 LOC, cascade & bundle identik).<br>2) `plotter.rs` dipecah ke `crates/mathra-core/src/plotter/` (`explicit.rs`, `implicit.rs`, `mod.rs`, `tests.rs`) dengan mesin **Marching Squares adaptif** untuk kurva implisit $F(x, y) = 0$ dan arsiran pertidaksamaan 2D ($<, \le, >, \ge$), terhubung lewat IPC `sample_implicit_graphs` dan fallback TS (`app/src/graph/implicitPlot.ts`).<br>3) Parser & solver **Turunan Parsial & Gradien** di `calculus/partial.rs`, mesin **Pecahan Parsial** di `calculus/partial_fractions.rs`, dan **Limit Sepihak** ($a^+/a^-$) di `calculus/limit.rs` + `calculus/query.rs` (seluruh submodul < 1.500 LOC). | `app/src/main.ts`, `app/src/controllers/`, `app/src/styles/`, `app/src/graph/implicitPlot.ts`, `app/src-tauri/src/graph_cmd.rs`, `crates/mathra-core/src/plotter/`, `crates/mathra-core/src/conic/`, `crates/mathra-core/src/calculus/{partial.rs, partial_fractions.rs, limit.rs, query.rs}` |
| **Curriculum Cluster** | 1) **Irisan Kerucut 2D** (`conic/`): Lingkaran, Elips, Hiperbola, dan Parabola (bentuk umum $\to$ bentuk baku lewat melengkapkan kuadrat + `sub_steps`, pusat/puncak, jari-jari, fokus, eksentrisitas, asimtot, direktriks, dan `Plot di Grafik`).<br>2) **Turunan Parsial & Vektor Gradien $\nabla f$** (2D/3D, tombol Keypad `∂/∂x`, `∂/∂y`, `∇f`, normalisasi tempel, + `sub_steps`).<br>3) **Integrasi Pecahan Parsial** (faktor linear berbeda 2/3 faktor, linear berulang, pecahan tak sejati, tak tentu maupun tentu via FTC + `sub_steps` & cek FTC) dan **Limit Sepihak** ($a^+/a^-$, lonjakan nilai mutlak, asimtot vertikal $\pm\infty$, batas domain `sqrt`/`ln`).<br>4) **Sektor Latihan (+2 topik baru, total 18 topik):** `matriks_invers_eigen` (Invers & Nilai Eigen 2×2) dan `fungsi_komposisi_invers` (Komposisi & Invers Linear/Pecahan Linear). | `crates/mathra-core/src/conic/`, `crates/mathra-core/src/calculus/`, `crates/mathra-core/src/generator/topics/{matriks_invers_eigen.rs, fungsi_komposisi_invers.rs}`, `app/src/ui/{appTemplate.ts, keypadTemplates.ts, practiceSector.ts}`, `app/src/io/clipboardAndExport.ts` |

---

#### Rilis 4: `v0.3.1` — *Cosmos Trickster*: Composer Multi-Baris, `jika(...)`, Deret Elipsis, & Trik Hitung Cepat TIU/UTBK (**Selesai**)
- **Status:** **Selesai di `v0.3.1` (`Mathra-Cosmos-v0.3.1 · Cosmos Trickster`)**
- **Ringkasan realisasi:**

| Jenis | Lingkup Utama | File Utama yang Disentuh |
| :--- | :--- | :--- |
| **Architectural Enabler & UX** | 1) **Composer Multi-Baris Ergonomis** (`composerModel.ts`, `composerController.ts`, `12-composer-ergonomic.css`): kotak soal lebar penuh, zoom `A-/A+`, mode fokus `⤢`, `+ Baris`, `+ Cari nilai` (maks 8 target), panel `⌨ abc` Latin/Yunani anti-keyboard ganda Android, serta perbaikan fokus keyboard fisik WebKitGTK.<br>2) **Parser & Evaluator `cbrt(x)` / `root(n, x)`** di `expr.rs` (akar ganjil negatif eksak, domain error bersih untuk akar genap negatif) dan normalisasi elipsis `…`/`\dots`/`\cdots` di `clipboardAndExport.ts`.<br>3) **Hardening Presisi & Format:** flag `is_approx` pada `conditional/branching.rs` mencegah pecahan palsu pada cabang numerik (`\approx` 6 desimal), pelabelan `\text{Cabang sah: }` tanpa `=` ganda, serta `UBig::sqrt()` eksak tanpa `f64` pada `shortcuts/radicals.rs`. | `app/src/ui/composerModel.ts`, `app/src/controllers/composerController.ts`, `app/src/styles/12-composer-ergonomic.css`, `crates/mathra-core/src/expr.rs`, `crates/mathra-core/src/conditional/`, `crates/mathra-core/src/shortcuts/` |
| **Curriculum Cluster** | 1) **Mesin `jika(...)` Multi-Cabang** (`conditional/`): identitas resiprokal/simetris/blok/rasio (dengan catatan domain $\mathbb{C}$), substitusi berantai $\pm$ + filter domain, dan kartu Papan `Jika`/`Cari`.<br>2) **Deret Elipsis (`...`)** (`ellipsis_series.rs`): Gauss aritmetika (naik/turun), geometri berhingga, dan pecahan teleskopik ($d \ge 1$).<br>3) **12 Trik Hitung Cepat TIU/UTBK/Sekolah** (`shortcuts/`): eksponen basis sama (termasuk `2^200+2^200`), selisih kuadrat, pemisalan berdekatan, kuadrat sempurna, distributif, kali 11, akhiran 5 & puluhan sama, nilai tengah, Nikhilam 100/1000, kompensasi 99/9-9-9-10, $\times/\div 5,25,125$, persen TIU/komutatif, akar bersarang ganda, dan blok digit $\sqrt{n}$/$\sqrt[3]{n}$ berdampingan dengan cara standar.<br>4) **Sektor Latihan (+2 topik baru, genap 20 topik):** `aljabar_hots` dan `hitung_cepat_tiu`, plus 8 templat baru (total 41) di tab `Templat` Keypad. | `crates/mathra-core/src/conditional/`, `crates/mathra-core/src/ellipsis_series.rs`, `crates/mathra-core/src/shortcuts/`, `crates/mathra-core/src/generator/topics/{aljabar_hots.rs, hitung_cepat_tiu.rs}`, `app/src/ui/{practiceSector.ts, keypadTemplates.ts}` |

---

#### Rilis 5: `v0.3.2` — *Cosmos Prover*: Proglin End-to-End, `Buktikan`, Fungsi Sebagian, Kamera Figma 60fps, & *Soft Daylight* (**Selesai**)
- **Status:** **Selesai di `v0.3.2` (`Mathra-Cosmos-v0.3.2 · Cosmos Prover`)**
- **Ringkasan realisasi:**

| Jenis | Lingkup Utama | File Utama yang Disentuh |
| :--- | :--- | :--- |
| **Architectural Enabler & Performa** | 1) Pemecahan `methods/router.rs` ke `methods/router/` (4 submodul), pemisahan `proglin/` dari `senior_high.rs`, serta `app/vite.config.ts` `manualChunks` (`index` `398 kB`).<br>2) Kamera papan gaya Figma (`boardCamera.ts`), *Single World Transform Stage* (`#board-world-stage`, `boardCameraPerf.ts`), *Offscreen Tile Cache* beranggaran 1 petak baru/frame (`cosmicTileCache.ts`, `cosmicBackdrop.ts`), tombol `Acak Latar`, serta Mode Terang *Soft Daylight* (`16-soft-daylight-polish.css`, WCAG `>= 4.5:1`).<br>3) Penjagaan kualitas otomatis: Universal Output Linter + detektor rantai `=` keliru (`math_oracle_invariants.rs`), LOC Guard `<= 1.500` baris + ratchet nol-pertumbuhan, serta *Visual Widget Geometry Sweep* Chromium CDP Layar Penuh `150%` (`verify_ui_journeys.mjs`). | `crates/mathra-core/src/{methods/router/, proglin/, proof/, piecewise/}`, `app/src/ui/{boardCamera.ts, boardCameraPerf.ts, cosmicTileCache.ts, cosmicBackdrop.ts, stepCopyUtils.ts}`, `app/src/styles/{14-step-actions.css, 15-camera-perf.css, 16-soft-daylight-polish.css}`, `app/vite.config.ts` |
| **Curriculum & Pedagogi** | 1) **Program Linear End-to-End (`proglin/`):** toggle `Maks`/`Min` Composer, solver eksak `RBig` (Titik Pojok & Garis Selidik, daerah kosong/tak terbatas/solusi berganda, variabel bebas), dan `Lihat Daerah di Grafik ↗`.<br>2) **Mode `Buktikan` Identitas (`proof/`) & Fungsi Sebagian (`piecewise/`):** pembuktian simbolik (`Terbukti`, `Terbantahkan` + counterexample, `Cocok secara numerik`) serta fungsi sebagian 2–8 cabang dengan uji kontinuitas dan titik penuh (`●`)/kosong (`○`) di Studio Grafik 2D (total 46 templat Keypad).<br>3) **Pedagogi & Perbaikan Visual:** Langkah 1 linear mentah + simetri, prioritas FTC integral + `integral_substeps.rs`, salin rumus murni per langkah, perbaikan kotak `(f ∘ g)(x)`/`(g ∘ f)(x)`, perbaikan rantai `=` keliru di 6 modul solver, dan anti-overlap baris terakhir `Dari mana?`. | `crates/mathra-core/src/{proglin/, proof/, piecewise/, calculus/integral_substeps.rs, senior_high.rs, equation/, conditional/}`, `app/src/svg/schoolSeniorHigh.ts`, `app/src/ui/{composerModel.ts, specialCardRenderers.ts, stepPlayer.ts, keypadTemplates.ts}` |
