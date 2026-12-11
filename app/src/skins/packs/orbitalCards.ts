// 18 pesawat luar angkasa utuh mengambang di luar kartu (8 kelas induk Lapis 1 + 10 spesialisasi bab Lapis 2).
import type { CardCraftSkin, CardSkinKey, SkinThemeMeta } from "../types";

export const ORBITAL_CARD_META: Record<CardSkinKey, SkinThemeMeta> = {
  // Lapis 1: 8 kelas induk wajib
  atom: {
    title: "Drone Pod",
    badge: "DRONE POD",
    layer: 1,
    summary: "Pod belah ketupat mungil untuk bilangan tunggal dan faktor prima.",
  },
  op: {
    title: "Shuttle Interceptor",
    badge: "SHUTTLE",
    layer: 1,
    summary: "Pesawat segitiga ramping untuk operasi hitung campuran, pangkat, dan akar.",
  },
  equation: {
    title: "Destroyer Kembar",
    badge: "DESTROYER",
    layer: 1,
    summary: "Pesawat bersayap simetris kiri dan kanan untuk persamaan dan pertidaksamaan linear.",
  },
  system: {
    title: "Flagship Tiga Inti",
    badge: "FLAGSHIP",
    layer: 1,
    summary: "Kapal komando lebar berlapis untuk sistem persamaan SPLDV dan SPLTV.",
  },
  function: {
    title: "Cruiser Gelombang",
    badge: "CRUISER",
    layer: 1,
    summary: "Pesawat delta melengkung untuk fungsi umum, komposisi, invers, dan logaritma.",
  },
  matrix: {
    title: "Carrier Modular",
    badge: "CARRIER",
    layer: 1,
    summary: "Kapal kargo kotak bersekat grid untuk matriks dan aljabar linear.",
  },
  answer: {
    title: "Orbital Core",
    badge: "ORBITAL CORE",
    layer: 1,
    summary: "Inti heksagonal stabil untuk kartu jawaban akhir yang nilainya sudah terkunci.",
  },
  note: {
    title: "Data Slate",
    badge: "DATA SLATE",
    layer: 1,
    summary: "Pelat catatan ringkas tanpa pendorong agar tulisan catatan tetap tenang dibaca.",
  },

  // Lapis 2: 10 spesialisasi bab (otomatis fallback ke kelas induk bila tidak diisi di skin kustom)
  fraction: {
    title: "Twin Pod",
    badge: "TWIN POD",
    layer: 2,
    parent: "op",
    summary: "Dua kapsul bertingkat yang dipisah garis bagi untuk pecahan dan desimal.",
  },
  ratio: {
    title: "Scale Skiff",
    badge: "SCALE SKIFF",
    layer: 2,
    parent: "op",
    summary: "Wahana penyeimbang berkaki ganda untuk perbandingan, skala peta, jam, diagram, dan persen.",
  },
  quadratic: {
    title: "Arc Interceptor",
    badge: "ARC WING",
    layer: 2,
    parent: "equation",
    summary: "Pesawat bersayap lengkung parabola dengan dua titik akar untuk soal kuadrat.",
  },
  geometry: {
    title: "Prism Surveyor",
    badge: "SURVEYOR",
    layer: 2,
    parent: "op",
    summary: "Wahana prisma segitiga bercincin kompas untuk transformasi 2D, sudut lingkaran, dan kesebangunan.",
  },
  venn: {
    title: "Ring Relay",
    badge: "RING RELAY",
    layer: 2,
    parent: "system",
    summary: "Dua cincin orbit saling beririsan dengan inti menyala untuk himpunan dan Diagram Venn.",
  },
  proglin: {
    title: "Polygon Barge",
    badge: "OPT BARGE",
    layer: 2,
    parent: "system",
    summary: "Wahana segi lima poligon daerah layak dengan titik pojok optimum berpendar.",
  },
  trig: {
    title: "Orbital Ring",
    badge: "ORBIT RING",
    layer: 2,
    parent: "function",
    summary: "Wahana cincin lingkaran satuan dengan jari-jari sudut untuk fungsi trigonometri.",
  },
  calculus: {
    title: "Wave Vanguard",
    badge: "VANGUARD",
    layer: 2,
    parent: "function",
    summary: "Kapal haluan panjang berjejak kurva untuk limit, turunan, integral, dan ODE.",
  },
  probability: {
    title: "Quantum Probe",
    badge: "QUANTUM",
    layer: 2,
    parent: "op",
    summary: "Wahana empat sayap silang bintang untuk Binomial, Bayes, kombinatorika, dan bilangan kompleks.",
  },
  radix: {
    title: "Pulse Drone",
    badge: "PULSE BIT",
    layer: 2,
    parent: "op",
    summary: "Drone chip 8-pin dengan pulsa sinyal untuk biner, oktal, heksa, bitwise, dan logika.",
  },
};

