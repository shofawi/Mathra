// Generator bioma planet prosedural, permukaan modular <clipPath>, glow <radialGradient> unik, dan bulan mengorbit bulat.

export type CosmicVisualType =
  | "rocky_planet"
  | "gas_planet"
  | "black_hole"
  | "ai_planet"
  | "blue_giant"
  | "yellow_pulsar"
  | "red_dwarf"
  | "asteroid_cluster";
export type SurfaceKind = "craters" | "fissures" | "continents" | "bands";
export type RingStyle = "none" | "single" | "double" | "debris";
export type BlackHoleCoreVariant = "single_disk" | "lensed_halo" | "tilted_jet";
export type AiPolyStyle = "hex" | "octa" | "prism";

export interface BiomePalette {
  id: string;
  name: string;
  base: string;
  mid: string;
  shadow: string;
  accent: string;
  rim: string;
}

export interface PlanetVisualTraits {
  biomeId: string;
  palette: BiomePalette;
  surface: SurfaceKind;
  hasPolarCap: boolean;
  hasClouds: boolean;
  hasStormEye: boolean;
  moonCount: 0 | 1 | 2;
  moonOrbitSec: [number, number];
  moonStartDeg: [number, number];
  ringStyle: RingStyle;
  tiltDeg: number; // -26..26
  coreVariant: BlackHoleCoreVariant;
  polyStyle: AiPolyStyle;
}

export const ROCKY_BIOMES: BiomePalette[] = [
  {
    id: "mars_rust",
    name: "Mars Karat",
    base: "#e07a5f",
    mid: "#b55239",
    shadow: "#5c2519",
    accent: "#f4a261",
    rim: "#ffd6ba",
  },
  {
    id: "volcanic",
    name: "Vulkanik",
    base: "#57534e",
    mid: "#33302e",
    shadow: "#1c1917",
    accent: "#fb923c",
    rim: "#fdba74",
  },
  {
    id: "europa_ice",
    name: "Es Europa",
    base: "#dbeafe",
    mid: "#93c5fd",
    shadow: "#3b5998",
    accent: "#22d3ee",
    rim: "#f8fafc",
  },
  {
    id: "desert_canyon",
    name: "Gurun Pasir",
    base: "#e9c46a",
    mid: "#c8963e",
    shadow: "#6b4423",
    accent: "#e76f51",
    rim: "#fef3c7",
  },
  {
    id: "amethyst",
    name: "Amethyst",
    base: "#a78bfa",
    mid: "#6d48b8",
    shadow: "#311b63",
    accent: "#e9d5ff",
    rim: "#f3e8ff",
  },
  {
    id: "terrestrial",
    name: "Terestrial",
    base: "#2dd4bf",
    mid: "#0d9488",
    shadow: "#115e59",
    accent: "#86efac",
    rim: "#ccfbf1",
  },
];

export const GAS_BIOMES: BiomePalette[] = [
  {
    id: "jupiter",
    name: "Jupiter",
    base: "#f4b97c",
    mid: "#c97a40",
    shadow: "#6c361a",
    accent: "#e05a36",
    rim: "#ffedd5",
  },
  {
    id: "saturn",
    name: "Saturnus",
    base: "#f3d58d",
    mid: "#c79f59",
    shadow: "#6b5023",
    accent: "#fef08a",
    rim: "#fef9c3",
  },
  {
    id: "neptune",
    name: "Neptunus",
    base: "#60a5fa",
    mid: "#2563eb",
    shadow: "#1e1b6e",
    accent: "#a5f3fc",
    rim: "#dbeafe",
  },
  {
    id: "nebula_rose",
    name: "Nebula Rose",
    base: "#f472b6",
    mid: "#be3c82",
    shadow: "#5b1742",
    accent: "#fdba74",
    rim: "#fce7f3",
  },
  {
    id: "jade_storm",
    name: "Jade Storm",
    base: "#34d399",
    mid: "#059669",
    shadow: "#064e3b",
    accent: "#a7f3d0",
    rim: "#d1fae5",
  },
];

export const BLACK_HOLE_BIOMES: BiomePalette[] = [
  {
    id: "gargantua",
    name: "Gargantua",
    base: "#fbbf24",
    mid: "#ea580c",
    shadow: "#070812",
    accent: "#fff7ed",
    rim: "#fde68a",
  },
  {
    id: "quasar_blue",
    name: "Quasar Biru",
    base: "#38bdf8",
    mid: "#1d4ed8",
    shadow: "#060a1a",
    accent: "#e0f2fe",
    rim: "#bae6fd",
  },
  {
    id: "singularity_violet",
    name: "Singularity Violet",
    base: "#c084fc",
    mid: "#7e22ce",
    shadow: "#0b0618",
    accent: "#f5d0fe",
    rim: "#e879f9",
  },
  {
    id: "crimson_horizon",
    name: "Crimson Horizon",
    base: "#fb7185",
    mid: "#be123c",
    shadow: "#12050c",
    accent: "#fdba74",
    rim: "#fecdd3",
  },
];

export const AI_PLANET_BIOMES: BiomePalette[] = [
  {
    id: "cyan_matrix",
    name: "Cyan Matrix",
    base: "#38bdf8",
    mid: "#0284c7",
    shadow: "#0c2442",
    accent: "#a5f3fc",
    rim: "#e0f2fe",
  },
  {
    id: "amber_core",
    name: "Amber Core",
    base: "#fbbf24",
    mid: "#b45309",
    shadow: "#2b1908",
    accent: "#fef08a",
    rim: "#fef9c3",
  },
  {
    id: "emerald_grid",
    name: "Emerald Grid",
    base: "#34d399",
    mid: "#047857",
    shadow: "#072920",
    accent: "#a7f3d0",
    rim: "#d1fae5",
  },
  {
    id: "rose_circuit",
    name: "Rose Circuit",
    base: "#f472b6",
    mid: "#be185d",
    shadow: "#2d0b1e",
    accent: "#fbcfe8",
    rim: "#fce7f3",
  },
];

export const BLUE_GIANT_BIOMES: BiomePalette[] = [
  {
    id: "rigel_azure",
    name: "Rigel Azure",
    base: "#60a5fa",
    mid: "#2563eb",
    shadow: "#1e3a8a",
    accent: "#e0f2fe",
    rim: "#ffffff",
  },
  {
    id: "vega_cyan",
    name: "Vega Cyan",
    base: "#38bdf8",
    mid: "#0284c7",
    shadow: "#0c4a6e",
    accent: "#cffafe",
    rim: "#f0f9ff",
  },
  {
    id: "spica_indigo",
    name: "Spica Indigo",
    base: "#818cf8",
    mid: "#4338ca",
    shadow: "#1e1b4b",
    accent: "#e0e7ff",
    rim: "#eef2ff",
  },
  {
    id: "sirius_ice",
    name: "Sirius Es",
    base: "#7dd3fc",
    mid: "#0369a1",
    shadow: "#082f49",
    accent: "#f8fafc",
    rim: "#ffffff",
  },
];

export const YELLOW_PULSAR_BIOMES: BiomePalette[] = [
  {
    id: "sol_gold",
    name: "Sol Emas",
    base: "#facc15",
    mid: "#d97706",
    shadow: "#78350f",
    accent: "#fef9c3",
    rim: "#ffffff",
  },
  {
    id: "vela_amber",
    name: "Vela Amber",
    base: "#fbbf24",
    mid: "#b45309",
    shadow: "#451a03",
    accent: "#ffedd5",
    rim: "#fef3c7",
  },
  {
    id: "capella_ochre",
    name: "Capella Oker",
    base: "#fcd34d",
    mid: "#ca8a04",
    shadow: "#713f12",
    accent: "#fef08a",
    rim: "#fffbeb",
  },
  {
    id: "crab_topaz",
    name: "Crab Topaz",
    base: "#fb923c",
    mid: "#c2410c",
    shadow: "#431407",
    accent: "#fde68a",
    rim: "#ffedd5",
  },
];

