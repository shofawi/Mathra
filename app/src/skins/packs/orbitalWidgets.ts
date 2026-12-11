// 10 skin widget tema bawaan yang merepresentasikan fungsi tiap widget papan Mathra.
import type { StatWidgetKind } from "../../widgets/shared";
import type { SkinThemeMeta, WidgetSlotSet } from "../types";

export const ORBITAL_WIDGET_META: Record<StatWidgetKind, SkinThemeMeta> = {
  solid3d: {
    title: "Observatorium",
    summary: "Kubah teleskop, piringan radar 3D, lengan kompas sudut, dan penstabil giroskop.",
  },
  vector2d: {
    title: "Menara Navigasi",
    summary: "Penunjuk arah angin vektor, panah resultan, dan skala sumbu X serta Y.",
  },
  plane2d: {
    title: "Meja Arsitek",
    summary: "Penggaris siku 90 derajat, jangka mini, kotak Pythagoras, dan mistar datar.",
  },
  units: {
    title: "Stasiun Hidrolik",
    summary: "Katup pengatur, manometer, mistar kalibrasi, dan dua tangki volume kembar.",
  },
  radix: {
    title: "Sirkuit Sinyal",
    summary: "Gelombang kotak 0/1, 8 pin konektor IC di kiri-kanan, dan sirip pendingin.",
  },
  pie: {
    title: "Piringan Sektor",
    summary: "Piringan pie mini berputar pelan, bilah persentase, busur 360 derajat, dan pita proporsi.",
  },
  summary: {
    title: "Neraca Kuartil",
    summary: "Timbangan rata-rata, batang histogram samping, penanda pencilan, dan garis Box Plot.",
  },
  normal: {
    title: "Lonceng Gauss",
    summary: "Siluet kurva lonceng normal, penanda simpangan baku simetris, dan skala z-score.",
  },
  ttest: {
    title: "Zona Kritis",
    summary: "Gerbang batas kritis t-alpha, ekor arsir penolakan, dan batang interval kepercayaan 95%.",
  },
  regression: {
    title: "Lintasan Data",
    summary: "Kurva kecocokan melewati titik data, penunjuk gradien, meteran R-kuadrat, dan garis residual.",
  },
};

