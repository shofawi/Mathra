# Changelog Mathra

Seluruh perubahan penting pada Mathra dicatat di berkas ini.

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
