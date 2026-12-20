// Struktur HTML utama untuk papan interaktif, katalog rumus, daftar widget, dan studio grafik.
import {
  ICON_CAMERA,
  ICON_FULLSCREEN_ENTER,
  ICON_GEAR,
  ICON_INFO,
  ICON_MOON,
  ICON_PANEL_HIDE,
  ICON_PASTE,
  ICON_REDO,
  ICON_SAVE,
  ICON_TOPBAR_HIDE,
  ICON_UNDO,
} from "./icons";

export function appTemplate(): string {
  return `
  <div class="shell">
    <div id="topbar-reveal-zone" class="topbar-reveal-zone">
      <button id="btn-topbar-reveal" class="topbar-reveal-pill" type="button" title="Tampilkan bilah atas dan tab papan">▾ Mathra</button>
    </div>
    <header class="topbar">
      <div class="brand">
        <img src="/mathra-icon.jpg" alt="Mathra" />
        <span>Mathra</span>
      </div>
      <nav class="mode-tabs" role="tablist">
        <button class="mode-tab" data-tab="practice" type="button">Latihan</button>
        <button class="mode-tab active" data-tab="board" type="button">Papan</button>
        <button class="mode-tab" data-tab="graph" type="button">Grafik</button>
      </nav>
      <div class="top-actions">
        <button id="btn-undo" class="icon-btn is-icon-only" data-tip="Batalkan (Ctrl+Z)" aria-label="Batalkan" disabled>${ICON_UNDO}</button>
        <button id="btn-redo" class="icon-btn is-icon-only" data-tip="Ulangi (Ctrl+Y)" aria-label="Ulangi" disabled>${ICON_REDO}</button>
        <span class="top-sep" aria-hidden="true"></span>
        <button id="btn-angle" class="icon-btn" data-tip="Mode sudut: Radian / Derajat" aria-label="Mode sudut">RAD</button>
        <span class="top-sep" aria-hidden="true"></span>
        <button id="btn-clean-ss" class="icon-btn is-icon-only" data-tip="Mode SS bersih (Shift+F)" aria-label="Mode SS bersih">${ICON_CAMERA}</button>
        <button id="btn-fullscreen" class="icon-btn is-icon-only desktop-only-btn" data-tip="Layar penuh (F11)" aria-label="Layar penuh">${ICON_FULLSCREEN_ENTER}</button>
        <button id="btn-theme" class="icon-btn is-icon-only" data-tip="Ganti tema terang / gelap" aria-label="Ganti tema">${ICON_MOON}</button>
        <button id="btn-export" class="icon-btn is-icon-only" data-tip="Simpan / muat (.mathra)" aria-label="Simpan atau muat">${ICON_SAVE}</button>
        <button id="btn-settings" class="icon-btn is-icon-only" data-tip="Pengaturan" aria-label="Pengaturan">${ICON_GEAR}</button>
        <button id="btn-about" class="icon-btn is-icon-only" data-tip="Tentang Mathra" aria-label="Tentang Mathra">${ICON_INFO}</button>
        <button id="btn-topbar-fold" class="icon-btn is-icon-only" data-tip="Sembunyikan bilah atas otomatis" data-tip-align="right" aria-label="Sembunyikan bilah atas">${ICON_TOPBAR_HIDE}</button>
      </div>
    </header>

    <main class="workspace">
      <!-- MODE 0: SEKTOR LATIHAN (TATA LETAK ORBITAL & KAMERA 2-LAYER) -->
      <section id="panel-practice" class="panel-view">
        <div id="practice-stage" class="practice-stage">
          <canvas id="practice-bg-canvas" class="practice-bg-canvas" aria-hidden="true"></canvas>
          <div id="practice-cosmic-svg" class="practice-cosmic-svg" aria-hidden="true"></div>

          <div class="practice-hud">
            <div class="practice-hud-left">
              <div class="practice-config-anchor">
                <button id="btn-practice-config" class="practice-pill-btn" type="button" aria-expanded="false">
                  <span>Sektor Latihan</span>
                  <span class="practice-caret" aria-hidden="true">▾</span>
                </button>
                <div id="practice-config-popover" class="practice-config-popover" hidden></div>
              </div>
              <button id="btn-practice-scan" class="practice-pill-btn" type="button" title="Buat formasi soal baru di sektor ini">
                <span class="practice-scan-icon" aria-hidden="true">↻</span>
                <span>Pindai Sektor</span>
              </button>
              <button id="btn-practice-overview" class="practice-pill-btn practice-overview-btn" type="button" title="Kembali ke tampilan penuh peta orbit" hidden>
                <span aria-hidden="true">←</span>
                <span>Peta Orbit</span>
              </button>
            </div>
            <div class="practice-hud-right">
              <div id="practice-remedial-badge" class="practice-remedial-pill" hidden>
                <span class="practice-remedial-dot" aria-hidden="true"></span>
                <span>Mode Remedial</span>
              </div>
              <div id="practice-sector-progress" class="practice-progress-pill" aria-live="polite">
                <span class="practice-progress-dot" aria-hidden="true"></span>
                <span id="practice-progress-label">Sektor: 0/4</span>
              </div>
            </div>
          </div>

          <div id="practice-sector-world" class="sector-world">
            <div id="practice-orbit-layer" class="practice-orbit-layer" aria-hidden="true"></div>
            <div id="practice-nodes-layer" class="practice-nodes-layer"></div>
            <div id="practice-probe-trail" class="practice-probe-trail" aria-hidden="true"></div>
            <div id="practice-probe" class="practice-probe" aria-hidden="true"></div>
          </div>

          <button id="practice-keypad-toggle" class="edge-reveal-tab practice-keypad-tab" type="button" title="Buka keypad isian matematika" hidden>Keypad</button>
          <aside id="practice-keypad-drawer" class="practice-keypad-drawer" hidden aria-label="Keypad isian latihan"></aside>

          <div id="practice-bubble-scrim" class="practice-bubble-scrim" hidden></div>
          <div id="practice-bubble-host" class="practice-callout-overlay" hidden></div>
          <div id="practice-complete-banner" class="practice-complete-banner" hidden></div>
          <div id="practice-inspect-overlay" class="practice-inspect-overlay" hidden></div>
        </div>
      </section>

      <!-- MODE 1: WHITEBOARD PAPAN + AUTO-HIDE 4-TAB KEYPAD + FORMULA CATALOG -->
      <section id="panel-board" class="panel-view active">
        <button id="edge-reveal-tab" class="edge-reveal-tab" type="button" title="Buka keypad">Keypad</button>

        <aside id="keypad-sidebar" class="keypad-sidebar">
          <div class="section-head">
            <span class="section-title">Keypad</span>
            <div style="display:flex;gap:4px">
              <button id="btn-autohide" class="btn-subtle kpad-head-btn" type="button" data-tip="Sembunyikan panel (Ctrl+\\)" aria-label="Sembunyikan panel">${ICON_PANEL_HIDE}</button>
            </div>
          </div>

          <div id="composer-shell" class="composer-shell" data-composer-intent="normal">
            <div class="composer-top-bar">
              <button
                id="composer-intent-pill"
                class="composer-intent-pill"
                type="button"
                title="Ketuk untuk ganti cara baca soal"
                hidden
              ></button>
              <div class="composer-view-controls" role="group" aria-label="Ukuran dan fokus kotak soal">
                <button id="btn-composer-zoom-out" class="composer-mini-btn" type="button" title="Perkecil ukuran rumus" aria-label="Perkecil rumus">A−</button>
                <button id="btn-composer-zoom-pct" class="composer-zoom-pct" type="button" title="Kembalikan ukuran rumus bawaan">100%</button>
                <button id="btn-composer-zoom-in" class="composer-mini-btn" type="button" title="Perbesar ukuran rumus" aria-label="Perbesar rumus">A+</button>
                <button id="btn-composer-focus" class="composer-mini-btn" type="button" title="Perluas kotak soal dan lipat keypad sementara" aria-label="Mode fokus soal" aria-pressed="false">⤢</button>
              </div>
            </div>

            <div id="composer-edit-banner" class="composer-edit-banner" hidden>
              <span class="composer-edit-text">Mengubah kartu di papan</span>
              <button id="btn-composer-edit-cancel" class="composer-edit-cancel" type="button">Batal</button>
            </div>

            <div id="composer-rows-scroll" class="composer-rows-scroll">
              <div class="composer-group composer-group-premises">
                <div id="composer-premises-label" class="composer-group-label" hidden>Diketahui</div>
                <div id="composer-premise-0" class="composer-line is-active" data-composer-kind="premise" data-composer-idx="0">
                  <span class="composer-line-badge" aria-hidden="true">①</span>
                  <div class="math-input-wrap composer-mf-wrap">
                    <math-field id="math-input" class="composer-mf" placeholder="\\text{Tulis soal, mis. } 2x + 5 = 11"></math-field>
                  </div>
                </div>
                <div id="composer-premises-extra" class="composer-extra-list"></div>
              </div>

              <div id="composer-targets-section" class="composer-group composer-group-targets" hidden>
                <div class="composer-targets-head">
                  <div id="composer-targets-label" class="composer-group-label is-target">Cari nilai</div>
                  <div
                    id="composer-proglin-goal"
                    class="composer-proglin-toggle"
                    role="group"
                    aria-label="Tujuan optimasi program linear"
                    hidden
                  >
                    <button id="btn-proglin-maks" class="proglin-goal-btn is-active" type="button" data-proglin-goal="maks" aria-pressed="true" title="Cari nilai maksimum fungsi tujuan">Maks</button>
                    <button id="btn-proglin-min" class="proglin-goal-btn" type="button" data-proglin-goal="min" aria-pressed="false" title="Cari nilai minimum fungsi tujuan">Min</button>
                  </div>
                </div>
                <div id="composer-targets-list" class="composer-extra-list"></div>
              </div>
            </div>

            <div class="composer-action-bar">
              <div class="composer-tools-row">
                <button id="btn-composer-add-premise" class="btn-subtle composer-tool-btn" type="button" title="Tambah baris persamaan atau syarat baru">+ Baris</button>
                <button id="btn-composer-add-target" class="btn-subtle composer-tool-btn" type="button" title="Tambah nilai yang dicari dari syarat di atas">+ Cari nilai</button>
                <button id="btn-paste-quick" class="btn-subtle composer-tool-btn" type="button" title="Tempel rumus atau beberapa baris soal" aria-label="Tempel">${ICON_PASTE}<span>Tempel</span></button>
                <button id="btn-kbd" class="btn-subtle composer-tool-btn" type="button" title="Buka papan huruf dan simbol Yunani" aria-label="Papan huruf dan simbol" aria-pressed="false">⌨ abc</button>
              </div>
              <div class="composer-submit-row">
                <input id="block-label" class="input-label composer-var-input" placeholder="var" maxlength="10" aria-label="Nama variabel kartu" title="Nama variabel kartu (opsional)" />
                <button id="btn-add-block" class="btn-primary composer-submit-btn" type="button">Taruh</button>
              </div>
            </div>
          </div>
          <div id="board-error" class="error-text"></div>

          <div id="keypad-body" class="keypad-body">
          <div class="keypad-tabs" role="tablist">
            <button class="keypad-tab active" data-kpad="basic" type="button">123</button>
            <button class="keypad-tab" data-kpad="func" type="button">f(x)</button>
            <button class="keypad-tab" data-kpad="matrix" type="button">Matriks</button>
            <button class="keypad-tab" data-kpad="series" type="button">Kalkulus</button>
            <button class="keypad-tab" data-kpad="units" type="button">Satuan</button>
            <button class="keypad-tab" data-kpad="templates" type="button">Templat</button>
          </div>

          <div id="keypad-abc-pane" class="keypad-abc-pane" hidden aria-label="Papan huruf dan simbol Yunani">
            <div class="keypad-abc-head">
              <span class="keypad-sublabel" style="margin:0">Huruf &amp; simbol Yunani</span>
              <div class="keypad-abc-head-btns">
                <button id="btn-abc-case" class="composer-mini-btn" type="button" title="Ganti huruf kecil atau kapital">ABC</button>
                <button id="btn-abc-close" class="composer-mini-btn" type="button" title="Kembali ke keypad angka">123</button>
              </div>
            </div>
            <div class="keypad-abc-rows">
              <div class="keypad-abc-row">
                <button class="abc-key" data-abc-letter="q" type="button">q</button>
                <button class="abc-key" data-abc-letter="w" type="button">w</button>
                <button class="abc-key" data-abc-letter="e" type="button">e</button>
                <button class="abc-key" data-abc-letter="r" type="button">r</button>
                <button class="abc-key" data-abc-letter="t" type="button">t</button>
                <button class="abc-key" data-abc-letter="y" type="button">y</button>
                <button class="abc-key" data-abc-letter="u" type="button">u</button>
                <button class="abc-key" data-abc-letter="i" type="button">i</button>
                <button class="abc-key" data-abc-letter="o" type="button">o</button>
                <button class="abc-key" data-abc-letter="p" type="button">p</button>
              </div>
              <div class="keypad-abc-row">
                <button class="abc-key" data-abc-letter="a" type="button">a</button>
                <button class="abc-key" data-abc-letter="s" type="button">s</button>
                <button class="abc-key" data-abc-letter="d" type="button">d</button>
                <button class="abc-key" data-abc-letter="f" type="button">f</button>
                <button class="abc-key" data-abc-letter="g" type="button">g</button>
                <button class="abc-key" data-abc-letter="h" type="button">h</button>
                <button class="abc-key" data-abc-letter="j" type="button">j</button>
                <button class="abc-key" data-abc-letter="k" type="button">k</button>
                <button class="abc-key" data-abc-letter="l" type="button">l</button>
              </div>
              <div class="keypad-abc-row">
                <button class="abc-key" data-abc-letter="z" type="button">z</button>
                <button class="abc-key" data-abc-letter="x" type="button">x</button>
                <button class="abc-key" data-abc-letter="c" type="button">c</button>
                <button class="abc-key" data-abc-letter="v" type="button">v</button>
                <button class="abc-key" data-abc-letter="b" type="button">b</button>
                <button class="abc-key" data-abc-letter="n" type="button">n</button>
                <button class="abc-key" data-abc-letter="m" type="button">m</button>
                <button class="abc-key is-del" data-abc-action="backspace" type="button" title="Hapus satu karakter">⌫</button>
              </div>
              <div class="keypad-abc-row is-greek">
                <button class="abc-key is-sym" data-abc-val="\\alpha" type="button">α</button>
                <button class="abc-key is-sym" data-abc-val="\\beta" type="button">β</button>
                <button class="abc-key is-sym" data-abc-val="\\gamma" type="button">γ</button>
                <button class="abc-key is-sym" data-abc-val="\\theta" type="button">θ</button>
                <button class="abc-key is-sym" data-abc-val="\\lambda" type="button">λ</button>
                <button class="abc-key is-sym" data-abc-val="\\pi" type="button">π</button>
                <button class="abc-key is-sym" data-abc-val="\\sigma" type="button">σ</button>
                <button class="abc-key is-sym" data-abc-val="\\Delta" type="button">Δ</button>
              </div>
              <div class="keypad-abc-row is-util">
                <button class="abc-key is-util-btn" data-abc-val="," type="button">,</button>
                <button class="abc-key is-util-btn" data-abc-val="=" type="button">=</button>
                <button class="abc-key is-util-btn" data-abc-val="\\left(#0\\right)" type="button">( )</button>
                <button class="abc-key is-space" data-abc-val=" " type="button">Spasi</button>
                <button class="abc-key is-util-btn" data-abc-val="+" type="button">+</button>
                <button class="abc-key is-util-btn" data-abc-val="-" type="button">−</button>
              </div>
            </div>
          </div>

          <!-- TAB 1: DASAR -->
          <div class="keypad-pane active" data-kpane="basic">
            <div>
              <div class="keypad-sublabel">Angka &amp; hitung</div>
              <div class="keypad-grid">
                <button class="pad-key act act-clear" data-action="clear" type="button" title="Bersihkan seluruh input">AC</button>
                <button class="pad-key" data-tap="\\left(#0\\right)" data-sym="( )" type="button" title="Tanda kurung">( )</button>
                <button class="pad-key eq-key" data-tap="=" data-sym="=" type="button" title="Tanda sama dengan">=</button>
                <button class="pad-key act act-del" data-action="backspace" type="button" title="Hapus satu karakter (Backspace)">⌫</button>

                <button class="pad-key" data-seed="7" data-sym="7" type="button">7</button>
                <button class="pad-key" data-seed="8" data-sym="8" type="button">8</button>
                <button class="pad-key" data-seed="9" data-sym="9" type="button">9</button>
                <button class="pad-key op" data-op="div" data-sym="÷" type="button">÷</button>

                <button class="pad-key" data-seed="4" data-sym="4" type="button">4</button>
                <button class="pad-key" data-seed="5" data-sym="5" type="button">5</button>
                <button class="pad-key" data-seed="6" data-sym="6" type="button">6</button>
                <button class="pad-key op" data-op="mul" data-sym="×" type="button">×</button>

                <button class="pad-key" data-seed="1" data-sym="1" type="button">1</button>
                <button class="pad-key" data-seed="2" data-sym="2" type="button">2</button>
                <button class="pad-key" data-seed="3" data-sym="3" type="button">3</button>
                <button class="pad-key op" data-op="sub" data-sym="−" type="button">−</button>

                <button class="pad-key" data-seed="0" data-sym="0" type="button">0</button>
                <button class="pad-key" data-tap="." data-sym="." type="button" title="Koma desimal">.</button>
                <button class="pad-key" data-seed="x" data-sym="x" type="button">x</button>
                <button class="pad-key op" data-op="add" data-sym="+" type="button">+</button>
              </div>
            </div>

            <div>
              <div class="keypad-sublabel">Ubah nilai</div>
              <div class="keypad-grid">
                <button class="pad-key tf" data-tf="sqrt" data-sym="√" type="button" title="Akar kuadrat">√</button>
                <button class="pad-key tf" data-tf="square" data-sym="x²" type="button" title="Kuadrat">x²</button>
                <button class="pad-key tf" data-tf="cube" data-sym="x³" type="button" title="Pangkat tiga">x³</button>
                <button class="pad-key tf" data-tf="percent" data-sym="%" type="button" title="Persen (bagi 100)">%</button>
                <button class="pad-key tf" data-tf="abs" data-sym="|x|" type="button" title="Nilai mutlak">|x|</button>
                <button class="pad-key tf" data-tf="reciprocal" data-sym="1/x" type="button" title="Kebalikan">1/x</button>
                <button class="pad-key tf" data-tf="negate" data-sym="±" type="button" title="Balik tanda">±</button>
                <button class="pad-key mat" data-seed="\\frac{1}{2}" data-tap="\\frac{#0}{#?}" data-sym="a/b" type="button" title="Pecahan">a/b</button>
              </div>
            </div>

            <div>
              <div class="keypad-sublabel">Templat cepat</div>
              <div class="keypad-grid">
                <button class="pad-key" data-seed="y" data-sym="y" type="button" title="Variabel y">y</button>
                <button class="pad-key mat" data-tap=" ; " data-sym=";" type="button" title="Pemisah sistem persamaan (SPLDV)">;</button>
                <button class="pad-key mat" data-seed="\\pi" data-sym="π" type="button" title="Konstanta pi">π</button>
                <button class="pad-key mat" data-seed="e" data-sym="e" type="button" title="Konstanta Euler e">e</button>
              </div>
            </div>
          </div>

          <!-- TAB 2: FUNGSI & ALJABAR -->
          <div class="keypad-pane" data-kpane="func">
            <div>
              <div class="keypad-sublabel">Trigonometri</div>
              <div class="keypad-grid cols-3">
                <button class="pad-key tf" data-tf="sin" data-sym="sin" type="button">sin</button>
                <button class="pad-key tf" data-tf="cos" data-sym="cos" type="button">cos</button>
                <button class="pad-key tf" data-tf="tan" data-sym="tan" type="button">tan</button>
                <button class="pad-key tf" data-tf="asin" data-sym="asin" type="button">asin</button>
                <button class="pad-key tf" data-tf="acos" data-sym="acos" type="button">acos</button>
                <button class="pad-key tf" data-tf="atan" data-sym="atan" type="button">atan</button>
              </div>
            </div>

            <div>
              <div class="keypad-sublabel">Pangkat &amp; logaritma</div>
              <div class="keypad-grid cols-3">
                <button class="pad-key tf" data-tf="ln" data-sym="ln" type="button">ln</button>
                <button class="pad-key tf" data-tf="log" data-sym="log" type="button">log</button>
                <button class="pad-key tf" data-tf="exp" data-sym="eˣ" type="button">eˣ</button>
                <button class="pad-key op" data-op="pow" data-sym="^" type="button">xⁿ</button>
                <button class="pad-key mat" data-seed="\\sqrt[3]{8}" data-sym="ⁿ√x" type="button">ⁿ√x</button>
                <button class="pad-key tf" data-tf="abs" data-sym="|x|" type="button">|x|</button>
              </div>
            </div>

            <div>
              <div class="keypad-sublabel">Kombinatorika &amp; bilangan</div>
              <div class="keypad-grid">
                <button class="pad-key" data-seed="5!" data-tap="!" data-sym="!" type="button" title="Faktorial">n!</button>
                <button class="pad-key mat" data-seed="ncr(10, 3)" data-tap="ncr(#0, #?)" data-sym="nCr" type="button" title="Kombinasi">nCr</button>
                <button class="pad-key mat" data-seed="npr(10, 3)" data-tap="npr(#0, #?)" data-sym="nPr" type="button" title="Permutasi">nPr</button>
                <button class="pad-key mat" data-seed="egcd(240, 46)" data-tap="egcd(#0, #?)" data-sym="egcd" type="button" title="FPB dan identitas Bezout">egcd</button>
              </div>
            </div>

            <div>
              <div class="keypad-sublabel">Persamaan &amp; konstanta</div>
              <div class="keypad-grid cols-3">
                <button class="pad-key mat" data-seed="x^2 - 5x + 6 = 0" data-sym="Kuadrat" type="button">Kuadrat</button>
                <button class="pad-key mat" data-seed="\\pi" data-sym="π" type="button">π</button>
                <button class="pad-key mat" data-seed="e" data-sym="e" type="button">e</button>
              </div>
            </div>
          </div>

          <!-- TAB 3: MATRIKS & VEKTOR -->
          <div class="keypad-pane" data-kpane="matrix">
            <div>
              <div class="keypad-sublabel">Ukuran matriks</div>
              <div class="keypad-grid cols-3">
                <button class="pad-key mat" data-seed="\\begin{pmatrix}1 & 2 \\\\ 3 & 4\\end{pmatrix}" data-sym="2×2" type="button">2×2</button>
                <button class="pad-key mat" data-seed="\\begin{pmatrix}1 & 0 & 0 \\\\ 0 & 1 & 0 \\\\ 0 & 0 & 1\\end{pmatrix}" data-sym="3×3" type="button">3×3</button>
                <button class="pad-key mat" data-seed="\\begin{pmatrix}1 & 2 & 3 \\\\ 4 & 5 & 6\\end{pmatrix}" data-sym="2×3" type="button">2×3</button>
                <button class="pad-key mat" data-seed="\\begin{pmatrix}1 & 2 \\\\ 3 & 4 \\\\ 5 & 6\\end{pmatrix}" data-sym="3×2" type="button">3×2</button>
                <button class="pad-key mat" data-seed="\\begin{pmatrix}1 & 0 \\\\ 0 & 1\\end{pmatrix}" data-sym="I₂" type="button">I₂</button>
                <button class="pad-key mat" data-seed="\\begin{vmatrix}1 & 2 \\\\ 3 & 4\\end{vmatrix}" data-sym="|A|" type="button">|A|</button>
              </div>
            </div>

            <div>
              <div class="keypad-sublabel">Operasi matriks</div>
              <div class="keypad-grid cols-3">
                <button class="pad-key tf" data-matop="det" data-sym="det" type="button" title="Seret ke kartu matriks">det(A)</button>
                <button class="pad-key tf" data-matop="inv" data-sym="A⁻¹" type="button" title="Seret ke kartu matriks">A⁻¹</button>
                <button class="pad-key tf" data-matop="transpose" data-sym="Aᵀ" type="button" title="Seret ke kartu matriks">Aᵀ</button>
              </div>
            </div>

            <div>
              <div class="keypad-sublabel">Variabel &amp; jarak</div>
              <div class="keypad-grid cols-3">
                <button class="pad-key" data-seed="a" data-sym="a" type="button">a</button>
                <button class="pad-key" data-seed="b" data-sym="b" type="button">b</button>
                <button class="pad-key mat" data-seed="\\sqrt{a^2 + b^2}" data-sym="Jarak" type="button">√(a²+b²)</button>
              </div>
            </div>
          </div>

          <!-- TAB 4: KALKULUS, DERET & PERTIDAKSAMAAN -->
          <div class="keypad-pane" data-kpane="series">
            <div>
              <div class="keypad-sublabel">Kalkulus &amp; deret</div>
              <div class="keypad-grid cols-3">
                <button class="pad-key mat" data-seed="\\frac{d}{dx}(x^3 - 3x^2)" data-tap="\\frac{d}{dx}(#0)" data-sym="d/dx" type="button" title="Turunan">d/dx</button>
                <button class="pad-key mat" data-seed="\\int (3x^2 + 2x) dx" data-tap="\\int #0\\,dx" data-sym="∫ dx" type="button" title="Integral tak tentu">∫ dx</button>
                <button class="pad-key mat" data-seed="\\int_{0}^{2} (3x^2 + 2x) dx" data-tap="\\int_{#0}^{#?}#?\\,dx" data-sym="∫ₐᵇ" type="button" title="Integral tentu">∫ₐᵇ</button>
                <button class="pad-key mat" data-seed="\\lim_{x \\to 0} \\frac{sin(x)}{x}" data-tap="\\lim_{x \\to #0}#?" data-sym="lim" type="button" title="Limit">lim</button>
                <button class="pad-key" data-seed="\\infty" data-tap="\\infty" data-sym="∞" type="button" title="Tak hingga">∞</button>
                <button class="pad-key mat" data-seed="y' = -y" data-tap="y' = #0" data-sym="y'=" type="button" title="Persamaan diferensial biasa">y' =</button>
                <button class="pad-key mat" data-seed="\\sum_{\\placeholder{}}^{\\placeholder{}}\\placeholder{}" data-tap="\\sum_{#0}^{#?}#?" data-sym="∑ □" type="button" title="Sigma kosong">∑ □</button>
                <button class="pad-key mat" data-seed="\\sum_{i=1}^{5} i^2" data-sym="∑ i²" type="button" title="Contoh sigma">∑ i²</button>
                <button class="pad-key mat" data-seed="\\prod_{\\placeholder{}}^{\\placeholder{}}\\placeholder{}" data-tap="\\prod_{#0}^{#?}#?" data-sym="∏ □" type="button" title="Produk kosong">∏ □</button>
                <button class="pad-key mat" data-seed="\\frac{\\partial}{\\partial x}(x^2*y + sin(x*y))" data-tap="\\frac{\\partial}{\\partial x}(#0)" data-sym="∂/∂x" type="button" title="Turunan parsial terhadap x">∂/∂x</button>
                <button class="pad-key mat" data-seed="\\frac{\\partial}{\\partial y}(x^2*y + y^3)" data-tap="\\frac{\\partial}{\\partial y}(#0)" data-sym="∂/∂y" type="button" title="Turunan parsial terhadap y">∂/∂y</button>
                <button class="pad-key mat" data-seed="\\nabla(x^2*y + y^3)" data-tap="\\nabla(#0)" data-sym="∇f" type="button" title="Vektor gradien">∇f</button>
              </div>
            </div>

            <div>
              <div class="keypad-sublabel">Pertidaksamaan &amp; simbol</div>
              <div class="keypad-grid">
                <button class="pad-key" data-seed="<" data-sym="<" type="button">&lt;</button>
                <button class="pad-key" data-seed=">" data-sym=">" type="button">&gt;</button>
                <button class="pad-key" data-seed="\\le " data-sym="≤" type="button">≤</button>
                <button class="pad-key" data-seed="\\ge " data-sym="≥" type="button">≥</button>

                <button class="pad-key" data-seed="i" data-sym="i" type="button">i</button>
                <button class="pad-key" data-seed="k" data-sym="k" type="button">k</button>
                <button class="pad-key" data-seed="n" data-sym="n" type="button">n</button>
                <button class="pad-key" data-seed="\\pi" data-sym="π" type="button">π</button>

                <button class="pad-key" data-seed="\\alpha" data-sym="α" type="button">α</button>
                <button class="pad-key" data-seed="\\beta" data-sym="β" type="button">β</button>
                <button class="pad-key" data-seed="\\theta" data-sym="θ" type="button">θ</button>
                <button class="pad-key" data-seed=" + \\dots + " data-tap=" + \\dots + " data-sym="..." type="button" title="Elipsis deret (...)">…</button>
              </div>
            </div>
          </div>

          <!-- TAB 5: SATUAN UKURAN (TAG EKSPLISIT ANTI-BENTROK mm vs m×m) -->
          <div class="keypad-pane" data-kpane="units">
            <div>
              <div class="keypad-sublabel">Panjang (ketuk / seret ke kartu)</div>
              <div class="keypad-grid">
                <button class="pad-key unit-key" data-unit="mm" data-tap="\\text{mm}" data-sym="mm" type="button" title="Milimeter (tidak bentrok dengan m×m)">mm</button>
                <button class="pad-key unit-key" data-unit="cm" data-tap="\\text{cm}" data-sym="cm" type="button" title="Sentimeter">cm</button>
                <button class="pad-key unit-key" data-unit="dm" data-tap="\\text{dm}" data-sym="dm" type="button" title="Desimeter">dm</button>
                <button class="pad-key unit-key" data-unit="m" data-tap="\\text{m}" data-sym="m" type="button" title="Meter (aman dari variabel m)">m</button>
                <button class="pad-key unit-key" data-unit="dam" data-tap="\\text{dam}" data-sym="dam" type="button">dam</button>
                <button class="pad-key unit-key" data-unit="hm" data-tap="\\text{hm}" data-sym="hm" type="button">hm</button>
                <button class="pad-key unit-key" data-unit="km" data-tap="\\text{km}" data-sym="km" type="button" title="Kilometer">km</button>
                <button class="pad-key op" data-op="add" data-sym="+" type="button">+</button>
              </div>
            </div>

            <div>
              <div class="keypad-sublabel">Volume &amp; air</div>
              <div class="keypad-grid cols-3">
                <button class="pad-key unit-key" data-unit="mm3" data-tap="\\text{mm}^3" data-sym="mm³" type="button">mm³</button>
                <button class="pad-key unit-key" data-unit="mL" data-tap="\\text{mL}" data-sym="mL" type="button" title="Mililiter (1 mL = 1 cm³)">mL</button>
                <button class="pad-key unit-key" data-unit="cL" data-tap="\\text{cL}" data-sym="cL" type="button">cL</button>
                <button class="pad-key unit-key" data-unit="dL" data-tap="\\text{dL}" data-sym="dL" type="button">dL</button>
                <button class="pad-key unit-key" data-unit="L" data-tap="\\text{L}" data-sym="L" type="button" title="Liter (1 L = 1 dm³ = 1000 mL)">L</button>
                <button class="pad-key unit-key" data-unit="m3" data-tap="\\text{m}^3" data-sym="m³" type="button" title="Meter kubik (1 m³ = 1000 L)">m³</button>
              </div>
            </div>

            <div>
              <div class="keypad-sublabel">Luas</div>
              <div class="keypad-grid">
                <button class="pad-key unit-key" data-unit="cm2" data-tap="\\text{cm}^2" data-sym="cm²" type="button">cm²</button>
                <button class="pad-key unit-key" data-unit="m2" data-tap="\\text{m}^2" data-sym="m²" type="button">m²</button>
                <button class="pad-key unit-key" data-unit="ha" data-tap="\\text{ha}" data-sym="ha" type="button" title="Hektar (10.000 m²)">ha</button>
                <button class="pad-key unit-key" data-unit="km2" data-tap="\\text{km}^2" data-sym="km²" type="button">km²</button>
              </div>
            </div>

            <div>
              <div class="keypad-sublabel">Massa (tangga lengkap)</div>
              <div class="keypad-grid">
                <button class="pad-key unit-key" data-unit="mg" data-tap="\\text{mg}" data-sym="mg" type="button">mg</button>
                <button class="pad-key unit-key" data-unit="cg" data-tap="\\text{cg}" data-sym="cg" type="button">cg</button>
                <button class="pad-key unit-key" data-unit="dg" data-tap="\\text{dg}" data-sym="dg" type="button">dg</button>
                <button class="pad-key unit-key" data-unit="g" data-tap="\\text{g}" data-sym="g" type="button">g</button>
                <button class="pad-key unit-key" data-unit="dag" data-tap="\\text{dag}" data-sym="dag" type="button">dag</button>
                <button class="pad-key unit-key" data-unit="hg" data-tap="\\text{hg}" data-sym="hg" type="button" title="Hektogram / ons (100 g)">hg</button>
                <button class="pad-key unit-key" data-unit="kg" data-tap="\\text{kg}" data-sym="kg" type="button">kg</button>
                <button class="pad-key unit-key" data-unit="ton" data-tap="\\text{ton}" data-sym="ton" type="button" title="Ton (1.000 kg)">ton</button>
              </div>
            </div>
          </div>

          <!-- TAB 6: TEMPLAT FUNGSI KUSTOM -->
          <div class="keypad-pane keypad-pane-templates" data-kpane="templates">
            <div class="keypad-tpl-toolbar">
              <input id="keypad-tpl-search" class="text-input keypad-tpl-search" type="search" placeholder="Cari templat (mis. proglin, jam, venn)..." aria-label="Cari templat fungsi" />
              <div id="keypad-tpl-levels" class="keypad-tpl-levels" role="group" aria-label="Filter jenjang templat">
                <button class="keypad-tpl-lvl active" data-tpl-lvl="Semua" type="button">Semua</button>
                <button class="keypad-tpl-lvl" data-tpl-lvl="SD" type="button">SD</button>
                <button class="keypad-tpl-lvl" data-tpl-lvl="SMP" type="button">SMP</button>
                <button class="keypad-tpl-lvl" data-tpl-lvl="SMA" type="button">SMA</button>
                <button class="keypad-tpl-lvl" data-tpl-lvl="Kuliah" type="button">Kuliah</button>
              </div>
            </div>
            <div id="keypad-tpl-list" class="keypad-tpl-list" role="list" aria-label="Daftar templat fungsi cepat"></div>
          </div>
          </div>
        </aside>

        <div id="canvas-stage" class="canvas-stage">
          <div id="board-hint" class="board-hint">
            <span>Ketuk 2× angka di kartu untuk ubah nilai, atau seret simbol dari Keypad.</span>
            <button id="btn-close-hint" type="button" title="Tutup">×</button>
          </div>

          <div id="board-sheet-bar" class="board-sheet-bar" aria-label="Lembar papan"></div>

          <div id="board-tools-dock" class="canvas-controls-dock">
            <button id="btn-tools-reveal" class="tools-reveal-pill" type="button" data-tip="Tampilkan alat papan" data-tip-align="right">Alat ▾</button>
            <div class="canvas-controls">
              <button id="btn-add-card-quick" class="btn-primary tools-add-btn" type="button" data-tip="Tulis soal atau rumus baru">+ Soal</button>
              <button id="btn-drawer-cards" class="btn-subtle" type="button" data-tip="Daftar kartu di papan">Kartu (0)</button>
              <button id="btn-drawer-catalog" class="btn-subtle" type="button" data-tip="Katalog rumus siap pakai">Rumus</button>
              <button id="btn-add-note" class="btn-subtle" type="button" data-tip="Tambah kartu catatan teks">+ Catatan</button>
              <button id="btn-drawer-stats" class="btn-subtle" type="button" data-tip="Tambah Bangun 3D, 2D, Satuan, dan Statistika">+ Widget</button>
              <button id="btn-shuffle-bg" class="btn-subtle tools-shuffle-bg-btn" type="button" data-tip="Acak susunan nebula, bintang, dan planet" aria-label="Acak Latar" title="Acak susunan nebula, bintang, dan planet"><span aria-hidden="true">✦</span><span>Acak Latar</span></button>
              <button id="btn-tools-fold" class="btn-subtle tools-fold-btn" type="button" data-tip="Sembunyikan bar alat" data-tip-align="right" aria-label="Sembunyikan bar alat">›</button>
            </div>
          </div>

          <div id="pen-toolbar" class="pen-toolbar" style="display:none" role="toolbar" aria-label="Alat pena coret">
            <button class="btn-subtle pen-tool-btn is-on" data-pen-tool="pen" type="button">Pena</button>
            <button class="btn-subtle pen-tool-btn" data-pen-tool="highlighter" type="button">Stabilo</button>
            <button class="btn-subtle pen-tool-btn" data-pen-tool="eraser" type="button">Hapus</button>
            <span class="pen-sep" aria-hidden="true"></span>
            <button class="pen-swatch is-on" data-pen-color="auto" type="button" title="Tinta otomatis" aria-label="Tinta otomatis"></button>
            <button class="pen-swatch" data-pen-color="#0284c7" style="background:#0284c7" type="button" title="Biru" aria-label="Biru"></button>
            <button class="pen-swatch" data-pen-color="#10b981" style="background:#10b981" type="button" title="Hijau" aria-label="Hijau"></button>
            <button class="pen-swatch" data-pen-color="#ec4899" style="background:#ec4899" type="button" title="Pink / Merah" aria-label="Pink"></button>
            <button class="pen-swatch" data-pen-color="#f59e0b" style="background:#f59e0b" type="button" title="Kuning / Oranye" aria-label="Kuning"></button>
            <span class="pen-sep" aria-hidden="true"></span>
            <button id="btn-pen-undo" class="btn-subtle" type="button" title="Batalkan goresan terakhir">Undo</button>
            <button id="btn-pen-clear" class="btn-subtle is-danger-btn" type="button" title="Hapus semua coretan">Bersih</button>
            <button id="btn-pen-done" class="btn-primary" type="button" style="min-height:26px;padding:3px 9px;font-size:11.5px">Selesai</button>
          </div>

          <div id="board-camera-dock" class="board-camera-dock">
            <button id="btn-camera-reveal" class="camera-reveal-pill" type="button" data-tip="Tampilkan kontrol kamera" data-tip-align="right" aria-label="Tampilkan kontrol kamera" aria-expanded="false"><span id="camera-reveal-pct">100%</span> ▴</button>
            <div class="camera-dock-controls">
              <button id="btn-pen-toggle" class="btn-subtle" type="button" data-tip="Coret bebas atau stabilo di papan">Pena</button>
              <button id="btn-board-bg" class="btn-subtle is-on" type="button" data-tip="Ganti latar papan">Orbital</button>
              <button id="btn-board-tidy" class="btn-subtle" type="button" data-tip="Rapikan susunan kartu (Shift+R)">Rapikan</button>
              <div class="zoom-stepper" role="group" aria-label="Kontrol zoom papan">
                <button id="btn-zoom-out" class="btn-subtle zoom-step-btn" type="button" data-tip="Perkecil tampilan" aria-label="Perkecil zoom">−</button>
                <button id="btn-reset-view" class="btn-subtle zoom-pct-btn" type="button" data-tip="Reset ke 100% (Shift+0)" aria-label="Reset zoom ke 100%">100%</button>
                <button id="btn-zoom-in" class="btn-subtle zoom-step-btn" type="button" data-tip="Perbesar tampilan" aria-label="Perbesar zoom">+</button>
              </div>
              <button id="btn-board-fit" class="btn-subtle" type="button" data-tip="Tampilkan semua kartu di layar (Shift+1)">Fit</button>
              <button id="btn-board-latest" class="btn-subtle camera-latest-btn" type="button" data-tip="Lompat ke kartu terbaru" disabled>Terbaru</button>
              <button id="btn-camera-fold" class="btn-subtle camera-fold-btn" type="button" data-tip="Lipat kontrol kamera" data-tip-align="right" aria-label="Lipat kontrol kamera">›</button>
            </div>
          </div>

          <!-- Floating Toggle Drawers for Kartu & Katalog Rumus -->
          <div id="drawer-cards" class="toolbar-drawer">
            <div class="section-head">
              <span class="section-title">Daftar kartu</span>
              <button id="btn-close-cards" class="card-menu-btn" type="button">×</button>
            </div>
            <div class="drawer-bulk-actions">
              <button id="btn-load-examples" class="btn-subtle" type="button">Muat contoh</button>
              <button id="btn-close-all-steps" class="btn-subtle" type="button">Tutup langkah</button>
              <button id="btn-clear-all-cards" class="btn-subtle is-danger-btn" type="button">Bersihkan</button>
            </div>
            <div id="cards-drawer-list" style="display:flex;flex-direction:column;gap:6px"></div>
          </div>

          <div id="drawer-catalog" class="toolbar-drawer catalog-drawer">
            <div class="section-head">
              <span class="section-title">Katalog rumus</span>
              <div style="display:flex;gap:4px">
                <button id="btn-toggle-custom-form" class="btn-primary" type="button" style="min-height:26px;padding:4px 8px">+ Buat</button>
                <button id="btn-close-catalog" class="card-menu-btn" type="button">×</button>
              </div>
            </div>
            <div class="catalog-search-row">
              <input id="catalog-search" class="text-input" placeholder="Cari rumus atau jenjang..." style="flex:1;min-width:0" />
              <button id="btn-catalog-sort" class="btn-subtle catalog-sort-btn" type="button" title="Ubah urutan jenjang">SD → Kuliah</button>
            </div>
            <div id="catalog-level-tabs" class="catalog-level-tabs" role="tablist" aria-label="Filter jenjang SD sampai Kuliah"></div>
            <div id="catalog-tabs" class="catalog-tabs"></div>
            <div id="custom-formula-form" class="custom-formula-form" style="display:none">
              <input id="cf-title" class="text-input" placeholder="Nama rumus (mis. Luas segitiga)" />
              <select id="cf-level" class="text-input" aria-label="Pilih jenjang rumus">
                <option value="sd">Jenjang: SD</option>
                <option value="smp">Jenjang: SMP</option>
                <option value="sma" selected>Jenjang: SMA</option>
                <option value="kuliah">Jenjang: Kuliah</option>
              </select>
              <div class="math-input-wrap">
                <math-field id="cf-expr" inputmode="none" placeholder="\\frac{1}{2} * a * t"></math-field>
              </div>
              <div style="display:flex;gap:6px;justify-content:flex-end">
                <button id="cf-cancel" class="btn-subtle" type="button">Batal</button>
                <button id="cf-save" class="btn-primary" type="button">Simpan rumus</button>
              </div>
            </div>
            <div id="catalog-list" class="formula-list"></div>
          </div>

          <div id="drawer-stats" class="toolbar-drawer">
            <div class="section-head">
              <span class="section-title">Tambah widget</span>
              <button id="btn-close-stats" class="card-menu-btn" type="button">×</button>
            </div>
            <div class="formula-note">Taruh kartu interaktif langsung di papan. Seret dari judul atas atau perbesar penuh.</div>
            <div class="widget-cat-tabs" id="widget-cat-tabs" role="tablist">
              <button class="widget-cat-tab is-active" data-wtab="all" type="button">Semua (10)</button>
              <button class="widget-cat-tab" data-wtab="geometri" type="button">Geometri (3)</button>
              <button class="widget-cat-tab" data-wtab="bilangan" type="button">Satuan &amp; Bit (2)</button>
              <button class="widget-cat-tab" data-wtab="statistika" type="button">Statistika (5)</button>
            </div>
            <div id="widget-picker-list" style="display:flex;flex-direction:column;gap:7px">
              <div class="widget-section-label" data-wsec="geometri">Geometri</div>
              <button class="widget-picker-card" data-wcat="geometri" data-spawn-widget="vector2d" type="button">
                <div class="widget-picker-top">
                  <span class="widget-picker-title">Vektor &amp; geometri 2D</span>
                  <span class="widget-kind-tag">Resultan · Dot · Garis</span>
                </div>
                <span class="widget-picker-desc">Seret ujung vektor u, v atau titik A, B di bidang Kartesius untuk resultan, proyeksi, jarak akar eksak, dan gradien.</span>
              </button>
              <button class="widget-picker-card" data-wcat="geometri" data-spawn-widget="plane2d" type="button">
                <div class="widget-picker-top">
                  <span class="widget-picker-title">Bangun datar 2D &amp; Pythagoras</span>
                  <span class="widget-kind-tag">5 Bangun · a²+b²=c²</span>
                </div>
                <span class="widget-picker-desc">Visual bukti kotak Pythagoras, juring lingkaran seret sudut, trapesium, jajar genjang, dan layang-layang.</span>
              </button>
              <button class="widget-picker-card" data-wcat="geometri" data-spawn-widget="solid3d" type="button">
                <div class="widget-picker-top">
                  <span class="widget-picker-title">Bangun ruang 3D interaktif</span>
                  <span class="widget-kind-tag">7 Bangun · Liter</span>
                </div>
                <span class="widget-picker-desc">Putar kubus, balok, tabung, kerucut, bola, limas, dan prisma 360° dengan ukuran bebas dan satuan mm sampai km.</span>
              </button>
              <div class="widget-section-label" data-wsec="bilangan">Satuan &amp; Sistem Bilangan</div>
              <button class="widget-picker-card" data-wcat="bilangan" data-spawn-widget="units" type="button">
                <div class="widget-picker-top">
                  <span class="widget-picker-title">Konverter &amp; hitung satuan</span>
                  <span class="widget-kind-tag">mm..km · L · m²</span>
                </div>
                <span class="widget-picker-desc">Ubah atau jumlahkan satuan panjang, luas, dan volume air dengan pengaman bentrok dimensi.</span>
              </button>
              <button class="widget-picker-card" data-wcat="bilangan" data-spawn-widget="radix" type="button">
                <div class="widget-picker-top">
                  <span class="widget-picker-title">Lab Biner, Hexa &amp; Bitwise 8-Bit</span>
                  <span class="widget-kind-tag">BIN · OCT · HEX · XOR</span>
                </div>
                <span class="widget-picker-desc">Sakelar bit 0/1 interaktif, operasi AND, OR, XOR, Shift, Two's Complement, dan kirim hasil langsung ke papan.</span>
              </button>

              <div class="widget-section-label" data-wsec="statistika">Statistika &amp; Data</div>
              <button class="widget-picker-card" data-wcat="statistika" data-spawn-widget="pie" type="button">
                <div class="widget-picker-top">
                  <span class="widget-picker-title">Diagram lingkaran &amp; batang</span>
                  <span class="widget-kind-tag">% &amp; 360°</span>
                </div>
                <span class="widget-picker-desc">Lingkaran, donat, atau batang dengan hitungan persen dan sudut derajat.</span>
              </button>
              <button class="widget-picker-card" data-wcat="statistika" data-spawn-widget="summary" type="button">
                <div class="widget-picker-top">
                  <span class="widget-picker-title">Ringkasan data, Box Plot &amp; Uji-t</span>
                  <span class="widget-kind-tag">Mean · SD</span>
                </div>
                <span class="widget-picker-desc">Mean, median, kuartil, langkah hitung KaTeX, Box Plot, histogram, dan uji-t.</span>
              </button>
              <button class="widget-picker-card" data-wcat="statistika" data-spawn-widget="normal" type="button">
                <div class="widget-picker-top">
                  <span class="widget-picker-title">Distribusi normal (z-score)</span>
                  <span class="widget-kind-tag">Kurva N(μ,σ)</span>
                </div>
                <span class="widget-picker-desc">Kurva lonceng berarsir dengan peluang dan skor z untuk rentang atau ekor.</span>
              </button>
              <button class="widget-picker-card" data-wcat="statistika" data-spawn-widget="ttest" type="button">
                <div class="widget-picker-top">
                  <span class="widget-picker-title">Uji hipotesis t-Test (Student-t)</span>
                  <span class="widget-kind-tag">Kurva t · p-value</span>
                </div>
                <span class="widget-picker-desc">Kurva distribusi-t dengan daerah kritis α, nilai t-hitung, interval 95%, dan keputusan H₀.</span>
              </button>
              <button class="widget-picker-card" data-wcat="statistika" data-spawn-widget="regression" type="button">
                <div class="widget-picker-top">
                  <span class="widget-picker-title">Regresi polinomial</span>
                  <span class="widget-kind-tag">Linear · Kubik</span>
                </div>
                <span class="widget-picker-desc">Cocokkan garis linear, kuadrat, atau kubik beserta nilai R² pada data (x, y).</span>
              </button>
            </div>
          </div>

          <div id="spatial-board-layer" class="spatial-board-layer">
            <div id="branch-cut-layer" class="branch-cut-layer"></div>
            <div id="board-world-stage" class="board-world-stage"></div>
          </div>
          <button id="btn-exit-clean-ss" class="exit-clean-ss-pill" type="button" title="Keluar mode SS bersih (Esc)">Keluar SS (Esc)</button>
        </div>
      </section>

      <!-- MODE 2: STUDIO GRAFIK X-Y & VEKTOR -->
      <section id="panel-graph" class="panel-view">
        <aside id="graph-sidebar" class="graph-sidebar">
          <div class="section-head">
            <span class="section-title">Kurva &amp; daerah 2D</span>
            <div style="display:flex;gap:4px">
              <button id="btn-add-curve" class="btn-primary" type="button" style="min-height:28px;padding:5px 9px">+ Kurva</button>
              <button id="btn-graph-panel-close" class="card-menu-btn graph-panel-close-btn" type="button" title="Lipat panel">×</button>
            </div>
          </div>

          <div class="graph-presets">
            <button class="graph-preset-chip" data-gpreset="a*sin(b*x + c)" type="button">Gelombang</button>
            <button class="graph-preset-chip" data-gpreset="a*x^2 + b*x + c" type="button">Parabola</button>
            <button class="graph-preset-chip" data-gpreset="k*exp(r*x)" type="button">Eksponen</button>
            <button class="graph-preset-chip" data-gpreset="x^2 + y^2 = 16" type="button">Lingkaran</button>
            <button class="graph-preset-chip" data-gpreset="x^2/9 + y^2/4 = 1" type="button">Elips</button>
            <button class="graph-preset-chip" data-gpreset="x^2 - y^2 = 4" type="button">Hiperbola</button>
            <button class="graph-preset-chip" data-gpreset="x^2 + y^2 <= 9" type="button">Arsir</button>
          </div>

          <div id="curve-list" style="display:flex;flex-direction:column;gap:6px"></div>

          <div class="graph-param-section">
            <div class="section-head">
              <span class="section-title">Parameter bebas</span>
            </div>
            <div class="param-add-row">
              <input id="param-name-input" class="param-name-input" placeholder="a, k, w, v0..." maxlength="12" />
              <button id="btn-add-param" class="btn-subtle" type="button" style="min-height:30px;padding:4px 9px">+ Param</button>
            </div>
            <div id="param-detect-bar" class="param-detect-bar" style="display:none"></div>
            <div id="param-list" class="param-list"></div>
          </div>

          <div class="formula-note" style="margin-top:4px">
            Bisa tulis fungsi <code>y = f(x)</code>, persamaan implisit (<code>x^2 + y^2 = 16</code>), atau daerah arsiran (<code>x^2 + y^2 &lt;= 9</code>). Ketuk kurva untuk melihat koordinat.
          </div>
        </aside>

        <div id="graph-stage" class="canvas-stage">
          <button id="btn-graph-panel-toggle" class="graph-panel-pill" type="button" title="Buka/tutup daftar kurva &amp; parameter">Kurva &amp; Param ▾</button>
          <div class="canvas-controls graph-controls-bar">
            <button id="btn-graph-trace" class="btn-subtle" type="button" title="Mode telusur koordinat di sepanjang kurva">Trace</button>
            <button id="btn-graph-ab" class="btn-subtle is-on" type="button" title="Tampilkan atau sembunyikan titik A &amp; B">A·B</button>
            <button id="btn-graph-vec" class="btn-subtle is-on" type="button" title="Tampilkan atau sembunyikan vektor">Vektor</button>
            <button id="btn-graph-grid" class="btn-subtle is-on" type="button" title="Tampilkan atau sembunyikan grid">Grid</button>
            <button id="btn-graph-zoom-in" class="btn-subtle" type="button" title="Perbesar">+</button>
            <button id="btn-graph-zoom-out" class="btn-subtle" type="button" title="Perkecil">−</button>
            <button id="btn-graph-reset" class="btn-subtle" type="button" title="Kembali ke tengah">Reset</button>
          </div>
          <div id="geo-hud" class="hud-card"></div>
        </div>
      </section>
    </main>
  </div>`;
}
