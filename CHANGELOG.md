# Changelog Mathra

Seluruh perubahan penting pada Mathra dicatat di berkas ini.

## [0.2.7] - 2026-12-14

### Bedah Langkah & Alur Kalkulus
- Menambahkan field opsional `sub_steps` pada `LinearStep` beserta tombol lipat satu tingkat `Dari mana?` di kartu langkah, sehingga rincian turunan $u, v, u', v'$ dan turunan substitusi bisa dibuka seperlunya tanpa mengubah hitungan langkah pemutar.
- Menerapkan perambatan rencana antiturunan (`Plan Propagation`) dan substitusi sebelum evaluasi (`Show-Before-Eval`) pada integral tentu, sehingga alasan metode, perubahan batas $x \to u$, dan substitusi batas mentah terlihat sebelum angka akhir `RBig`.
- Merapikan integral parsial (`ByParts`): menghilangkan koefisien `1` pada `du = dx`, menyederhanakan hasil kali `u * v`, menampilkan integral sisa $\int v\,du$ dan bentuk jabaran sebelum pemfaktoran, serta mengarahkan $\int c\ln(ax+b)\,dx$ ke jalur parsial.
- Menambahkan analisis tanda eksak (`is_strictly_positive_real`) untuk menghilangkan tanda mutlak pada $\ln(|u|)$ saat $u > 0$ selalu berlaku, serta penyederhanaan hasil bagi polinomial eksak (`poly_gcd`) pada aturan pembagian turunan seperti $\frac{x^2 - 4}{x - 2} \to 1$.

### Mode Penuh, Notasi Buku Teks, & Kartu Visual
- Merender rumus langkah utama memakai `\displaystyle` dengan skala otomatis saat mode `Penuh` aktif dan tombol zoom `A−` / `%` / `A+` (`90%` sampai `150%`) yang tersimpan di `localStorage`.
- Menghapus `backdrop-filter: blur()` dari latar modal `Penuh`, mengisolasi reflow modal dengan `contain: layout style`, menjeda animasi latar belakang sementara, dan menjaga posisi gulir tetap diam saat tombol `Dari mana?` / `Tutup rincian` diklik.
- Menghilangkan `\cdot` berlebih pada perkalian implisit yang aman untuk roundtrip (`6x`, `2x(x-2)`, `x e^{3x}`), merender inline math `$...$` di seluruh deskripsi langkah serta banner grafik turunan, dan melipat rincian teks berulang di mode `Semua`.
- Memperbarui kartu `Operasi Pecahan` dan label `Pecahan senilai` FPB ke KaTeX (`\frac`/`\tfrac`) dengan proporsi batang pecahan campuran `1 utuh` dan sisa yang seimbang, memperbaiki Porogapit desimal (`0,75` dan penanda pinjaman `18 -> 180`), serta menaikkan kontras SVG `Porogapit Bulat & Sisa` di tema gelap.
- Merapikan `Eliminasi Gauss-Jordan` (inline math di deskripsi, kebalikan eksak pivot pecahan tanpa `\frac{1}{\frac{a}{b}}`, serta panah transformasi `\Longrightarrow`), memperbaiki notasi langkah metode Horner, memformat pemisah ribuan `\,` pada penjabaran pangkat bulat seperti `8^9`, dan mencegah angka raksasa (`8^50`) terpotong scrollbar atau berulang di deskripsi.
- Memperluas router metode `det(M)` agar langsung menawarkan Determinan Sarrus/2×2, Gauss-Jordan, dan LU serta menghapus kurung ganda `det((...))` di pretty-printer.

