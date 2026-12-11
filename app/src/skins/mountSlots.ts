// Helper ringan untuk menempelkan pesawat mengambang pada kartu, 4 slot luar pada widget, dan 16 pabrik pada solver.
import type { StatWidgetKind } from "../widgets/shared";
import { getActiveSkinPack, resolveCardSkin, resolveSolverSkin } from "./registry";
import { sanitizeSlotSvg } from "./sanitizer";
import type {
  CardCraftPlacement,
  CardSkinKey,
  SlotAsset,
  SolverSkinKey,
  WidgetSlotPosition,
} from "./types";

const WIDGET_SLOT_POSITIONS: WidgetSlotPosition[] = ["top", "right", "bottom", "left"];

function renderAssetIntoHost(host: HTMLElement, asset?: SlotAsset): void {
  if (!asset) {
    host.innerHTML = "";
    return;
  }
  if (asset.type === "svg") {
    const clean = sanitizeSlotSvg(asset.content);
    host.innerHTML = clean.ok ? clean.clean : "";
    return;
  }
  const [x, y, w, h] = asset.uv;
  host.innerHTML = "";
  const div = document.createElement("div");
  div.className = "skin-sprite-frame";
  div.style.width = `${w}px`;
  div.style.height = `${h}px`;
  div.style.backgroundImage = `url("${asset.sheet}")`;
  div.style.backgroundPosition = `${-x}px ${-y}px`;
  div.style.backgroundRepeat = "no-repeat";
  host.appendChild(div);
}

export function syncCardSkinSlots(
  cardEl: HTMLElement,
  skinKey: CardSkinKey,
  placementOverride?: CardCraftPlacement,
): void {
  const pack = getActiveSkinPack();
  const resolved = resolveCardSkin(pack, skinKey, placementOverride);

  let craftHost = cardEl.querySelector<HTMLElement>(":scope > .skin-card-craft");
  if (!craftHost) {
    craftHost = document.createElement("div");
    craftHost.className = "skin-slot skin-card-craft";
    craftHost.setAttribute("aria-hidden", "true");
    cardEl.appendChild(craftHost);
  }
  craftHost.dataset.placement = resolved.placement;
  craftHost.dataset.skinKey = resolved.resolvedKey;
  renderAssetIntoHost(craftHost, resolved.craft);

  let badgeHost = cardEl.querySelector<HTMLElement>(":scope > .skin-card-badge");
  if (resolved.badge) {
    if (!badgeHost) {
      badgeHost = document.createElement("span");
      badgeHost.className = "skin-card-badge";
      badgeHost.setAttribute("aria-hidden", "true");
      cardEl.appendChild(badgeHost);
    }
    badgeHost.textContent = resolved.badge;
  } else if (badgeHost) {
    badgeHost.remove();
  }
}

export function syncWidgetSkinSlots(widgetEl: HTMLElement, kind: StatWidgetKind): void {
  const pack = getActiveSkinPack();
  const slotSet = pack.widgets[kind];
  for (const pos of WIDGET_SLOT_POSITIONS) {
    let host = widgetEl.querySelector<HTMLElement>(`:scope > .skin-slot-${pos}`);
    if (!host) {
      host = document.createElement("div");
      host.className = `skin-slot skin-slot-${pos}`;
      host.setAttribute("aria-hidden", "true");
      widgetEl.appendChild(host);
    }
    renderAssetIntoHost(host, slotSet?.[pos]);
  }
}

export function syncSolverSkinSlots(stepEl: HTMLElement, key: SolverSkinKey): void {
  const pack = getActiveSkinPack();
  const resolved = resolveSolverSkin(pack, key);
  stepEl.dataset.solverSkin = resolved.resolvedKey;
  for (const pos of WIDGET_SLOT_POSITIONS) {
    let host = stepEl.querySelector<HTMLElement>(`:scope > .skin-slot-${pos}`);
    if (!host) {
      host = document.createElement("div");
      host.className = `skin-slot skin-slot-${pos}`;
      host.setAttribute("aria-hidden", "true");
      stepEl.appendChild(host);
    }
    renderAssetIntoHost(host, resolved.slots[pos]);
  }
}
