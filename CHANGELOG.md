# Changelog Mathra

Seluruh perubahan penting pada Mathra dicatat di berkas ini.

## [0.3.2] - 2026-12-20 (Mathra-Cosmos-v0.3.2 · Cosmos Prover)

### Program Linear (Proglin) dari Composer sampai Grafik 2D
- Composer otomatis mengenali soal Program Linear saat pengguna memasukkan minimal dua pertidaksamaan kendala beserta satu fungsi tujuan, lalu memunculkan pilihan `Maks` / `Min` langsung di baris tujuan.
- Mesin Proglin dihitung secara eksak memakai pecahan rasional (`RBig`) untuk metode **Uji Titik Pojok** maupun **Garis Selidik**, lengkap dengan deteksi daerah kosong, solusi tak terbatas, solusi optimal berganda di sepanjang sisi, serta dukungan nama variabel bebas (seperti $a$ dan $b$).
- Tombol **`Lihat Daerah di Grafik ↗`** pada kartu langkah Proglin langsung mengirim kendala dan arsiran daerah himpunan penyelesaian ke Studio Grafik 2D.

### Mode `Buktikan` identitas dan Fungsi Sebagian (`piecewise`)
- Menambahkan pembuktian identitas simbolik `buktikan(ruas_kiri, ruas_kanan)` untuk aljabar, trigonometri (termasuk identitas Pythagoras dan sudut rangkap), serta bentuk rasional/akar. Hasilnya ditampilkan dengan status **`Terbukti`**, **`Terbantahkan`** lengkap dengan angka penyangkal konkret, atau **`Cocok secara numerik`** bila hanya terverifikasi lewat uji titik.
- Menambahkan analisis **Fungsi Sebagian** (`piecewise(...)`, 2 hingga 8 cabang, termasuk selang majemuk dan `lainnya`) untuk evaluasi titik, pemeriksaan irisan domain, dan uji kontinuitas di setiap titik batas (kontinu, diskontinu lompat, atau lubang dapat dihapus).
- Tombol **`Lihat di Grafik ↗`** pada kartu Fungsi Sebagian langsung menggambar tiap cabang sesuai batas domainnya beserta penanda titik penuh (`●`) dan titik kosong (`○`). Tab `Templat` Keypad kini berisi **46 templat** siap klik.

### Kamera Papan Utama gaya Figma, 60fps *Single World Stage*, & Mode Terang *Soft Daylight*
- Menggeser papan kini memakai gulir roda/touchpad yang halus tanpa mengubah zoom, sedangkan zoom memakai `Ctrl` + scroll atau cubit dua jari yang berjangkar tepat pada posisi kursor atau titik tengah cubitan (`35%–220%`).
- Kartu soal baru dan kartu `Cara hitung` ditempatkan otomatis di ruang kosong bebas tumpang tindih dengan lencana **`Baru`**, dilengkapi tombol **`Terbaru`** dan **`Fit`** di dock kamera.
- Seluruh kartu di papan kini digerakkan lewat satu wadah transformasi tunggal (`#board-world-stage`) yang dipasangkan dengan *Offscreen Tile Cache* beranggaran maksimal 1 petak baru per frame, sehingga pan/zoom tetap 60fps tanpa efek planet/nebula menghilang sesaat. Tersedia juga tombol **`Acak Latar`** di bar `Alat` untuk mengacak susunan latar Orbital secara persisten.
- Mode Terang diselaraskan ke palet *Soft Daylight* (bilah atas, dock, dan sidebar terang lembut di atas kanvas `#e6ebf1` dengan nebula bebas *banding* dan kontras teks WCAG `>= 4.5:1`), sementara Mode Gelap tetap utuh.

### Pedagogi langkah, salin per langkah, & perbaikan visual
- Persamaan linear mentah seperti `8665 - 6954 = x` kini mempertahankan bentuk aslinya di Langkah 1, menguraikan penyederhanaan lewat `Dari mana?`, dan menukar ruas secara simetris tanpa memunculkan langkah buatan `-x = -1711`.
- Integral tentu memprioritaskan Teorema Dasar Kalkulus (FTC) di urutan pertama lengkap dengan rincian substitusi batas atas dan bawah.
- Setiap baris langkah kini memiliki tombol salin yang hanya menyalin rumus murni agar bisa langsung ditempel kembali ke Papan Utama tanpa error, di samping tombol `Salin semua` untuk salinan teks rapi.
- Memperbaiki kotak perbandingan `(f ∘ g)(x)` dan `(g ∘ f)(x)` pada Fungsi Komposisi/Invers yang sebelumnya pecah vertikal, memperbaiki rantai tanda `=` keliru pada langkah awal Komposisi, Bayes, Polinomial Horner, Proglin Garis Selidik, Piecewise, dan `jika(...)`, serta mencegah baris terakhir kartu langkah bertumpuk saat `Dari mana?` dibuka.

