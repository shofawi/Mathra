// Pengelola panel Katalog Rumus dengan filter jenjang SD sampai Kuliah, topik, pencarian, dan sortir.
import type { MathfieldElement } from "mathlive";
import {
  BUILTIN_FORMULAS,
  EDUCATION_LEVEL_LABEL,
  EDUCATION_LEVELS,
  FORMULA_CATEGORIES,
  type EducationLevel,
  type EducationLevelFilter,
  type FormulaCategory,
  type FormulaItem,
  type FormulaSortMode,
  countFormulasByLevel,
  filterAndSortFormulas,
  loadCustomFormulas,
  saveCustomFormulas,
} from "../formulas";
import { copyTextToClipboard } from "../io/clipboardAndExport";
import { escapeHtml, renderKatexHtml, showToast } from "./domUtils";

export interface FormulaCatalogHost {
  placeFormulaOnBoard: (expr: string) => Promise<void>;
  getMainMathfield: () => MathfieldElement | null;
}

const SORT_CYCLE: FormulaSortMode[] = ["level_asc", "level_desc", "topic"];
const SORT_LABELS: Record<FormulaSortMode, string> = {
  level_asc: "SD → Kuliah",
  level_desc: "Kuliah → SD",
  topic: "Per Topik",
};

export function mountFormulaCatalog(host: FormulaCatalogHost): { render: () => void } {
  const catalogLevelTabsEl = document.getElementById("catalog-level-tabs");
  const catalogTabsEl = document.getElementById("catalog-tabs");
  const catalogListEl = document.getElementById("catalog-list");
  const catalogSearchEl = document.getElementById("catalog-search") as HTMLInputElement | null;
  const catalogSortBtn = document.getElementById("btn-catalog-sort") as HTMLButtonElement | null;
  const customFormEl = document.getElementById("custom-formula-form");
  const cfTitleEl = document.getElementById("cf-title") as HTMLInputElement | null;
  const cfLevelEl = document.getElementById("cf-level") as HTMLSelectElement | null;
  const cfExprEl = document.getElementById("cf-expr") as MathfieldElement | null;

  if (!catalogTabsEl || !catalogListEl || !catalogSearchEl) {
    return { render: () => {} };
  }

  if (cfExprEl) {
    cfExprEl.mathVirtualKeyboardPolicy = "manual";
  }

  let customFormulas: FormulaItem[] = loadCustomFormulas();
  let activeLevel: EducationLevelFilter = "all";
  let activeCat: FormulaCategory | "all" = "dasar";
  let sortMode: FormulaSortMode = "level_asc";
  let query = "";

  const updateSortButton = () => {
    if (!catalogSortBtn) return;
    catalogSortBtn.textContent = SORT_LABELS[sortMode];
    catalogSortBtn.classList.toggle("is-on", sortMode !== "topic");
  };

  const render = () => {
    const allItems = [...BUILTIN_FORMULAS, ...customFormulas];
    const levelCounts = countFormulasByLevel(allItems);

    if (catalogLevelTabsEl) {
      catalogLevelTabsEl.innerHTML = EDUCATION_LEVELS.map((lvl) => {
        const count = levelCounts[lvl.id] ?? 0;
        const activeCls = lvl.id === activeLevel ? "active" : "";
        const toneCls = lvl.id === "all" ? "" : `is-lvl-${lvl.id}`;
        return `<button class="catalog-level-pill ${toneCls} ${activeCls}" data-level="${lvl.id}" type="button" role="tab" aria-selected="${lvl.id === activeLevel}">${lvl.shortLabel} <span class="catalog-pill-cnt">${count}</span></button>`;
      }).join("");

      catalogLevelTabsEl.querySelectorAll<HTMLButtonElement>("[data-level]").forEach((btn) => {
        btn.addEventListener("click", () => {
          const picked = btn.dataset.level as EducationLevelFilter;
          activeLevel = picked;
          // Saat memilih jenjang tertentu, tampilkan semua topik jenjang itu agar langsung terlihat utuh.
          if (picked !== "all") {
            activeCat = "all";
          } else if (activeCat === "all") {
            activeCat = "dasar";
          }
          render();
        });
      });
    }

    const topicButtons = [
      `<button class="catalog-tab ${activeCat === "all" ? "active" : ""}" data-cat="all" type="button">Semua topik</button>`,
      ...FORMULA_CATEGORIES.map((cat) => {
        const badge = cat.id === "custom" && customFormulas.length ? ` (${customFormulas.length})` : "";
        return `<button class="catalog-tab ${cat.id === activeCat ? "active" : ""}" data-cat="${cat.id}" type="button">${cat.label}${badge}</button>`;
      }),
    ];
    catalogTabsEl.innerHTML = topicButtons.join("");

    catalogTabsEl.querySelectorAll<HTMLButtonElement>("[data-cat]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const pickedCat = btn.dataset.cat as FormulaCategory | "all";
        activeCat = pickedCat;
        // Jika kombinasi jenjang + topik yang dipilih kosong, reset jenjang ke Semua agar daftar tidak kosong tiba-tiba.
        if (pickedCat !== "all" && activeLevel !== "all") {
          const hasMatch = allItems.some((f) => f.category === pickedCat && f.level === activeLevel);
          if (!hasMatch) {
            activeLevel = "all";
          }
        }
        render();
      });
    });

    updateSortButton();

    const filtered = filterAndSortFormulas(allItems, {
      level: activeLevel,
      category: activeCat,
      query,
      sortMode,
    });

    catalogListEl.innerHTML = "";
    if (filtered.length === 0) {
      const emptyMsg =
        activeCat === "custom"
          ? "Belum ada rumus buatan sendiri. Klik + Buat untuk menambahkan."
          : "Rumus tidak ditemukan untuk filter ini.";
      catalogListEl.innerHTML = `<div class="formula-note" style="padding:8px 2px">${emptyMsg}</div>`;
      return;
    }

    for (const item of filtered) {
      const card = document.createElement("div");
      card.className = "formula-item";
      card.dataset.formulaLevel = item.level;
      const lvlLabel = EDUCATION_LEVEL_LABEL[item.level];
      card.innerHTML = `
        <div class="formula-item-head">
          <span class="formula-title">${escapeHtml(item.title)}</span>
          <div class="formula-head-right">
            <span class="formula-level-badge is-lvl-${item.level}">${lvlLabel}</span>
            ${item.isCustom ? '<button class="card-menu-btn" data-fdel="1" type="button" title="Hapus">×</button>' : ""}
          </div>
        </div>
        ${item.note ? `<div class="formula-note">${escapeHtml(item.note)}</div>` : ""}
        <div class="formula-preview">${renderKatexHtml(item.expression)}</div>
        <div class="formula-actions">
          <button class="btn-subtle" data-fcopy="1" type="button" style="min-height:28px;padding:4px 9px">Salin</button>
          <button class="btn-primary" data-fput="1" type="button" style="min-height:28px;padding:4px 10px">Taruh</button>
        </div>
      `;

      card.querySelector("[data-fcopy]")?.addEventListener("click", async () => {
        const mf = host.getMainMathfield();
        if (mf) {
          mf.value = item.expression;
        }
        await copyTextToClipboard(
          item.expression,
          "Rumus disalin (klik kanan papan → Tempel di sini)",
        );
      });

      card.querySelector("[data-fput]")?.addEventListener("click", () => {
        void host.placeFormulaOnBoard(item.expression);
      });

      card.querySelector("[data-fdel]")?.addEventListener("click", () => {
        customFormulas = customFormulas.filter((f) => f.id !== item.id);
        saveCustomFormulas(customFormulas);
        render();
      });

      catalogListEl.appendChild(card);
    }
  };

  catalogSearchEl.addEventListener("input", () => {
    query = catalogSearchEl.value;
    render();
  });

  catalogSortBtn?.addEventListener("click", () => {
    const nextIdx = (SORT_CYCLE.indexOf(sortMode) + 1) % SORT_CYCLE.length;
    sortMode = SORT_CYCLE[nextIdx];
    render();
  });

  document.getElementById("btn-toggle-custom-form")?.addEventListener("click", () => {
    if (!customFormEl) return;
    const isHidden = customFormEl.style.display === "none";
    customFormEl.style.display = isHidden ? "flex" : "none";
    if (isHidden) {
      cfTitleEl?.focus();
    }
  });

  document.getElementById("cf-cancel")?.addEventListener("click", () => {
    if (customFormEl) customFormEl.style.display = "none";
  });

  document.getElementById("cf-save")?.addEventListener("click", () => {
    const title = cfTitleEl?.value.trim() ?? "";
    const expr = (cfExprEl?.value ?? "").trim();
    const level = (cfLevelEl?.value as EducationLevel | undefined) ?? "sma";
    if (!title || !expr) {
      showToast("Isi nama dan rumus terlebih dahulu");
      return;
    }
    customFormulas.unshift({
      id: `cf_${Date.now()}`,
      title,
      category: "custom",
      level,
      expression: expr,
      isCustom: true,
    });
    saveCustomFormulas(customFormulas);
    if (cfTitleEl) cfTitleEl.value = "";
    if (cfExprEl) cfExprEl.value = "";
    if (customFormEl) customFormEl.style.display = "none";
    activeLevel = "all";
    activeCat = "custom";
    render();
    showToast("Rumus disimpan ke Rumus saya");
  });

  render();
  return { render };
}
