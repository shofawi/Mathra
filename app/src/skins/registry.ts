// Pengelola paket skin 2 lapis: resolusi fallback otomatis dari Lapis 2 (spesialisasi) ke Lapis 1 (induk).
import type { StatWidgetKind } from "../widgets/shared";
import { parentShapeOf, parentSolverOf } from "./classifier";
import { ORBITAL_SKIN_PACK } from "./packs/orbital";
import { sanitizeSlotSvg } from "./sanitizer";
import {
  CARD_SKIN_KEYS,
  MAX_SKIN_PACK_BYTES,
  SOLVER_SKIN_KEYS,
  WIDGET_KIND_ORDER,
  type CardCraftPlacement,
  type CardCraftSkin,
  type CardSkinKey,
  type MathraSkinPack,
  type SlotAsset,
  type SolverSkinKey,
  type WidgetSlotPosition,
  type WidgetSlotSet,
} from "./types";

const CUSTOM_SKIN_STORAGE_KEY = "mathra-custom-skin-v1";
const WIDGET_SLOTS: WidgetSlotPosition[] = ["top", "right", "bottom", "left"];

export interface ParseSkinPackResult {
  ok: boolean;
  pack?: MathraSkinPack;
  warnings: string[];
  error?: string;
}

export interface ResolvedCardSkin {
  requestedKey: CardSkinKey;
  resolvedKey: CardSkinKey;
  usedFallbackLayer: boolean;
  badge: string;
  placement: CardCraftPlacement;
  craft?: SlotAsset;
}

export interface ResolvedSolverSkin {
  requestedKey: SolverSkinKey;
  resolvedKey: SolverSkinKey;
  usedFallbackLayer: boolean;
  slots: WidgetSlotSet;
}

function isValidPlacement(val: unknown): val is CardCraftPlacement {
  return val === "top-left" || val === "left" || val === "right" || val === "bottom";
}

function sanitizeSlotAsset(raw: unknown, label: string, warnings: string[]): SlotAsset | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;
  if (obj.type === "svg" && typeof obj.content === "string") {
    const res = sanitizeSlotSvg(obj.content);
    if (!res.ok) {
      warnings.push(`${label}: ${res.error ?? "SVG tidak valid"}`);
      return null;
    }
    if (res.blocked.length > 0) {
      warnings.push(`${label}: elemen berisiko dibuang (${res.blocked.join(", ")})`);
    }
    return { type: "svg", content: res.clean };
  }
  if (
    obj.type === "sprite" &&
    typeof obj.sheet === "string" &&
    obj.sheet.startsWith("data:image/") &&
    Array.isArray(obj.uv) &&
    obj.uv.length === 4 &&
    obj.uv.every((n) => typeof n === "number" && Number.isFinite(n))
  ) {
    return {
      type: "sprite",
      sheet: obj.sheet,
      uv: [obj.uv[0], obj.uv[1], obj.uv[2], obj.uv[3]],
    };
  }
  return null;
}

/**
 * Resolusi fallback 2 lapis untuk kartu soal:
 * 1. Cek Lapis 2 (kunci bab spesifik) di paket aktif.
 * 2. Jika tidak ada, jatuh ke Lapis 1 (kelas induk) di paket aktif.
 * 3. Jika paket aktif juga belum mendefinisikan kelas induknya, pakai bawaan ORBITAL_SKIN_PACK.
 */
export function resolveCardSkin(
  pack: MathraSkinPack,
  key: CardSkinKey,
  placementOverride?: CardCraftPlacement,
): ResolvedCardSkin {
  const parent = parentShapeOf(key);
  const direct = pack.cards[key];
  const parentCustom = pack.cards[parent];
  const defaultDirect = ORBITAL_SKIN_PACK.cards[key];
  const defaultParent = ORBITAL_SKIN_PACK.cards[parent];

  if (direct?.craft) {
    return {
      requestedKey: key,
      resolvedKey: key,
      usedFallbackLayer: false,
      badge: direct.badge ?? defaultDirect?.badge ?? defaultParent?.badge ?? "",
      placement: placementOverride ?? direct.placement ?? pack.defaultCardPlacement ?? "top-left",
      craft: direct.craft,
    };
  }

  if (parentCustom?.craft) {
    return {
      requestedKey: key,
      resolvedKey: parent,
      usedFallbackLayer: key !== parent,
      badge: direct?.badge ?? parentCustom.badge ?? defaultDirect?.badge ?? "",
      placement: placementOverride ?? direct?.placement ?? parentCustom.placement ?? pack.defaultCardPlacement ?? "top-left",
      craft: parentCustom.craft,
    };
  }

  const fallback = defaultDirect ?? defaultParent;
  return {
    requestedKey: key,
    resolvedKey: defaultDirect ? key : parent,
    usedFallbackLayer: !defaultDirect && key !== parent,
    badge: direct?.badge ?? fallback?.badge ?? "",
    placement: placementOverride ?? direct?.placement ?? pack.defaultCardPlacement ?? fallback?.placement ?? "top-left",
    craft: fallback?.craft,
  };
}