### Optimasi bundel & jaring pengaman otomatis
- Memecah bundel produksi Vite ke beberapa chunk terpisah (`vendor-mathlive`, `vendor-katex`, `mathra-visuals`, `mathra-practice`, `mathra-skins`, dan `index` inti `398 kB`).
- Memperluas jaring verifikasi otomatis: Universal Output Linter (termasuk detektor rantai `=` keliru), LOC Guard `<= 1.500` baris dengan ratchet nol-pertumbuhan, serta *Visual Widget Geometry Sweep* pada Chromium CDP nyata di Layar Penuh `150%` (viewport `1280×800` dan `360×800`) dan penjagaan retensi kartu.

## [0.3.1] - 2026-12-18 (Mathra-Cosmos-v0.3.1 · Cosmos Trickster)

### Composer soal multi-baris yang lebih lega
- Kotak soal di panel Keypad kini membentang penuh dengan dukungan zoom ukuran rumus (`A−` / `A+`) yang tersimpan otomatis serta tombol fokus layar penuh (`⤢`) supaya ekspresi panjang tetap enak dibaca.
- Menambahkan tombol `+ Baris` untuk menulis sistem persamaan atau syarat ganda baris demi baris tanpa perlu menghafal pemisah titik koma `;`, serta tombol `+ Cari nilai` (hingga 8 target sekaligus) untuk soal bersyarat.
- Panel huruf Latin dan Yunani bawaan (`⌨ abc`) memudahkan pengetikan variabel tanpa memunculkan keyboard sistem ganda di Android, sementara ketikan keyboard fisik di desktop tetap berjalan penuh.

### Soal bersyarat `jika(...)` dan deret bertitik tiga (`...`)
- Menambahkan penyelesaian langsung untuk soal bersyarat berbentuk `jika(syarat, target)`, baik dari tombol `+ Cari nilai` maupun ketikan manual. Soal seperti `jika(x + 1/x = 4, x^2 + 1/x^2)`, identitas simetris ($a + b$ dan $ab$), kelipatan blok aljabar, hingga rasio homogen dihitung langsung lewat identitas aljabar, lengkap dengan catatan domain kompleks $\mathbb{C}$ bila syaratnya tidak punya akar real (misalnya $x + \frac{1}{x} = 1$).
- Soal bersyarat berantai dengan cabang akar $\pm$ dan penyaring syarat seperti `m > 0` (contoh: `jika(m^2 = 64 ; m > 0 ; m + m*n = 64, n^2)`) melacak setiap cabang sah dan menjelaskan cabang mana yang gugur. Bila salah satu persamaan hanya bisa diselesaikan secara numerik (seperti $x^4 = 50$), cabang tersebut otomatis memakai hampiran bersih 6 desimal dengan tanda $\approx$ tanpa memunculkan pecahan berpenyebut raksasa.
- Kartu soal bersyarat di Papan Utama tampil rapi dalam dua bagian **`Jika`** dan **`Cari`**.
- Menambahkan solver deret bertitik tiga (`...`, `…`, `\dots`, `\cdots`, `\ldots`) untuk deret aritmetika (pasangan ujung Gauss, naik maupun turun), deret geometri berhingga, dan deret pecahan teleskopik (termasuk selisih penyebut $d > 1$ seperti $\frac{1}{1 \cdot 3} + \frac{1}{3 \cdot 5} + \dots + \frac{1}{99 \cdot 101}$).

