<p align="center">
  <img src="mathra.jpg" alt="Logo Mathra" width="88" style="border-radius: 18px;" />
</p>

<h1 align="center">Mathra</h1>

<p align="center">
  Papan matematika interaktif yang berjalan cepat, offline, gratis, dan tanpa iklan untuk Windows, Linux, dan Android.
</p>

<p align="center">
  <a href="https://github.com/shofawi/Mathra/releases"><img src="https://img.shields.io/badge/Versi-v0.3.2%20Cosmos%20Prover-0284c7?style=flat-square" alt="Versi" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/Lisensi-GPL--3.0-10b981?style=flat-square" alt="Lisensi GPL-3.0" /></a>
  <img src="https://img.shields.io/badge/Platform-Windows%20%7C%20Linux%20%7C%20Android-8b5cf6?style=flat-square" alt="Platform" />
  <img src="https://img.shields.io/badge/Offline-100%25%20Lokal-f59e0b?style=flat-square" alt="Offline" />
</p>

Mathra dirancang sebagai ruang belajar matematika visual tempat pengguna bisa berinteraksi langsung dengan angka, menggeser dan menggabungkan soal, memutar langkah penyelesaian satu per satu, hingga merangkai alur pengerjaan dengan jalur cahaya, dekorasi Armada Orbital, dan latar peta galaksi di papan tak terbatas.

## Cuplikan tampilan

### Update v0.2.0 · Cosmos (Peta Galaksi, Armada Pesawat, & Pabrik Solver)

| Latar Orbital & Mode Auto-Hide Lega | Armada 18 Pesawat Kartu Soal | 10 Stasiun Widget Interaktif |
| :---: | :---: | :---: |
| <img src="preview/cosmos1.png" alt="Latar Orbital Cosmos dengan pulsar, planet bercincin, lubang hitam mikro, dan mode auto-hide" width="280" /> | <img src="preview/cosmos2.png" alt="Armada 18 pesawat kartu soal 2 lapis di papan Cosmos" width="280" /> | <img src="preview/cosmos3.png" alt="10 stasiun widget interaktif Mathra dengan 4 slot luar" width="280" /> |

| 16 Pabrik Solver & Jalur Cabang Cahaya | Katalog Rumus SD sampai Kuliah (70 Preset) |
| :---: | :---: |
| <img src="preview/cosmos4.png" alt="16 pabrik solver termasuk Pusat Server Biner, Lab Bayes, Reaktor Matriks, dan Turbin Limit" width="420" /> | <img src="preview/cosmos5.png" alt="Katalog rumus tersortir jenjang SD, SMP, SMA, dan Kuliah" width="420" /> |

### Visualisasi langkah demi langkah (v0.1.0 · Neon)

| Pohon Faktor & Jalur Cabang | Bangun Ruang 3D & Bangun Datar 2D | Integral Riemann & Gauss-Kronrod |
| :---: | :---: | :---: |
| <img src="preview/photo_51548.png" alt="Pohon Faktor Prima dan jalur cabang cahaya" width="230" /> | <img src="preview/photo_51540.png" alt="Widget Bangun Ruang 3D dan Bangun Datar 2D" width="230" /> | <img src="preview/photo_51542.png" alt="Integrasi Numerik Riemann" width="230" /> |

| SPLTV Aturan Cramer | Determinan Sarrus 3×3 | Lingkaran Satuan Trigonometri |
| :---: | :---: | :---: |
| <img src="preview/photo_51543.png" alt="SPLTV Aturan Cramer" width="230" /> | <img src="preview/photo_51539.png" alt="Determinan Matriks Sarrus" width="230" /> | <img src="preview/photo_51547.png" alt="Lingkaran Satuan Trigonometri" width="230" /> |

| Vektor & Geometri 2D | Grid Luas Perkalian Pecahan | Perkalian Bersusun Per Digit | Katalog Rumus Siap Pakai |
| :---: | :---: | :---: | :---: |
| <img src="preview/photo_51545.png" alt="Widget Vektor dan Geometri 2D" width="185" /> | <img src="preview/photo_51546.png" alt="Perkalian Pecahan Grid Luas" width="185" /> | <img src="preview/photo_51544.png" alt="Perkalian Bersusun Spotlight" width="185" /> | <img src="preview/photo_51541.png" alt="Katalog Rumus Mathra" width="185" /> |

## Pembaruan v0.3.2 · Mathra-Cosmos-v0.3.2 (Cosmos Prover)

Lihat catatan lengkap seluruh versi di [CHANGELOG.md](CHANGELOG.md).

