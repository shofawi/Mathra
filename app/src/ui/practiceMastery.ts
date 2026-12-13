// Penyimpanan riwayat penguasaan & miskonsepsi Sektor Latihan (offline-first, localStorage berversi & tersanitasi).

export const PRACTICE_MASTERY_STORAGE_KEY = "mathra.practice.mastery.v1";
export const PRACTICE_MASTERY_SCHEMA_VERSION = 1 as const;
const MAX_RECENT_MISTAKES = 3;
const MAX_HINT_LENGTH = 220;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export interface TopicMasteryStats {
  topicId: string;
  attempts: number;
  clearedCount: number;
  collapsedCount: number;
  totalShieldLost: number;
  lastSeenAt: number;
  recentMistakes: string[];
}

export interface PracticeMasteryStore {
  version: typeof PRACTICE_MASTERY_SCHEMA_VERSION;
  updatedAt: number;
  topics: Record<string, TopicMasteryStats>;
}

export interface RecordOutcomeInput {
  topicId: string;
  outcome: "cleared" | "collapsed";
  shieldsLost: number;
  mistakeHints?: string[];
  nowMs?: number;
}

export interface WeakTopicEntry {
  topicId: string;
  score: number;
  collapsedRate: number;
  avgShieldLost: number;
  attempts: number;
  clearedCount: number;
  collapsedCount: number;
  totalShieldLost: number;
  lastSeenAt: number;
  recentMistakes: string[];
}

function getDefaultStorage(): StorageLike | null {
  try {
    if (typeof globalThis !== "undefined" && "localStorage" in globalThis && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    // Abaikan jika storage diblokir oleh lingkungan privat/sandbox.
  }
  return null;
}

function clampNonNegInt(val: unknown, max = 1_000_000): number {
  if (typeof val !== "number" || !Number.isFinite(val)) return 0;
  return Math.max(0, Math.min(max, Math.floor(val)));
}

function sanitizeMistakeList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const clean = item.replace(/\s+/g, " ").trim().slice(0, MAX_HINT_LENGTH);
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= MAX_RECENT_MISTAKES) break;
  }
  return out;
}

export function createEmptyMasteryStore(nowMs = 0): PracticeMasteryStore {
  return {
    version: PRACTICE_MASTERY_SCHEMA_VERSION,
    updatedAt: clampNonNegInt(nowMs, Number.MAX_SAFE_INTEGER),
    topics: {},
  };
}

export function sanitizeMasteryStore(raw: unknown): PracticeMasteryStore {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return createEmptyMasteryStore();
  }
  const obj = raw as Record<string, unknown>;
  if (obj.version !== PRACTICE_MASTERY_SCHEMA_VERSION) {
    return createEmptyMasteryStore();
  }

  const rawTopics = obj.topics;
  const topics: Record<string, TopicMasteryStats> = {};
  if (rawTopics && typeof rawTopics === "object" && !Array.isArray(rawTopics)) {
    for (const [key, val] of Object.entries(rawTopics as Record<string, unknown>)) {
      const topicId = key.trim();
      if (!topicId || topicId.length > 64 || !/^[a-zA-Z0-9_-]+$/.test(topicId)) continue;
      if (!val || typeof val !== "object" || Array.isArray(val)) continue;
      const entry = val as Record<string, unknown>;
      const clearedCount = clampNonNegInt(entry.clearedCount);
      const collapsedCount = clampNonNegInt(entry.collapsedCount);
      const attempts = Math.max(clampNonNegInt(entry.attempts), clearedCount + collapsedCount);
      if (attempts === 0) continue;
      const totalShieldLost = clampNonNegInt(entry.totalShieldLost);
      const lastSeenAt = clampNonNegInt(entry.lastSeenAt, Number.MAX_SAFE_INTEGER);
      const recentMistakes = sanitizeMistakeList(entry.recentMistakes);
      topics[topicId] = {
        topicId,
        attempts,
        clearedCount,
        collapsedCount,
        totalShieldLost,
        lastSeenAt,
        recentMistakes,
      };
    }
  }

  return {
    version: PRACTICE_MASTERY_SCHEMA_VERSION,
    updatedAt: clampNonNegInt(obj.updatedAt, Number.MAX_SAFE_INTEGER),
    topics,
  };
}

export function loadMasteryStore(storage: StorageLike | null = getDefaultStorage()): PracticeMasteryStore {
  if (!storage) return createEmptyMasteryStore();
  try {
    const raw = storage.getItem(PRACTICE_MASTERY_STORAGE_KEY);
    if (!raw) return createEmptyMasteryStore();
    return sanitizeMasteryStore(JSON.parse(raw));
  } catch {
    return createEmptyMasteryStore();
  }
}

export function saveMasteryStore(
  store: PracticeMasteryStore,
  storage: StorageLike | null = getDefaultStorage(),
): boolean {
  if (!storage) return false;
  try {
    const clean = sanitizeMasteryStore(store);
    storage.setItem(PRACTICE_MASTERY_STORAGE_KEY, JSON.stringify(clean));
    return true;
  } catch {
    return false;
  }
}