### Trik hitung cepat TIU/UTBK dan 20 topik Sektor Latihan
- Menambahkan 12 metode hitung cepat yang muncul di urutan pertama `Cara hitung` sambil tetap mempertahankan cara standar (`KABATAKU`, perkalian bersusun, penyederhanaan akar, dll.) di sampingnya: eksponen basis sama (`3^8 + 3^8 + 3^8` termasuk bentuk pangkat besar seperti `2^200 + 2^200` tanpa luapan memori), selisih dua kuadrat, pemisalan angka berdekatan (`2026 * 2024 - 2025^2`), kuadrat sempurna numerik, faktor distributif cantik, kali 11 dengan simpanan, puluhan sama satuan berjumlah 10 dan kuadrat akhiran 5, nilai tengah $(m - d)(m + d)$, Nikhilam dekat 100 dan 1000, kompensasi kali 99/999 serta pengurangan aturan 9-9-9-10, kompensasi $\times/\div 5, 25, 125$, persen istimewa dan komutatif TIU, akar bersarang ganda ($\sqrt{7 + 2\sqrt{10}}$), serta trik blok digit akar kuadrat dan akar kubik sempurna.
- Parser dan evaluator kini mendukung langsung `cbrt(x)` dan `root(n, x)` (termasuk akar pangkat ganjil bilangan negatif seperti `cbrt(-17576) = -26` serta penolakan domain bersih untuk akar genap negatif seperti `root(4, -16)`).
- Tab `Templat` di Keypad bertambah 8 pola baru (total 41 templat) untuk `jika(...)`, deret elipsis, dan trik cepat TIU/UTBK.
- Sektor Latihan genap menjadi **20 topik** offline dengan tambahan **Aljabar Bersyarat & HOTS** (`aljabar_hots`) dan **Hitung Cepat TIU & UTBK** (`hitung_cepat_tiu`), lengkap dengan distraktor kesalahan umum, Mode Isian eksak, dan tombol `Buka di Papan ↗`.

## [0.3.0] - 2026-12-16 (Mathra-Cosmos-v0.3.0)

### Studio Grafik implisit dan arsiran pertidaksamaan 2D
- Studio Grafik kini bisa menggambar persamaan implisit $F(x, y) = 0$ seperti lingkaran (`x^2 + y^2 = 25`), elips (`x^2/9 + y^2/4 = 1`), hiperbola (`x^2 - y^2 = 4`), parabola horizontal (`y^2 = 4x`), garis vertikal (`x = 3`), hingga kurva campuran (`sin(x) + cos(y) = 1`) menggunakan *marching squares* adaptif tanpa mengganggu kurva eksplisit $y = f(x)$.
- Menambahkan arsiran daerah solusi untuk pertidaksamaan 2D (`y <= 2x + 1`, `x^2 + y^2 < 9`, `y > x^2 - 2`) dengan perbedaan batas garis solid untuk $\le / \ge$ dan putus-putus untuk $< / >$, ditambah preset siap klik di bilah Studio Grafik serta aksi `Plot di Grafik` langsung dari kartu Papan Utama untuk persamaan dua variabel.

### Solver eksak Irisan Kerucut 2D
- Menambahkan solver langkah demi langkah untuk persamaan irisan kerucut $Ax^2 + Cy^2 + Dx + Ey + F = 0$ yang mencakup Lingkaran (termasuk kasus titik tunggal dan himpunan kosong real), Elips, Hiperbola, dan Parabola horizontal maupun vertikal.
- Setiap penyelesaian mengubah bentuk umum ke bentuk baku lewat melengkapkan kuadrat secara eksak (tetap mempertahankan bentuk pecahan dan akar sederhana), menampilkan pusat atau puncak, jari-jari, sumbu mayor/minor, fokus, eksentrisitas, garis asimtot, dan direktriks, lengkap dengan rincian hitung di `Dari mana?`. Parabola eksplisit seperti `y = x^2 - 4x + 3` tetap menjaga rute fungsi kuadrat utamanya sambil menawarkan analisis irisan kerucut di menu `Cara hitung`.

### Kalkulus kuliah: turunan parsial, gradien, pecahan parsial, dan limit sepihak
- Menambahkan dukungan **Turunan Parsial** (`\frac{\partial}{\partial x}`, `\frac{\partial}{\partial y}`, `partial(f, x)`) dan **Vektor Gradien** (`\nabla f`, `grad(f)`) untuk fungsi 2D maupun 3D dengan urutan variabel rapi (`x, y, z, ...`) dan penjelasan variabel mana yang ditahan konstan di `Dari mana?`.
- Menambahkan **Integrasi Pecahan Parsial** untuk integral tak tentu maupun integral tentu (FTC) pada penyebut berfaktor linear berbeda (2 hingga 3 faktor), faktor linear berulang $(ax + b)^2$, serta pecahan tak sejati yang dibagi polinomial lebih dulu. Penentuan koefisien $A, B, C$ dapat dibuka di `Dari mana?`, dan setiap antiturunan melewati uji turunan balik otomatis.
- Memperluas **Limit** ke **Limit Sepihak** ($\lim_{x \to a^+}$ dan $\lim_{x \to a^-}$, termasuk teks polos `lim_{x -> 2+}` dan `limit(..., x, 3-)`) dengan penanganan lonjakan nilai mutlak ($\frac{|x - 3|}{x - 3}$), analisis tanda asimtot vertikal menuju $+\infty$ atau $-\infty$, batas domain real untuk $\sqrt{x}$ dan $\ln(x)$, serta uji titik dekat di `Dari mana?` tanpa memengaruhi limit bilangan negatif seperti $x \to -2$.