export const RED_DWARF_BIOMES: BiomePalette[] = [
  {
    id: "proxima_crimson",
    name: "Proxima Merah",
    base: "#f87171",
    mid: "#dc2626",
    shadow: "#450a0a",
    accent: "#fdba74",
    rim: "#fecaca",
  },
  {
    id: "barnard_ember",
    name: "Barnard Bara",
    base: "#fb7185",
    mid: "#be123c",
    shadow: "#4c0519",
    accent: "#fca5a5",
    rim: "#ffe4e6",
  },
  {
    id: "trappist_ruby",
    name: "TRAPPIST Rubi",
    base: "#ef4444",
    mid: "#991b1b",
    shadow: "#3b0712",
    accent: "#fcd34d",
    rim: "#fee2e2",
  },
  {
    id: "wolf_copper",
    name: "Wolf Tembaga",
    base: "#ea580c",
    mid: "#9a3412",
    shadow: "#431407",
    accent: "#fdba74",
    rim: "#ffedd5",
  },
];

export const ASTEROID_CLUSTER_BIOMES: BiomePalette[] = [
  {
    id: "silicate_grey",
    name: "Silikat",
    base: "#94a3b8",
    mid: "#64748b",
    shadow: "#334155",
    accent: "#cbd5e1",
    rim: "#e2e8f0",
  },
  {
    id: "iron_nickel",
    name: "Besi Nikel",
    base: "#a8a29e",
    mid: "#78716c",
    shadow: "#292524",
    accent: "#d6d3d1",
    rim: "#f5f5f4",
  },
  {
    id: "carbon_chondrite",
    name: "Karbon Gelap",
    base: "#7c8aa5",
    mid: "#475569",
    shadow: "#1e293b",
    accent: "#94a3b8",
    rim: "#cbd5e1",
  },
  {
    id: "olivine_bronze",
    name: "Olivin Perunggu",
    base: "#bfa07a",
    mid: "#8c6d46",
    shadow: "#443322",
    accent: "#e7d3b7",
    rim: "#f5ebe0",
  },
];

export const BIOMES_BY_ARCHETYPE: Record<CosmicVisualType, BiomePalette[]> = {
  rocky_planet: ROCKY_BIOMES,
  gas_planet: GAS_BIOMES,
  black_hole: BLACK_HOLE_BIOMES,
  ai_planet: AI_PLANET_BIOMES,
  blue_giant: BLUE_GIANT_BIOMES,
  yellow_pulsar: YELLOW_PULSAR_BIOMES,
  red_dwarf: RED_DWARF_BIOMES,
  asteroid_cluster: ASTEROID_CLUSTER_BIOMES,
};

export function isStarVisualType(visualType: CosmicVisualType): boolean {
  return visualType === "blue_giant" || visualType === "yellow_pulsar" || visualType === "red_dwarf";
}

function createLocalRng(seed: number): () => number {
  let state = (seed >>> 0) || 0x85ebca6b;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Alokator bioma round-robin deterministik per arketipe agar seluruh palet terpakai merata sebelum berulang.
export function createSectorBiomeAllocator(sectorSeed: number): (visualType: CosmicVisualType) => BiomePalette {
  const rng = createLocalRng(sectorSeed ^ 0x3c6ef372);
  const decks: Record<CosmicVisualType, BiomePalette[]> = {
    rocky_planet: [...ROCKY_BIOMES],
    gas_planet: [...GAS_BIOMES],
    black_hole: [...BLACK_HOLE_BIOMES],
    ai_planet: [...AI_PLANET_BIOMES],
    blue_giant: [...BLUE_GIANT_BIOMES],
    yellow_pulsar: [...YELLOW_PULSAR_BIOMES],
    red_dwarf: [...RED_DWARF_BIOMES],
    asteroid_cluster: [...ASTEROID_CLUSTER_BIOMES],
  };
  const cursors: Record<CosmicVisualType, number> = {
    rocky_planet: 0,
    gas_planet: 0,
    black_hole: 0,
    ai_planet: 0,
    blue_giant: 0,
    yellow_pulsar: 0,
    red_dwarf: 0,
    asteroid_cluster: 0,
  };

  for (const key of Object.keys(decks) as CosmicVisualType[]) {
    const arr = decks[key];
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      const tmp = arr[i];
      arr[i] = arr[j];
      arr[j] = tmp;
    }
  }

  return (visualType: CosmicVisualType): BiomePalette => {
    const deck = decks[visualType];
    const idx = cursors[visualType] % deck.length;
    cursors[visualType] += 1;
    return deck[idx];
  };
}

export function buildPlanetVisualTraits(
  visualType: CosmicVisualType,
  nodeSeed: number,
  palette: BiomePalette,
  topicId?: string,
): PlanetVisualTraits {
  const rng = createLocalRng(nodeSeed ^ 0x27d4eb2d);

  const rockySurfaces: SurfaceKind[] = ["craters", "fissures", "continents"];
  const surface: SurfaceKind =
    visualType === "gas_planet"
      ? "bands"
      : palette.id === "volcanic" || palette.id === "europa_ice"
        ? "fissures"
        : palette.id === "terrestrial"
          ? "continents"
          : rockySurfaces[Math.floor(rng() * rockySurfaces.length)];

  const hasPolarCap =
    visualType === "rocky_planet" && (palette.id === "terrestrial" || palette.id === "europa_ice" || rng() < 0.35);
  const hasClouds = visualType === "rocky_planet" && (palette.id === "terrestrial" || rng() < 0.32);
  const hasStormEye = visualType === "gas_planet" && rng() < 0.58;

  const moonRoll = rng();
  const moonCount: 0 | 1 | 2 =
    visualType === "black_hole" || visualType === "asteroid_cluster" || isStarVisualType(visualType)
      ? 0
      : moonRoll < 0.58
        ? 0
        : moonRoll < 0.86
          ? 1
          : 2;

  const moonOrbitSec: [number, number] = [
    Number((12 + rng() * 6).toFixed(1)),
    Number((15 + rng() * 6).toFixed(1)),
  ];
  const moonStartDeg: [number, number] = [
    Math.round(rng() * 360),
    Math.round((rng() * 180 + 140) % 360),
  ];

  let ringStyle: RingStyle = "none";
  if (visualType === "gas_planet") {
    if (topicId === "spldv") {
      ringStyle = "double";
    } else {
      const rRoll = rng();
      ringStyle = rRoll < 0.42 ? "single" : rRoll < 0.78 ? "double" : "debris";
    }
  } else if (visualType === "rocky_planet" && rng() < 0.22) {
    ringStyle = "debris";
  }

  const tiltDeg = Number((-24 + rng() * 48).toFixed(1));
  const coreVariants: BlackHoleCoreVariant[] = ["single_disk", "lensed_halo", "tilted_jet"];
  const coreVariant = coreVariants[Math.floor(rng() * coreVariants.length)];
  const polyStyles: AiPolyStyle[] = ["hex", "octa", "prism"];
  const polyStyle = polyStyles[Math.floor(rng() * polyStyles.length)];

  return {
    biomeId: palette.id,
    palette,
    surface,
    hasPolarCap,
    hasClouds,
    hasStormEye,
    moonCount,
    moonOrbitSec,
    moonStartDeg,
    ringStyle,
    tiltDeg,
    coreVariant,
    polyStyle,
  };
}