export const ORBITAL_WIDGET_SLOTS: Record<StatWidgetKind, WidgetSlotSet> = {
  solid3d: {
    top: {
      type: "svg",
      content: `<svg viewBox="0 0 116 30" width="116" height="30">
        <path d="M 10 29 L 14 14 L 28 14 L 32 29" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>
        <path d="M 13 14 A 8 8 0 0 1 29 14" fill="none" stroke="currentColor" stroke-width="1.5"/>
        <line x1="21" y1="6" x2="21" y2="2" stroke="currentColor" stroke-width="1.4"/>
        <circle class="m-pulse" cx="21" cy="2" r="2" fill="currentColor"/>
        <line x1="60" y1="29" x2="60" y2="17" stroke="currentColor" stroke-width="1.5"/>
        <g class="m-radar">
          <path d="M 52 13 Q 60 20 68 13" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>
          <line x1="60" y1="16" x2="60" y2="9" stroke="currentColor" stroke-width="1.3"/>
          <circle cx="60" cy="8.5" r="1.5" fill="currentColor"/>
        </g>
        <line x1="94" y1="29" x2="94" y2="13" stroke="currentColor" stroke-width="1.4"/>
        <g class="m-spin">
          <line x1="94" y1="13" x2="94" y2="5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>
          <line x1="94" y1="13" x2="101" y2="17" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>
          <line x1="94" y1="13" x2="87" y2="17" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>
          <circle cx="94" cy="13" r="1.7" fill="currentColor"/>
        </g>
      </svg>`,
    },
    right: {
      type: "svg",
      content: `<svg viewBox="0 0 24 88" width="24" height="88">
        <path d="M 1 20 L 9 20 L 9 68 L 1 68" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>
        <path d="M 9 32 A 12 12 0 0 1 9 56" fill="none" stroke="currentColor" stroke-width="1.3" stroke-dasharray="2.5 2"/>
        <g class="m-sway">
          <line x1="9" y1="44" x2="21" y2="44" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>
          <circle cx="21" cy="44" r="2" fill="currentColor"/>
        </g>
      </svg>`,
    },
    bottom: {
      type: "svg",
      content: `<svg viewBox="0 0 160 22" width="160" height="22">
        <path d="M 22 1 L 28 11 L 46 11 L 52 1" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>
        <line x1="20" y1="15" x2="54" y2="15" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
        <path d="M 108 1 L 114 11 L 132 11 L 138 1" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>
        <line x1="106" y1="15" x2="140" y2="15" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
        <line x1="56" y1="6" x2="104" y2="6" stroke="currentColor" stroke-width="1.2" stroke-dasharray="3 3"/>
      </svg>`,
    },
    left: {
      type: "svg",
      content: `<svg viewBox="0 0 22 72" width="22" height="72">
        <line x1="21" y1="36" x2="11" y2="36" stroke="currentColor" stroke-width="1.5"/>
        <circle cx="10" cy="36" r="2" fill="currentColor"/>
        <path class="m-pulse" d="M 7 29 A 9 9 0 0 0 7 43" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>
        <path class="m-pulse" d="M 4 24 A 14 14 0 0 0 4 48" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round" opacity="0.6"/>
      </svg>`,
    },
  },

  vector2d: {
    top: {
      type: "svg",
      content: `<svg viewBox="0 0 124 28" width="124" height="28">
        <line x1="24" y1="27" x2="24" y2="8" stroke="currentColor" stroke-width="1.5"/>
        <g class="m-sway">
          <polygon points="24,9 46,12 46,16 24,18" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>
          <line x1="33" y1="10.5" x2="33" y2="17" stroke="currentColor" stroke-width="1.2"/>
        </g>
        <path d="M 70 27 L 94 9" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>
        <polyline points="86,9 94,9 93,17" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>
        <path class="m-flow" d="M 70 27 L 94 9" fill="none" stroke="currentColor" stroke-width="2" opacity="0.6"/>
        <circle class="m-pulse" cx="108" cy="14" r="2.2" fill="currentColor"/>
      </svg>`,
    },
    right: {
      type: "svg",
      content: `<svg viewBox="0 0 24 88" width="24" height="88">
        <line x1="1" y1="44" x2="18" y2="44" stroke="currentColor" stroke-width="1.5"/>
        <polyline points="13,39 19,44 13,49" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>
        <path d="M 1 24 A 14 20 0 0 1 1 64" fill="none" stroke="currentColor" stroke-width="1.2" stroke-dasharray="3 2"/>
        <circle class="m-float" cx="13" cy="27" r="2" fill="currentColor"/>
      </svg>`,
    },
    bottom: {
      type: "svg",
      content: `<svg viewBox="0 0 156 18" width="156" height="18">
        <line x1="12" y1="7" x2="144" y2="7" stroke="currentColor" stroke-width="1.4"/>
        <line x1="28" y1="1" x2="28" y2="12" stroke="currentColor" stroke-width="1.3"/>
        <line x1="54" y1="1" x2="54" y2="10" stroke="currentColor" stroke-width="1.2"/>
        <line x1="78" y1="1" x2="78" y2="14" stroke="currentColor" stroke-width="1.6"/>
        <line x1="102" y1="1" x2="102" y2="10" stroke="currentColor" stroke-width="1.2"/>
        <line x1="128" y1="1" x2="128" y2="12" stroke="currentColor" stroke-width="1.3"/>
      </svg>`,
    },
    left: {
      type: "svg",
      content: `<svg viewBox="0 0 22 86" width="22" height="86">
        <line x1="14" y1="12" x2="14" y2="74" stroke="currentColor" stroke-width="1.4"/>
        <polyline points="10,17 14,11 18,17" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>
        <line x1="14" y1="30" x2="21" y2="30" stroke="currentColor" stroke-width="1.3" stroke-dasharray="2 2"/>
        <line x1="14" y1="54" x2="21" y2="54" stroke="currentColor" stroke-width="1.3" stroke-dasharray="2 2"/>
        <circle class="m-pulse" cx="14" cy="30" r="2" fill="currentColor"/>
      </svg>`,
    },
  },

  plane2d: {
    top: {
      type: "svg",
      content: `<svg viewBox="0 0 120 28" width="120" height="28">
        <polygon points="12,27 48,27 12,7" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>
        <polygon points="18,22 33,22 18,14" fill="none" stroke="currentColor" stroke-width="1.1"/>
        <g class="m-radar">
          <circle cx="84" cy="7" r="2.2" fill="none" stroke="currentColor" stroke-width="1.4"/>
          <line x1="83" y1="9" x2="75" y2="26" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
          <line x1="85" y1="9" x2="93" y2="26" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
          <path d="M 78 19 Q 84 22 90 19" fill="none" stroke="currentColor" stroke-width="1.2"/>
        </g>
      </svg>`,
    },
    right: {
      type: "svg",
      content: `<svg viewBox="0 0 24 84" width="24" height="84">
        <path d="M 1 24 L 17 24 A 18 18 0 0 1 1 42" fill="none" stroke="currentColor" stroke-width="1.5"/>
        <path class="m-pulse" d="M 1 30 A 10 10 0 0 1 11 24" fill="none" stroke="currentColor" stroke-width="1.3"/>
        <rect x="1" y="54" width="11" height="11" fill="none" stroke="currentColor" stroke-width="1.4"/>
        <circle cx="6.5" cy="59.5" r="1.4" fill="currentColor"/>
      </svg>`,
    },
    bottom: {
      type: "svg",
      content: `<svg viewBox="0 0 156 16" width="156" height="16">
        <rect x="12" y="1" width="132" height="10" rx="2" fill="none" stroke="currentColor" stroke-width="1.4"/>
        <line x1="28" y1="1" x2="28" y2="7" stroke="currentColor" stroke-width="1.2"/>
        <line x1="44" y1="1" x2="44" y2="5" stroke="currentColor" stroke-width="1.1"/>
        <line x1="60" y1="1" x2="60" y2="7" stroke="currentColor" stroke-width="1.2"/>
        <line x1="78" y1="1" x2="78" y2="8" stroke="currentColor" stroke-width="1.4"/>
        <line x1="96" y1="1" x2="96" y2="7" stroke="currentColor" stroke-width="1.2"/>
        <line x1="112" y1="1" x2="112" y2="5" stroke="currentColor" stroke-width="1.1"/>
        <line x1="128" y1="1" x2="128" y2="7" stroke="currentColor" stroke-width="1.2"/>
      </svg>`,
    },
    left: {
      type: "svg",
      content: `<svg viewBox="0 0 22 86" width="22" height="86">
        <rect x="11" y="14" width="10" height="10" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.4"/>
        <rect x="7" y="32" width="14" height="14" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.4"/>
        <rect class="m-pulse" x="4" y="54" width="17" height="17" rx="2" fill="none" stroke="currentColor" stroke-width="1.5"/>
      </svg>`,
    },
  },

  units: {
    top: {
      type: "svg",
      content: `<svg viewBox="0 0 112 28" width="112" height="28">
        <line x1="24" y1="27" x2="24" y2="14" stroke="currentColor" stroke-width="1.6"/>
        <g class="m-spin">
          <circle cx="24" cy="11" r="7.5" fill="none" stroke="currentColor" stroke-width="1.5"/>
          <line x1="24" y1="3.5" x2="24" y2="18.5" stroke="currentColor" stroke-width="1.2"/>
          <line x1="16.5" y1="11" x2="31.5" y2="11" stroke="currentColor" stroke-width="1.2"/>
        </g>
        <path d="M 56 27 L 56 18 L 76 18 L 76 27" fill="none" stroke="currentColor" stroke-width="1.5"/>
        <circle cx="66" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="1.5"/>
        <g class="m-radar">
          <line x1="66" y1="11" x2="70" y2="7" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
        </g>
      </svg>`,
    },
    right: {
      type: "svg",
      content: `<svg viewBox="0 0 22 104" width="22" height="104">
        <path d="M 1 10 L 8 10 L 8 94 L 1 94" fill="none" stroke="currentColor" stroke-width="1.4"/>
        <line x1="8" y1="22" x2="17" y2="22" stroke="currentColor" stroke-width="1.4"/>
        <line x1="8" y1="34" x2="13" y2="34" stroke="currentColor" stroke-width="1.2"/>
        <line x1="8" y1="46" x2="17" y2="46" stroke="currentColor" stroke-width="1.4"/>
        <line x1="8" y1="58" x2="13" y2="58" stroke="currentColor" stroke-width="1.2"/>
        <line x1="8" y1="70" x2="17" y2="70" stroke="currentColor" stroke-width="1.4"/>
        <line x1="8" y1="82" x2="13" y2="82" stroke="currentColor" stroke-width="1.2"/>
        <circle class="m-float" cx="18" cy="46" r="2.2" fill="currentColor"/>
      </svg>`,
    },
    bottom: {
      type: "svg",
      content: `<svg viewBox="0 0 132 28" width="132" height="28">
        <path d="M 18 1 L 18 7 A 16 14 0 0 0 50 7 L 50 1" fill="none" stroke="currentColor" stroke-width="1.6"/>
        <path class="m-liquid" d="M 21 11 Q 34 14 47 11" fill="none" stroke="currentColor" stroke-width="1.4"/>
        <path d="M 82 1 L 82 7 A 16 14 0 0 0 114 7 L 114 1" fill="none" stroke="currentColor" stroke-width="1.6"/>
        <path class="m-liquid" d="M 85 9 Q 98 12 111 9" fill="none" stroke="currentColor" stroke-width="1.4"/>
        <path d="M 34 21 L 34 25 L 98 25 L 98 21" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>
        <path class="m-flow" d="M 38 25 L 94 25" fill="none" stroke="currentColor" stroke-width="1.8"/>
      </svg>`,
    },
    left: {
      type: "svg",
      content: `<svg viewBox="0 0 22 64" width="22" height="64">
        <path d="M 21 20 L 10 20 L 10 44 L 21 44" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>
        <line class="m-flow" x1="10" y1="22" x2="10" y2="42" stroke="currentColor" stroke-width="1.8"/>
        <circle cx="10" cy="32" r="2.6" fill="none" stroke="currentColor" stroke-width="1.4"/>
      </svg>`,
    },
  },

  radix: {
    top: {
      type: "svg",
      content: `<svg viewBox="0 0 144 26" width="144" height="26">
        <path d="M 12 25 L 12 15 L 26 15 L 26 7 L 42 7 L 42 15 L 58 15 L 58 7 L 74 7 L 74 15 L 92 15 L 92 25" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>
        <path class="m-flow" d="M 12 15 L 26 15 L 26 7 L 42 7 L 42 15 L 58 15 L 58 7 L 74 7 L 74 15 L 92 15" fill="none" stroke="currentColor" stroke-width="2" opacity="0.7"/>
        <line x1="112" y1="25" x2="112" y2="11" stroke="currentColor" stroke-width="1.5"/>
        <line x1="122" y1="25" x2="122" y2="14" stroke="currentColor" stroke-width="1.5"/>
        <circle class="m-pulse" cx="112" cy="9" r="2.2" fill="currentColor"/>
        <circle cx="122" cy="12" r="1.8" fill="none" stroke="currentColor" stroke-width="1.3"/>
      </svg>`,
    },
    right: {
      type: "svg",
      content: `<svg viewBox="0 0 22 92" width="22" height="92">
        <path d="M 1 16 L 12 16 L 16 12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
        <circle cx="17.5" cy="10.5" r="2" fill="currentColor" class="m-pulse"/>
        <path d="M 1 36 L 15 36" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
        <circle cx="17.5" cy="36" r="2" fill="none" stroke="currentColor" stroke-width="1.4"/>
        <path d="M 1 56 L 15 56" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
        <circle cx="17.5" cy="56" r="2" fill="currentColor" class="m-pulse"/>
        <path d="M 1 76 L 12 76 L 16 80" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
        <circle cx="17.5" cy="81.5" r="2" fill="none" stroke="currentColor" stroke-width="1.4"/>
      </svg>`,
    },
    bottom: {
      type: "svg",
      content: `<svg viewBox="0 0 140 16" width="140" height="16">
        <line x1="16" y1="1" x2="16" y2="11" stroke="currentColor" stroke-width="1.5"/>
        <line x1="28" y1="1" x2="28" y2="11" stroke="currentColor" stroke-width="1.5"/>
        <line x1="40" y1="1" x2="40" y2="11" stroke="currentColor" stroke-width="1.5"/>
        <line x1="52" y1="1" x2="52" y2="11" stroke="currentColor" stroke-width="1.5"/>
        <line x1="88" y1="1" x2="88" y2="11" stroke="currentColor" stroke-width="1.5"/>
        <line x1="100" y1="1" x2="100" y2="11" stroke="currentColor" stroke-width="1.5"/>
        <line x1="112" y1="1" x2="112" y2="11" stroke="currentColor" stroke-width="1.5"/>
        <line x1="124" y1="1" x2="124" y2="11" stroke="currentColor" stroke-width="1.5"/>
        <rect x="60" y="3" width="20" height="7" rx="3" fill="none" stroke="currentColor" stroke-width="1.4"/>
      </svg>`,
    },
    left: {
      type: "svg",
      content: `<svg viewBox="0 0 22 92" width="22" height="92">
        <path d="M 21 16 L 10 16 L 6 12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
        <circle cx="4.5" cy="10.5" r="2" fill="none" stroke="currentColor" stroke-width="1.4"/>
        <path d="M 21 36 L 7 36" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
        <circle cx="4.5" cy="36" r="2" fill="currentColor" class="m-pulse"/>
        <path d="M 21 56 L 7 56" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
        <circle cx="4.5" cy="56" r="2" fill="none" stroke="currentColor" stroke-width="1.4"/>
        <path d="M 21 76 L 10 76 L 6 80" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
        <circle cx="4.5" cy="81.5" r="2" fill="currentColor" class="m-pulse"/>
      </svg>`,
    },
  },

  pie: {
    top: {
      type: "svg",
      content: `<svg viewBox="0 0 110 28" width="110" height="28">
        <g class="m-spin-slow">
          <circle cx="24" cy="15" r="10" fill="none" stroke="currentColor" stroke-width="1.5"/>
          <line x1="24" y1="15" x2="24" y2="5" stroke="currentColor" stroke-width="1.3"/>
          <line x1="24" y1="15" x2="32.5" y2="20" stroke="currentColor" stroke-width="1.3"/>
          <line x1="24" y1="15" x2="15" y2="18" stroke="currentColor" stroke-width="1.3"/>
        </g>
        <rect x="54" y="15" width="7" height="12" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.4"/>
        <rect x="65" y="9" width="7" height="18" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.4"/>
        <rect class="m-pulse" x="76" y="13" width="7" height="14" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.4"/>
      </svg>`,
    },
    right: {
      type: "svg",
      content: `<svg viewBox="0 0 22 76" width="22" height="76">
        <rect x="1" y="16" width="16" height="6" rx="2" fill="none" stroke="currentColor" stroke-width="1.4"/>
        <rect x="1" y="34" width="11" height="6" rx="2" fill="none" stroke="currentColor" stroke-width="1.4"/>
        <rect class="m-pulse" x="1" y="52" width="14" height="6" rx="2" fill="none" stroke="currentColor" stroke-width="1.4"/>
      </svg>`,
    },
    bottom: {
      type: "svg",
      content: `<svg viewBox="0 0 144 14" width="144" height="14">
        <rect x="12" y="3" width="44" height="6" rx="3" fill="none" stroke="currentColor" stroke-width="1.4"/>
        <rect x="60" y="3" width="28" height="6" rx="3" fill="none" stroke="currentColor" stroke-width="1.4"/>
        <rect x="92" y="3" width="22" height="6" rx="3" fill="none" stroke="currentColor" stroke-width="1.4"/>
        <rect x="118" y="3" width="14" height="6" rx="3" fill="none" stroke="currentColor" stroke-width="1.4"/>
      </svg>`,
    },
    left: {
      type: "svg",
      content: `<svg viewBox="0 0 22 72" width="22" height="72">
        <path d="M 21 18 A 18 18 0 0 0 21 54" fill="none" stroke="currentColor" stroke-width="1.5"/>
        <path d="M 21 25 A 11 11 0 0 0 21 47" fill="none" stroke="currentColor" stroke-width="1.2" stroke-dasharray="2.5 2"/>
        <circle class="m-pulse" cx="7" cy="36" r="2" fill="currentColor"/>
      </svg>`,
    },
  },

  summary: {
    top: {
      type: "svg",
      content: `<svg viewBox="0 0 112 28" width="112" height="28">
        <line x1="56" y1="27" x2="56" y2="10" stroke="currentColor" stroke-width="1.5"/>
        <polygon points="48,27 56,21 64,27" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>
        <g class="m-balance">
          <line x1="28" y1="12" x2="84" y2="12" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>
          <path d="M 28 12 L 24 20 L 32 20 Z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/>
          <path d="M 84 12 L 80 20 L 88 20 Z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/>
          <circle cx="56" cy="12" r="2" fill="currentColor"/>
        </g>
      </svg>`,
    },
    right: {
      type: "svg",
      content: `<svg viewBox="0 0 22 78" width="22" height="78">
        <line x1="1" y1="18" x2="10" y2="18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>
        <line x1="1" y1="32" x2="17" y2="32" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>
        <line x1="1" y1="46" x2="14" y2="46" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>
        <line x1="1" y1="60" x2="8" y2="60" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>
      </svg>`,
    },
    bottom: {
      type: "svg",
      content: `<svg viewBox="0 0 156 18" width="156" height="18">
        <line x1="16" y1="9" x2="48" y2="9" stroke="currentColor" stroke-width="1.4"/>
        <line x1="16" y1="4" x2="16" y2="14" stroke="currentColor" stroke-width="1.5"/>
        <rect x="48" y="3" width="60" height="12" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.5"/>
        <line x1="80" y1="3" x2="80" y2="15" stroke="currentColor" stroke-width="2"/>
        <line x1="108" y1="9" x2="140" y2="9" stroke="currentColor" stroke-width="1.4"/>
        <line x1="140" y1="4" x2="140" y2="14" stroke="currentColor" stroke-width="1.5"/>
      </svg>`,
    },
    left: {
      type: "svg",
      content: `<svg viewBox="0 0 22 76" width="22" height="76">
        <line x1="14" y1="16" x2="14" y2="60" stroke="currentColor" stroke-width="1.2" stroke-dasharray="2.5 2.5"/>
        <circle cx="14" cy="24" r="2" fill="none" stroke="currentColor" stroke-width="1.4"/>
        <circle cx="14" cy="38" r="2.4" fill="currentColor"/>
        <circle cx="14" cy="52" r="2" fill="none" stroke="currentColor" stroke-width="1.4"/>
        <circle class="m-pulse" cx="7" cy="18" r="2" fill="currentColor"/>
      </svg>`,
    },
  },

  normal: {
    top: {
      type: "svg",
      content: `<svg viewBox="0 0 120 28" width="120" height="28">
        <path d="M 10 27 C 34 27 44 6 60 6 C 76 6 86 27 110 27" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>
        <line x1="60" y1="6" x2="60" y2="27" stroke="currentColor" stroke-width="1.2" stroke-dasharray="2.5 2"/>
        <circle class="m-pulse" cx="60" cy="6" r="2.2" fill="currentColor"/>
      </svg>`,
    },
    right: {
      type: "svg",
      content: `<svg viewBox="0 0 22 76" width="22" height="76">
        <line x1="1" y1="26" x2="14" y2="26" stroke="currentColor" stroke-width="1.4"/>
        <line x1="1" y1="50" x2="10" y2="50" stroke="currentColor" stroke-width="1.3"/>
        <circle class="m-float" cx="16" cy="26" r="2" fill="currentColor"/>
      </svg>`,
    },
    bottom: {
      type: "svg",
      content: `<svg viewBox="0 0 160 16" width="160" height="16">
        <line x1="14" y1="6" x2="146" y2="6" stroke="currentColor" stroke-width="1.3"/>
        <line x1="26" y1="2" x2="26" y2="10" stroke="currentColor" stroke-width="1.2"/>
        <line x1="53" y1="2" x2="53" y2="11" stroke="currentColor" stroke-width="1.4"/>
        <line x1="80" y1="1" x2="80" y2="14" stroke="currentColor" stroke-width="1.8"/>
        <line x1="107" y1="2" x2="107" y2="11" stroke="currentColor" stroke-width="1.4"/>
        <line x1="134" y1="2" x2="134" y2="10" stroke="currentColor" stroke-width="1.2"/>
      </svg>`,
    },
    left: {
      type: "svg",
      content: `<svg viewBox="0 0 22 76" width="22" height="76">
        <line x1="21" y1="26" x2="8" y2="26" stroke="currentColor" stroke-width="1.4"/>
        <line x1="21" y1="50" x2="12" y2="50" stroke="currentColor" stroke-width="1.3"/>
        <circle class="m-float" cx="6" cy="26" r="2" fill="currentColor"/>
      </svg>`,
    },
  },

  ttest: {
    top: {
      type: "svg",
      content: `<svg viewBox="0 0 124 28" width="124" height="28">
        <path d="M 24 27 L 24 10 L 34 10" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>
        <path d="M 100 27 L 100 10 L 90 10" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>
        <line x1="38" y1="14" x2="86" y2="14" stroke="currentColor" stroke-width="1.3" stroke-dasharray="3 3"/>
        <circle class="m-pulse" cx="24" cy="7" r="2.2" fill="currentColor"/>
        <circle class="m-pulse" cx="100" cy="7" r="2.2" fill="currentColor"/>
        <polygon points="62,7 66,14 58,14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>
      </svg>`,
    },
    right: {
      type: "svg",
      content: `<svg viewBox="0 0 24 76" width="24" height="76">
        <path d="M 1 20 L 14 20 L 14 56 L 1 56" fill="none" stroke="currentColor" stroke-width="1.4"/>
        <line x1="4" y1="28" x2="12" y2="22" stroke="currentColor" stroke-width="1.2"/>
        <line x1="4" y1="38" x2="12" y2="32" stroke="currentColor" stroke-width="1.2"/>
        <line x1="4" y1="48" x2="12" y2="42" stroke="currentColor" stroke-width="1.2"/>
        <circle class="m-pulse" cx="18" cy="38" r="2" fill="currentColor"/>
      </svg>`,
    },
    bottom: {
      type: "svg",
      content: `<svg viewBox="0 0 156 16" width="156" height="16">
        <line x1="28" y1="8" x2="128" y2="8" stroke="currentColor" stroke-width="1.6"/>
        <line x1="28" y1="3" x2="28" y2="13" stroke="currentColor" stroke-width="1.8"/>
        <line x1="128" y1="3" x2="128" y2="13" stroke="currentColor" stroke-width="1.8"/>
        <circle cx="78" cy="8" r="3" fill="currentColor"/>
      </svg>`,
    },
    left: {
      type: "svg",
      content: `<svg viewBox="0 0 24 76" width="24" height="76">
        <path d="M 23 20 L 10 20 L 10 56 L 23 56" fill="none" stroke="currentColor" stroke-width="1.4"/>
        <line x1="12" y1="22" x2="20" y2="28" stroke="currentColor" stroke-width="1.2"/>
        <line x1="12" y1="32" x2="20" y2="38" stroke="currentColor" stroke-width="1.2"/>
        <line x1="12" y1="42" x2="20" y2="48" stroke="currentColor" stroke-width="1.2"/>
        <circle class="m-pulse" cx="6" cy="38" r="2" fill="currentColor"/>
      </svg>`,
    },
  },

  regression: {
    top: {
      type: "svg",
      content: `<svg viewBox="0 0 132 28" width="132" height="28">
        <path d="M 14 25 Q 68 20 116 6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>
        <path class="m-flow" d="M 14 25 Q 68 20 116 6" fill="none" stroke="currentColor" stroke-width="2.1" opacity="0.65"/>
        <circle cx="28" cy="21" r="2" fill="currentColor"/>
        <circle cx="58" cy="18" r="2" fill="currentColor"/>
        <circle cx="86" cy="12" r="2" fill="currentColor"/>
        <circle cx="112" cy="8" r="2.2" fill="currentColor"/>
      </svg>`,
    },
    right: {
      type: "svg",
      content: `<svg viewBox="0 0 24 80" width="24" height="80">
        <path d="M 1 24 L 8 24 L 8 56 L 1 56" fill="none" stroke="currentColor" stroke-width="1.4"/>
        <g class="m-sway">
          <line x1="8" y1="44" x2="20" y2="34" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/>
          <circle cx="20" cy="34" r="2" fill="currentColor"/>
        </g>
      </svg>`,
    },
    bottom: {
      type: "svg",
      content: `<svg viewBox="0 0 156 18" width="156" height="18">
        <line x1="14" y1="9" x2="142" y2="9" stroke="currentColor" stroke-width="1.3"/>
        <line x1="34" y1="9" x2="34" y2="4" stroke="currentColor" stroke-width="1.4"/><circle cx="34" cy="4" r="1.7" fill="currentColor"/>
        <line x1="60" y1="9" x2="60" y2="14" stroke="currentColor" stroke-width="1.4"/><circle cx="60" cy="14" r="1.7" fill="currentColor"/>
        <line x1="86" y1="9" x2="86" y2="5" stroke="currentColor" stroke-width="1.4"/><circle cx="86" cy="5" r="1.7" fill="currentColor"/>
        <line x1="112" y1="9" x2="112" y2="13" stroke="currentColor" stroke-width="1.4"/><circle cx="112" cy="13" r="1.7" fill="currentColor"/>
      </svg>`,
    },
    left: {
      type: "svg",
      content: `<svg viewBox="0 0 22 76" width="22" height="76">
        <rect x="10" y="16" width="6" height="44" rx="3" fill="none" stroke="currentColor" stroke-width="1.4"/>
        <line x1="13" y1="56" x2="13" y2="24" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/>
        <circle class="m-pulse" cx="13" cy="20" r="2" fill="currentColor"/>
      </svg>`,
    },
  },
};