/**
 * Resolusi fallback 2 lapis untuk pabrik solver:
 * 1. Cek pabrik spesialis (Lapis 2) di paket aktif.
 * 2. Jika belum diisi di skin kustom, jatuh ke pabrik dasar (Lapis 1) di paket aktif.
 * 3. Jika paket aktif juga belum mendefinisikan pabrik dasarnya, pakai bawaan ORBITAL_SKIN_PACK.
 */
export function resolveSolverSkin(
  pack: MathraSkinPack,
  key: SolverSkinKey,
): ResolvedSolverSkin {
  const parent = parentSolverOf(key);
  const direct = pack.solvers?.[key];
  const parentCustom = pack.solvers?.[parent];
  const defaultDirect = ORBITAL_SKIN_PACK.solvers?.[key];
  const defaultParent = ORBITAL_SKIN_PACK.solvers?.[parent];

  const hasSlots = (s?: WidgetSlotSet) => Boolean(s && Object.keys(s).length > 0);

  if (hasSlots(direct)) {
    return {
      requestedKey: key,
      resolvedKey: key,
      usedFallbackLayer: false,
      slots: { ...(defaultDirect ?? defaultParent ?? {}), ...direct },
    };
  }

  if (hasSlots(parentCustom)) {
    return {
      requestedKey: key,
      resolvedKey: parent,
      usedFallbackLayer: key !== parent,
      slots: { ...(defaultParent ?? {}), ...parentCustom },
    };
  }

  return {
    requestedKey: key,
    resolvedKey: hasSlots(defaultDirect) ? key : parent,
    usedFallbackLayer: !hasSlots(defaultDirect) && key !== parent,
    slots: { ...(defaultDirect ?? defaultParent ?? {}) },
  };
}

// Gabungkan slot widget dengan bawaan, sedangkan kartu dan solver mempertahankan override spars agar fallback 2 lapis bekerja.
export function normalizeSkinPack(override: Partial<MathraSkinPack>): MathraSkinPack {
  const widgets: Partial<Record<StatWidgetKind, WidgetSlotSet>> = {};
  for (const kind of WIDGET_KIND_ORDER) {
    widgets[kind] = {
      ...(ORBITAL_SKIN_PACK.widgets[kind] ?? {}),
      ...(override.widgets?.[kind] ?? {}),
    };
  }

  const cards: Partial<Record<CardSkinKey, CardCraftSkin>> = {};
  if (override.cards) {
    for (const key of CARD_SKIN_KEYS) {
      const entry = override.cards[key];
      if (entry && (entry.craft || entry.badge || entry.placement)) {
        cards[key] = { ...entry };
      }
    }
  }

  const solvers: Partial<Record<SolverSkinKey, WidgetSlotSet>> = {};
  if (override.solvers) {
    for (const key of SOLVER_SKIN_KEYS) {
      const entry = override.solvers[key];
      if (entry && Object.keys(entry).length > 0) {
        solvers[key] = { ...entry };
      }
    }
  }

  return {
    schema_version: 1,
    id: override.id || ORBITAL_SKIN_PACK.id,
    name: override.name || ORBITAL_SKIN_PACK.name,
    author: override.author || ORBITAL_SKIN_PACK.author,
    version: override.version || ORBITAL_SKIN_PACK.version,
    description: override.description ?? ORBITAL_SKIN_PACK.description,
    defaultCardPlacement: override.defaultCardPlacement ?? ORBITAL_SKIN_PACK.defaultCardPlacement ?? "top-left",
    widgets,
    cards,
    solvers,
  };
}