function renderRingBackFront(
  ringStyle: RingStyle,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  tiltDeg: number,
  ringGradId: string,
  accent: string,
  rim: string,
): { back: string; front: string } {
  if (ringStyle === "none") return { back: "", front: "" };

  const dash = ringStyle === "debris" ? ' stroke-dasharray="5 5 2 4"' : "";
  const strokeW = ringStyle === "debris" ? 3.2 : 5.8;
  const backOuter = `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" transform="rotate(${tiltDeg} ${cx} ${cy})" fill="none" stroke="url(#${ringGradId})" stroke-width="${strokeW}"${dash} opacity="0.62" />`;
  const backInner =
    ringStyle === "double"
      ? `<ellipse cx="${cx}" cy="${cy}" rx="${Math.round(rx * 0.78)}" ry="${Math.round(ry * 0.76)}" transform="rotate(${tiltDeg} ${cx} ${cy})" fill="none" stroke="${rim}" stroke-opacity="0.46" stroke-width="2" />`
      : "";

  const x1 = cx - rx;
  const x2 = cx + rx;
  const frontArc = `<path d="M ${x1} ${cy + 2} A ${rx} ${ry} 0 0 0 ${x2} ${cy + 2}" transform="rotate(${tiltDeg} ${cx} ${cy})" fill="none" stroke="url(#${ringGradId})" stroke-width="${Math.max(2.4, strokeW - 0.8)}" stroke-linecap="round"${dash} />`;
  const frontInner =
    ringStyle === "double"
      ? `<path d="M ${cx - Math.round(rx * 0.78)} ${cy + 1.5} A ${Math.round(rx * 0.78)} ${Math.round(ry * 0.76)} 0 0 0 ${cx + Math.round(rx * 0.78)} ${cy + 1.5}" transform="rotate(${tiltDeg} ${cx} ${cy})" fill="none" stroke="${accent}" stroke-opacity="0.52" stroke-width="1.6" stroke-linecap="round" />`
      : "";

  return {
    back: `${backOuter}${backInner}`,
    front: `${frontArc}${frontInner}`,
  };
}