- Program Linear (Proglin) end-to-end: toggle `Maks`/`Min` langsung di Composer, solver pecahan eksak (`RBig`) untuk metode Titik Pojok dan Garis Selidik (termasuk daerah kosong, tak terbatas, dan solusi optimal berganda), serta tombol `Lihat Daerah di Grafik ↗` ke Studio Grafik 2D.
- Mode `Buktikan` identitas dan Fungsi Sebagian (`piecewise`): pembuktian simbolik aljabar, trigonometri, dan rasional dengan status `Terbukti`, `Terbantahkan` (dengan angka penyangkal), atau `Cocok secara numerik`; analisis fungsi sebagian 2–8 cabang dengan uji kontinuitas batas serta grafik titik penuh (`●`) dan titik kosong (`○`). Total templat siap klik di tab `Templat` Keypad kini 46 pola.
- Kamera papan gaya Figma, *Single World Stage* 60fps, dan Mode Terang *Soft Daylight*: zoom berjangkar ke kursor atau cubitan dua jari (`35%–220%`), penempatan kartu bebas tumpang tindih dengan lencana `Baru` dan tombol `Terbaru`, *Offscreen Tile Cache* beranggaran 1 petak baru per frame (bebas kedip hilang-muncul), tombol `Acak Latar` persisten, serta Mode Terang yang lembut dan ramah mata (WCAG `>= 4.5:1`).
- Pedagogi langkah lebih alami, salin rumus per langkah, dan jaring pengaman visual: langkah linear mentah dan prioritas FTC integral lebih rapi, salin 1 langkah langsung bisa ditempel ulang ke papan, kotak `(f ∘ g)(x)`/`(g ∘ f)(x)` dan rantai `=` keliru diperbaiki, ditambah pemecahan chunk produksi Vite serta pemeriksaan geometri otomatis di Chromium CDP.

## Pembaruan v0.3.1 · Mathra-Cosmos-v0.3.1 (Cosmos Trickster)

- Composer soal multi-baris: kotak soal melebar penuh dengan zoom rumus (`A−` / `A+`), mode fokus (`⤢`), tombol `+ Baris` tanpa perlu mengetik `;`, tombol `+ Cari nilai` (hingga 8 target), serta panel huruf Latin dan Yunani bawaan (`⌨ abc`) yang mencegah keyboard ganda di Android.
- Soal bersyarat `jika(...)` dan deret bertitik tiga (`...`): menyelesaikan bentuk resiprokal, simetris, blok aljabar, rasio homogen, hingga substitusi berantai $\pm$ dengan penyaring syarat (`m > 0`) dan kartu **`Jika` / `Cari`** di Papan Utama. Deret panjang bertitik tiga (`2018 + 2019 + ... + 2048`, geometri, dan teleskopik) dihitung langsung secara eksak.
- Trik hitung cepat TIU/UTBK/Sekolah: 12 metode cepat (eksponen basis sama termasuk pangkat besar `2^200 + 2^200`, selisih kuadrat, pemisalan angka berdekatan, kali 11, akhiran 5, Nikhilam 100/1000, aturan 9-9-9-10, persen TIU, akar bersarang ganda, hingga blok digit akar kuadrat & `cbrt`/`root(n, x)`) tampil berdampingan dengan cara standar.
- Sektor Latihan genap 20 topik: bertambah **Aljabar Bersyarat & HOTS** dan **Hitung Cepat TIU & UTBK**, ditambah 8 templat cepat baru (total 41 templat) di tab `Templat` Keypad.

## Pembaruan v0.3.0 · Mathra-Cosmos-v0.3.0

- Studio Grafik implisit dan arsiran pertidaksamaan 2D: kini bisa memplot persamaan implisit seperti lingkaran (`x^2 + y^2 = 25`), elips, hiperbola, parabola horizontal, garis vertikal, maupun arsiran pertidaksamaan 2D (`y <= 2x + 1`, `x^2 + y^2 < 9`) lengkap dengan preset cepat dan tombol `Plot di Grafik` langsung dari kartu Papan.
- Solver eksak Irisan Kerucut 2D: mengubah bentuk umum $Ax^2 + Cy^2 + Dx + Ey + F = 0$ ke bentuk baku lewat melengkapkan kuadrat secara eksak untuk Lingkaran, Elips, Hiperbola, dan Parabola, lengkap dengan pusat/puncak, jari-jari, fokus, eksentrisitas, asimtot, direktriks, dan rincian `Dari mana?`.
- Kalkulus kuliah lebih lengkap: mendukung turunan parsial (`∂/∂x`, `∂/∂y`, `partial(...)`), vektor gradien (`∇f`, `grad(...)`), integrasi pecahan parsial (linear berbeda, linear berulang, dan pecahan tak sejati pada integral tak tentu maupun tentu), serta limit sepihak ($a^+$ dan $a^-$) untuk nilai mutlak, asimtot vertikal $\pm\infty$, dan batas domain real (`sqrt`, `ln`).
- Sektor Latihan kini 18 topik dan Keypad diperluas: bertambah **Invers Matriks & Nilai Eigen** serta **Komposisi & Invers Fungsi** (termasuk Mode Isian matriks `[[...]]` dan `Buka di Papan ↗`), ditambah tombol `∂/∂x`, `∂/∂y`, `∇f` dan total 34 templat siap klik di tab `Templat` Keypad.

## Pembaruan v0.2.10 · Mathra-Cosmos-v0.2.10