### Sektor Latihan kini 18 topik dan pembaruan Keypad
- Sektor Latihan bertambah dua topik baru menjadi **18 topik**: **Invers Matriks & Nilai Eigen** (invers $2 \times 2$ unimodular, invers dengan $\det \neq \pm 1$, dan nilai eigen $2 \times 2$ bulat) serta **Komposisi & Invers Fungsi** (evaluasi dan rumus $(f \circ g)$, invers linear, serta invers pecahan linear), lengkap dengan distraktor miskonsepsi, Mode Isian eksak (termasuk format matriks `[[...]]`), dan `Buka di Papan ↗`.
- Tab Kalkulus di Keypad kini dilengkapi tombol `∂/∂x`, `∂/∂y`, dan `∇f`. Tab `Templat` bertambah menjadi 34 pola siap klik (termasuk 4 bentuk irisan kerucut, turunan parsial, gradien, pecahan parsial, serta limit kanan dan kiri), dan tempel cepat (`Ctrl+V`) otomatis menormalisasi notasi `∂/∂x`, `∇`, serta limit sepihak.

### Modularisasi kode dan penguatan pengujian
- Memecah monolit frontend `main.ts` ke 10 controller di `app/src/controllers/`, `styles.css` ke 11 berkas di `app/src/styles/`, serta merapikan `plotter/`, `conic/`, `calculus/partial.rs`, dan `calculus/partial_fractions.rs` agar seluruh modul inti berada di bawah 1.500 baris.
- Memperluas verifikasi otomatis menjadi 197 tes Rust (termasuk stres 18 topik × 1.000 seed, oracle geometri irisan kerucut, beda-tengah parsial/gradien, pecahan parsial + GK15, dan probe limit sepihak), 53 unit test frontend, dan 5.347 cek KaTeX ketat.

## [0.2.10] - 2026-12-16 (Mathra-Cosmos-v0.2.10)

### Persamaan eksponen, logaritma, irasional, dan trigonometri periodik
- Menambahkan dukungan logaritma basis sebarang (`\log_{a}(b)`, `\log_a(b)`, `log_2(8)`) dengan evaluasi rasional eksak (seperti $\log_2(8) = 3$, $\log_4(8) = \frac{3}{2}$, $\log_2(\frac{1}{8}) = -3$), fallback numerik ganti basis, aturan turunan, serta normalisasi tempel otomatis tanpa bentrok dengan detektor bilangan biner.
- Menambahkan fungsi trigonometri kebalikan `\sec`, `\csc`, dan `\cot` lengkap dengan nilai eksak sudut istimewa (mode Derajat dan Radian), guard domain bersih di titik asimtot, serta turunan simboliknya.
- Persamaan eksponen ($2^{2x-1} = 32$, $4^{x+1} = 8^{x-1}$, $2^x = 5$, dan bentuk kuadrat $2^{2x} - 5 \cdot 2^x + 4 = 0$) kini diselesaikan secara eksak dengan penyamaan basis, logaritma eksak, guard $a^u > 0$, dan saringan substitusi $u > 0$ di `Dari mana?`.
- Persamaan logaritma (tunggal, kesamaan basis, penjumlahan, dan pengurangan basis sama) serta persamaan irasional akar kuadrat ($\sqrt{2x+3} = x$, $\sqrt{2x+1} = \sqrt{x+4}$) kini memakai `DomainConstraint` dan uji balik otomatis untuk membuang akar palsu maupun akar semu hasil pengkuadratan, lengkap dengan rincian uji setiap kandidat di `Dari mana?`.
- Persamaan trigonometri dasar ($\sin$, $\cos$, $\tan$ untuk sudut istimewa seperti $2\sin(x) - 1 = 0$ atau $\sqrt{2}\cos(2x) - 1 = 0$) kini mengembalikan himpunan solusi periodik (`EquationOutcome::Periodic`) dalam mode Derajat ($+ k \cdot 360^\circ / 180^\circ$) maupun Radian ($+ k \cdot 2\pi / \pi$), beserta guard rentang $[-1, 1]$.

### Deret geometri tak hingga ($S_\infty$) dan 16 topik Sektor Latihan
- Memperluas perintah `geometri(...)` untuk menghitung deret geometri tak hingga (`geometri(12, 1/2, inf)` atau `geometri(a=12, r=1/2, n=inf)`) lengkap dengan uji konvergensi $|r| < 1$, perhitungan eksak $S_\infty = \frac{a}{1 - r}$ di `Dari mana?`, laporan deret divergen saat $|r| \ge 1$, serta templat cepat baru di tab `Templat` Keypad.
- Sektor Latihan berkembang menjadi **16 topik** dengan tambahan **Barisan & Deret** ($U_n$, $S_n$ aritmetika/geometri, dan $S_\infty$ konvergen) serta **Trigonometri Dasar** (sudut istimewa Kuadran I, sudut berelasi Kuadran II–IV, $\sec/\csc/\cot$, dan sudut utama persamaan trigonometri linear), lengkap dengan umpan balik miskonsepsi dan tombol `Buka di Papan ↗`.