export function renderProceduralCosmicNodeSvg(
  nodeId: string,
  visualType: CosmicVisualType,
  traits: PlanetVisualTraits,
  isDark: boolean,
): string {
  const uid = nodeId.replace(/[^a-zA-Z0-9_-]/g, "");
  const p = traits.palette;
  const glowId = `planet-glow-${uid}`;
  const gradId = `planet-grad-${uid}`;
  const clipId = `planet-clip-${uid}`;
  const ringGradId = `planet-ring-${uid}`;
  const glowOpacity = isDark ? 0.34 : 0.22;

  if (visualType === "blue_giant") {
    const cx = 78;
    const cy = 78;
    const tilt = Number((traits.tiltDeg * 0.5).toFixed(1));
    const coronaOpacity = isDark ? 0.46 : 0.34;
    const spikeFill = isDark ? p.accent : p.mid;
    const outlineStroke = isDark ? p.rim : "#1e3a8a";
    return `<svg class="cosmic-svg is-star-svg" viewBox="0 0 156 156" width="126" height="126" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <defs>
        <radialGradient id="${glowId}" cx="50%" cy="50%" r="50%">
          <stop offset="28%" stop-color="${p.accent}" stop-opacity="${(coronaOpacity + 0.14).toFixed(2)}" />
          <stop offset="58%" stop-color="${p.base}" stop-opacity="${coronaOpacity.toFixed(2)}" />
          <stop offset="82%" stop-color="${p.mid}" stop-opacity="${(coronaOpacity * 0.42).toFixed(2)}" />
          <stop offset="100%" stop-color="${p.mid}" stop-opacity="0" />
        </radialGradient>
        <radialGradient id="${gradId}" cx="38%" cy="34%" r="68%">
          <stop offset="0%" stop-color="${p.rim}" />
          <stop offset="36%" stop-color="${p.accent}" />
          <stop offset="72%" stop-color="${p.base}" />
          <stop offset="100%" stop-color="${p.mid}" />
        </radialGradient>
        <clipPath id="${clipId}">
          <circle cx="${cx}" cy="${cy}" r="36" />
        </clipPath>
      </defs>
      <circle cx="${cx}" cy="${cy}" r="74" fill="url(#${glowId})" />
      <g transform="rotate(${tilt} ${cx} ${cy})" opacity="${isDark ? "0.78" : "0.62"}">
        <path d="M ${cx} 10 L ${cx + 5} ${cy - 6} L ${cx + 68} ${cy} L ${cx + 5} ${cy + 6} L ${cx} 146 L ${cx - 5} ${cy + 6} L ${cx - 68} ${cy} L ${cx - 5} ${cy - 6} Z" fill="${spikeFill}" fill-opacity="0.32" />
      </g>
      <path d="M ${cx - 34} ${cy - 18} Q ${cx - 46} ${cy - 34} ${cx - 20} ${cy - 34}" fill="none" stroke="${p.accent}" stroke-opacity="${isDark ? "0.72" : "0.65"}" stroke-width="2" stroke-linecap="round" />
      <path d="M ${cx + 34} ${cy + 16} Q ${cx + 46} ${cy + 34} ${cx + 18} ${cy + 35}" fill="none" stroke="${p.base}" stroke-opacity="${isDark ? "0.68" : "0.62"}" stroke-width="1.8" stroke-linecap="round" />
      <circle cx="${cx}" cy="${cy}" r="36" fill="url(#${gradId})" stroke="${outlineStroke}" stroke-opacity="${isDark ? "0.48" : "0.52"}" stroke-width="1.4" />
      <g clip-path="url(#${clipId})">
        <circle cx="${cx - 10}" cy="${cy - 12}" r="14" fill="${p.rim}" fill-opacity="0.34" />
        <path d="M ${cx - 34} ${cy + 8} Q ${cx - 6} ${cy + 22} ${cx + 32} ${cy + 6}" fill="none" stroke="${p.shadow}" stroke-opacity="0.22" stroke-width="4" />
      </g>
    </svg>`;
  }

  if (visualType === "yellow_pulsar") {
    const cx = 78;
    const cy = 72;
    const tilt = Number((traits.tiltDeg * 0.9).toFixed(1));
    const coronaOpacity = isDark ? 0.44 : 0.34;
    const jetOpacity = isDark ? "0.72" : "0.62";
    const ringStroke = isDark ? p.accent : p.mid;
    return `<svg class="cosmic-svg is-star-svg" viewBox="0 0 156 144" width="124" height="114" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <defs>
        <radialGradient id="${glowId}" cx="50%" cy="50%" r="50%">
          <stop offset="22%" stop-color="${p.accent}" stop-opacity="${(coronaOpacity + 0.16).toFixed(2)}" />
          <stop offset="60%" stop-color="${p.base}" stop-opacity="${coronaOpacity.toFixed(2)}" />
          <stop offset="100%" stop-color="${p.mid}" stop-opacity="0" />
        </radialGradient>
        <radialGradient id="${gradId}" cx="36%" cy="34%" r="68%">
          <stop offset="0%" stop-color="${p.rim}" />
          <stop offset="40%" stop-color="${p.accent}" />
          <stop offset="76%" stop-color="${p.base}" />
          <stop offset="100%" stop-color="${p.mid}" />
        </radialGradient>
        <linearGradient id="${ringGradId}" x1="50%" y1="0%" x2="50%" y2="100%">
          <stop offset="0%" stop-color="${p.base}" stop-opacity="0" />
          <stop offset="38%" stop-color="${p.accent}" stop-opacity="0.88" />
          <stop offset="50%" stop-color="${p.rim}" stop-opacity="0.98" />
          <stop offset="62%" stop-color="${p.accent}" stop-opacity="0.88" />
          <stop offset="100%" stop-color="${p.base}" stop-opacity="0" />
        </linearGradient>
      </defs>
      <circle cx="${cx}" cy="${cy}" r="60" fill="url(#${glowId})" />
      <g transform="rotate(${tilt} ${cx} ${cy})">
        <polygon points="${cx - 10},6 ${cx + 10},6 ${cx + 3},${cy} ${cx + 10},138 ${cx - 10},138 ${cx - 3},${cy}" fill="url(#${ringGradId})" opacity="${jetOpacity}" />
        <line x1="${cx}" y1="10" x2="${cx}" y2="134" stroke="${isDark ? p.rim : p.mid}" stroke-opacity="0.72" stroke-width="1.8" stroke-linecap="round" />
        <ellipse cx="${cx}" cy="${cy}" rx="54" ry="17" fill="none" stroke="${ringStroke}" stroke-opacity="${isDark ? "0.55" : "0.52"}" stroke-width="1.6" stroke-dasharray="7 5" />
        <ellipse cx="${cx}" cy="${cy}" rx="40" ry="11" fill="none" stroke="${p.base}" stroke-opacity="0.46" stroke-width="1.2" />
      </g>
      <circle cx="${cx}" cy="${cy}" r="24" fill="url(#${gradId})" stroke="${isDark ? p.rim : p.shadow}" stroke-opacity="0.52" stroke-width="1.4" />
      <circle cx="${cx - 7}" cy="${cy - 7}" r="6.5" fill="${p.rim}" fill-opacity="0.55" />
    </svg>`;
  }

  if (visualType === "red_dwarf") {
    const cx = 66;
    const cy = 66;
    const coronaOpacity = isDark ? 0.42 : 0.3;
    return `<svg class="cosmic-svg is-star-svg" viewBox="0 0 132 132" width="108" height="108" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <defs>
        <radialGradient id="${glowId}" cx="50%" cy="50%" r="50%">
          <stop offset="28%" stop-color="${p.base}" stop-opacity="${(coronaOpacity + 0.14).toFixed(2)}" />
          <stop offset="68%" stop-color="${p.mid}" stop-opacity="${(coronaOpacity * 0.6).toFixed(2)}" />
          <stop offset="100%" stop-color="${p.mid}" stop-opacity="0" />
        </radialGradient>
        <radialGradient id="${gradId}" cx="36%" cy="32%" r="72%">
          <stop offset="0%" stop-color="${p.accent}" />
          <stop offset="44%" stop-color="${p.base}" />
          <stop offset="80%" stop-color="${p.mid}" />
          <stop offset="100%" stop-color="${p.shadow}" />
        </radialGradient>
        <clipPath id="${clipId}">
          <circle cx="${cx}" cy="${cy}" r="29" />
        </clipPath>
      </defs>
      <circle cx="${cx}" cy="${cy}" r="58" fill="url(#${glowId})" />
      <path d="M ${cx - 27} ${cy - 10} C ${cx - 42} ${cy - 22} ${cx - 32} ${cy - 38} ${cx - 14} ${cy - 26}" fill="none" stroke="${p.accent}" stroke-opacity="${isDark ? "0.78" : "0.68"}" stroke-width="2.2" stroke-linecap="round" />
      <path d="M ${cx + 25} ${cy + 12} C ${cx + 40} ${cy + 20} ${cx + 32} ${cy + 36} ${cx + 12} ${cy + 27}" fill="none" stroke="${p.base}" stroke-opacity="${isDark ? "0.72" : "0.64"}" stroke-width="1.8" stroke-linecap="round" />
      <circle cx="${cx}" cy="${cy}" r="29" fill="url(#${gradId})" stroke="${isDark ? p.rim : p.shadow}" stroke-opacity="0.45" stroke-width="1.3" />
      <g clip-path="url(#${clipId})">
        <ellipse cx="${cx - 9}" cy="${cy - 6}" rx="7" ry="4.5" fill="${p.accent}" fill-opacity="0.34" />
        <ellipse cx="${cx + 10}" cy="${cy + 7}" rx="6.2" ry="4.2" fill="${p.shadow}" fill-opacity="0.44" />
        <circle cx="${cx - 12}" cy="${cy + 11}" r="3.4" fill="${p.shadow}" fill-opacity="0.38" />
        <circle cx="${cx + 8}" cy="${cy - 12}" r="2.8" fill="${p.rim}" fill-opacity="0.32" />
      </g>
    </svg>`;
  }

  if (visualType === "asteroid_cluster") {
    const rockEdge = isDark ? p.rim : "#334155";
    const craterFill = isDark ? p.shadow : "#1e293b";
    return `<svg class="cosmic-svg is-asteroid-svg" viewBox="0 0 136 120" width="112" height="98" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <defs>
        <radialGradient id="${glowId}" cx="50%" cy="50%" r="50%">
          <stop offset="22%" stop-color="${p.base}" stop-opacity="${isDark ? "0.22" : "0.14"}" />
          <stop offset="100%" stop-color="${p.mid}" stop-opacity="0" />
        </radialGradient>
        <linearGradient id="${gradId}" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="${p.accent}" />
          <stop offset="48%" stop-color="${p.base}" />
          <stop offset="100%" stop-color="${p.shadow}" />
        </linearGradient>
      </defs>
      <ellipse cx="68" cy="60" rx="58" ry="44" fill="url(#${glowId})" />
      <g class="asteroid-cluster-group" transform="rotate(${(traits.tiltDeg * 0.45).toFixed(1)} 68 60)">
        <polygon points="44,44 64,34 86,42 92,62 78,80 54,78 40,62" fill="url(#${gradId})" stroke="${rockEdge}" stroke-opacity="0.62" stroke-width="1.5" stroke-linejoin="round" />
        <ellipse cx="60" cy="54" rx="5.5" ry="4" fill="${craterFill}" fill-opacity="0.45" />
        <circle cx="75" cy="64" r="3.6" fill="${craterFill}" fill-opacity="0.42" />
        <polygon points="94,30 109,26 116,38 106,48 93,42" fill="url(#${gradId})" stroke="${rockEdge}" stroke-opacity="0.56" stroke-width="1.3" stroke-linejoin="round" />
        <polygon points="22,68 34,62 40,74 31,85 19,80" fill="url(#${gradId})" stroke="${rockEdge}" stroke-opacity="0.54" stroke-width="1.3" stroke-linejoin="round" />
        <polygon points="84,82 99,78 106,89 94,97 82,91" fill="${p.mid}" stroke="${rockEdge}" stroke-opacity="0.5" stroke-width="1.2" stroke-linejoin="round" />
        <polygon points="30,30 41,27 44,36 33,39" fill="${p.mid}" stroke="${rockEdge}" stroke-opacity="0.48" stroke-width="1.1" stroke-linejoin="round" />
        <path d="M 114,62 h 0.01 M 52,92 h 0.01 M 78,24 h 0.01 M 24,48 h 0.01" stroke="${p.rim}" stroke-opacity="0.72" stroke-width="3" stroke-linecap="round" />
      </g>
    </svg>`;
  }

  if (visualType === "black_hole") {
    const cx = 76;
    const cy = 62;
    const tilt = Math.max(-18, Math.min(18, traits.tiltDeg * 0.7));
    const coreFill = isDark ? "#05060e" : "#1c2448";
    const innerFill = isDark ? "#020308" : "#121733";
    const jetSvg =
      traits.coreVariant === "tilted_jet"
        ? `<line x1="${cx}" y1="10" x2="${cx}" y2="114" transform="rotate(${tilt} ${cx} ${cy})" stroke="${p.rim}" stroke-opacity="${isDark ? "0.45" : "0.34"}" stroke-width="3" stroke-linecap="round" />`
        : "";
    const lensSvg =
      traits.coreVariant === "lensed_halo"
        ? `<circle cx="${cx}" cy="${cy}" r="30" fill="none" stroke="${p.rim}" stroke-opacity="0.46" stroke-width="1.8" stroke-dasharray="10 5" />`
        : "";

    return `<svg class="cosmic-svg" viewBox="0 0 152 124" width="128" height="104" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <defs>
        <radialGradient id="${glowId}" cx="50%" cy="50%" r="50%">
          <stop offset="26%" stop-color="${p.base}" stop-opacity="${(glowOpacity + 0.16).toFixed(2)}" />
          <stop offset="64%" stop-color="${p.mid}" stop-opacity="${(glowOpacity * 0.65).toFixed(2)}" />
          <stop offset="100%" stop-color="${p.mid}" stop-opacity="0" />
        </radialGradient>
        <linearGradient id="${gradId}" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="${p.mid}" stop-opacity="0.16" />
          <stop offset="30%" stop-color="${p.base}" stop-opacity="0.92" />
          <stop offset="50%" stop-color="${p.accent}" stop-opacity="0.98" />
          <stop offset="72%" stop-color="${p.base}" stop-opacity="0.9" />
          <stop offset="100%" stop-color="${p.mid}" stop-opacity="0.16" />
        </linearGradient>
        <clipPath id="${clipId}">
          <circle cx="${cx}" cy="${cy}" r="23" />
        </clipPath>
      </defs>
      <ellipse cx="${cx}" cy="${cy}" rx="68" ry="38" transform="rotate(${tilt} ${cx} ${cy})" fill="url(#${glowId})" />
      ${jetSvg}
      ${lensSvg}
      <ellipse cx="${cx}" cy="${cy}" rx="60" ry="18" transform="rotate(${tilt} ${cx} ${cy})" fill="none" stroke="url(#${gradId})" stroke-width="6.2" />
      <ellipse cx="${cx}" cy="${cy}" rx="44" ry="12" transform="rotate(${tilt} ${cx} ${cy})" fill="none" stroke="${p.rim}" stroke-opacity="0.62" stroke-width="2" />
      <circle cx="${cx}" cy="${cy}" r="22" fill="${coreFill}" stroke="${p.base}" stroke-width="2.2" />
      <circle cx="${cx}" cy="${cy}" r="18.5" fill="${innerFill}" clip-path="url(#${clipId})" />
      <path d="M 18 64 A 58 17 0 0 0 134 64" transform="rotate(${tilt} ${cx} ${cy})" fill="none" stroke="url(#${gradId})" stroke-width="4.6" stroke-linecap="round" />
    </svg>`;
  }

  if (visualType === "ai_planet") {
    const cx = 68;
    const cy = 64;
    const bodyPoly =
      traits.polyStyle === "octa"
        ? "68,20 99,35 110,64 99,93 68,108 37,93 26,64 37,35"
        : traits.polyStyle === "prism"
          ? "68,18 106,48 92,102 44,102 30,48"
          : "68,22 103,43 103,85 68,106 33,85 33,43";
    const shellFill = isDark ? p.shadow : "#16294a";

    return `<svg class="cosmic-svg" viewBox="0 0 136 128" width="116" height="108" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <defs>
        <radialGradient id="${glowId}" cx="50%" cy="50%" r="50%">
          <stop offset="18%" stop-color="${p.base}" stop-opacity="${(glowOpacity + 0.1).toFixed(2)}" />
          <stop offset="68%" stop-color="${p.mid}" stop-opacity="${(glowOpacity * 0.45).toFixed(2)}" />
          <stop offset="100%" stop-color="${p.mid}" stop-opacity="0" />
        </radialGradient>
        <linearGradient id="${gradId}" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="${p.rim}" stop-opacity="0.34" />
          <stop offset="55%" stop-color="${shellFill}" stop-opacity="0.92" />
          <stop offset="100%" stop-color="${p.shadow}" stop-opacity="0.98" />
        </linearGradient>
        <clipPath id="${clipId}">
          <polygon points="${bodyPoly}" />
        </clipPath>
      </defs>
      <circle cx="${cx}" cy="${cy}" r="56" fill="url(#${glowId})" />
      <ellipse cx="${cx}" cy="${cy}" rx="53" ry="21" transform="rotate(${traits.tiltDeg} ${cx} ${cy})" fill="none" stroke="${p.base}" stroke-opacity="0.4" stroke-width="1.3" />
      <ellipse cx="${cx}" cy="${cy}" rx="51" ry="20" transform="rotate(${(-traits.tiltDeg * 0.85).toFixed(1)} ${cx} ${cy})" fill="none" stroke="${p.rim}" stroke-opacity="0.34" stroke-width="1.2" />
      <polygon points="${bodyPoly}" fill="url(#${gradId})" stroke="${p.rim}" stroke-width="2" />
      <g clip-path="url(#${clipId})">
        <polygon points="68,22 89,52 68,106 47,52" fill="none" stroke="${p.base}" stroke-opacity="0.72" stroke-width="1.3" />
        <line x1="28" y1="44" x2="108" y2="84" stroke="${p.base}" stroke-opacity="0.46" stroke-width="1.1" />
        <line x1="108" y1="44" x2="28" y2="84" stroke="${p.base}" stroke-opacity="0.46" stroke-width="1.1" />
      </g>
      <rect x="59" y="55" width="18" height="18" rx="3" fill="${p.shadow}" stroke="${p.accent}" stroke-width="1.6" />
      <circle cx="${cx}" cy="${cy}" r="3.6" fill="${p.accent}" />
      <circle cx="112" cy="45" r="2.8" fill="${p.accent}" />
      <circle cx="25" cy="84" r="2.4" fill="${p.base}" />
    </svg>`;
  }

  // Planet Batu & Planet Gas dengan permukaan modular dalam <clipPath>, terminator shadow, rim light & cincin 2 lapis.
  const isGas = visualType === "gas_planet";
  const hasRing = traits.ringStyle !== "none";
  const vw = hasRing || isGas ? 156 : 124;
  const vh = 124;
  const cx = vw / 2;
  const cy = vh / 2;
  const r = isGas ? 34 : 35;

  const rings = renderRingBackFront(
    traits.ringStyle,
    cx,
    cy,
    64,
    21,
    traits.tiltDeg,
    ringGradId,
    p.accent,
    p.rim,
  );

  let surfaceSvg = "";
  if (traits.surface === "bands") {
    surfaceSvg = `
      <path d="M ${cx - 40} ${cy - 18} Q ${cx} ${cy - 24} ${cx + 40} ${cy - 16}" fill="none" stroke="${p.rim}" stroke-opacity="0.34" stroke-width="5" />
      <path d="M ${cx - 40} ${cy - 6} Q ${cx} ${cy - 11} ${cx + 40} ${cy - 4}" fill="none" stroke="${p.shadow}" stroke-opacity="0.36" stroke-width="6.5" />
      <path d="M ${cx - 40} ${cy + 7} Q ${cx} ${cy + 2} ${cx + 40} ${cy + 9}" fill="none" stroke="${p.accent}" stroke-opacity="0.32" stroke-width="4.5" />
      <path d="M ${cx - 40} ${cy + 19} Q ${cx} ${cy + 14} ${cx + 40} ${cy + 20}" fill="none" stroke="${p.shadow}" stroke-opacity="0.3" stroke-width="4" />
      ${
        traits.hasStormEye
          ? `<ellipse cx="${cx + 11}" cy="${cy + 6}" rx="8.5" ry="5" transform="rotate(-10 ${cx + 11} ${cy + 6})" fill="${p.accent}" fill-opacity="0.72" stroke="${p.rim}" stroke-opacity="0.55" stroke-width="1" />`
          : ""
      }
    `;
  } else if (traits.surface === "craters") {
    surfaceSvg = `
      <g>
        <ellipse cx="${cx - 12}" cy="${cy - 8}" rx="7.2" ry="5.6" fill="${p.shadow}" fill-opacity="0.46" stroke="${p.rim}" stroke-opacity="0.28" stroke-width="1" />
        <ellipse cx="${cx + 13}" cy="${cy + 9}" rx="8.6" ry="6.8" fill="${p.shadow}" fill-opacity="0.44" stroke="${p.rim}" stroke-opacity="0.26" stroke-width="1.1" />
        <ellipse cx="${cx - 5}" cy="${cy + 16}" rx="4.8" ry="3.8" fill="${p.shadow}" fill-opacity="0.4" stroke="${p.rim}" stroke-opacity="0.22" stroke-width="0.9" />
        <ellipse cx="${cx + 14}" cy="${cy - 14}" rx="4.2" ry="3.4" fill="${p.shadow}" fill-opacity="0.36" stroke="${p.rim}" stroke-opacity="0.24" stroke-width="0.8" />
      </g>
    `;
  } else if (traits.surface === "fissures") {
    surfaceSvg = `
      <g fill="none" stroke-linecap="round" stroke-linejoin="round">
        <path d="M ${cx - 24} ${cy - 10} L ${cx - 8} ${cy - 3} L ${cx + 5} ${cy - 11} L ${cx + 22} ${cy - 2}" stroke="${p.accent}" stroke-opacity="0.86" stroke-width="2.1" />
        <path d="M ${cx - 8} ${cy - 3} L ${cx - 2} ${cy + 14} L ${cx + 14} ${cy + 20}" stroke="${p.accent}" stroke-opacity="0.74" stroke-width="1.6" />
        <path d="M ${cx - 22} ${cy + 12} L ${cx - 9} ${cy + 8} L ${cx + 4} ${cy + 16}" stroke="${p.rim}" stroke-opacity="0.44" stroke-width="1.2" />
      </g>
    `;
  } else {
    // continents
    surfaceSvg = `
      <path d="M ${cx - 26} ${cy - 14} Q ${cx - 10} ${cy - 22} ${cx - 2} ${cy - 6} Q ${cx - 14} ${cy + 4} ${cx - 24} ${cy - 2} Z" fill="${p.accent}" fill-opacity="0.54" />
      <path d="M ${cx + 4} ${cy + 2} Q ${cx + 20} ${cy - 6} ${cx + 28} ${cy + 10} Q ${cx + 14} ${cy + 22} ${cx + 2} ${cy + 14} Z" fill="${p.accent}" fill-opacity="0.48" />
      <path d="M ${cx + 6} ${cy - 22} Q ${cx + 18} ${cy - 18} ${cx + 22} ${cy - 10} Q ${cx + 10} ${cy - 10} ${cx + 6} ${cy - 22} Z" fill="${p.accent}" fill-opacity="0.4" />
    `;
  }

  const polarCapSvg = traits.hasPolarCap
    ? `<ellipse cx="${cx}" cy="${cy - r + 5}" rx="19" ry="7.5" fill="#f8fafc" fill-opacity="0.62" />`
    : "";
  const cloudsSvg = traits.hasClouds
    ? `<rect x="${cx - 22}" y="${cy - 6}" width="24" height="4.4" rx="2.2" transform="rotate(-12 ${cx} ${cy})" fill="#ffffff" fill-opacity="0.34" />
       <rect x="${cx + 2}" y="${cy + 10}" width="19" height="3.8" rx="1.9" transform="rotate(-12 ${cx} ${cy})" fill="#ffffff" fill-opacity="0.28" />`
    : "";

  // Terminator shadow (sabit gelap kanan-bawah) & rim light (busur terang kiri-atas) untuk kesan volume 3D ringan
  const terminatorSvg = `<path d="M ${cx + r * 0.25} ${cy - r} A ${r} ${r} 0 0 1 ${cx + r} ${cy} A ${r} ${r} 0 0 1 ${cx - r * 0.55} ${cy + r * 0.85} A ${r * 0.92} ${r * 0.92} 0 0 0 ${cx + r * 0.25} ${cy - r} Z" fill="#040611" fill-opacity="${isDark ? "0.38" : "0.2"}" />`;
  const rimLightSvg = `<path d="M ${cx - r * 0.78} ${cy - r * 0.35} A ${r - 1.5} ${r - 1.5} 0 0 1 ${cx + r * 0.22} ${cy - r * 0.86}" fill="none" stroke="${p.rim}" stroke-opacity="0.72" stroke-width="2" stroke-linecap="round" />`;

  return `<svg class="cosmic-svg" viewBox="0 0 ${vw} ${vh}" width="${Math.round(vw * 0.86)}" height="${Math.round(vh * 0.86)}" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <defs>
      <radialGradient id="${glowId}" cx="50%" cy="50%" r="50%">
        <stop offset="48%" stop-color="${p.base}" stop-opacity="${glowOpacity.toFixed(2)}" />
        <stop offset="100%" stop-color="${p.base}" stop-opacity="0" />
      </radialGradient>
      <radialGradient id="${gradId}" cx="32%" cy="28%" r="74%">
        <stop offset="0%" stop-color="${p.rim}" />
        <stop offset="42%" stop-color="${p.base}" />
        <stop offset="82%" stop-color="${p.mid}" />
        <stop offset="100%" stop-color="${p.shadow}" />
      </radialGradient>
      <linearGradient id="${ringGradId}" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stop-color="${p.rim}" stop-opacity="0.18" />
        <stop offset="50%" stop-color="${p.rim}" stop-opacity="0.86" />
        <stop offset="100%" stop-color="${p.base}" stop-opacity="0.2" />
      </linearGradient>
      <clipPath id="${clipId}">
        <circle cx="${cx}" cy="${cy}" r="${r}" />
      </clipPath>
    </defs>
    <circle cx="${cx}" cy="${cy}" r="${r + 22}" fill="url(#${glowId})" />
    ${rings.back}
    <circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#${gradId})" />
    <g clip-path="url(#${clipId})">
      ${surfaceSvg}
      ${polarCapSvg}
      ${cloudsSvg}
      ${terminatorSvg}
    </g>
    ${rimLightSvg}
    ${rings.front}
  </svg>`;
}