- Logaritma basis sebarang dan trigonometri kebalikan: mendukung `\log_{a}(b)` / `log_2(8)` dengan evaluasi rasional eksak dan aturan turunan, serta `\sec`, `\csc`, `\cot` sudut istimewa (mode Derajat & Radian) dengan guard domain asimtot.
- Solver eksak persamaan eksponen, logaritma, irasional, dan trigonometri periodik: menyamakan basis eksponen dan substitusi kuadrat $u = a^x > 0$, menyaring akar palsu logaritma dan akar semu kuadrat lewat uji domain serta uji balik di `Dari mana?`, dan membentuk himpunan solusi periodik $\sin/\cos/\tan$ untuk mode Derajat maupun Radian.
- Deret geometri tak hingga ($S_\infty$): perintah `geometri(12, 1/2, inf)` kini mengecek syarat konvergensi $|r| < 1$, menghitung $S_\infty = \frac{a}{1 - r}$ secara eksak, dan tersedia langsung di tab `Templat` Keypad.
- Sektor Latihan kini 16 topik: bertambah **Barisan & Deret** dan **Trigonometri Dasar**, lengkap dengan distraktor miskonsepsi, Mode Isian eksak, dan tombol `Buka di Papan ↗`.

## Pembaruan v0.2.9 · Mathra-Cosmos-v0.2.9

- Pertidaksamaan berantai dan rasional: kini mendukung dua operator berantai sekaligus ($a < bx + c \le d$) beserta pembalikan tanda otomatis saat dibagi bilangan negatif, serta pertidaksamaan pecahan dengan syarat penyebut $\neq 0$, garis bilangan hingga 3+ titik kritis, dan rincian uji titik di `Dari mana?`.
- Pemfaktoran polinomial derajat 3 dan 4 eksak: persamaan kubik dan kuartik yang punya akar rasional difaktorkan otomatis lewat Teorema Akar Rasional dan deflasi Horner, lengkap dengan uji $P(r) = 0$ serta baris hitung Horner di `Dari mana?`.
- Sektor Latihan kini 14 topik: bertambah **Pertidaksamaan & Selang** dan **Limit Fungsi Dasar**, lengkap dengan umpan balik miskonsepsi, Mode Isian eksak, dan tombol `Buka di Papan ↗`.
- Keypad lebih lengkap plus tab `Templat`: hadir tombol integral tak tentu (`∫ dx`), tak hingga (`∞`), ODE (`y' =`), faktorial (`n!`), `nCr`, `nPr`, dan `egcd`, tab ringkas **`Templat`** berisi pencarian dan filter jenjang untuk 23 perintah fungsi khusus, serta konversi otomatis saat menempel `\begin{cases}` dan `lim_{x -> inf}`.

## Pembaruan v0.2.8 · Mathra-Cosmos-v0.2.8

- Bedah langkah `Dari mana?` di hampir seluruh materi: tombol rincian satu tingkat kini tersedia meluas di luar kalkulus dasar, mencakup persamaan kuadrat (pemfaktoran, melengkapkan kuadrat, rumus ABC), seluruh metode SPLDV/SPLTV (eliminasi, substitusi, campuran, Cramer, dan operasi baris Gauss-Jordan), pecahan di dalam `KABATAKU`, limit L'Hôpital, titik stasioner, matriks (Sarrus $3 \times 3$, invers adjoin $2 \times 2$, nilai eigen $2 \times 2$, Gram-Schmidt, dan bilangan kondisi SVD), pertidaksamaan kuadrat, metode numerik (RK4 dan Newton-Raphson), substitusi balik Euclid Diperluas (Bézout), hingga materi SMA (program linear, komposisi/invers fungsi, pembagian bilangan kompleks dengan sekawan, binomial, dan Bayes).
- Input limit teks polos lebih praktis: menempel atau mengetik bentuk seperti `lim_{x -> 2} (x^2 - 4)/(x - 2)` langsung terbaca sebagai $\lim_{x \to 2}$ tanpa mengganggu sintaks panah perbandingan senilai maupun pengamanan tempel catatan JSON.
- Teks penjelasan lebih seragam: sisa rumus ASCII polos pada materi aljabar, matriks, kalkulus, teori bilangan, dan SMA sudah dirapikan ke KaTeX.

## Pembaruan v0.2.7 · Bedah Langkah, Mode Penuh, & Kerapian Notasi