### Modularisasi mesin inti dan jaring verifikasi
- Memecah monolit `calculus.rs` (6.887 baris) dan `equation.rs` (2.021 baris) menjadi submodul yang lebih ringkas di bawah `crates/mathra-core/src/calculus/` dan `crates/mathra-core/src/equation/` (seluruh berkas di bawah 1.500 baris).
- Memperluas uji anti-collision, oracle plug-back akar sah dan penolakan akar palsu, uji solusi periodik $x_0 + kT$, stres 16 topik × 1.000 seed, serta validasi KaTeX ketat hingga 4.589 pengecekan.

## [0.2.9] - 2026-12-14 (Mathra-Cosmos-v0.2.9)

### Pertidaksamaan berantai, rasional, dan polinomial derajat tinggi
- Pertidaksamaan berantai seperti $1 < 2x - 3 \le 7$ atau $-5 \le -2x + 1 < 9$ kini dihitung secara serentak pada ketiga ruasnya, termasuk membalik kedua tanda secara otomatis saat dibagi bilangan negatif, lengkap dengan garis bilangan dan rincian `Dari mana?`.
- Pertidaksamaan rasional seperti $\frac{x - 2}{x + 1} \le 0$ atau $\frac{x + 2}{x - 1} \ge 2$ kini dipindah ruas menjadi satu pecahan dan diuji per selang secara eksak. Nilai pembuat nol penyebut selalu diberi bulatan terbuka pada garis bilangan agar tidak pernah ikut masuk ke himpunan solusi, dan visual garis bilangan kini mendukung tiga atau lebih titik kritis dengan rapi.
- Persamaan polinomial derajat 3 dan 4 yang memiliki akar rasional (seperti $x^3 - 6x^2 + 11x - 6 = 0$ atau $2x^3 - 3x^2 - 8x - 3 = 0$) kini difaktorkan secara eksak lewat Teorema Akar Rasional dan deflasi Horner hingga tersisa faktor kuadrat atau linear. Uji substitusi kandidat akar $P(r) = 0$ dan hitungan baris Horner bisa dibuka langsung di `Dari mana?`, sementara persamaan yang tidak punya akar rasional tetap memakai pendekatan numerik dengan aman.

### Sektor Latihan bertambah jadi 14 topik
- Menambahkan dua topik latihan offline baru: **Pertidaksamaan & Selang** (linear koefisien negatif, pertidaksamaan berantai, kuadrat, dan rasional dengan syarat penyebut terbuka) serta **Limit Fungsi Dasar** (substitusi langsung, bentuk tak tentu $\frac{0}{0}$, dan limit di tak hingga).
- Keduanya hadir dengan pilihan ganda berbasis miskonsepsi yang sering terjadi, Mode Isian eksak (termasuk format selang seperti `x <= 4` atau `-2 < x <= 5`), petunjuk perbaikan langsung saat salah, serta tombol `Buka di Papan ↗` untuk melihat rincian langkahnya.

### Keypad lebih lengkap dan tab Templat
- Tab Kalkulus dan `f(x)` di Keypad kini dilengkapi tombol yang sebelumnya hilang: integral tak tentu (`∫ dx`), simbol tak hingga (`∞`), pola persamaan diferensial (`y' =`), faktorial (`n!`), kombinasi (`nCr`), permutasi (`nPr`), dan `egcd`.
- Menambahkan tab ringkas **`Templat`** di Keypad berisi pencarian cepat dan filter jenjang (`SD`, `SMP`, `SMA`, `Kuliah`) untuk 23 perintah fungsi khusus, mulai dari `proglin`, `komposisi`, `invers`, `kompleks`, `binomial`, `bayes`, `horner`, `himpunan`, transformasi 2D, hingga `senilai`, `jam`, `diagram`, `kisi`, dan tabel kebenaran logika. Sekali ketuk langsung mengisi kolom soal siap ubah angka, tetap rapi tanpa geser samping di layar ponsel.
- Menempel sistem persamaan LaTeX multi-baris (`\begin{cases}...\end{cases}`) kini otomatis diubah menjadi pemisah `;` untuk SPLDV maupun SPLTV, dan limit tak hingga teks polos seperti `lim_{x -> inf}` atau `lim(x->-inf)` otomatis dikenali sebagai $\lim_{x \to \infty}$ atau $\lim_{x \to -\infty}$ tanpa mengganggu sintaks panah lain maupun pengamanan tempel JSON.