### Catatan LaTeX, Paste Kanvas, & Perbaikan Lintas Platform
- Menambahkan render LaTeX inline (`$...$`, `\(...\)`) dan display (`$$...$$`, `\[...\]`) pada mode baca kartu catatan (`DATA SLATE`) sambil tetap menyimpan teks mentah saat disunting.
- Menambahkan normalisasi tempel `Ctrl+V` di Papan Utama (`normalizePastedMathLatex`), konversi otomatis matriks array `[[...]]` ke `\begin{bmatrix}...\end{bmatrix}`, dan guard `classifyBoardPasteText` agar objek JSON atau array berkutip dialihkan aman ke kartu catatan dengan kurung kurawal tetap utuh.
- Membereskan scrollbar ganda pada opsi pecahan di Windows WebView2, posisi docking probe agar tidak menutupi label bawah, topbar & padding kamera Android Portrait, serta reflow orientasi Portrait dan Landscape tanpa mereset progres sektor.

## [0.2.5] - 2026-12-14

### Sektor Latihan & Tata Letak Orbital
- **Hierarki Massa (`massRank`) & Formasi Otomatis:** Sektor Latihan kini menata objek secara prosedural menjadi formasi **Orbital** (3 cincin semantik: Dalam Bintang, Tengah Planet, Luar Gugus Asteroid), **Circumbinary**, **Dual-Hub** (dilengkapi penjaga koridor tengah `±29°` agar node Hub A dan Hub B tidak bersenggolan di jalur jembatan), atau **Jittered Grid**.
- **Sabuk Asteroid Komposit & Bioma Round-Robin:** Sabuk asteroid dirender dengan maksimal 2 elemen `<path>` komposit ringan. Setiap arketipe memiliki palet bioma prosedural yang diputar secara merata (round-robin) sebelum berulang, lengkap dengan bulan mini yang mengorbit pada planet.
- **Opsi Sesi 4 sampai 16 Objek & Heavy Cap:** Konfigurasi sektor mendukung `4 | 6 | 8 | 12 | 16` objek dengan Heavy Cap pada sesi besar agar komposisi Black Hole, Bintang, Planet, dan Gugus Asteroid tetap proporsional.

### Generator Soal Eksak (12 Topik Aktif) & Arketipe Gelombang 2
- **Mesin Generator Deterministik di `mathra-core`:** Generator berbasis miskonsepsi pedagogis menggunakan aritmetika eksak (`ExactValue`/`RBig`) dengan seed 50-bit aman untuk JS, evaluasi instan Pilihan Ganda maupun Mode Isian Eksak via IPC Tauri, serta jembatan **`Buka di Papan ↗`** untuk membedah langkah hitung.
- **8 Topik Gelombang 1:** Urutan Operasi (`kabataku`), Pecahan (`pecahan`), Persamaan Linear 1 Variabel (`linear`), Persamaan Kuadrat (`kuadrat`), SPLDV (`spldv`), Eksponen & Logaritma (`eksponen_log`), Turunan Dasar (`turunan_dasar`), dan Konversi Biner & Bitwise (`biner_bitwise`).
- **4 Topik & Arketipe Gelombang 2:** Integral Dasar (`integral_dasar`, Bintang Raksasa Biru), Determinan Matriks (`matriks_det`, Bintang Kuning/Pulsar), Kombinatorika & Faktorial (`kombinatorika`, Bintang Kerdil Merah), serta Statistika Deskriptif Mean (`statistika_dasar`, Gugus Asteroid).