- Bedah langkah `Dari mana?` dan kalkulus lebih jelas: baris langkah tertentu kini bisa dibuka satu tingkat untuk melihat asal hitungannya tanpa memenuhi tampilan utama. Pada integral tentu, Mathra menampilkan alasan metode, pergeseran batas $x \to u$, serta bentuk substitusi mentah sebelum angka akhir; aturan pembagian turunan menyederhanakan faktor polinomial secara eksak, dan integral parsial merapikan hasil kali $uv$ serta menjabarkan $\int v\,du$ sebelum difaktorkan.
- Mode `Penuh` yang lebih lega dan ringan: rumus langkah utama memakai tampilan besar (display style) yang otomatis membesar di layar penuh, lengkap dengan tombol zoom `A−` / `A+` (`90%` sampai `150%`) yang tersimpan otomatis. Latar modal juga tidak lagi memakai blur berat sehingga buka-tutup `Dari mana?` lebih responsif dan tidak menggeser posisi gulir.
- Catatan LaTeX dan tempel rumus cepat: kartu catatan (`DATA SLATE`) merender rumus `$...$` maupun `$$...$$` saat dibaca dan kembali ke teks mentah saat diklik ganda untuk disunting. Menempel rumus lewat `Ctrl+V` di papan otomatis membersihkan pembatas LaTeX dan mengubah matriks array `[[...]]` menjadi matriks LaTeX, sedangkan teks biasa atau objek JSON masuk aman ke kartu catatan.
- Perapian notasi dan perbaikan lintas platform: kartu Operasi Pecahan, label FPB, banner grafik turunan, serta Eliminasi Gauss-Jordan (panah transformasi dan kebalikan eksak pivot pecahan) kini tampil rapi dengan KaTeX. Porogapit desimal selalu menulis `0,` beserta penanda digit pinjaman, kontras Porogapit bulat diperkuat di tema gelap, `det(M)` langsung menawarkan metode determinan matriks, angka besar seperti `8^50` tidak terpotong scrollbar, dan tata letak Sektor Latihan diperbaiki untuk Windows serta rotasi layar Android.

## Pembaruan v0.2.5 · Sektor Latihan Orbital & Remedial

- Tab Sektor Latihan (12 topik eksak): latihan soal offline langsung dari mesin `mathra-core` dengan Pilihan Ganda instan dan Mode Isian Eksak, mencakup Kabataku, Pecahan, Linear, Kuadrat, SPLDV, Statistika Mean, Eksponen & Logaritma, Turunan Dasar, Integral Dasar, Determinan Matriks, Kombinatorika, serta Biner & Bitwise. Setiap soal memiliki tombol `Buka di Papan ↗` untuk melihat langkahnya.
- Tata letak orbital dan arketipe kosmik: objek latihan otomatis membentuk sistem Orbital (3 cincin untuk Bintang, Planet, dan Gugus Asteroid), Circumbinary, Dual-Hub, atau Jittered Grid untuk sesi `4 | 6 | 8 | 12 | 16` objek. Tersedia 8 arketipe visual dengan bioma prosedural, pesawat probe berotasi dinamis, 6 wujud remnant permanen, dan Kotak Hitam Evaluasi untuk meninjau kesalahan.
- Mode remedial dan zoom rumus soal: riwayat latihan tersimpan lokal secara offline untuk memilih topik terlemah lewat `Pindai Titik Lemah` atau `Latih Titik Lemah` di banner `Sektor Tuntas`. Panel soal dilengkapi zoom font KaTeX (`A− / 1× / A+`) dan mode perbesar instan (`⤢`).
- Mode Ringan dan optimasi 60fps: saklar Mode Ringan di Pengaturan mematikan animasi berat untuk perangkat hemat daya, dilengkapi palet tinta astronomi untuk Tema Terang dan culling kartu di luar layar.

## Pembaruan v0.2.0 · Cosmos

### Fitur baru
- **Tema Ruang Angkasa & 44 Skin SVG Bawaan (Armada Orbital):** setiap kartu soal membawa 1 dari 18 pesawat luar angkasa yang mengambang di luar tepi kartu (8 kelas induk + 10 bab spesialis), setiap kartu solver memakai 1 dari 16 pabrik pemroses (termasuk Pusat Server Superkomputer untuk biner/radix, Reaktor Eigen, Tanur Parabola, dan Bendungan Integral), serta 10 stasiun khusus untuk seluruh widget papan.
- **Skin Kustom `.mathra-skin.json`:** pengguna bisa mengekspor template, membuat paket skin SVG sendiri dengan sistem fallback 2 lapis, dan mengimpornya lewat Pengaturan. Seluruh SVG yang diimpor melewati sanitasi ketat (memblokir `<script>`, atribut `on*`, dan tautan luar), lengkap dengan pilihan posisi pesawat (Atas, Kiri, Kanan, Bawah) dan mode gerak **Hidup / Statis / Polos**.
- **5 Latar Papan Prosedural:** pilihan latar **Orbital**, **Blueprint**, **Sektor**, **Grid**, dan **Polos** di tombol bar bawah serta Pengaturan. Latar Orbital menampilkan bintang spektral berwarna (putih, biru, kuning, oranye, merah) dalam 2 lapis paralaks, nebula lembut, planet bercincin dengan bulan, lubang hitam mikro, dan pulsar berjet kembar yang otomatis menyesuaikan tema gelap maupun terang.
- **Materi SD sampai Kuliah & Sortir Katalog Rumus:** tambahan metode SD (perkalian kotak Lattice, perbandingan senilai/berbalik, skala peta, sudut jam analog, diagram lingkaran 360°, 5 metode hitung manusiawi), SMP (himpunan & Diagram Venn, transformasi geometri 2D, sudut lingkaran & kesebangunan, Pythagoras 3 mode), serta SMA/Kuliah (Program Linear 2D DHP & titik pojok, komposisi & fungsi invers, bilangan kompleks bidang Argand, distribusi Binomial & pohon Teorema Bayes, serta Lab Biner/Oktal/Heksa/Bitwise 8-bit). Seluruh 70 preset di Katalog Rumus kini memiliki label dan filter jenjang **SD, SMP, SMA, Kuliah**.
- **Papan Lebih Lega dengan Auto-Hide Menyeluruh:** bilah atas beserta bar tab papan bisa disembunyikan otomatis menjadi pil **`▾ Mathra`**, dan bar kontrol kanan bawah (`Pena`, `Grid/Orbital`, `Rapikan`, `Pas-kan`, zoom) bisa dilipat menjadi pil **`100% ▴`**, melengkapi `Keypad` dan `Alat ▾`. Ditambah dukungan layar penuh native (`F11`) di Windows dan Linux.