### Kerapian fondasi dan pengamanan kualitas
- Mesin router dan solver metode kini dipecah ke beberapa submodul yang lebih ringkas dan mudah dirawat tanpa mengubah perilaku yang sudah ada.
- Pengujian otomatis diperketat dari hulu ke hilir, mencakup pencegahan bentrok seluruh rute perintah, verifikasi balik kebenaran hasil matematika, pemeriksaan ketat ribuan fragmen KaTeX, serta uji tata letak desktop dan mobile di CI.

## [0.2.8] - 2026-12-14 (Mathra-Cosmos-v0.2.8)

### Perluasan bedah langkah `Dari mana?` di seluruh materi utama
- Persamaan kuadrat kini menguraikan langkah di balik pemfaktoran (cek $p + q = b$ dan $p \cdot q = ac$ beserta pemecahan suku tengah saat $a \neq 1$), melengkapkan kuadrat ($\frac{b}{2a}$ dan penjumlahan eksak ruas kanan), serta rumus ABC (substitusi mentah diskriminan, penyederhanaan akar, dan pemisahan $x_1, x_2$).
- Sistem persamaan linear melengkapi seluruh metodenya: Eliminasi dan Campuran menampilkan persamaan hasil kali beserta alasan pengalinya, Substitusi menjabarkan isolasi variabel, distribusi kurung, dan substitusi balik, Aturan Cramer menguraikan hitungan determinan $2 \times 2$ dan Sarrus $3 \times 3$, serta Eliminasi Gauss-Jordan memecah operasi baris per kolom.
- Pada urutan operasi `KABATAKU`, langkah yang melibatkan pecahan kini membuka rincian penyederhanaan FPB dan penyamaan penyebut KPK sebelum hasil akhirnya keluar, sementara hitungan bilangan bulat biasa tetap ringkas tanpa tambahan baris.
- Kalkulus memperluas `Dari mana?` ke Limit L'Hôpital (bukti substitusi $\frac{0}{0}$ dan turunan pembilang serta penyebut) dan Titik Stasioner (rincian penyelesaian $f'(x) = 0$ serta substitusi mentah $f(x_0)$ dan $f''(x_0)$ sebelum menentukan puncak, lembah, atau titik belok).
- Aljabar linear dan pertidaksamaan kini menjabarkan perkalian tiap diagonal Sarrus $3 \times 3$, hitungan determinan serta perkalian skalar tiap elemen Invers Adjoin $2 \times 2$, penelusuran trace, determinan, diskriminan, dan akar pada Nilai Eigen $2 \times 2$, proyeksi dan panjang vektor pada Gram-Schmidt, rasio bilangan kondisi $\kappa(A)$ pada SVD, serta substitusi titik uji tiap selang pada Pertidaksamaan Kuadrat.
- Metode numerik Runge-Kutta RK4 dan Newton-Raphson tetap menjaga baris utama tiap iterasi ringkas, lalu menyediakan rincian $k_1$ sampai $k_4$ beserta rata-rata tertimbangnya (RK4) dan nilai $f(x_n)$, $f'(x_n)$, serta rumus pembaruan akar (Newton-Raphson) di balik `Dari mana?`.
- Penutup materi teori bilangan, akar/pangkat/logaritma, dan SMA: Algoritma Euclid Diperluas kini menguraikan substitusi balik hingga koefisien Bézout; Program Linear menampilkan uji tiap titik pojok fungsi tujuan; Fungsi Komposisi dan Invers memperlihatkan substitusi dan isolasi variabelnya; pembagian Bilangan Kompleks menampilkan perkalian sekawan; Distribusi Binomial dan Teorema Bayes menguraikan perkalian cabang peluangnya; dan penyederhanaan akar, pangkat, serta logaritma menyertakan pemecahan faktornya.

### Perapian notasi dan kemudahan input
- Menempel atau mengetik limit dalam format teks polos seperti `lim_{x -> 2} (x^2 - 4)/(x - 2)` kini otomatis dikenali sebagai $\lim_{x \to 2}$ tanpa mengganggu sintaks panah pada perbandingan senilai atau pengamanan tempel JSON ke kartu catatan.
- Seluruh teks penjelasan yang disentuh pada pembaruan ini sudah dibersihkan dari rumus ASCII polos sehingga tampil seragam memakai KaTeX.

## [0.2.7] - 2026-12-14