// Bulan mini mengorbit bulat sempurna (counter-rotate + counter-scale CSS murni, pointer-events: none).
export function renderOrbitingMoonsHtml(traits: PlanetVisualTraits): string {
  if (traits.moonCount === 0) return "";
  let html = "";
  for (let i = 0; i < traits.moonCount; i++) {
    const orbitRx = i === 0 ? 52 : 64;
    const tilt = i === 0 ? traits.tiltDeg : Number((-traits.tiltDeg * 0.72).toFixed(1));
    const dur = traits.moonOrbitSec[i] ?? 16;
    const startDeg = traits.moonStartDeg[i] ?? 45;
    const size = i === 0 ? 8 : 6;
    const delaySec = Number((-((startDeg / 360) * dur)).toFixed(2));
    html += `
      <span class="cosmic-moon-plane" style="--moon-tilt:${tilt}deg;--moon-rx:${orbitRx}px" aria-hidden="true">
        <span class="cosmic-moon-rotor" style="--moon-dur:${dur}s;--moon-delay:${delaySec}s">
          <span class="cosmic-moon-dot" style="width:${size}px;height:${size}px;background:${i === 0 ? traits.palette.rim : traits.palette.accent}"></span>
        </span>
      </span>
    `;
  }
  return html;
}


// ============================================================================
// WUJUD SISA (REMNANT) PERMANEN & EFEK HANCUR SEKALI PAKAI (500ms)
// ============================================================================

