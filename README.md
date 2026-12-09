<p align="center">
  <img src="mathra.jpg" alt="Logo Mathra" width="88" style="border-radius: 18px;" />
</p>

<h1 align="center">Mathra</h1>

<p align="center">
  Papan matematika interaktif yang berjalan cepat, offline, gratis, dan tanpa iklan untuk Windows, Linux, dan Android.
</p>

<p align="center">
  <a href="https://github.com/shofawi/Mathra/releases"><img src="https://img.shields.io/badge/Versi-v0.1.0%20Neon-0284c7?style=flat-square" alt="Versi" /></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/Lisensi-GPL--3.0-10b981?style=flat-square" alt="Lisensi GPL-3.0" /></a>
  <img src="https://img.shields.io/badge/Platform-Windows%20%7C%20Linux%20%7C%20Android-8b5cf6?style=flat-square" alt="Platform" />
  <img src="https://img.shields.io/badge/Offline-100%25%20Lokal-f59e0b?style=flat-square" alt="Offline" />
</p>

Mathra dirancang sebagai ruang belajar matematika visual tempat pengguna bisa berinteraksi langsung dengan angka, menggeser dan menggabungkan soal, memutar langkah penyelesaian satu per satu, hingga merangkai alur pengerjaan dengan jalur cahaya dan warna neon di papan tak terbatas.

## Cuplikan tampilan

### Papan Neon, jalur cabang cahaya, dan visualisasi interaktif

| Pohon Faktor & Jalur Cabang | Bangun Ruang 3D & Bangun Datar 2D | Integral Riemann & Gauss-Kronrod |
| :---: | :---: | :---: |
| <img src="preview/photo_51548.png" alt="Pohon Faktor Prima dan jalur cabang cahaya" width="230" /> | <img src="preview/photo_51540.png" alt="Widget Bangun Ruang 3D dan Bangun Datar 2D" width="230" /> | <img src="preview/photo_51542.png" alt="Integrasi Numerik Riemann" width="230" /> |

### Aljabar, trigonometri, vektor, dan aritmetika langkah demi langkah

| SPLTV Aturan Cramer | Determinan Sarrus 3×3 | Lingkaran Satuan Trigonometri |
| :---: | :---: | :---: |
| <img src="preview/photo_51543.png" alt="SPLTV Aturan Cramer" width="230" /> | <img src="preview/photo_51539.png" alt="Determinan Matriks Sarrus" width="230" /> | <img src="preview/photo_51547.png" alt="Lingkaran Satuan Trigonometri" width="230" /> |

| Vektor & Geometri 2D | Grid Luas Perkalian Pecahan | Perkalian Bersusun Per Digit | Katalog Rumus Siap Pakai |
| :---: | :---: | :---: | :---: |
| <img src="preview/photo_51545.png" alt="Widget Vektor dan Geometri 2D" width="185" /> | <img src="preview/photo_51546.png" alt="Perkalian Pecahan Grid Luas" width="185" /> | <img src="preview/photo_51544.png" alt="Perkalian Bersusun Spotlight" width="185" /> | <img src="preview/photo_51541.png" alt="Katalog Rumus Mathra" width="185" /> |

## Unduh dan pasang