### Bedah langkah dan penjelasan kalkulus
- Menambahkan tombol lipat `Dari mana?` satu tingkat pada kartu langkah. Rincian seperti pemecahan turunan $u, v, u', v'$ dan proses substitusi bisa dibuka saat diperlukan tanpa membuat daftar langkah utama terasa penuh atau mengubah hitungan pemutar langkah.
- Integral tentu kini menjelaskan alasan metode yang dipakai, memperlihatkan pergeseran batas $x \to u$ saat memakai substitusi, serta menampilkan bentuk substitusi batas mentah sebelum hasil akhir keluar.
- Integral parsial dirapikan agar bentuk hasil kali $uv$ lebih bersih, koefisien $1$ pada $du = dx$ dihilangkan, dan integral sisa $\int v\,du$ beserta bentuk jabarannya ditampilkan sebelum difaktorkan. Bentuk seperti $\int \ln(2x + 3)\,dx$ kini diarahkan lewat jalur integral parsial.
- Menambahkan pengecekan tanda eksak untuk menghilangkan tanda mutlak pada $\ln(|u|)$ saat ekspresi di dalamnya selalu positif (misalnya $3x^2 + 2 > 0$ untuk semua $x \in \mathbb{R}$).
- Aturan pembagian turunan menyederhanakan faktor polinomial pembilang dan penyebut secara eksak sehingga bentuk seperti $\frac{x^2 - 4}{x - 2}$ turunannya tersederhana hingga menjadi $1$ beserta catatan domain $x \neq 2$.

### Mode Penuh, notasi buku teks, dan kartu visual
- Rumus utama di kartu langkah kini dirender memakai gaya `\displaystyle` sehingga pecahan, pangkat, dan batas integral tidak terlihat gepeng. Saat masuk mode `Penuh`, ukurannya otomatis membesar dan tersedia tombol zoom `A−` / `A+` (`90%` sampai `150%`) yang pilihannya tersimpan otomatis.
- Modal `Penuh` terasa lebih ringan dan responsif di Linux maupun Android setelah blur berat pada latar diganti scrim semi-transparan dan layout modal diisolasi dari kanvas belakang. Tombol `Dari mana?` dan `Tutup rincian` tidak lagi macet maupun melompatkan posisi gulir ke atas.
- Perkalian implisit yang aman dirapikan layaknya buku teks (`6x`, `2x(x - 2)`, `x e^{3x}`), teks penjelasan dan banner grafik turunan dirender lewat KaTeX tanpa delimiter `$...$` yang bocor, dan rincian teks berulang di mode `Semua` dilipat rapi.
- Kartu `Operasi Pecahan` dan label `Pecahan senilai` pada penyederhanaan FPB beralih penuh ke KaTeX. Proporsi batang pecahan campuran (`1 utuh` dan sisa pecahan) dibuat seimbang tanpa border terpotong di zoom `150%`.
- Porogapit desimal selalu menulis angka `0` di depan koma (`0,75`) beserta penanda digit pinjaman (`18 -> 180`), dan kontras garis serta angka pada `Porogapit Bulat & Sisa` dinaikkan di tema gelap agar setajam versi desimal.
- `Eliminasi Gauss-Jordan` merender seluruh label baris dan pecahan dengan KaTeX, menampilkan kebalikan eksak pivot pecahan ($\frac{2}{5} B_2$, bukan pecahan bersarang $\frac{1}{\frac{5}{2}} B_2$), dan memakai panah transformasi ($\Longrightarrow$) alih-alih tanda sama dengan.
- Notasi langkah metode Horner diperbaiki agar tidak menulis tanda `=` keliru di antara nilai $k$ dan daftar koefisien.
- Memasukkan `det(M)` langsung memunculkan metode determinan matriks (Determinan 2×2, Aturan Sarrus 3×3, Gauss-Jordan, dan LU) tanpa kurung ganda `det((...))`.
- Penjabaran pangkat bulat seperti `8^9` menampilkan pemisah ribuan tipis agar mudah dibaca, sementara angka raksasa seperti `8^50` tidak lagi terpotong atau tertimpa scrollbar dan tidak mengulang 46 digit di teks keterangan.