export function getRemnantBadgeLabel(visualType: CosmicVisualType): string {
  switch (visualType) {
    case "rocky_planet":
      return "Puing";
    case "gas_planet":
      return "Inti";
    case "black_hole":
      return "Retakan";
    case "ai_planet":
      return "Offline";
    case "blue_giant":
    case "yellow_pulsar":
    case "red_dwarf":
      return "Nebula";
    case "asteroid_cluster":
      return "Tersebar";
  }
}

export function renderRemnantCosmicNodeSvg(
  nodeId: string,
  visualType: CosmicVisualType,
  traits: PlanetVisualTraits,
  isDark: boolean,
): string {
  const uid = nodeId.replace(/[^a-zA-Z0-9_-]/g, "");
  const p = traits.palette;
  const remGradId = `remnant-grad-${uid}`;
  const remHaloId = `remnant-halo-${uid}`;

  if (isStarVisualType(visualType)) {
    // Bintang -> Nebula Sisa + Katai Redup (cincin gas tipis + inti katai kecil redup)
    const gasPrimary = isDark ? p.base : p.mid;
    const gasSecondary = isDark ? p.accent : p.shadow;
    const dwarfFill = isDark ? "#cbd5e1" : "#475569";
    const tilt = Number((traits.tiltDeg * 0.6).toFixed(1));
    return `<svg class="cosmic-svg is-remnant-svg" viewBox="0 0 152 132" width="124" height="108" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <defs>
        <radialGradient id="${remHaloId}" cx="50%" cy="50%" r="50%">
          <stop offset="12%" stop-color="${gasPrimary}" stop-opacity="${isDark ? "0.28" : "0.18"}" />
          <stop offset="56%" stop-color="${p.mid}" stop-opacity="${isDark ? "0.14" : "0.09"}" />
          <stop offset="100%" stop-color="${p.mid}" stop-opacity="0" />
        </radialGradient>
        <radialGradient id="${remGradId}" cx="40%" cy="35%" r="65%">
          <stop offset="0%" stop-color="${isDark ? "#f8fafc" : "#94a3b8"}" />
          <stop offset="100%" stop-color="${dwarfFill}" />
        </radialGradient>
      </defs>
      <circle cx="76" cy="66" r="56" fill="url(#${remHaloId})" />
      <g transform="rotate(${tilt} 76 66)">
        <ellipse cx="76" cy="66" rx="50" ry="34" fill="none" stroke="${gasPrimary}" stroke-opacity="${isDark ? "0.52" : "0.45"}" stroke-width="4.2" stroke-dasharray="18 10 9 11" stroke-linecap="round" />
        <ellipse cx="76" cy="66" rx="35" ry="23" fill="none" stroke="${gasSecondary}" stroke-opacity="${isDark ? "0.38" : "0.36"}" stroke-width="2" stroke-dasharray="10 8" stroke-linecap="round" />
      </g>
      <circle cx="76" cy="66" r="8.5" fill="url(#${remGradId})" stroke="${gasSecondary}" stroke-opacity="0.55" stroke-width="1.2" />
      <path d="M 38,44 h 0.01 M 116,86 h 0.01 M 108,38 h 0.01 M 44,92 h 0.01" stroke="${gasPrimary}" stroke-opacity="0.55" stroke-width="2.4" stroke-linecap="round" />
    </svg>`;
  }

  if (visualType === "asteroid_cluster") {
    // Gugus Asteroid -> Puing Tersebar (serpihan kecil berpencar jauh, tetap hitbox 48x48px)
    const shardFill = isDark ? p.mid : "#64748b";
    const shardEdge = isDark ? p.rim : "#334155";
    const trailStroke = isDark ? p.base : "#475569";
    return `<svg class="cosmic-svg is-remnant-svg" viewBox="0 0 136 120" width="112" height="98" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path d="M 68 60 L 28 34 M 68 60 L 110 38 M 68 60 L 106 90 M 68 60 L 30 88" fill="none" stroke="${trailStroke}" stroke-opacity="0.28" stroke-width="1.1" stroke-dasharray="3 5" stroke-linecap="round" />
      <polygon points="22,28 32,25 35,34 25,36" fill="${shardFill}" stroke="${shardEdge}" stroke-opacity="0.55" stroke-width="1.1" />
      <polygon points="103,30 114,33 111,42 101,39" fill="${shardFill}" stroke="${shardEdge}" stroke-opacity="0.52" stroke-width="1.1" />
      <polygon points="100,82 110,85 107,94 97,91" fill="${shardFill}" stroke="${shardEdge}" stroke-opacity="0.5" stroke-width="1.1" />
      <polygon points="24,82 34,79 36,89 26,91" fill="${shardFill}" stroke="${shardEdge}" stroke-opacity="0.5" stroke-width="1.1" />
      <polygon points="62,18 71,16 74,23 64,25" fill="${shardFill}" opacity="0.72" />
      <polygon points="64,95 73,93 75,101 66,102" fill="${shardFill}" opacity="0.68" />
      <path d="M 54,54 h 0.01 M 82,66 h 0.01 M 48,70 h 0.01 M 86,52 h 0.01" stroke="${shardEdge}" stroke-opacity="0.55" stroke-width="2.4" stroke-linecap="round" />
    </svg>`;
  }

  if (visualType === "rocky_planet") {
    // Puing Belahan Planet: dua belahan kerak retak + serpihan kecil melayang
    const rockFill = isDark ? p.mid : "#64748b";
    const rockEdge = isDark ? p.rim : "#334155";
    const crackGlow = isDark ? "#fb923c" : "#c2410c";
    return `<svg class="cosmic-svg is-remnant-svg" viewBox="0 0 132 124" width="112" height="106" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <defs>
        <radialGradient id="${remHaloId}" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="${crackGlow}" stop-opacity="${isDark ? "0.26" : "0.14"}" />
          <stop offset="100%" stop-color="${crackGlow}" stop-opacity="0" />
        </radialGradient>
        <linearGradient id="${remGradId}" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="${rockFill}" />
          <stop offset="100%" stop-color="${p.shadow}" />
        </linearGradient>
      </defs>
      <circle cx="66" cy="62" r="46" fill="url(#${remHaloId})" />
      <g transform="translate(-7, -3) rotate(-11 54 62)">
        <path d="M 60 28 A 34 34 0 0 0 56 96 L 63 81 L 55 68 L 64 53 L 57 41 Z" fill="url(#${remGradId})" stroke="${rockEdge}" stroke-opacity="0.58" stroke-width="1.4" />
        <path d="M 59 31 L 57 41 L 64 53 L 55 68 L 63 81 L 57 93" fill="none" stroke="${crackGlow}" stroke-opacity="0.72" stroke-width="1.6" stroke-linecap="round" />
      </g>
      <g transform="translate(8, 4) rotate(13 76 62)">
        <path d="M 70 28 A 34 34 0 0 1 68 95 L 74 79 L 66 64 L 75 50 L 68 38 Z" fill="url(#${remGradId})" stroke="${rockEdge}" stroke-opacity="0.52" stroke-width="1.4" />
        <path d="M 70 30 L 68 38 L 75 50 L 66 64 L 74 79 L 69 92" fill="none" stroke="${crackGlow}" stroke-opacity="0.62" stroke-width="1.4" stroke-linecap="round" />
      </g>
      <polygon points="62,21 68,18 71,24 65,26" fill="${rockFill}" opacity="0.78" />
      <polygon points="22,52 28,49 29,56 23,57" fill="${rockFill}" opacity="0.7" />
      <polygon points="104,44 111,47 107,53 101,50" fill="${rockFill}" opacity="0.72" />
      <polygon points="94,92 100,90 102,96 96,98" fill="${rockFill}" opacity="0.65" />
      <polygon points="34,90 40,88 41,94 35,95" fill="${rockFill}" opacity="0.64" />
    </svg>`;
  }

  if (visualType === "gas_planet") {
    // Inti Telanjang: inti kecil redup + kabut pucat & cincin putus-putus
    const coreStroke = isDark ? p.rim : "#475569";
    const tilt = traits.tiltDeg;
    return `<svg class="cosmic-svg is-remnant-svg" viewBox="0 0 156 124" width="134" height="106" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <defs>
        <radialGradient id="${remHaloId}" cx="50%" cy="50%" r="50%">
          <stop offset="16%" stop-color="${p.base}" stop-opacity="${isDark ? "0.24" : "0.14"}" />
          <stop offset="62%" stop-color="${p.mid}" stop-opacity="${isDark ? "0.1" : "0.06"}" />
          <stop offset="100%" stop-color="${p.mid}" stop-opacity="0" />
        </radialGradient>
        <radialGradient id="${remGradId}" cx="35%" cy="32%" r="70%">
          <stop offset="0%" stop-color="${isDark ? "#94a3b8" : "#64748b"}" />
          <stop offset="100%" stop-color="${isDark ? "#1e293b" : "#334155"}" />
        </radialGradient>
      </defs>
      <circle cx="78" cy="62" r="52" fill="url(#${remHaloId})" />
      <ellipse cx="78" cy="62" rx="60" ry="20" transform="rotate(${tilt} 78 62)" fill="none" stroke="${p.rim}" stroke-opacity="${isDark ? "0.34" : "0.32"}" stroke-width="2.4" stroke-dasharray="9 11 4 9" stroke-linecap="round" />
      <ellipse cx="78" cy="62" rx="44" ry="14" transform="rotate(${tilt} 78 62)" fill="none" stroke="${p.base}" stroke-opacity="0.24" stroke-width="1.4" stroke-dasharray="5 9" />
      <circle cx="78" cy="62" r="14" fill="url(#${remGradId})" stroke="${coreStroke}" stroke-opacity="0.48" stroke-width="1.4" />
      <circle cx="74" cy="59" r="3" fill="#0f172a" fill-opacity="0.4" />
    </svg>`;
  }

  if (visualType === "black_hole") {
    // Retakan Ruang-Waktu (Rift): akresi padam total, tersisa bayangan horizon + retakan statis
    const shadowFill = isDark ? "#050712" : "rgba(25, 34, 78, 0.24)";
    const riftStroke = isDark ? "#c084fc" : "#6d28d9";
    const riftSub = isDark ? "#94a3b8" : "#334155";
    return `<svg class="cosmic-svg is-remnant-svg" viewBox="0 0 152 124" width="128" height="104" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <defs>
        <radialGradient id="${remHaloId}" cx="50%" cy="50%" r="50%">
          <stop offset="22%" stop-color="${riftStroke}" stop-opacity="${isDark ? "0.24" : "0.14"}" />
          <stop offset="100%" stop-color="${riftStroke}" stop-opacity="0" />
        </radialGradient>
      </defs>
      <circle cx="76" cy="62" r="48" fill="url(#${remHaloId})" />
      <circle cx="76" cy="62" r="24" fill="${shadowFill}" stroke="${riftSub}" stroke-opacity="0.44" stroke-width="1.4" stroke-dasharray="6 5" />
      <path d="M 34 44 L 58 55 L 70 46 L 84 65 L 100 56 L 122 76" fill="none" stroke="${riftStroke}" stroke-opacity="${isDark ? "0.82" : "0.7"}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" />
      <path d="M 70 46 L 64 26 M 84 65 L 92 92 M 58 55 L 44 74" fill="none" stroke="${riftSub}" stroke-opacity="0.62" stroke-width="1.4" stroke-linecap="round" />
      <circle cx="76" cy="62" r="6" fill="${isDark ? "#1e1b4b" : "#475569"}" />
    </svg>`;
  }

  // Planet AI -> Rongsokan Offline: rangka poliedron patah + lampu inti mati
  const frameStroke = isDark ? "#94a3b8" : "#334155";
  const hullFill = isDark ? "#111827" : "#cbd5e1";
  const deadCore = isDark ? "#1e293b" : "#94a3b8";
  return `<svg class="cosmic-svg is-remnant-svg" viewBox="0 0 136 128" width="116" height="108" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
    <defs>
      <linearGradient id="${remGradId}" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="${hullFill}" />
        <stop offset="100%" stop-color="${isDark ? "#090d16" : "#94a3b8"}" />
      </linearGradient>
    </defs>
    <g transform="translate(-4, 2) rotate(-7 60 66)">
      <polygon points="68,24 34,44 34,84 66,104 60,72 68,54" fill="url(#${remGradId})" stroke="${frameStroke}" stroke-opacity="0.65" stroke-width="1.8" />
    </g>
    <g transform="translate(8, -4) rotate(12 84 60)">
      <polygon points="72,26 102,44 100,82 72,96 76,66" fill="url(#${remGradId})" stroke="${frameStroke}" stroke-opacity="0.55" stroke-width="1.6" stroke-dasharray="8 4" />
    </g>
    <rect x="59" y="55" width="18" height="18" rx="3" fill="${deadCore}" stroke="${frameStroke}" stroke-opacity="0.6" stroke-width="1.4" />
    <path d="M 63 59 L 73 69 M 73 59 L 63 69" stroke="${frameStroke}" stroke-opacity="0.65" stroke-width="1.4" stroke-linecap="round" />
    <path d="M 24 88 L 36 80 M 104 40 L 114 34" stroke="${frameStroke}" stroke-opacity="0.45" stroke-width="1.3" stroke-dasharray="3 4" />
  </svg>`;
}

