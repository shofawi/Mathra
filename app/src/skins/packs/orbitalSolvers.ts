// 16 skin pabrik solver 2 lapis (6 pabrik dasar + 10 pabrik spesialis) yang dipasang di 4 sisi luar kartu langkah.
import type { SkinThemeMeta, SolverSkinKey, WidgetSlotSet } from "../types";

export const ORBITAL_SOLVER_META: Record<SolverSkinKey, SkinThemeMeta> = {
  assembly: {
    title: "Pabrik Perakitan",
    layer: 1,
    summary: "Derek gantry atas, roda gigi mekanis di kiri kanan, dan ban berjalan di bawah untuk aritmetika dasar.",
  },
  balance: {
    title: "Pabrik Neraca",
    layer: 1,
    summary: "Menara timbangan ruas kiri-kanan, piston penjepit seimbang, dan rel stabilisasi untuk persamaan linear.",
  },
  gridcore: {
    title: "Pembangkit Inti Grid",
    layer: 1,
    summary: "Transformer kisi 3x3, kabel paralel baris-kolom, dan busbar distribusi untuk sistem persamaan.",
  },
  turbine: {
    title: "Turbin Gelombang",
    layer: 1,
    summary: "Pemindai garis singgung kurva, bilah turbin gradien, dan saluran aliran untuk turunan dan limit.",
  },
  server: {
    title: "Pusat Server Superkomputer",
    layer: 1,
    summary: "Menara rak server LED berkedip, kipas pendingin dan kabel data 0/1, serta pipa pendingin cair untuk biner dan radix.",
  },
  radar: {
    title: "Menara Radar & Kompas",
    layer: 1,
    summary: "Piringan radar sudut, jangka dan mistar samping, serta cincin giroskop untuk geometri dan trigonometri.",
  },
  foundry: {
    title: "Pabrik Cetak Kisi",
    layer: 2,
    parent: "assembly",
    summary: "Cetakan kisi diagonal, pengukur proporsi cair di samping, dan jalur cetak untuk lattice, pecahan, dan persen.",
  },
  quarry: {
    title: "Kilang Pecah Faktor",
    layer: 2,
    parent: "assembly",
    summary: "Menara pemecah bercabang, saringan faktor prima di samping, dan rel sortir untuk pohon faktor serta FPB/KPK.",
  },
  forge: {
    title: "Tanur Parabola",
    layer: 2,
    parent: "balance",
    summary: "Kubah parabola berpuncak bercahaya, tungku diskriminan di samping, dan rel dua akar untuk persamaan kuadrat.",
  },
  reactor: {
    title: "Reaktor Matriks & Eigen",
    layer: 2,
    parent: "gridcore",
    summary: "Cincin sumbu eigen berputar, menara vektor ortogonal di samping, dan landasan matriks untuk aljabar linear.",
  },
  hydro: {
    title: "Bendungan Pias Integral",
    layer: 2,
    parent: "turbine",
    summary: "Pintu air kurva, deretan pias Riemann di kiri kanan, dan kanal akumulasi luas untuk integral dan ODE.",
  },
  conveyor: {
    title: "Menara Deret & Sigma",
    layer: 2,
    parent: "turbine",
    summary: "Pengumpul suku berjenjang, rantai indeks di samping, dan rel penjumlahan mengalir untuk barisan dan sigma.",
  },
  probability: {
    title: "Lab Probabilitas & Bayes",
    layer: 2,
    parent: "server",
    summary: "Corong batang distribusi, cabang pohon peluang berkedip di samping, dan baki sampel untuk binomial dan Bayes.",
  },
  vennlab: {
    title: "Kilang Filter Himpunan",
    layer: 2,
    parent: "balance",
    summary: "Dua cincin filter beririsan, katup irisan-gabungan di samping, dan pemindai titik pojok untuk Venn dan program linear.",
  },
  optics: {
    title: "Studio Cermin & Argand",
    layer: 2,
    parent: "radar",
    summary: "Cermin diagonal y=x, proyektor bayangan vektor di samping, dan cincin fase polar untuk invers dan kompleks.",
  },
  chronometer: {
    title: "Bengkel Jam & Tangga Satuan",
    layer: 2,
    parent: "radar",
    summary: "Dial jam mekanis berputar, tangga satuan bertingkat di samping, dan rel kalibrasi skala untuk jam dan satuan.",
  },
};