### Perbaikan bug sejak v0.1.0 · Neon
- **Zoom 2 fase 60fps & anti-blur:** perbesaran layar kini memakai GPU `transform` yang digabung per frame saat scroll agar bebas lag, lalu settle sekali ke CSS `zoom` saat berhenti sehingga kartu soal, pabrik solver, dan widget tetap tajam sampai 220%. Penggeseran kartu pada zoom tinggi memakai delta GPU `translate3d` sehingga bebas bayangan 1 frame dan bebas jejak ghost di WebKitGTK.
- **Tampilan widget & solver:** memperbaiki header dan 4 slot skin luar widget yang sempat terpotong saat diperbesar, memindahkan gulir ke isi dalam (`.widget-body` dan `.step-scroll-body`), memperbaiki teks sudut di kotak metrik `Bangun Datar 2D`, serta mencegah SVG Layang-layang dan Pythagoras tergencet vertikal oleh flexbox.
- **Kontras tema gelap & submenu:** memperbaiki angka visualisasi SVG yang sebelumnya menyatu dengan latar gelap (dijaga gerbang kontras WCAG `>= 4.5:1`), serta memperbaiki submenu klik kanan yang sempat tembus kartu.
- **Linux & Android:** memperbaiki aplikasi freeze saat menempel teks langkah di Linux, mengganti logo APK Android dari ikon bawaan Tauri menjadi logo Mathra, memperbaiki penyimpanan native `.mathra` dan ekspor PNG di Linux serta Android, dan menambahkan jarak `safe-area-inset-top` agar tombol `Alat ▾`, tab papan, drawer, dan keypad di Android tidak naik menimpa status bar saat bilah atas disembunyikan.
- **Arsitektur & gerbang uji:** memecah `svgRenderers.ts` menjadi 13 modul domain, memodularisasi `main.ts` ke folder `config/`, `io/`, `ui/`, `widgets/`, `skins/`, memperluas Python Differential Oracle ke 733 cross-check, serta memperbarui workflow rilis GitHub Actions ke Node 24 dengan berkas `SHA256SUMS.txt`.

## Unduh dan pasang