### Kamera 2-Layer, Probe Dinamis, & Remnant Permanen
- **Kamera 2-Layer Asimetris:** Memisahkan kanvas dunia (`.sector-world`, Bounded Pan/Zoom) dari panel soal KaTeX pada `scale(1)` (`.practice-callout-overlay`) agar rumus selalu tajam saat Focus Zoom di Desktop maupun Android Portrait.
- **Pesawat Probe Recon Ship:** Desain ulang pesawat menjadi Sleek Sci-Fi Recon Ship dengan orientasi rotasi dinamis (shortest-angle accumulation), nyala twin ion thruster saat terbang, scanner cone tipis saat fokus, serta reaksi fisik recoil saat jawaban salah dan evasive pullback saat perisai habis.
- **Efek Hancur & 6 Wujud Remnant Permanen:** Saat Shield 0/3, objek memutar efek hancur singkat (~500 ms, auto-cleanup DOM) lalu berganti menjadi remnant permanen: **Puing** (Planet Batu), **Inti** (Planet Gas), **Retakan** (Black Hole), **Offline** (Planet AI), **Nebula** (Bintang), dan **Tersebar** (Gugus Asteroid). Jika pusat/hub orbit gagal, garis cincin dan jembatannya berubah putus-putus redup.
- **Kotak Hitam Evaluasi & Banner Sektor Tuntas:** Klik remnant kapan saja untuk meninjau riwayat percobaan salah beserta `diagnostic_hint`. Panel evaluasi menjaga header dan tombol aksi tetap menempel, dan banner **Sektor Tuntas** muncul begitu seluruh objek selesai diproses.

### Mode Remedial & Zoom Rumus Soal
- **Riwayat Penguasaan Offline-First (`practiceMastery.ts`):** Mencatat statistik per topik (`attempts`, `clearedCount`, `collapsedCount`, `totalShieldLost`, `lastSeenAt`, dan maks 3 `recentMistakes`) ke `localStorage` berversi dengan sanitasi aman, serta tombol **Reset Riwayat Latihan**.
- **Pindai & Latih Titik Lemah:** Preset **`Pindai Titik Lemah`** di Popover Konfigurasi dan tombol cepat **`Latih Titik Lemah`** di banner `Sektor Tuntas` memilih 2 sampai 4 topik terlemah secara deterministik, disertai penanda halus **Mode Remedial** di HUD.
- **Zoom Rumus Soal Tajam & Quick Inspect (`⤢`):** Kontrol `A−` / `1×` / `A+` mengubah `--practice-math-scale` (`1×`, `1.25×`, `1.45×`) murni lewat `font-size` (tanpa `transform: scale()`) dengan `overflow-x: auto` untuk matriks/deret lebar. Tombol `⤢` atau ketuk kotak rumus membuka Quick Inspect skala `~1.7×` dengan prioritas `Esc` bertingkat (tutup inspect dulu sebelum keluar dari Focus Zoom).

### Performa, Tema Terang, & Polish Lintas Tab
- **Mode Ringan (`.is-lite-mode`):** Saklar di Pengaturan (bawaan awal mengikuti `prefers-reduced-motion`) mematikan animasi kontinu, efek partikel, blur overlay, serta menurunkan gerak skin Papan Utama secara sementara.
- **Latar Kosmik Prosedural & Viewport Culling:** Latar Papan Utama berbagi mesin kosmik prosedural dengan landmark langka (`includeLandmarks`), palet tinta astronomi yang kontras di Tema Terang, culling `.is-offscreen` aman (`visibility: hidden`), serta konsistensi `autoHideTopbar` antar tab `Latihan | Papan | Grafik`.

## [0.2.0] - 2026-12-11

### Cosmos Edition
- 44 skin SVG bawaan (18 pesawat kartu soal, 16 pabrik solver, 10 stasiun widget) beserta dukungan skin kustom `.mathra-skin.json` dengan sanitasi ketat.
- 5 latar papan prosedural (Orbital, Blueprint, Sektor, Grid, Polos) dan mode auto-hide bilah atas serta kontrol bawah.
- Perluasan materi lengkap SD sampai Kuliah (70 preset Katalog Rumus dengan filter jenjang), zoom 2 fase 60fps anti-blur, perbaikan Linux/Android, serta workflow rilis lintas platform (Windows, Linux, Android ARM64) dengan `SHA256SUMS.txt`.

## [0.1.0] - 2026-12-08

### Neon Edition
- Rilis perdana papan matematika interaktif offline Mathra berbasis Rust (`mathra-core`) + Tauri v2 + KaTeX + MathLive untuk Windows, Linux, dan Android.