Unduh file siap pakai terbaru melalui halaman [GitHub Releases](https://github.com/shofawi/Mathra/releases).

### Android (ARM64)
1. Unduh file `Mathra-arm64-signed.apk` dari halaman Releases.
2. Buka file APK di ponsel Android kamu dan izinkan pemasangan dari sumber tidak dikenal jika diminta.
3. Jalankan Mathra. Seluruh fitur langsung berjalan offline tanpa login atau koneksi internet.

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
- Kamu juga bisa membuka tombol **Rumus** untuk memilih contoh siap pakai dari Katalog Rumus (Dasar, Aljabar, Kalkulus, Geometri, Trigo & Log, Matriks & Deret, Lanjutan) atau menyimpan rumus milikmu sendiri di tab **Rumus saya**.
- Untuk mengubah angka di dalam kartu, **ketuk 2× tepat pada angkanya** untuk edit cepat, atau pilih **Ubah isi** dari menu `⋮` kartu.
- Untuk memberi nama kartu (misalnya `No 1` atau `Soal Budi`), **ketuk 2× judul kecil di pojok kiri atas kartu** atau pilih **Ganti judul** dari menu `⋮`.

### 2. Melihat jawaban langsung dan cara hitung visual
- Ketuk tombol `⋮` (atau klik kanan / tekan tahan di layar sentuh) pada kartu soal mana saja.
- Pilih **Tampilkan jawaban** untuk melahirkan kartu hasil eksak yang otomatis terhubung ke kartu soalnya dengan jalur cabang cahaya.
- Buka cabang **Cara hitung** untuk menampilkan kartu langkah visual yang sesuai dengan jenis soalnya. Di dalam kartu metode, kamu bisa:
  - Menekan **Putar** atau tombol panah `◀` / `▶` untuk melihat setiap langkah bergantian.
  - Menekan **Semua** untuk membuka seluruh ringkasan langkah sekaligus.
  - Menekan **PNG** untuk menyimpan diagram SVG menjadi gambar beresolusi tinggi.
  - Menekan **Penuh** agar tampilan lebih lega di layar ponsel maupun proyektor.

### 3. Menggabungkan kartu jadi operasi atau sistem persamaan
- Seret satu kartu tepat ke atas kartu lain lalu lepaskan.
- Jika keduanya berupa angka atau ekspresi, pilih operator (`+`, `−`, `×`, `÷`, `^`, atau `=`) untuk menggabungkannya.
- Jika keduanya berupa persamaan (misalnya `2x + y = 10` dan `x - y = 2`), keduanya otomatis bisa digabung menjadi satu kartu sistem persamaan (SPLDV/SPLTV).

### 4. Warna neon dan jalur cabang cahaya universal
- Setiap kartu soal, kartu hasil, catatan, kartu metode, dan widget bisa diganti warnanya lewat pemilih warna (Netral, 5 warna preset, atau tombol `+` untuk warna kustom `#hex`). Kontras warna dijaga otomatis agar tulisan tetap jelas di mode terang maupun gelap.
- Untuk menghubungkan objek apa saja di papan (misalnya catatan ke widget 3D, atau widget ke kartu hitungan biaya), klik **Hubungkan ke...** di menu `⋮` kartu atau ikon rantai pada bilah judul widget dan kartu metode, lalu ketuk kartu atau widget tujuan.
- Untuk memutus jalur kapan saja, ketuk tombol `×` kecil di tengah lengkungan garis cahaya atau pil **Terhubung** di judul kartu metode. Kartu yang diputus tetap aman berdiri sendiri sebagai catatan mandiri.

### 5. Widget interaktif, pena coret, dan multi-lembar
- Buka **+ Widget** di kanan atas papan (atau klik kanan papan) untuk menaruh **Bangun Ruang 3D** (putar 360°, jaring-jaring, volume dalam Liter), **Bangun Datar 2D & Pythagoras**, **Vektor & Geometri 2D**, **Konverter & Hitung Satuan**, serta 5 widget **Statistika** (Diagram Lingkaran/Donat/Batang, Box Plot, Distribusi Normal, Uji-t, dan Regresi Polinomial).
- Setiap tombol output di dalam widget (seperti `→ Volume`, `→ Luas`, `→ Liter`, `→ Kartu total`) langsung menaruh kartu hasil ke papan sekaligus menyambungkannya dengan jalur cahaya sewarna widget.
- Klik **Pena** di dock bawah untuk mencoret bebas, memberi stabilo, atau menghapus goresan langsung di atas papan.
- Gunakan bar **Papan 1 · +** di pojok kiri atas untuk membuat banyak lembar papan terpisah, mengganti nama lembar, dan memberi warna latar khusus per lembar.

### 6. Mode SS Bersih dan pintasan keyboard
- Klik ikon kamera di bilah atas atau tekan `Shift+F` untuk masuk ke **Mode SS Bersih**. Seluruh tombol kontrol dan tombol `×` pada jalur cabang akan disembunyikan agar papan tampil utuh untuk dokumentasi tangkapan layar atau presentasi kelas. Tekan `Esc` atau sentuh pojok kanan bawah untuk kembali normal.

| Pintasan | Fungsi |
| :--- | :--- |
| `F11` | Masuk atau keluar mode layar penuh (Windows & Linux) |
| `Shift + R` | Merapikan susunan seluruh kartu, metode, dan widget tanpa tumpang tindih |
| `Shift + 1` | Memaskan seluruh isi papan ke layar (`Pas-kan`) |
| `Shift + 0` | Mengembalikan zoom papan ke `100%` |
| `Shift + F` | Masuk atau keluar dari Mode SS Bersih |
| `Esc` | Keluar dari Mode SS Bersih, mode sambung jalur, atau menutup dialog |
| `Ctrl + Z` / `Ctrl + Y` | Undo dan Redo perubahan kartu di papan |
| `Ctrl + \` | Membuka atau menyembunyikan panel Keypad kiri |

## Ringkasan fitur matematika

- Aritmetika dan SD lengkap: bilangan bulat besar, pecahan eksak, penyederhanaan akar kuadrat, rasionalisasi penyebut, perkalian bersusun dan metode kisi (lattice), penjumlahan dan pengurangan bersusun, porogapit, pohon faktor prima, tabel sengkedan FPB dan KPK, persentase visual, perbandingan senilai dan berbalik nilai, skala peta, sudut jam analog, diagram lingkaran 360°, sifat eksponen dan logaritma, faktorial dan kombinatorika (`nCr`, `nPr`), serta deret sigma dan produk.
- Sistem bilangan dan logika: konversi biner, oktal, desimal, dan heksadesimal, lab 8-bit interaktif, operasi bitwise (`AND`, `OR`, `XOR`, `NOT`, shift), Two's Complement, modulo Euclidean, serta tabel kebenaran logika proposisi.
- Aljabar, polinomial, dan sistem persamaan: persamaan linear (neraca dan pindah ruas), persamaan kuadrat (pemfaktoran, melengkapkan kuadrat, rumus ABC), pertidaksamaan dan nilai mutlak garis bilangan, pembagian polinomial metode Horner, ekspansi binomial Segitiga Pascal, barisan dan deret pasangan Gauss, serta SPLDV dan SPLTV (eliminasi, substitusi, campuran, Cramer, Gauss-Jordan).
- Geometri, vektor, dan satuan: bangun ruang 3D interaktif (kubus, balok, tabung, kerucut, bola, limas, prisma), bangun datar 2D dan Pythagoras 3-mode (miring, alas, tinggi), ruas garis dan vektor 2D, tangga satuan SI (panjang, massa, luas, volume/liter), dan operasi satuan campuran dengan penjaga dimensi.
- Kalkulus, matriks, dan statistika: turunan simbolik, titik stasioner, limit, integral tentu dan tak tentu (substitusi, parsial, jumlah Riemann, Gauss-Kronrod), metode Newton-Raphson, persamaan diferensial biasa (RK4), determinan Sarrus dan operasi matriks (invers, RREF, eigen, LU, SVD, Gram-Schmidt), statistika deskriptif, distribusi normal, uji-t, dan regresi polinomial.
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
- `app/src` : frontend TypeScript + Canvas 2D 3-layer + SVG + MathLive + KaTeX.
- `scripts/verify_differential_oracle.py` : skrip verifikasi diferensial terhadap Python `fractions`, `math`, dan `numpy`.

### Menjalankan mode pengembangan

```bash
cd app
npm install
npm run tauri dev
```

### Menjalankan seluruh pengujian

```bash
# Jalankan seluruh 6 gerbang uji sekaligus (unit, PBT, step-consistency, metamorphic, IPC, 583 cek oracle, frontend, dan smoke benchmark)
bash scripts/verify_all.sh
```

### Build rilis

```bash
# Linux standalone binary
npm --prefix app run tauri -- build --no-bundle -- --offline

# Android ARM64 APK (membutuhkan JDK 21, Android SDK, NDK, dan target aarch64-linux-android)
cd app
npx tauri android build --apk --target aarch64
```

## Lisensi

Proyek ini dirilis di bawah lisensi [GNU General Public License v3.0](LICENSE).