// Parse dan validasi file .mathra-skin.json dari pengguna sebelum dipakai.
export function parseSkinPackJson(rawJson: string): ParseSkinPackResult {
  if (typeof rawJson !== "string" || !rawJson.trim()) {
    return { ok: false, warnings: [], error: "File skin kosong." };
  }
  if (rawJson.length > MAX_SKIN_PACK_BYTES) {
    return { ok: false, warnings: [], error: "Ukuran file skin melebihi batas 512 KB." };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return { ok: false, warnings: [], error: "Format JSON tidak valid." };
  }

  if (!parsed || typeof parsed !== "object") {
    return { ok: false, warnings: [], error: "Struktur utama skin harus berupa objek JSON." };
  }
  const obj = parsed as Record<string, unknown>;
  if (obj.schema_version !== 1) {
    return { ok: false, warnings: [], error: "Versi skema tidak didukung (wajib schema_version: 1)." };
  }

  const warnings: string[] = [];
  const cleanWidgets: Partial<Record<StatWidgetKind, WidgetSlotSet>> = {};
  const rawWidgets = (obj.widgets && typeof obj.widgets === "object" ? obj.widgets : {}) as Record<string, unknown>;

  for (const kind of WIDGET_KIND_ORDER) {
    const slotMap = rawWidgets[kind];
    if (!slotMap || typeof slotMap !== "object") continue;
    const outSet: WidgetSlotSet = {};
    for (const pos of WIDGET_SLOTS) {
      const asset = sanitizeSlotAsset((slotMap as Record<string, unknown>)[pos], `widgets.${kind}.${pos}`, warnings);
      if (asset) outSet[pos] = asset;
    }
    if (Object.keys(outSet).length > 0) {
      cleanWidgets[kind] = outSet;
    }
  }

  const cleanCards: Partial<Record<CardSkinKey, CardCraftSkin>> = {};
  const rawCards = (obj.cards && typeof obj.cards === "object" ? obj.cards : {}) as Record<string, unknown>;

  for (const key of CARD_SKIN_KEYS) {
    const entry = rawCards[key];
    if (!entry || typeof entry !== "object") continue;
    const rec = entry as Record<string, unknown>;
    const craft = sanitizeSlotAsset(rec.craft, `cards.${key}.craft`, warnings);
    const outCard: CardCraftSkin = {};
    if (craft) outCard.craft = craft;
    if (typeof rec.badge === "string" && rec.badge.trim()) {
      outCard.badge = rec.badge.trim().slice(0, 18);
    }
    if (isValidPlacement(rec.placement)) {
      outCard.placement = rec.placement;
    }
    if (Object.keys(outCard).length > 0) {
      cleanCards[key] = outCard;
    }
  }

  const cleanSolvers: Partial<Record<SolverSkinKey, WidgetSlotSet>> = {};
  const rawSolvers = (obj.solvers && typeof obj.solvers === "object" ? obj.solvers : {}) as Record<string, unknown>;

  for (const key of SOLVER_SKIN_KEYS) {
    const slotMap = rawSolvers[key];
    if (!slotMap || typeof slotMap !== "object") continue;
    const outSet: WidgetSlotSet = {};
    for (const pos of WIDGET_SLOTS) {
      const asset = sanitizeSlotAsset((slotMap as Record<string, unknown>)[pos], `solvers.${key}.${pos}`, warnings);
      if (asset) outSet[pos] = asset;
    }
    if (Object.keys(outSet).length > 0) {
      cleanSolvers[key] = outSet;
    }
  }

  const normalized = normalizeSkinPack({
    id: typeof obj.id === "string" && obj.id.trim() ? obj.id.trim() : "custom-skin",
    name: typeof obj.name === "string" && obj.name.trim() ? obj.name.trim() : "Skin Kustom",
    author: typeof obj.author === "string" && obj.author.trim() ? obj.author.trim() : "Pengguna",
    version: typeof obj.version === "string" && obj.version.trim() ? obj.version.trim() : "1.0.0",
    description: typeof obj.description === "string" ? obj.description.trim() : undefined,
    defaultCardPlacement: isValidPlacement(obj.defaultCardPlacement) ? obj.defaultCardPlacement : undefined,
    widgets: cleanWidgets,
    cards: cleanCards,
    solvers: cleanSolvers,
  });

  return { ok: true, pack: normalized, warnings };
}

let activePack: MathraSkinPack = ORBITAL_SKIN_PACK;

export function getActiveSkinPack(): MathraSkinPack {
  return activePack;
}

export function loadActiveSkinPack(): MathraSkinPack {
  try {
    const raw = localStorage.getItem(CUSTOM_SKIN_STORAGE_KEY);
    if (!raw) {
      activePack = ORBITAL_SKIN_PACK;
      return activePack;
    }
    const res = parseSkinPackJson(raw);
    activePack = res.ok && res.pack ? res.pack : ORBITAL_SKIN_PACK;
    return activePack;
  } catch {
    activePack = ORBITAL_SKIN_PACK;
    return activePack;
  }
}

export function saveCustomSkinPack(pack: MathraSkinPack): void {
  activePack = normalizeSkinPack(pack);
  try {
    localStorage.setItem(CUSTOM_SKIN_STORAGE_KEY, JSON.stringify(activePack));
  } catch {
    // Abaikan jika kuota penyimpanan lokal penuh.
  }
}

export function resetToDefaultSkinPack(): MathraSkinPack {
  activePack = ORBITAL_SKIN_PACK;
  try {
    localStorage.removeItem(CUSTOM_SKIN_STORAGE_KEY);
  } catch {
    // Abaikan jika penyimpanan lokal dibatasi.
  }
  return activePack;
}

export function serializeSkinPackJson(pack: MathraSkinPack = activePack): string {
  // Saat mengekspor template, pastikan seluruh 18 kartu dan 16 pabrik solver terisi agar mudah diedit pengguna.
  const fullCards: Partial<Record<CardSkinKey, CardCraftSkin>> = {};
  for (const key of CARD_SKIN_KEYS) {
    const res = resolveCardSkin(pack, key);
    fullCards[key] = {
      badge: res.badge,
      placement: res.placement,
      craft: res.craft,
    };
  }
  const fullSolvers: Partial<Record<SolverSkinKey, WidgetSlotSet>> = {};
  for (const key of SOLVER_SKIN_KEYS) {
    fullSolvers[key] = resolveSolverSkin(pack, key).slots;
  }
  return JSON.stringify({ ...pack, cards: fullCards, solvers: fullSolvers }, null, 2);
}