export function resetMasteryStore(
  storage: StorageLike | null = getDefaultStorage(),
): PracticeMasteryStore {
  if (storage) {
    try {
      storage.removeItem(PRACTICE_MASTERY_STORAGE_KEY);
    } catch {
      // Abaikan kegagalan storage.
    }
  }
  return createEmptyMasteryStore();
}

export function recordTopicOutcome(
  store: PracticeMasteryStore,
  input: RecordOutcomeInput,
): PracticeMasteryStore {
  const topicId = input.topicId.trim();
  if (!topicId || !/^[a-zA-Z0-9_-]+$/.test(topicId)) {
    return store;
  }
  const nowMs = clampNonNegInt(input.nowMs ?? Date.now(), Number.MAX_SAFE_INTEGER);
  const shieldsLost = clampNonNegInt(input.shieldsLost, 3);
  const prev = store.topics[topicId];

  const incomingHints = sanitizeMistakeList([...(input.mistakeHints ?? [])].reverse());
  const mergedMistakes = sanitizeMistakeList([
    ...incomingHints,
    ...(prev?.recentMistakes ?? []),
  ]);

  const nextTopic: TopicMasteryStats = {
    topicId,
    attempts: (prev?.attempts ?? 0) + 1,
    clearedCount: (prev?.clearedCount ?? 0) + (input.outcome === "cleared" ? 1 : 0),
    collapsedCount: (prev?.collapsedCount ?? 0) + (input.outcome === "collapsed" ? 1 : 0),
    totalShieldLost: (prev?.totalShieldLost ?? 0) + shieldsLost,
    lastSeenAt: nowMs,
    recentMistakes: mergedMistakes,
  };

  return {
    version: PRACTICE_MASTERY_SCHEMA_VERSION,
    updatedAt: nowMs,
    topics: {
      ...store.topics,
      [topicId]: nextTopic,
    },
  };
}

// Urutkan topik prioritas remedial secara deterministik.
// Bobot terbesar pada rasio hancur (collapsed) dan jumlah perisai yang hilang per percobaan.
export function computeWeakTopics(
  stats: PracticeMasteryStore | Record<string, TopicMasteryStats>,
  allowedTopicIds?: string[],
): WeakTopicEntry[] {
  const map = "topics" in stats && stats.topics && typeof stats.topics === "object" && "version" in stats
    ? (stats as PracticeMasteryStore).topics
    : (stats as Record<string, TopicMasteryStats>);

  const allowSet = allowedTopicIds && allowedTopicIds.length > 0 ? new Set(allowedTopicIds) : null;
  const ranked: WeakTopicEntry[] = [];

  for (const entry of Object.values(map)) {
    if (!entry || entry.attempts <= 0) continue;
    if (allowSet && !allowSet.has(entry.topicId)) continue;
    if (entry.collapsedCount <= 0 && entry.totalShieldLost <= 0) continue;

    const attempts = Math.max(1, entry.attempts);
    const collapsedRate = entry.collapsedCount / attempts;
    const avgShieldLost = entry.totalShieldLost / attempts;

    const score = Number(
      (
        collapsedRate * 60 +
        Math.min(entry.collapsedCount, 6) * 8 +
        avgShieldLost * 15 +
        Math.min(entry.totalShieldLost, 12) * 1.5
      ).toFixed(3),
    );

    ranked.push({
      topicId: entry.topicId,
      score,
      collapsedRate: Number(collapsedRate.toFixed(4)),
      avgShieldLost: Number(avgShieldLost.toFixed(4)),
      attempts: entry.attempts,
      clearedCount: entry.clearedCount,
      collapsedCount: entry.collapsedCount,
      totalShieldLost: entry.totalShieldLost,
      lastSeenAt: entry.lastSeenAt,
      recentMistakes: [...entry.recentMistakes],
    });
  }

  ranked.sort(
    (a, b) =>
      b.score - a.score ||
      b.collapsedCount - a.collapsedCount ||
      b.totalShieldLost - a.totalShieldLost ||
      b.lastSeenAt - a.lastSeenAt ||
      a.topicId.localeCompare(b.topicId),
  );

  return ranked;
}

export function selectRemedialTopicIds(
  store: PracticeMasteryStore,
  allowedTopicIds: string[],
  priorityTopicIds: string[] = [],
  maxTopics = 4,
): string[] {
  const allowSet = new Set(allowedTopicIds);
  const weak = computeWeakTopics(store, allowedTopicIds);
  const picked: string[] = [];
  const seen = new Set<string>();

  for (const tid of priorityTopicIds) {
    if (!allowSet.has(tid) || seen.has(tid)) continue;
    seen.add(tid);
    picked.push(tid);
    if (picked.length >= maxTopics) return picked;
  }

  for (const entry of weak) {
    if (seen.has(entry.topicId)) continue;
    seen.add(entry.topicId);
    picked.push(entry.topicId);
    if (picked.length >= maxTopics) break;
  }

  return picked;
}

export function hasRecordedMasteryHistory(store: PracticeMasteryStore): boolean {
  return Object.keys(store.topics).length > 0;
}