export function renderDestructionBurstMarkup(visualType: CosmicVisualType, accentColor: string): string {
  if (isStarVisualType(visualType)) {
    // Supernova singkat (~500ms): kilatan pusat + gelombang kejut ganda + 4 berkas sinar
    return `<div class="practice-burst-flash is-supernova" style="--burst-col:${accentColor}"></div>
      <div class="practice-burst-ring" style="--burst-col:${accentColor}"></div>
      <div class="practice-burst-ring is-outer" style="--burst-col:${accentColor}"></div>
      <span class="practice-burst-ray" style="--ray-rot:0deg;--burst-col:${accentColor}"></span>
      <span class="practice-burst-ray" style="--ray-rot:90deg;--burst-col:${accentColor}"></span>
      <span class="practice-burst-ray" style="--ray-rot:45deg;--burst-col:${accentColor}"></span>
      <span class="practice-burst-ray" style="--ray-rot:135deg;--burst-col:${accentColor}"></span>`;
  }
  if (visualType === "asteroid_cluster") {
    // Pecah Buyar: 8 serpihan batu berpencar lebih lebar
    const angles = [12, 58, 102, 148, 194, 238, 286, 330];
    const shards = angles
      .map((deg, idx) => {
        const dist = 42 + (idx % 3) * 16;
        const rad = (deg * Math.PI) / 180;
        const dx = Math.round(Math.cos(rad) * dist);
        const dy = Math.round(Math.sin(rad) * dist);
        return `<span class="practice-burst-shard is-scatter" style="--sx:${dx}px;--sy:${dy}px;--burst-col:${accentColor}"></span>`;
      })
      .join("");
    return `<div class="practice-burst-ring" style="--burst-col:${accentColor}"></div>${shards}`;
  }
  if (visualType === "gas_planet") {
    return `<div class="practice-burst-ring" style="--burst-col:${accentColor}"></div>
      <div class="practice-burst-ring is-outer" style="--burst-col:${accentColor}"></div>`;
  }
  if (visualType === "black_hole") {
    return `<div class="practice-burst-flash is-rift" style="--burst-col:${accentColor}"></div>
      <div class="practice-burst-ring" style="--burst-col:${accentColor}"></div>`;
  }
  // rocky_planet & ai_planet: kilatan inti + 7 serpihan/percikan melesat keluar
  const angles = [0, 52, 108, 155, 210, 265, 315];
  const shards = angles
    .map((deg, idx) => {
      const dist = 36 + (idx % 3) * 14;
      const rad = (deg * Math.PI) / 180;
      const dx = Math.round(Math.cos(rad) * dist);
      const dy = Math.round(Math.sin(rad) * dist);
      return `<span class="practice-burst-shard ${visualType === "ai_planet" ? "is-spark" : ""}" style="--sx:${dx}px;--sy:${dy}px;--burst-col:${accentColor}"></span>`;
    })
    .join("");
  return `<div class="practice-burst-flash" style="--burst-col:${accentColor}"></div>${shards}`;
}