### Catatan LaTeX, tempel rumus, dan perbaikan lintas platform
- Kartu catatan (`DATA SLATE`) mendukung render rumus LaTeX inline (`$...$`, `\(...\)`) maupun display (`$$...$$`, `\[...\]`) saat dibaca, lalu kembali ke teks mentah saat diklik ganda untuk disunting.
- Menempel rumus lewat `Ctrl+V` di papan otomatis membersihkan pembatas LaTeX dari web atau chat dan mengubah matriks array `[[...]]` menjadi matriks LaTeX. Objek JSON atau array berkutip seperti `{"a": [[1, 2], [3, 4]]}` dialihkan aman ke kartu catatan dengan kurung kurawal tetap utuh.
- Memperbaiki scrollbar ganda pada opsi pecahan di Windows, posisi parkir pesawat probe agar tidak menutupi label bawah planet, tata letak bilah atas dan padding kamera Android Portrait, serta penyesuaian posisi saat layar Android diputar antara Portrait dan Landscape tanpa mereset progres latihan.

## [0.2.5] - 2026-12-14

### Sektor Latihan dan tata letak orbital
- Menambahkan tab `Latihan` dengan tata letak prosedural otomatis: formasi Orbital (3 cincin untuk Bintang, Planet, dan Gugus Asteroid), Circumbinary, Dual-Hub dengan jarak aman di koridor tengah, atau Jittered Grid.
- Mendukung sesi `4 | 6 | 8 | 12 | 16` objek dengan batas proporsi objek berat, sabuk asteroid ringan, bioma prosedural bergilir agar tidak kembar berdekatan, serta bulan kecil yang mengorbit planet.

### Generator soal eksak (12 topik) dan arketipe kosmik
- Mesin generator soal offline di `mathra-core` memakai perhitungan eksak dengan seed aman 50-bit, lengkap dengan Pilihan Ganda instan, Mode Isian Eksak, dan tombol `Buka di Papan ↗` untuk membedah penyelesaiannya.
- Gelombang 1 (8 topik): Kabataku, Pecahan, Persamaan Linear 1 Variabel, Persamaan Kuadrat, SPLDV, Eksponen & Logaritma, Turunan Dasar, dan Biner & Bitwise.
- Gelombang 2 (4 topik): Integral Dasar (Bintang Raksasa Biru), Determinan Matriks (Bintang Kuning/Pulsar), Kombinatorika & Faktorial (Bintang Kerdil Merah), dan Statistika Deskriptif Mean (Gugus Asteroid).

### Kamera fokus, pesawat probe, dan remnant permanen
- Kamera 2 lapis memisahkan geser/zoom peta orbital dari panel soal KaTeX agar rumus selalu tajam saat fokus di Desktop maupun Android Portrait.
- Pesawat probe dirancang ulang dengan rotasi dinamis mengikuti arah terbang dan sudut pandang ke objek, nyala thruster saat meluncur, dorongan mundur saat jawaban salah, serta mundur menghindar saat perisai habis.
- Saat perisai menyentuh `0/3`, objek memutar efek hancur singkat lalu berubah menjadi remnant permanen (Puing, Inti, Retakan, Offline, Nebula, atau Tersebar). Ketuk remnant kapan saja untuk membuka Kotak Hitam Evaluasi, dan banner `Sektor Tuntas` muncul begitu seluruh objek selesai dikerjakan.

### Mode remedial, zoom soal, dan mode ringan
- Riwayat latihan tersimpan lokal secara offline untuk melacak topik yang paling sering salah. Tombol `Pindai Titik Lemah` di pengaturan sektor dan `Latih Titik Lemah` di banner selesai langsung menyusun sesi remedial dari topik terlemah, disertai tombol reset riwayat.
- Panel soal dilengkapi kontrol ukuran font KaTeX tajam (`A− / 1× / A+`) dan mode perbesar instan (`⤢`) yang bisa ditutup lewat tombol `×` atau `Esc`.
- Menambahkan saklar `Mode Ringan` di Pengaturan untuk mematikan animasi berat pada perangkat hemat daya, palet tinta astronomi yang jelas di Tema Terang, serta optimasi culling kartu di luar layar.

## [0.2.0] - 2026-12-11

### Cosmos Edition
- 44 skin SVG bawaan (18 pesawat kartu soal, 16 pabrik solver, 10 stasiun widget) beserta dukungan skin kustom `.mathra-skin.json` dengan sanitasi ketat.
- 5 latar papan prosedural (Orbital, Blueprint, Sektor, Grid, Polos) dan mode auto-hide bilah atas serta kontrol bawah.
- Perluasan materi SD sampai Kuliah (70 preset Katalog Rumus dengan filter jenjang), zoom 2 fase 60fps anti-blur, perbaikan Linux/Android, serta workflow rilis lintas platform (Windows, Linux, Android ARM64) dengan `SHA256SUMS.txt`.

## [0.1.0] - 2026-12-08

### Neon Edition
- Rilis perdana papan matematika interaktif offline Mathra berbasis Rust (`mathra-core`), Tauri v2, KaTeX, dan MathLive untuk Windows, Linux, dan Android.