export const ORBITAL_SOLVER_SLOTS: Record<SolverSkinKey, WidgetSlotSet> = {
  // 1. Pabrik Perakitan (Aritmetika: Kabataku, Porogapit, Bersusun)
  assembly: {
    top: {
      type: "svg",
      content: `<svg viewBox="0 0 116 30" width="116" height="30">
        <path d="M 10 29 L 10 10 L 52 10 L 52 29" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>
        <line x1="10" y1="15" x2="52" y2="15" stroke="currentColor" stroke-width="1.2"/>
        <g class="m-float">
          <rect x="24" y="15" width="12" height="5" rx="1" fill="none" stroke="currentColor" stroke-width="1.3"/>
          <line x1="30" y1="20" x2="30" y2="25" stroke="currentColor" stroke-width="1.3"/>
          <path d="M 27 25 L 33 25" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>
        </g>
        <path d="M 70 29 L 74 12 L 84 12 L 88 29" fill="none" stroke="currentColor" stroke-width="1.4"/>
        <path d="M 92 29 L 95 16 L 103 16 L 106 29" fill="none" stroke="currentColor" stroke-width="1.4"/>
        <circle class="m-pulse" cx="79" cy="7" r="2.2" fill="none" stroke="currentColor" stroke-width="1.2"/>
        <circle class="m-pulse" cx="99" cy="11" r="1.6" fill="none" stroke="currentColor" stroke-width="1.1"/>
      </svg>`,
    },
    right: {
      type: "svg",
      content: `<svg viewBox="0 0 24 88" width="24" height="88">
        <line x1="1" y1="18" x2="10" y2="18" stroke="currentColor" stroke-width="1.4"/>
        <line x1="1" y1="70" x2="10" y2="70" stroke="currentColor" stroke-width="1.4"/>
        <g class="m-spin-slow">
          <circle cx="13" cy="36" r="6" fill="none" stroke="currentColor" stroke-width="1.4"/>
          <circle cx="13" cy="36" r="2" fill="currentColor"/>
          <line x1="13" y1="27" x2="13" y2="30" stroke="currentColor" stroke-width="1.5"/>
          <line x1="13" y1="42" x2="13" y2="45" stroke="currentColor" stroke-width="1.5"/>
          <line x1="4" y1="36" x2="7" y2="36" stroke="currentColor" stroke-width="1.5"/>
          <line x1="19" y1="36" x2="22" y2="36" stroke="currentColor" stroke-width="1.5"/>
        </g>
        <g class="m-spin">
          <circle cx="11" cy="56" r="4.5" fill="none" stroke="currentColor" stroke-width="1.3"/>
          <line x1="11" y1="49" x2="11" y2="52" stroke="currentColor" stroke-width="1.3"/>
          <line x1="11" y1="60" x2="11" y2="63" stroke="currentColor" stroke-width="1.3"/>
          <line x1="4" y1="56" x2="7" y2="56" stroke="currentColor" stroke-width="1.3"/>
          <line x1="15" y1="56" x2="18" y2="56" stroke="currentColor" stroke-width="1.3"/>
        </g>
      </svg>`,
    },
    bottom: {
      type: "svg",
      content: `<svg viewBox="0 0 160 22" width="160" height="22">
        <rect x="20" y="5" width="120" height="8" rx="4" fill="none" stroke="currentColor" stroke-width="1.4"/>
        <line class="m-flow" x1="28" y1="9" x2="132" y2="9" stroke="currentColor" stroke-width="1.5"/>
        <circle cx="28" cy="9" r="2" fill="currentColor"/>
        <circle cx="80" cy="9" r="2" fill="currentColor"/>
        <circle cx="132" cy="9" r="2" fill="currentColor"/>
        <line x1="36" y1="1" x2="36" y2="5" stroke="currentColor" stroke-width="1.3"/>
        <line x1="124" y1="1" x2="124" y2="5" stroke="currentColor" stroke-width="1.3"/>
      </svg>`,
    },
    left: {
      type: "svg",
      content: `<svg viewBox="0 0 24 88" width="24" height="88">
        <path d="M 23 22 L 12 22 L 12 66 L 23 66" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>
        <line class="m-flow" x1="12" y1="26" x2="12" y2="62" stroke="currentColor" stroke-width="1.5"/>
        <rect x="5" y="38" width="7" height="12" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.3"/>
        <circle class="m-pulse" cx="8.5" cy="44" r="1.5" fill="currentColor"/>
      </svg>`,
    },
  },

  // 2. Pabrik Neraca (Persamaan Linear, Pindah Ruas, Kesetaraan, Pertidaksamaan)
  balance: {
    top: {
      type: "svg",
      content: `<svg viewBox="0 0 116 30" width="116" height="30">
        <line x1="58" y1="29" x2="58" y2="9" stroke="currentColor" stroke-width="1.6"/>
        <path d="M 48 29 L 58 21 L 68 29" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>
        <g class="m-balance">
          <line x1="26" y1="11" x2="90" y2="11" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>
          <circle cx="58" cy="11" r="2.2" fill="currentColor"/>
          <path d="M 26 11 L 20 20 L 32 20 Z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/>
          <path d="M 90 11 L 84 20 L 96 20 Z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/>
        </g>
      </svg>`,
    },
    right: {
      type: "svg",
      content: `<svg viewBox="0 0 24 88" width="24" height="88">
        <path d="M 1 20 L 12 20 L 12 68 L 1 68" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>
        <rect x="12" y="34" width="6" height="20" rx="2" fill="none" stroke="currentColor" stroke-width="1.4"/>
        <line class="m-flow" x1="15" y1="36" x2="15" y2="52" stroke="currentColor" stroke-width="1.4"/>
      </svg>`,
    },
    bottom: {
      type: "svg",
      content: `<svg viewBox="0 0 160 22" width="160" height="22">
        <line x1="22" y1="8" x2="138" y2="8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
        <line x1="74" y1="4" x2="86" y2="4" stroke="currentColor" stroke-width="1.5"/>
        <line x1="74" y1="12" x2="86" y2="12" stroke="currentColor" stroke-width="1.5"/>
        <circle class="m-pulse" cx="34" cy="8" r="2.3" fill="currentColor"/>
        <circle class="m-pulse" cx="126" cy="8" r="2.3" fill="currentColor"/>
      </svg>`,
    },
    left: {
      type: "svg",
      content: `<svg viewBox="0 0 24 88" width="24" height="88">
        <path d="M 23 20 L 12 20 L 12 68 L 23 68" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>
        <rect x="6" y="34" width="6" height="20" rx="2" fill="none" stroke="currentColor" stroke-width="1.4"/>
        <line class="m-flow" x1="9" y1="52" x2="9" y2="36" stroke="currentColor" stroke-width="1.4"/>
      </svg>`,
    },
  },

  // 3. Pembangkit Inti Grid (SPLDV, SPLTV, Eliminasi, Substitusi, Cramer, Gauss-Jordan)
  gridcore: {
    top: {
      type: "svg",
      content: `<svg viewBox="0 0 116 30" width="116" height="30">
        <rect x="34" y="6" width="48" height="22" rx="3" fill="none" stroke="currentColor" stroke-width="1.4"/>
        <line x1="50" y1="6" x2="50" y2="28" stroke="currentColor" stroke-width="1.1"/>
        <line x1="66" y1="6" x2="66" y2="28" stroke="currentColor" stroke-width="1.1"/>
        <line x1="34" y1="17" x2="82" y2="17" stroke="currentColor" stroke-width="1.1"/>
        <circle class="m-pulse" cx="42" cy="11.5" r="1.8" fill="currentColor"/>
        <circle class="m-pulse" cx="58" cy="22.5" r="1.8" fill="currentColor"/>
        <circle class="m-pulse" cx="74" cy="11.5" r="1.8" fill="currentColor"/>
        <path d="M 16 29 L 22 14 L 34 14" fill="none" stroke="currentColor" stroke-width="1.3"/>
        <path d="M 100 29 L 94 14 L 82 14" fill="none" stroke="currentColor" stroke-width="1.3"/>
      </svg>`,
    },
    right: {
      type: "svg",
      content: `<svg viewBox="0 0 24 88" width="24" height="88">
        <line x1="1" y1="22" x2="18" y2="22" stroke="currentColor" stroke-width="1.4"/>
        <line x1="1" y1="44" x2="18" y2="44" stroke="currentColor" stroke-width="1.4"/>
        <line x1="1" y1="66" x2="18" y2="66" stroke="currentColor" stroke-width="1.4"/>
        <line class="m-flow" x1="18" y1="22" x2="18" y2="66" stroke="currentColor" stroke-width="1.5"/>
        <circle cx="18" cy="22" r="2" fill="currentColor"/>
        <circle cx="18" cy="44" r="2" fill="currentColor"/>
        <circle cx="18" cy="66" r="2" fill="currentColor"/>
      </svg>`,
    },
    bottom: {
      type: "svg",
      content: `<svg viewBox="0 0 160 22" width="160" height="22">
        <line x1="26" y1="9" x2="134" y2="9" stroke="currentColor" stroke-width="1.5"/>
        <line class="m-flow" x1="34" y1="14" x2="126" y2="14" stroke="currentColor" stroke-width="1.3"/>
        <rect x="44" y="4" width="12" height="6" rx="1" fill="none" stroke="currentColor" stroke-width="1.2"/>
        <rect x="74" y="4" width="12" height="6" rx="1" fill="none" stroke="currentColor" stroke-width="1.2"/>
        <rect x="104" y="4" width="12" height="6" rx="1" fill="none" stroke="currentColor" stroke-width="1.2"/>
      </svg>`,
    },
    left: {
      type: "svg",
      content: `<svg viewBox="0 0 24 88" width="24" height="88">
        <line x1="23" y1="22" x2="6" y2="22" stroke="currentColor" stroke-width="1.4"/>
        <line x1="23" y1="44" x2="6" y2="44" stroke="currentColor" stroke-width="1.4"/>
        <line x1="23" y1="66" x2="6" y2="66" stroke="currentColor" stroke-width="1.4"/>
        <line class="m-flow" x1="6" y1="66" x2="6" y2="22" stroke="currentColor" stroke-width="1.5"/>
        <circle cx="6" cy="22" r="2" fill="currentColor"/>
        <circle cx="6" cy="44" r="2" fill="currentColor"/>
        <circle cx="6" cy="66" r="2" fill="currentColor"/>
      </svg>`,
    },
  },

  // 4. Turbin Gelombang (Turunan, Limit, L'Hopital)
  turbine: {
    top: {
      type: "svg",
      content: `<svg viewBox="0 0 116 30" width="116" height="30">
        <path d="M 10 26 Q 36 4 62 18 T 108 10" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>
        <g class="m-float">
          <line x1="22" y1="16" x2="54" y2="6" stroke="currentColor" stroke-width="1.3" stroke-dasharray="3 2"/>
          <circle cx="38" cy="11" r="2.5" fill="currentColor"/>
        </g>
        <line x1="94" y1="29" x2="94" y2="14" stroke="currentColor" stroke-width="1.3"/>
        <circle class="m-pulse" cx="94" cy="14" r="2.2" fill="none" stroke="currentColor" stroke-width="1.3"/>
      </svg>`,
    },
    right: {
      type: "svg",
      content: `<svg viewBox="0 0 24 88" width="24" height="88">
        <g class="m-spin">
          <circle cx="13" cy="44" r="7" fill="none" stroke="currentColor" stroke-width="1.4"/>
          <line x1="13" y1="37" x2="13" y2="51" stroke="currentColor" stroke-width="1.3"/>
          <line x1="6" y1="44" x2="20" y2="44" stroke="currentColor" stroke-width="1.3"/>
          <circle cx="13" cy="44" r="2" fill="currentColor"/>
        </g>
        <line x1="1" y1="24" x2="11" y2="24" stroke="currentColor" stroke-width="1.3"/>
        <line x1="1" y1="64" x2="11" y2="64" stroke="currentColor" stroke-width="1.3"/>
      </svg>`,
    },
    bottom: {
      type: "svg",
      content: `<svg viewBox="0 0 160 22" width="160" height="22">
        <path class="m-flow" d="M 18 11 Q 36 3 54 11 T 90 11 T 126 11 T 144 11" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>
      </svg>`,
    },
    left: {
      type: "svg",
      content: `<svg viewBox="0 0 24 88" width="24" height="88">
        <path d="M 22 18 L 10 26 L 10 62 L 22 70" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>
        <line class="m-flow" x1="14" y1="28" x2="14" y2="60" stroke="currentColor" stroke-width="1.5"/>
      </svg>`,
    },
  },

  // 5. Pusat Server Superkomputer (Biner, Heksa, Oktal, Konversi Basis, Bitwise)
  server: {
    top: {
      type: "svg",
      content: `<svg viewBox="0 0 116 30" width="116" height="30">
        <rect x="14" y="7" width="32" height="22" rx="2" fill="none" stroke="currentColor" stroke-width="1.5"/>
        <line x1="14" y1="14" x2="46" y2="14" stroke="currentColor" stroke-width="1.2"/>
        <line x1="14" y1="21" x2="46" y2="21" stroke="currentColor" stroke-width="1.2"/>
        <circle class="m-pulse" cx="20" cy="10.5" r="1.4" fill="currentColor"/>
        <circle class="m-pulse" cx="20" cy="17.5" r="1.4" fill="currentColor"/>
        <circle cx="20" cy="24.5" r="1.4" fill="currentColor"/>
        <line x1="26" y1="10.5" x2="41" y2="10.5" stroke="currentColor" stroke-width="1.3"/>
        <line x1="26" y1="17.5" x2="38" y2="17.5" stroke="currentColor" stroke-width="1.3"/>
        <line x1="26" y1="24.5" x2="41" y2="24.5" stroke="currentColor" stroke-width="1.3"/>
        <rect x="54" y="10" width="28" height="19" rx="2" fill="none" stroke="currentColor" stroke-width="1.4"/>
        <line x1="54" y1="19" x2="82" y2="19" stroke="currentColor" stroke-width="1.1"/>
        <circle class="m-pulse" cx="60" cy="14.5" r="1.3" fill="currentColor"/>
        <circle class="m-pulse" cx="60" cy="24" r="1.3" fill="currentColor"/>
        <line x1="98" y1="29" x2="98" y2="6" stroke="currentColor" stroke-width="1.5"/>
        <path class="m-pulse" d="M 92 10 A 8 8 0 0 1 104 10" fill="none" stroke="currentColor" stroke-width="1.3"/>
        <circle cx="98" cy="5" r="1.8" fill="currentColor"/>
      </svg>`,
    },
    right: {
      type: "svg",
      content: `<svg viewBox="0 0 24 88" width="24" height="88">
        <rect x="4" y="16" width="16" height="16" rx="3" fill="none" stroke="currentColor" stroke-width="1.3"/>
        <g class="m-spin">
          <line x1="12" y1="19" x2="12" y2="29" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>
          <line x1="7" y1="24" x2="17" y2="24" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>
          <circle cx="12" cy="24" r="1.6" fill="currentColor"/>
        </g>
        <path class="m-flow" d="M 1 44 L 14 44 L 14 72 L 1 72" fill="none" stroke="currentColor" stroke-width="1.4"/>
        <circle class="m-pulse" cx="14" cy="58" r="2" fill="currentColor"/>
      </svg>`,
    },
    bottom: {
      type: "svg",
      content: `<svg viewBox="0 0 160 22" width="160" height="22">
        <path d="M 24 1 L 24 11 L 136 11 L 136 1" fill="none" stroke="currentColor" stroke-width="1.4"/>
        <line class="m-flow" x1="32" y1="11" x2="128" y2="11" stroke="currentColor" stroke-width="1.6"/>
        <rect x="64" y="6" width="32" height="10" rx="2" fill="none" stroke="currentColor" stroke-width="1.3"/>
        <circle class="m-pulse" cx="72" cy="11" r="1.4" fill="currentColor"/>
        <circle class="m-pulse" cx="80" cy="11" r="1.4" fill="currentColor"/>
        <circle class="m-pulse" cx="88" cy="11" r="1.4" fill="currentColor"/>
      </svg>`,
    },
    left: {
      type: "svg",
      content: `<svg viewBox="0 0 24 88" width="24" height="88">
        <line x1="23" y1="20" x2="10" y2="20" stroke="currentColor" stroke-width="1.4"/>
        <line x1="23" y1="32" x2="6" y2="32" stroke="currentColor" stroke-width="1.4"/>
        <line x1="23" y1="44" x2="10" y2="44" stroke="currentColor" stroke-width="1.4"/>
        <line x1="23" y1="56" x2="6" y2="56" stroke="currentColor" stroke-width="1.4"/>
        <line x1="23" y1="68" x2="10" y2="68" stroke="currentColor" stroke-width="1.4"/>
        <circle class="m-pulse" cx="6" cy="32" r="1.8" fill="currentColor"/>
        <circle class="m-pulse" cx="6" cy="56" r="1.8" fill="currentColor"/>
      </svg>`,
    },
  },

  // 6. Menara Radar & Kompas (Trigonometri, Sudut Lingkaran, Kesebangunan)
  radar: {
    top: {
      type: "svg",
      content: `<svg viewBox="0 0 116 30" width="116" height="30">
        <path d="M 32 28 A 26 26 0 0 1 84 28" fill="none" stroke="currentColor" stroke-width="1.5"/>
        <path d="M 42 28 A 16 16 0 0 1 74 28" fill="none" stroke="currentColor" stroke-width="1.1" stroke-dasharray="2.5 2"/>
        <g class="m-radar">
          <line x1="58" y1="28" x2="58" y2="6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>
          <circle cx="58" cy="5.5" r="2" fill="currentColor"/>
        </g>
        <circle cx="58" cy="28" r="2.2" fill="currentColor"/>
      </svg>`,
    },
    right: {
      type: "svg",
      content: `<svg viewBox="0 0 24 88" width="24" height="88">
        <line x1="8" y1="16" x2="8" y2="72" stroke="currentColor" stroke-width="1.4"/>
        <line x1="8" y1="22" x2="16" y2="22" stroke="currentColor" stroke-width="1.3"/>
        <line x1="8" y1="34" x2="13" y2="34" stroke="currentColor" stroke-width="1.2"/>
        <line x1="8" y1="44" x2="18" y2="44" stroke="currentColor" stroke-width="1.4"/>
        <line x1="8" y1="54" x2="13" y2="54" stroke="currentColor" stroke-width="1.2"/>
        <line x1="8" y1="66" x2="16" y2="66" stroke="currentColor" stroke-width="1.3"/>
      </svg>`,
    },
    bottom: {
      type: "svg",
      content: `<svg viewBox="0 0 160 22" width="160" height="22">
        <ellipse cx="80" cy="10" rx="44" ry="6" fill="none" stroke="currentColor" stroke-width="1.3" stroke-dasharray="4 3"/>
        <circle class="m-pulse" cx="80" cy="10" r="2.2" fill="currentColor"/>
        <line x1="20" y1="10" x2="140" y2="10" stroke="currentColor" stroke-width="1.1"/>
      </svg>`,
    },
    left: {
      type: "svg",
      content: `<svg viewBox="0 0 24 88" width="24" height="88">
        <path d="M 18 22 L 8 44 L 18 66" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>
        <path d="M 14 34 A 10 10 0 0 0 14 54" fill="none" stroke="currentColor" stroke-width="1.2"/>
        <circle class="m-pulse" cx="8" cy="44" r="2" fill="currentColor"/>
      </svg>`,
    },
  },

  // 7. Pabrik Cetak Kisi / Foundry (Lattice, Pecahan, Persen, Desimal)
  foundry: {
    top: {
      type: "svg",
      content: `<svg viewBox="0 0 116 30" width="116" height="30">
        <rect x="26" y="6" width="24" height="22" fill="none" stroke="currentColor" stroke-width="1.4"/>
        <line x1="26" y1="28" x2="50" y2="6" stroke="currentColor" stroke-width="1.2"/>
        <rect x="50" y="6" width="24" height="22" fill="none" stroke="currentColor" stroke-width="1.4"/>
        <line x1="50" y1="28" x2="74" y2="6" stroke="currentColor" stroke-width="1.2"/>
        <path class="m-flow" d="M 78 17 L 102 17" stroke="currentColor" stroke-width="1.5"/>
        <circle cx="104" cy="17" r="2" fill="currentColor"/>
      </svg>`,
    },
    right: {
      type: "svg",
      content: `<svg viewBox="0 0 24 88" width="24" height="88">
        <rect x="6" y="20" width="10" height="48" rx="4" fill="none" stroke="currentColor" stroke-width="1.4"/>
        <line class="m-liquid" x1="7" y1="44" x2="15" y2="44" stroke="currentColor" stroke-width="2"/>
        <line x1="16" y1="30" x2="21" y2="30" stroke="currentColor" stroke-width="1.2"/>
        <line x1="16" y1="44" x2="21" y2="44" stroke="currentColor" stroke-width="1.2"/>
        <line x1="16" y1="58" x2="21" y2="58" stroke="currentColor" stroke-width="1.2"/>
      </svg>`,
    },
    bottom: {
      type: "svg",
      content: `<svg viewBox="0 0 160 22" width="160" height="22">
        <line x1="26" y1="8" x2="134" y2="8" stroke="currentColor" stroke-width="1.4"/>
        <rect x="42" y="10" width="16" height="6" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.3"/>
        <rect x="72" y="10" width="16" height="6" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.3"/>
        <rect x="102" y="10" width="16" height="6" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.3"/>
        <line class="m-flow" x1="34" y1="4" x2="126" y2="4" stroke="currentColor" stroke-width="1.2"/>
      </svg>`,
    },
    left: {
      type: "svg",
      content: `<svg viewBox="0 0 24 88" width="24" height="88">
        <circle cx="12" cy="34" r="3" fill="none" stroke="currentColor" stroke-width="1.4"/>
        <line x1="6" y1="44" x2="18" y2="44" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>
        <circle cx="12" cy="54" r="3" fill="none" stroke="currentColor" stroke-width="1.4"/>
      </svg>`,
    },
  },

  // 8. Kilang Pecah Faktor (Pohon Faktor Prima, Sengkedan FPB/KPK, Modulo)
  quarry: {
    top: {
      type: "svg",
      content: `<svg viewBox="0 0 116 30" width="116" height="30">
        <circle cx="58" cy="7" r="4" fill="none" stroke="currentColor" stroke-width="1.5"/>
        <line x1="55" y1="10" x2="36" y2="21" stroke="currentColor" stroke-width="1.4"/>
        <line x1="61" y1="10" x2="80" y2="21" stroke="currentColor" stroke-width="1.4"/>
        <circle class="m-pulse" cx="34" cy="23" r="3.2" fill="none" stroke="currentColor" stroke-width="1.4"/>
        <circle cx="82" cy="23" r="3.2" fill="none" stroke="currentColor" stroke-width="1.4"/>
        <line x1="84" y1="25" x2="96" y2="29" stroke="currentColor" stroke-width="1.2"/>
        <line x1="80" y1="25" x2="70" y2="29" stroke="currentColor" stroke-width="1.2"/>
      </svg>`,
    },
    right: {
      type: "svg",
      content: `<svg viewBox="0 0 24 88" width="24" height="88">
        <path d="M 2 20 L 14 20 L 14 68 L 2 68" fill="none" stroke="currentColor" stroke-width="1.4"/>
        <line x1="2" y1="36" x2="14" y2="36" stroke="currentColor" stroke-width="1.2"/>
        <line x1="2" y1="52" x2="14" y2="52" stroke="currentColor" stroke-width="1.2"/>
        <circle class="m-pulse" cx="19" cy="28" r="1.8" fill="currentColor"/>
        <circle class="m-pulse" cx="19" cy="44" r="1.8" fill="currentColor"/>
        <circle class="m-pulse" cx="19" cy="60" r="1.8" fill="currentColor"/>
      </svg>`,
    },
    bottom: {
      type: "svg",
      content: `<svg viewBox="0 0 160 22" width="160" height="22">
        <path d="M 32 2 L 46 12 L 114 12 L 128 2" fill="none" stroke="currentColor" stroke-width="1.4"/>
        <circle cx="58" cy="12" r="2.2" fill="currentColor"/>
        <circle cx="80" cy="12" r="2.2" fill="currentColor"/>
        <circle cx="102" cy="12" r="2.2" fill="currentColor"/>
      </svg>`,
    },
    left: {
      type: "svg",
      content: `<svg viewBox="0 0 24 88" width="24" height="88">
        <line x1="16" y1="18" x2="16" y2="70" stroke="currentColor" stroke-width="1.5"/>
        <line x1="6" y1="30" x2="16" y2="30" stroke="currentColor" stroke-width="1.3"/>
        <line x1="6" y1="44" x2="16" y2="44" stroke="currentColor" stroke-width="1.3"/>
        <line x1="6" y1="58" x2="16" y2="58" stroke="currentColor" stroke-width="1.3"/>
        <circle cx="6" cy="30" r="1.6" fill="currentColor"/>
        <circle cx="6" cy="44" r="1.6" fill="currentColor"/>
        <circle cx="6" cy="58" r="1.6" fill="currentColor"/>
      </svg>`,
    },
  },

  // 9. Tanur Parabola (Persamaan Kuadrat, Faktorisasi, Kuadrat Sempurna, Rumus ABC, Newton-Raphson)
  forge: {
    top: {
      type: "svg",
      content: `<svg viewBox="0 0 116 30" width="116" height="30">
        <path d="M 20 28 Q 58 -6 96 28" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>
        <line x1="58" y1="10" x2="58" y2="29" stroke="currentColor" stroke-width="1.1" stroke-dasharray="2.5 2"/>
        <circle class="m-pulse" cx="58" cy="10" r="2.8" fill="currentColor"/>
        <circle cx="34" cy="21" r="1.8" fill="currentColor"/>
        <circle cx="82" cy="21" r="1.8" fill="currentColor"/>
      </svg>`,
    },
    right: {
      type: "svg",
      content: `<svg viewBox="0 0 24 88" width="24" height="88">
        <path d="M 2 26 L 14 26 L 18 44 L 14 62 L 2 62" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>
        <path class="m-pulse" d="M 8 36 L 13 44 L 8 52" fill="none" stroke="currentColor" stroke-width="1.5"/>
      </svg>`,
    },
    bottom: {
      type: "svg",
      content: `<svg viewBox="0 0 160 22" width="160" height="22">
        <line x1="20" y1="10" x2="140" y2="10" stroke="currentColor" stroke-width="1.4"/>
        <circle class="m-pulse" cx="48" cy="10" r="3" fill="none" stroke="currentColor" stroke-width="1.5"/>
        <circle class="m-pulse" cx="112" cy="10" r="3" fill="none" stroke="currentColor" stroke-width="1.5"/>
        <line class="m-flow" x1="52" y1="10" x2="108" y2="10" stroke="currentColor" stroke-width="1.3"/>
      </svg>`,
    },
    left: {
      type: "svg",
      content: `<svg viewBox="0 0 24 88" width="24" height="88">
        <path d="M 22 26 L 10 26 L 6 44 L 10 62 L 22 62" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>
        <path class="m-pulse" d="M 16 36 L 11 44 L 16 52" fill="none" stroke="currentColor" stroke-width="1.5"/>
      </svg>`,
    },
  },

  // 10. Reaktor Matriks & Eigen (Determinan, Invers Matriks, Eigen, LU, SVD, Gram-Schmidt)
  reactor: {
    top: {
      type: "svg",
      content: `<svg viewBox="0 0 116 30" width="116" height="30">
        <path d="M 26 6 L 20 6 L 20 27 L 26 27" fill="none" stroke="currentColor" stroke-width="1.6"/>
        <path d="M 90 6 L 96 6 L 96 27 L 90 27" fill="none" stroke="currentColor" stroke-width="1.6"/>
        <g class="m-spin-slow">
          <circle cx="58" cy="16.5" r="8.5" fill="none" stroke="currentColor" stroke-width="1.3" stroke-dasharray="3 2"/>
          <line x1="50" y1="16.5" x2="66" y2="16.5" stroke="currentColor" stroke-width="1.4"/>
          <line x1="58" y1="8.5" x2="58" y2="24.5" stroke="currentColor" stroke-width="1.4"/>
        </g>
        <circle cx="36" cy="16.5" r="2" fill="currentColor"/>
        <circle cx="80" cy="16.5" r="2" fill="currentColor"/>
      </svg>`,
    },
    right: {
      type: "svg",
      content: `<svg viewBox="0 0 24 88" width="24" height="88">
        <path d="M 4 18 L 12 18 L 12 70 L 4 70" fill="none" stroke="currentColor" stroke-width="1.5"/>
        <line x1="12" y1="44" x2="21" y2="34" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
        <line x1="12" y1="44" x2="21" y2="54" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
        <circle class="m-pulse" cx="21" cy="34" r="1.8" fill="currentColor"/>
        <circle class="m-pulse" cx="21" cy="54" r="1.8" fill="currentColor"/>
      </svg>`,
    },
    bottom: {
      type: "svg",
      content: `<svg viewBox="0 0 160 22" width="160" height="22">
        <path d="M 28 3 L 36 13 L 124 13 L 132 3" fill="none" stroke="currentColor" stroke-width="1.4"/>
        <line class="m-flow" x1="42" y1="9" x2="118" y2="9" stroke="currentColor" stroke-width="1.4"/>
      </svg>`,
    },
    left: {
      type: "svg",
      content: `<svg viewBox="0 0 24 88" width="24" height="88">
        <path d="M 20 18 L 12 18 L 12 70 L 20 70" fill="none" stroke="currentColor" stroke-width="1.5"/>
        <rect x="4" y="34" width="6" height="20" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.3"/>
      </svg>`,
    },
  },

  // 11. Bendungan Pias Integral (Integral, Riemann, Gauss-Kronrod, RK4 ODE)
  hydro: {
    top: {
      type: "svg",
      content: `<svg viewBox="0 0 116 30" width="116" height="30">
        <path d="M 12 26 C 32 6 66 6 104 22" fill="none" stroke="currentColor" stroke-width="1.6"/>
        <rect x="24" y="17" width="10" height="11" fill="none" stroke="currentColor" stroke-width="1.2"/>
        <rect x="36" y="13" width="10" height="15" fill="none" stroke="currentColor" stroke-width="1.2"/>
        <rect x="48" y="11" width="10" height="17" fill="none" stroke="currentColor" stroke-width="1.2"/>
        <rect x="60" y="12" width="10" height="16" fill="none" stroke="currentColor" stroke-width="1.2"/>
        <rect x="72" y="15" width="10" height="13" fill="none" stroke="currentColor" stroke-width="1.2"/>
        <rect class="m-pulse" x="84" y="19" width="10" height="9" fill="none" stroke="currentColor" stroke-width="1.2"/>
      </svg>`,
    },
    right: {
      type: "svg",
      content: `<svg viewBox="0 0 24 88" width="24" height="88">
        <rect class="m-liquid" x="6" y="20" width="10" height="10" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.3"/>
        <rect class="m-liquid" x="6" y="36" width="14" height="12" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.3"/>
        <rect class="m-liquid" x="6" y="54" width="10" height="14" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.3"/>
      </svg>`,
    },
    bottom: {
      type: "svg",
      content: `<svg viewBox="0 0 160 22" width="160" height="22">
        <path d="M 20 5 L 140 5" stroke="currentColor" stroke-width="1.4"/>
        <path class="m-flow" d="M 24 12 L 136 12" stroke="currentColor" stroke-width="1.6"/>
        <line x1="20" y1="2" x2="20" y2="16" stroke="currentColor" stroke-width="1.5"/>
        <line x1="140" y1="2" x2="140" y2="16" stroke="currentColor" stroke-width="1.5"/>
      </svg>`,
    },
    left: {
      type: "svg",
      content: `<svg viewBox="0 0 24 88" width="24" height="88">
        <path d="M 16 18 C 11 18 11 26 11 44 C 11 62 11 70 6 70" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
        <circle class="m-pulse" cx="16" cy="18" r="1.8" fill="currentColor"/>
        <circle class="m-pulse" cx="6" cy="70" r="1.8" fill="currentColor"/>
      </svg>`,
    },
  },

  // 12. Menara Deret & Sigma (Barisan, Deret, Sigma, Produk, Faktorial)
  conveyor: {
    top: {
      type: "svg",
      content: `<svg viewBox="0 0 116 30" width="116" height="30">
        <rect x="14" y="20" width="14" height="8" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.3"/>
        <rect x="34" y="15" width="14" height="13" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.3"/>
        <rect x="54" y="10" width="14" height="18" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.4"/>
        <rect class="m-pulse" x="74" y="5" width="16" height="23" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.5"/>
        <path class="m-flow" d="M 16 14 L 78 3" fill="none" stroke="currentColor" stroke-width="1.2"/>
      </svg>`,
    },
    right: {
      type: "svg",
      content: `<svg viewBox="0 0 24 88" width="24" height="88">
        <circle cx="12" cy="22" r="3" fill="none" stroke="currentColor" stroke-width="1.3"/>
        <circle cx="12" cy="37" r="3" fill="none" stroke="currentColor" stroke-width="1.3"/>
        <circle cx="12" cy="52" r="3" fill="none" stroke="currentColor" stroke-width="1.3"/>
        <circle class="m-pulse" cx="12" cy="67" r="3" fill="currentColor"/>
        <line class="m-flow" x1="12" y1="25" x2="12" y2="64" stroke="currentColor" stroke-width="1.3"/>
      </svg>`,
    },
    bottom: {
      type: "svg",
      content: `<svg viewBox="0 0 160 22" width="160" height="22">
        <line class="m-flow" x1="22" y1="10" x2="138" y2="10" stroke="currentColor" stroke-width="1.6"/>
        <path d="M 132 5 L 140 10 L 132 15" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>
      </svg>`,
    },
    left: {
      type: "svg",
      content: `<svg viewBox="0 0 24 88" width="24" height="88">
        <path d="M 18 24 L 8 24 L 15 44 L 8 64 L 18 64" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round"/>
      </svg>`,
    },
  },

  // 13. Lab Probabilitas & Pohon Bayes (Binomial, Bayes, Kombinatorika, Diagram Lingkaran)
  probability: {
    top: {
      type: "svg",
      content: `<svg viewBox="0 0 116 30" width="116" height="30">
        <rect x="20" y="21" width="10" height="7" fill="none" stroke="currentColor" stroke-width="1.2"/>
        <rect x="34" y="15" width="10" height="13" fill="none" stroke="currentColor" stroke-width="1.3"/>
        <rect class="m-pulse" x="48" y="7" width="12" height="21" fill="none" stroke="currentColor" stroke-width="1.5"/>
        <rect x="64" y="13" width="10" height="15" fill="none" stroke="currentColor" stroke-width="1.3"/>
        <rect x="78" y="20" width="10" height="8" fill="none" stroke="currentColor" stroke-width="1.2"/>
      </svg>`,
    },
    right: {
      type: "svg",
      content: `<svg viewBox="0 0 24 88" width="24" height="88">
        <circle cx="6" cy="44" r="2.2" fill="currentColor"/>
        <line x1="8" y1="44" x2="18" y2="26" stroke="currentColor" stroke-width="1.3"/>
        <line x1="8" y1="44" x2="18" y2="44" stroke="currentColor" stroke-width="1.3"/>
        <line x1="8" y1="44" x2="18" y2="62" stroke="currentColor" stroke-width="1.3"/>
        <circle class="m-pulse" cx="19" cy="26" r="2" fill="currentColor"/>
        <circle class="m-pulse" cx="19" cy="44" r="2" fill="currentColor"/>
        <circle class="m-pulse" cx="19" cy="62" r="2" fill="currentColor"/>
      </svg>`,
    },
    bottom: {
      type: "svg",
      content: `<svg viewBox="0 0 160 22" width="160" height="22">
        <path d="M 28 3 L 36 13 L 124 13 L 132 3" fill="none" stroke="currentColor" stroke-width="1.4"/>
        <circle class="m-pulse" cx="54" cy="9" r="2" fill="currentColor"/>
        <circle cx="80" cy="9" r="2" fill="currentColor"/>
        <circle class="m-pulse" cx="106" cy="9" r="2" fill="currentColor"/>
      </svg>`,
    },
    left: {
      type: "svg",
      content: `<svg viewBox="0 0 24 88" width="24" height="88">
        <g class="m-spin-slow">
          <circle cx="12" cy="44" r="7" fill="none" stroke="currentColor" stroke-width="1.4"/>
          <path d="M 12 44 L 12 37 A 7 7 0 0 1 18.5 47 Z" fill="currentColor" fill-opacity="0.28" stroke="currentColor" stroke-width="1.1"/>
        </g>
      </svg>`,
    },
  },

  // 14. Kilang Filter Himpunan & DHP (Diagram Venn, Program Linear Titik Pojok)
  vennlab: {
    top: {
      type: "svg",
      content: `<svg viewBox="0 0 116 30" width="116" height="30">
        <circle cx="48" cy="16" r="10" fill="none" stroke="currentColor" stroke-width="1.5"/>
        <circle cx="66" cy="16" r="10" fill="none" stroke="currentColor" stroke-width="1.5"/>
        <circle class="m-pulse" cx="57" cy="16" r="2.2" fill="currentColor"/>
        <line x1="16" y1="28" x2="36" y2="16" stroke="currentColor" stroke-width="1.2" stroke-dasharray="2.5 2"/>
        <line x1="100" y1="28" x2="78" y2="16" stroke="currentColor" stroke-width="1.2" stroke-dasharray="2.5 2"/>
      </svg>`,
    },
    right: {
      type: "svg",
      content: `<svg viewBox="0 0 24 88" width="24" height="88">
        <polygon points="4,24 18,36 14,62 4,68" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>
        <circle class="m-pulse" cx="18" cy="36" r="2.2" fill="currentColor"/>
        <circle cx="14" cy="62" r="1.8" fill="currentColor"/>
      </svg>`,
    },
    bottom: {
      type: "svg",
      content: `<svg viewBox="0 0 160 22" width="160" height="22">
        <line x1="26" y1="10" x2="134" y2="10" stroke="currentColor" stroke-width="1.3"/>
        <polygon points="62,4 98,4 90,14 70,14" fill="none" stroke="currentColor" stroke-width="1.4"/>
        <circle class="m-pulse" cx="80" cy="9" r="1.8" fill="currentColor"/>
      </svg>`,
    },
    left: {
      type: "svg",
      content: `<svg viewBox="0 0 24 88" width="24" height="88">
        <path d="M 20 22 L 8 34 L 8 54 L 20 66" fill="none" stroke="currentColor" stroke-width="1.4"/>
        <line class="m-flow" x1="12" y1="30" x2="12" y2="58" stroke="currentColor" stroke-width="1.4"/>
      </svg>`,
    },
  },

  // 15. Studio Cermin & Fase Argand (Komposisi/Invers, Transformasi Geometri 2D, Bilangan Kompleks)
  optics: {
    top: {
      type: "svg",
      content: `<svg viewBox="0 0 116 30" width="116" height="30">
        <line x1="30" y1="26" x2="86" y2="4" stroke="currentColor" stroke-width="1.4" stroke-dasharray="3 2.5"/>
        <circle class="m-float" cx="44" cy="11" r="3" fill="none" stroke="currentColor" stroke-width="1.5"/>
        <circle class="m-float" cx="72" cy="20" r="3" fill="currentColor" fill-opacity="0.35" stroke="currentColor" stroke-width="1.5"/>
        <line x1="47" y1="12" x2="69" y2="19" stroke="currentColor" stroke-width="1.1"/>
      </svg>`,
    },
    right: {
      type: "svg",
      content: `<svg viewBox="0 0 24 88" width="24" height="88">
        <g class="m-sway">
          <line x1="4" y1="44" x2="19" y2="30" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
          <circle cx="19" cy="30" r="2.2" fill="currentColor"/>
        </g>
        <path d="M 4 56 A 14 14 0 0 0 18 44" fill="none" stroke="currentColor" stroke-width="1.2" stroke-dasharray="2.5 2"/>
      </svg>`,
    },
    bottom: {
      type: "svg",
      content: `<svg viewBox="0 0 160 22" width="160" height="22">
        <line x1="22" y1="10" x2="138" y2="10" stroke="currentColor" stroke-width="1.3"/>
        <g class="m-spin-slow">
          <circle cx="80" cy="10" r="6" fill="none" stroke="currentColor" stroke-width="1.4"/>
          <line x1="80" y1="4" x2="80" y2="10" stroke="currentColor" stroke-width="1.4"/>
        </g>
      </svg>`,
    },
    left: {
      type: "svg",
      content: `<svg viewBox="0 0 24 88" width="24" height="88">
        <path d="M 16 20 Q 6 44 16 68" fill="none" stroke="currentColor" stroke-width="1.5"/>
        <line class="m-flow" x1="20" y1="44" x2="8" y2="44" stroke="currentColor" stroke-width="1.4"/>
      </svg>`,
    },
  },

  // 16. Bengkel Jam & Tangga Satuan (Sudut Jam Analog, Perbandingan & Skala Peta, Konversi Tangga Satuan)
  chronometer: {
    top: {
      type: "svg",
      content: `<svg viewBox="0 0 116 30" width="116" height="30">
        <circle cx="58" cy="16" r="11" fill="none" stroke="currentColor" stroke-width="1.5"/>
        <g class="m-spin-slow">
          <line x1="58" y1="16" x2="58" y2="8" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
        </g>
        <line x1="58" y1="16" x2="64" y2="19" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>
        <circle cx="58" cy="16" r="1.6" fill="currentColor"/>
        <path d="M 18 28 L 28 28 L 28 21 L 38 21 L 38 14" fill="none" stroke="currentColor" stroke-width="1.3"/>
        <path d="M 78 14 L 88 14 L 88 21 L 98 21 L 98 28" fill="none" stroke="currentColor" stroke-width="1.3"/>
      </svg>`,
    },
    right: {
      type: "svg",
      content: `<svg viewBox="0 0 24 88" width="24" height="88">
        <path d="M 4 20 L 10 20 L 10 34 L 16 34 L 16 48 L 10 48 L 10 62 L 4 62" fill="none" stroke="currentColor" stroke-width="1.4"/>
        <circle class="m-pulse" cx="16" cy="41" r="1.8" fill="currentColor"/>
      </svg>`,
    },
    bottom: {
      type: "svg",
      content: `<svg viewBox="0 0 160 22" width="160" height="22">
        <line x1="20" y1="7" x2="140" y2="7" stroke="currentColor" stroke-width="1.5"/>
        <line x1="30" y1="7" x2="30" y2="15" stroke="currentColor" stroke-width="1.3"/>
        <line x1="55" y1="7" x2="55" y2="13" stroke="currentColor" stroke-width="1.2"/>
        <line x1="80" y1="7" x2="80" y2="16" stroke="currentColor" stroke-width="1.4"/>
        <line x1="105" y1="7" x2="105" y2="13" stroke="currentColor" stroke-width="1.2"/>
        <line x1="130" y1="7" x2="130" y2="15" stroke="currentColor" stroke-width="1.3"/>
      </svg>`,
    },
    left: {
      type: "svg",
      content: `<svg viewBox="0 0 24 88" width="24" height="88">
        <path d="M 20 20 L 14 20 L 14 34 L 8 34 L 8 48 L 14 48 L 14 62 L 20 62" fill="none" stroke="currentColor" stroke-width="1.4"/>
        <circle class="m-pulse" cx="8" cy="41" r="1.8" fill="currentColor"/>
      </svg>`,
    },
  },
};
