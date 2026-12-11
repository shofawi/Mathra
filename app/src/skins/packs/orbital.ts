// Paket skin bawaan Armada Orbital: 10 stasiun widget, 18 pesawat kartu, dan 16 pabrik solver.
import type { MathraSkinPack } from "../types";
import { ORBITAL_CARD_SLOTS } from "./orbitalCards";
import { ORBITAL_SOLVER_SLOTS } from "./orbitalSolvers";
import { ORBITAL_WIDGET_SLOTS } from "./orbitalWidgets";

export const ORBITAL_SKIN_PACK: MathraSkinPack = {
  schema_version: 1,
  id: "orbital-default",
  name: "Armada Orbital",
  author: "Mathra",
  version: "1.1.0",
  description: "Tema bawaan untuk 10 widget papan, 18 pesawat kartu soal, dan 16 pabrik solver bergaya armada luar angkasa.",
  widgets: ORBITAL_WIDGET_SLOTS,
  cards: ORBITAL_CARD_SLOTS,
  solvers: ORBITAL_SOLVER_SLOTS,
};