Unduh file siap pakai terbaru melalui halaman [GitHub Releases](https://github.com/shofawi/Mathra/releases).

### Android (ARM64)
1. Unduh file `Mathra-android-arm64-release.apk` dari halaman Releases.
2. Buka file APK di ponsel Android kamu dan izinkan pemasangan dari sumber tidak dikenal jika diminta.
3. Jalankan Mathra. Seluruh fitur langsung berjalan offline tanpa login atau koneksi internet.
4. Catatan pembaruan: jika di ponsel sebelumnya terpasang versi lama atau build uji lokal dengan tanda tangan berbeda, hapus pemasangan lama satu kali saja sebelum memasang `Mathra-android-arm64-release.apk`. Pembaruan rilis resmi berikutnya bisa langsung menimpa tanpa menghapus aplikasi.

### Windows (x64)
1. Unduh installer `.exe` (NSIS), `.msi`, atau versi portable `Mathra-windows-x64-portable.exe` dari halaman Releases.
2. Jalankan installer atau file portable tersebut. Karena proyek open-source ini belum memakai sertifikat Code Signing berbayar, Windows SmartScreen mungkin menampilkan peringatan saat pertama dibuka. Klik **More info** lalu **Run anyway**.
3. Untuk memeriksa keutuhan file, cocokkan hash dengan `SHA256SUMS.txt` lewat PowerShell:

```powershell
Get-FileHash Mathra-windows-x64-portable.exe -Algorithm SHA256
```

### Linux Desktop (x86_64)
1. Unduh paket `.deb`, `.AppImage`, atau arsip binary `Mathra-linux-x64-standalone.tar.gz` dari halaman Releases.
2. Jika memakai binary standalone, ekstrak lalu pasang ke direktori lokal:

```bash
tar -xzf Mathra-linux-x64-standalone.tar.gz
chmod +x mathra-app
install -Dm755 mathra-app ~/.local/bin/mathra
```

3. Jalankan lewat terminal dengan perintah `mathra` atau klik ganda file-nya. Pastikan paket WebKitGTK (`webkit2gtk-4.1` dan `gtk3`) sudah terpasang di distro Linux kamu. Untuk cek integritas file: `sha256sum -c SHA256SUMS.txt`.

## Panduan cara pakai

### 1. Membuat dan mengubah kartu soal
- Klik tombol **+ Soal** di kanan atas papan, klik kanan pada area kosong papan lalu pilih **Buat kartu di sini**, atau buka panel **Keypad** di sisi kiri layar untuk menyusun pecahan, akar, pangkat, matriks, integral, dan deret.
- Buka tombol **Rumus** untuk memilih 70 contoh siap pakai dari Katalog Rumus yang sudah disortir berdasarkan jenjang (**SD**, **SMP**, **SMA**, **Kuliah**) dan topik, atau simpan rumus milikmu sendiri di tab **Rumus saya**.
- Untuk mengubah angka di dalam kartu, **ketuk 2× tepat pada angkanya** untuk edit cepat, atau pilih **Ubah isi** dari menu `⋮` kartu.
- Untuk memberi nama kartu (misalnya `No 1` atau `Soal Budi`), **ketuk 2× judul kecil di pojok kiri atas kartu** atau pilih **Ganti judul** dari menu `⋮`.

### 2. Melihat jawaban langsung dan cara hitung visual
- Ketuk tombol `⋮` (atau klik kanan / tekan tahan di layar sentuh) pada kartu soal mana saja.
- Pilih **Tampilkan jawaban** untuk melahirkan kartu hasil eksak yang otomatis terhubung ke kartu soalnya dengan jalur cabang cahaya.
- Buka cabang **Cara hitung** untuk menampilkan kartu pabrik solver yang sesuai dengan jenis soalnya. Di dalam kartu metode, kamu bisa:
  - Menekan **Putar** atau tombol panah `◀` / `▶` untuk melihat setiap langkah bergantian.
  - Menekan **Semua** untuk membuka seluruh ringkasan langkah sekaligus.
  - Menekan **Dari mana?** pada langkah tertentu untuk melihat uraian tambahan satu tingkat (misalnya rincian turunan $u, v, u', v'$ atau proses substitusi).
  - Menekan **PNG** untuk menyimpan diagram SVG menjadi gambar beresolusi tinggi.
  - Menekan **Penuh** agar tampilan lebih lega di layar ponsel maupun proyektor, lalu atur ukuran rumus dengan tombol `A−` / `A+`.

### 3. Menggabungkan kartu jadi operasi atau sistem persamaan
- Seret satu kartu tepat ke atas kartu lain lalu lepaskan.
- Jika keduanya berupa angka atau ekspresi, pilih operator (`+`, `−`, `×`, `÷`, `^`, atau `=`) untuk menggabungkannya.
- Jika keduanya berupa persamaan (misalnya `2x + y = 10` dan `x - y = 2`), keduanya otomatis bisa digabung menjadi satu kartu sistem persamaan (SPLDV/SPLTV).

### 4. Warna neon, latar papan, dan skin kustom
- Setiap kartu soal, kartu hasil, catatan, pabrik solver, dan widget bisa diganti warnanya lewat pemilih warna (Netral, 5 warna preset, atau tombol `+` untuk warna kustom `#hex`). Warna dekorasi pesawat, pabrik, dan jalur cahaya otomatis ikut menyesuaikan.
- Klik tombol latar (`Orbital`) di bar kanan bawah atau buka **Pengaturan** untuk memilih latar papan (**Orbital**, **Blueprint**, **Sektor**, **Grid**, **Polos**) dan warna rona papan.
- Di **Pengaturan**, kamu juga bisa mengatur gerak skin (**Hidup**, **Statis**, **Polos**), memindahkan posisi pesawat kartu (Atas/Kiri/Kanan/Bawah), mengunduh template `.mathra-skin.json`, atau mengimpor skin buatan sendiri.
- Untuk menghubungkan objek apa saja di papan, klik **Hubungkan ke...** di menu `⋮` kartu atau ikon rantai pada bilah judul widget dan kartu solver, lalu ketuk tujuan. Ketuk tombol `×` di tengah lengkungan garis cahaya atau pil **Terhubung** untuk memutus sambungan kapan saja.

### 5. Widget interaktif, pena coret, dan multi-lembar
- Buka **+ Widget** di kanan atas papan (atau klik kanan papan) untuk menaruh 10 widget interaktif yang dikelompokkan dalam **Geometri** (Bangun Ruang 3D, Bangun Datar 2D & Pythagoras, Vektor & Geometri 2D), **Satuan & Bit** (Konverter Satuan, Lab Biner & Bitwise 8-Bit), serta **Statistika** (Diagram Lingkaran/Donat/Batang, Box Plot & Ringkasan Data, Distribusi Normal, Uji-t, dan Regresi Polinomial).
- Setiap tombol output di dalam widget (seperti `→ Volume`, `→ Luas`, `→ Liter`, `+ Jatuhkan ke Papan`) langsung menaruh kartu hasil ke papan sekaligus menyambungkannya dengan jalur cahaya sewarna widget.
- Klik **Pena** di dock bawah untuk mencoret bebas, memberi stabilo, atau menghapus goresan langsung di atas papan.
- Gunakan bar **Papan 1 · +** di pojok kiri atas untuk membuat banyak lembar papan terpisah, mengganti nama lembar, dan memberi warna latar khusus per lembar.

### 6. Mode auto-hide, SS Bersih, dan pintasan keyboard
- Klik tombol panah atas di ujung kanan bilah atas (atau aktifkan di Pengaturan) untuk menyembunyikan bilah atas dan tab papan ke pil **`▾ Mathra`**. Bar kontrol kanan bawah juga bisa dilipat lewat tombol `›` menjadi pil zoom **`100% ▴`** agar ruang kanvas makin luas.
- Klik ikon kamera di bilah atas atau tekan `Shift+F` untuk masuk ke **Mode SS Bersih**. Seluruh kontrol dan tombol `×` pada jalur cabang disembunyikan agar papan tampil bersih untuk tangkapan layar atau presentasi kelas. Tekan `Esc` atau sentuh pojok kanan bawah untuk kembali normal.

| Pintasan | Fungsi |
| :--- | :--- |
| `F11` | Masuk atau keluar mode layar penuh (Windows & Linux) |
| `Shift + R` | Merapikan susunan seluruh kartu, metode, dan widget tanpa tumpang tindih |
| `Shift + 1` | Memaskan seluruh isi papan ke layar (`Pas-kan`) |
| `Shift + 0` | Mengembalikan zoom papan ke `100%` |
| `Shift + F` | Masuk atau keluar dari Mode SS Bersih |
| `Esc` | Keluar dari Mode SS Bersih, mode sambung jalur, atau menutup dialog |
| `Ctrl + V` | Menempel rumus LaTeX atau matriks `[[...]]` langsung ke papan (teks biasa/JSON masuk ke kartu catatan) |
| `Ctrl + Z` / `Ctrl + Y` | Undo dan Redo perubahan kartu di papan |
| `Ctrl + \` | Membuka atau menyembunyikan panel Keypad kiri |

## Ringkasan fitur matematika

- Aritmetika dan SD lengkap: bilangan bulat besar, pecahan eksak, penyederhanaan akar kuadrat, rasionalisasi penyebut, perkalian bersusun dan metode kisi (lattice), penjumlahan dan pengurangan bersusun, porogapit, pohon faktor prima, tabel sengkedan FPB dan KPK, persentase visual, perbandingan senilai dan berbalik nilai, skala peta, sudut jam analog, diagram lingkaran 360°, sifat eksponen dan logaritma, faktorial dan kombinatorika (`nCr`, `nPr`), serta deret sigma dan produk.
- Sistem bilangan dan logika: konversi biner, oktal, desimal, dan heksadesimal, lab 8-bit interaktif, operasi bitwise (`AND`, `OR`, `XOR`, `NOT`, shift), Two's Complement, modulo Euclidean, serta tabel kebenaran logika proposisi.
- Aljabar, himpunan, dan sistem persamaan: himpunan & Diagram Venn, persamaan linear (neraca dan pindah ruas), persamaan kuadrat (pemfaktoran, melengkapkan kuadrat, rumus ABC), pertidaksamaan dan nilai mutlak garis bilangan, Program Linear 2D (daerah layak DHP & uji titik pojok), fungsi komposisi dan fungsi invers, pembagian polinomial metode Horner, ekspansi binomial Segitiga Pascal, barisan dan deret pasangan Gauss, serta SPLDV dan SPLTV (eliminasi, substitusi, campuran, Cramer, Gauss-Jordan).
- Geometri, vektor, dan satuan: bangun ruang 3D interaktif (kubus, balok, tabung, kerucut, bola, limas, prisma), bangun datar 2D dan Pythagoras 3 mode (miring, alas, tinggi), transformasi geometri 2D (translasi, refleksi, rotasi, dilatasi), sudut lingkaran dan kesebangunan, ruas garis dan vektor 2D, bilangan kompleks dan bidang Argand, tangga satuan SI (panjang, massa, luas, volume/liter), dan operasi satuan campuran dengan penjaga dimensi.
- Kalkulus, matriks, peluang, dan statistika: turunan simbolik, titik stasioner, limit dan aturan L'Hôpital, integral tentu dan tak tentu (substitusi, parsial, jumlah Riemann, Gauss-Kronrod), metode Newton-Raphson, persamaan diferensial biasa (RK4), determinan Sarrus dan operasi matriks (invers, RREF, eigen, LU, SVD, Gram-Schmidt), distribusi Binomial dan pohon Teorema Bayes, statistika deskriptif, distribusi normal, uji-t, dan regresi polinomial.
- Studio Grafik X-Y: kurva dengan sampling adaptif dan pemutusan asimtot otomatis (`1/x`, `tan(x)`), akar dan titik potong numerik, parameter slider dinamis, serta mode Trace dan proyeksi vektor.

## Tentang pembuat

Mathra lahir dari keresahan saya sendiri saat belajar matematika. Sering kali belajar terasa kaku dan cepat membosankan kalau kita hanya berhadapan dengan barisan angka yang diam di kertas atau kalkulator yang langsung memunculkan hasil akhir tanpa memperlihatkan prosesnya. Dari sana saya ingin membuat sebuah ruang belajar interaktif tempat kita bisa berinteraksi langsung dengan angka, menggeser dan mengutak-atik soal, serta membayangkan visualisasinya secara nyata. Harapannya, saat kita melihat langsung bagaimana sebuah hitungan bekerja, dari cara bersusun dan pecahan sampai grafik dan bangun ruang, belajar dalam waktu lama pun tetap terasa menarik dan tidak mudah membuat jenuh.

Seluruh bagian aplikasi ini saya kerjakan seorang diri dari awal melalui proses yang cukup panjang. Tahap pertama dimulai dari menyusun alur logika perhitungan dan cara kerja papan agar setiap kartu bisa saling berhubungan dan diolah dengan rapi. Setelah fondasinya terbentuk, saya masuk ke tahap pengujian ketat dan penguatan logika mesin hitungnya, mulai dari menjaga hasil perhitungan tetap eksak tanpa kesalahan pembulatan, menangani berbagai bentuk input dan kasus batas, sampai menyelaraskan setiap langkah penyelesaian agar selalu patuh pada hukum dan kaidah matematika yang berlaku.

Setelah sisi perhitungannya matang, proses berlanjut ke perancangan tampilan dan kenyamanan pakai (UI/UX). Di tahap ini saya memikirkan bagaimana agar papan tetap enak dilihat dalam waktu lama, mudah dipahami tanpa perlu banyak penjelasan, nyaman dipakai di layar komputer maupun ponsel, serta tetap mulus saat digeser dan diperbesar. Hampir semua detail harus dipikirkan matang-matang, diuji berulang kali, lalu dibenahi sedikit demi sedikit setiap kali ada hal yang terasa kurang pas.

Motivasi di balik semua proses itu sebenarnya sederhana. Saya ingin siapa pun dapat belajar matematika dengan baik, merasa nyaman, lebih menyenangkan, dan bisa saling berinteraksi saat mengeksplorasi soal. Saya juga berharap Mathra bisa pelan-pelan mengubah sudut pandang terhadap matematika, dari yang tadinya terasa membosankan, susah, dan kurang asyik menjadi lebih seru, tidak cepat membuat bosan, dan membantu kita membayangkan bahwa matematika benar-benar berguna bagi kita semua. Karena itulah Mathra saya buat sepenuhnya gratis, tanpa iklan sama sekali, bisa digunakan secara offline tanpa koneksi internet, dan dioptimalkan supaya berjalan cepat di perangkat.

Sebagai karya yang dibangun sendiri, saya menyadari Mathra masih bisa memiliki kekurangan. Saya memohon maaf apabila suatu saat aplikasi ini tidak berjalan sebagaimana mestinya, baik karena muncul error, cacat logika pada soal tertentu, kendala tampilan, maupun hal lainnya. Jika kamu punya kritik, saran, atau menemukan bug agar Mathra bisa berjalan lebih baik lagi ke depannya, hubungi saya lewat DM Instagram di **[@ahmad_shoft](https://instagram.com/ahmad_shoft)** atau buka Issue di **[github.com/shofawi/Mathra](https://github.com/shofawi/Mathra)**.

## Pengembangan dan build lokal

Bagian ini ditujukan bagi pengembang yang ingin memeriksa kode sumber, menjalankan pengujian, atau membangun binary sendiri.

### Struktur repositori
- `crates/mathra-core` : mesin matematika murni dalam Rust tanpa dependensi UI/Tauri/Android (parser, AST, aritmetika eksak berbasis `dashu`, solver metode langkah demi langkah, kalkulus, aljabar linear, statistika, satuan, dan state papan `.mathra` skema v1).
- `app/src-tauri` : lapisan jembatan Tauri v2 dan command IPC antara mesin inti dan antarmuka.
- `app/src` : frontend TypeScript modular (`svg/`, `widgets/`, `skins/`, `ui/`, `config/`, `io/`) + Canvas 2D 3-layer + SVG + MathLive + KaTeX.
- `scripts/verify_differential_oracle.py` : skrip verifikasi diferensial terhadap Python `fractions`, `math`, dan `numpy`.

### Menjalankan mode pengembangan

```bash
cd app
npm install
npm run tauri dev
```

### Menjalankan seluruh pengujian

```bash
# Jalankan seluruh 6 gerbang uji sekaligus (unit, PBT, step-consistency, metamorphic, IPC, 733 cek oracle, frontend, dan smoke benchmark)
bash scripts/verify_all.sh
```

### Build rilis

```bash
# Linux standalone binary
npm --prefix app run tauri -- build --no-bundle -- --offline

# Android ARM64 APK (membutuhkan JDK 21, Android SDK, NDK, dan target aarch64-linux-android)
cd app
npx tauri android build --apk --target aarch64
# Hasil build lokal berada di app/src-tauri/gen/android/app/build/outputs/apk/universal/release/ (*release-unsigned.apk).
# Agar bisa menimpa APK rilis GitHub di HP tanpa uninstall, sign APK hasil build lokal dengan `zipalign` + `apksigner` memakai keystore rilis yang sama seperti secret GitHub Actions.
```

## Lisensi

Proyek ini dirilis di bawah lisensi [GNU General Public License v3.0](LICENSE).