export const ORBITAL_CARD_SLOTS: Record<CardSkinKey, CardCraftSkin> = {
  // === LAPIS 1: 8 KELAS INDUK ===
  atom: {
    badge: "DRONE POD",
    placement: "top-left",
    craft: {
      type: "svg",
      content: `<svg viewBox="0 0 32 32" width="30" height="30">
        <g class="m-float">
          <polygon points="16,4 26,16 16,28 6,16" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>
          <polygon points="16,9 21,16 16,23 11,16" fill="none" stroke="currentColor" stroke-width="1.1" opacity="0.7"/>
          <circle class="m-pulse" cx="16" cy="16" r="2.4" fill="currentColor"/>
        </g>
      </svg>`,
    },
  },

  op: {
    badge: "SHUTTLE",
    placement: "top-left",
    craft: {
      type: "svg",
      content: `<svg viewBox="0 0 42 30" width="40" height="28">
        <g class="m-float">
          <polygon points="21,3 38,24 27,21 21,25 15,21 4,24" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>
          <line x1="21" y1="6" x2="21" y2="21" stroke="currentColor" stroke-width="1.1" opacity="0.7"/>
          <circle class="m-pulse" cx="21" cy="15" r="2.2" fill="currentColor"/>
          <line class="m-pulse" x1="16" y1="25" x2="16" y2="28" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>
          <line class="m-pulse" x1="26" y1="25" x2="26" y2="28" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>
        </g>
      </svg>`,
    },
  },

  equation: {
    badge: "DESTROYER",
    placement: "top-left",
    craft: {
      type: "svg",
      content: `<svg viewBox="0 0 50 30" width="46" height="28">
        <g class="m-float">
          <path d="M 25 3 L 31 11 L 45 14 L 41 23 L 30 21 L 25 25 L 20 21 L 9 23 L 5 14 L 19 11 Z" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>
          <line x1="20" y1="14" x2="30" y2="14" stroke="currentColor" stroke-width="1.3"/>
          <line x1="20" y1="17.5" x2="30" y2="17.5" stroke="currentColor" stroke-width="1.3"/>
          <circle class="m-pulse" cx="12" cy="17" r="1.6" fill="currentColor"/>
          <circle class="m-pulse" cx="38" cy="17" r="1.6" fill="currentColor"/>
        </g>
      </svg>`,
    },
  },

  system: {
    badge: "FLAGSHIP",
    placement: "top-left",
    craft: {
      type: "svg",
      content: `<svg viewBox="0 0 58 32" width="54" height="30">
        <g class="m-float">
          <polygon points="29,3 41,9 54,15 48,25 36,23 29,27 22,23 10,25 4,15 17,9" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>
          <polygon points="29,8 37,14 29,21 21,14" fill="none" stroke="currentColor" stroke-width="1.1" opacity="0.8"/>
          <circle class="m-pulse" cx="29" cy="14.5" r="2.3" fill="currentColor"/>
          <circle class="m-pulse" cx="14" cy="18" r="1.5" fill="currentColor"/>
          <circle class="m-pulse" cx="44" cy="18" r="1.5" fill="currentColor"/>
          <line x1="22" y1="26" x2="22" y2="30" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>
          <line x1="29" y1="27" x2="29" y2="31" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>
          <line x1="36" y1="26" x2="36" y2="30" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>
        </g>
      </svg>`,
    },
  },

  function: {
    badge: "CRUISER",
    placement: "top-left",
    craft: {
      type: "svg",
      content: `<svg viewBox="0 0 48 30" width="44" height="28">
        <g class="m-float">
          <path d="M 24 3 C 30 9 38 14 44 22 L 31 20 L 24 25 L 17 20 L 4 22 C 10 14 18 9 24 3 Z" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>
          <path d="M 15 17 Q 24 11 33 17" fill="none" stroke="currentColor" stroke-width="1.2" stroke-dasharray="2.5 2"/>
          <circle class="m-pulse" cx="24" cy="15.5" r="2.2" fill="currentColor"/>
        </g>
      </svg>`,
    },
  },

  matrix: {
    badge: "CARRIER",
    placement: "top-left",
    craft: {
      type: "svg",
      content: `<svg viewBox="0 0 50 28" width="46" height="26">
        <g class="m-float">
          <rect x="4" y="5" width="42" height="18" rx="4" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.5"/>
          <line x1="18" y1="5" x2="18" y2="23" stroke="currentColor" stroke-width="1.2" opacity="0.75"/>
          <line x1="32" y1="5" x2="32" y2="23" stroke="currentColor" stroke-width="1.2" opacity="0.75"/>
          <circle class="m-pulse" cx="11" cy="14" r="2.6" fill="none" stroke="currentColor" stroke-width="1.3"/>
          <rect x="22" y="10.5" width="6" height="7" rx="1.2" fill="none" stroke="currentColor" stroke-width="1.2"/>
          <circle class="m-pulse" cx="39" cy="14" r="2.6" fill="none" stroke="currentColor" stroke-width="1.3"/>
        </g>
      </svg>`,
    },
  },

  answer: {
    badge: "ORBITAL CORE",
    placement: "top-left",
    craft: {
      type: "svg",
      content: `<svg viewBox="0 0 34 32" width="32" height="30">
        <g class="m-float">
          <polygon points="17,3 29,9.5 29,22.5 17,29 5,22.5 5,9.5" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>
          <polygon points="17,8.5 24,12.5 24,19.5 17,23.5 10,19.5 10,12.5" fill="none" stroke="currentColor" stroke-width="1.1" opacity="0.75"/>
          <circle class="m-pulse" cx="17" cy="16" r="2.8" fill="currentColor"/>
        </g>
      </svg>`,
    },
  },

  note: {
    badge: "DATA SLATE",
    placement: "top-left",
    craft: {
      type: "svg",
      content: `<svg viewBox="0 0 32 28" width="30" height="26">
        <rect x="4" y="4" width="24" height="20" rx="4" fill="currentColor" fill-opacity="0.14" stroke="currentColor" stroke-width="1.5"/>
        <line x1="9" y1="10" x2="23" y2="10" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>
        <line x1="9" y1="14.5" x2="20" y2="14.5" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" opacity="0.8"/>
        <line x1="9" y1="19" x2="16" y2="19" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" opacity="0.65"/>
      </svg>`,
    },
  },

  // === LAPIS 2: 10 SPESIALISASI BAB ===
  fraction: {
    badge: "TWIN POD",
    placement: "top-left",
    craft: {
      type: "svg",
      content: `<svg viewBox="0 0 42 32" width="38" height="30">
        <g class="m-float">
          <rect x="11" y="3" width="20" height="9" rx="4.5" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.5"/>
          <line x1="5" y1="16" x2="37" y2="16" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/>
          <rect x="11" y="20" width="20" height="9" rx="4.5" fill="currentColor" fill-opacity="0.14" stroke="currentColor" stroke-width="1.5"/>
          <circle class="m-pulse" cx="21" cy="7.5" r="1.7" fill="currentColor"/>
          <circle class="m-pulse" cx="21" cy="24.5" r="1.7" fill="currentColor"/>
        </g>
      </svg>`,
    },
  },

  ratio: {
    badge: "SCALE SKIFF",
    placement: "top-left",
    craft: {
      type: "svg",
      content: `<svg viewBox="0 0 48 30" width="44" height="28">
        <g class="m-float">
          <polygon points="24,4 30,13 18,13" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>
          <line x1="8" y1="16" x2="40" y2="16" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>
          <path d="M 10 16 L 6 24 L 15 24 Z" fill="currentColor" fill-opacity="0.14" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/>
          <path d="M 38 16 L 33 24 L 42 24 Z" fill="currentColor" fill-opacity="0.14" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/>
          <circle class="m-pulse" cx="24" cy="16" r="2.1" fill="currentColor"/>
        </g>
      </svg>`,
    },
  },

  quadratic: {
    badge: "ARC WING",
    placement: "top-left",
    craft: {
      type: "svg",
      content: `<svg viewBox="0 0 50 30" width="46" height="28">
        <g class="m-float">
          <path d="M 6 23 Q 25 -2 44 23 L 35 20 Q 25 8 15 20 Z" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>
          <line x1="25" y1="8" x2="25" y2="22" stroke="currentColor" stroke-width="1.2" stroke-dasharray="2 2"/>
          <circle class="m-pulse" cx="13" cy="21" r="2" fill="currentColor"/>
          <circle class="m-pulse" cx="37" cy="21" r="2" fill="currentColor"/>
        </g>
      </svg>`,
    },
  },

  geometry: {
    badge: "SURVEYOR",
    placement: "top-left",
    craft: {
      type: "svg",
      content: `<svg viewBox="0 0 44 32" width="40" height="30">
        <g class="m-float">
          <polygon points="22,3 39,26 5,26" fill="currentColor" fill-opacity="0.15" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>
          <circle cx="22" cy="19" r="5.5" fill="none" stroke="currentColor" stroke-width="1.3"/>
          <circle class="m-pulse" cx="22" cy="19" r="1.9" fill="currentColor"/>
        </g>
      </svg>`,
    },
  },

  venn: {
    badge: "RING RELAY",
    placement: "top-left",
    craft: {
      type: "svg",
      content: `<svg viewBox="0 0 48 30" width="44" height="28">
        <g class="m-float">
          <circle cx="18" cy="15" r="10.5" fill="currentColor" fill-opacity="0.12" stroke="currentColor" stroke-width="1.5"/>
          <circle cx="30" cy="15" r="10.5" fill="currentColor" fill-opacity="0.12" stroke="currentColor" stroke-width="1.5"/>
          <circle class="m-pulse" cx="24" cy="15" r="2.6" fill="currentColor"/>
        </g>
      </svg>`,
    },
  },

  proglin: {
    badge: "OPT BARGE",
    placement: "top-left",
    craft: {
      type: "svg",
      content: `<svg viewBox="0 0 46 32" width="42" height="30">
        <g class="m-float">
          <polygon points="10,26 7,12 22,5 38,11 35,26" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>
          <line x1="10" y1="26" x2="22" y2="5" stroke="currentColor" stroke-width="1.1" opacity="0.55"/>
          <line x1="35" y1="26" x2="22" y2="5" stroke="currentColor" stroke-width="1.1" opacity="0.55"/>
          <circle class="m-pulse" cx="22" cy="5.5" r="2.6" fill="currentColor"/>
        </g>
      </svg>`,
    },
  },

  trig: {
    badge: "ORBIT RING",
    placement: "top-left",
    craft: {
      type: "svg",
      content: `<svg viewBox="0 0 46 32" width="42" height="30">
        <g class="m-float">
          <circle cx="23" cy="16" r="11" fill="currentColor" fill-opacity="0.12" stroke="currentColor" stroke-width="1.5"/>
          <line x1="5" y1="16" x2="12" y2="16" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
          <line x1="34" y1="16" x2="41" y2="16" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
          <line x1="23" y1="16" x2="31" y2="9" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>
          <circle class="m-pulse" cx="31" cy="9" r="2.1" fill="currentColor"/>
        </g>
      </svg>`,
    },
  },

  calculus: {
    badge: "VANGUARD",
    placement: "top-left",
    craft: {
      type: "svg",
      content: `<svg viewBox="0 0 52 30" width="48" height="28">
        <g class="m-float">
          <path d="M 8 22 C 16 22 20 8 30 8 L 46 15 L 30 22 C 24 22 20 25 14 25 Z" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>
          <path class="m-flow" d="M 6 15 Q 16 7 26 15 T 44 15" fill="none" stroke="currentColor" stroke-width="1.3"/>
          <circle class="m-pulse" cx="44" cy="15" r="2" fill="currentColor"/>
        </g>
      </svg>`,
    },
  },

  probability: {
    badge: "QUANTUM",
    placement: "top-left",
    craft: {
      type: "svg",
      content: `<svg viewBox="0 0 44 32" width="40" height="30">
        <g class="m-float">
          <polygon points="22,3 26,12 38,16 26,20 22,29 18,20 6,16 18,12" fill="currentColor" fill-opacity="0.18" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>
          <circle class="m-pulse" cx="22" cy="16" r="2.6" fill="currentColor"/>
        </g>
      </svg>`,
    },
  },

  radix: {
    badge: "PULSE BIT",
    placement: "top-left",
    craft: {
      type: "svg",
      content: `<svg viewBox="0 0 46 30" width="42" height="28">
        <g class="m-float">
          <rect x="11" y="6" width="24" height="18" rx="3.5" fill="currentColor" fill-opacity="0.16" stroke="currentColor" stroke-width="1.5"/>
          <line x1="6" y1="11" x2="11" y2="11" stroke="currentColor" stroke-width="1.5"/>
          <line x1="6" y1="19" x2="11" y2="19" stroke="currentColor" stroke-width="1.5"/>
          <line x1="35" y1="11" x2="40" y2="11" stroke="currentColor" stroke-width="1.5"/>
          <line x1="35" y1="19" x2="40" y2="19" stroke="currentColor" stroke-width="1.5"/>
          <path d="M 15 18 L 19 18 L 19 12 L 24 12 L 24 18 L 31 18" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>
          <circle class="m-pulse" cx="29" cy="12" r="1.6" fill="currentColor"/>
        </g>
      </svg>`,
    },
  },
};
