// Pure persistence and state helpers for collapsible dashboard sections.

export const SECTION_STATES_KEY = "tokenflow.sectionsExpanded.v1";
export const LEGACY_PRICE_EXPANDED_KEY = "tokenflow.priceExpanded.v1";

export const SECTION_IDS = Object.freeze([
  "price",
  "supply",
  "flow",
  "redemptions",
  "detail",
]);

export const DEFAULT_SECTION_EXPANDED = Object.freeze({
  price: false,
  supply: true,
  flow: true,
  redemptions: true,
  detail: true,
});

function resolveStorage(storage) {
  if (storage !== undefined) return storage;
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/**
 * Load saved section expanded/minimized states with backwards-compatible
 * fallback to the legacy `tokenflow.priceExpanded.v1` key.
 */
export function loadSectionStates(storage) {
  const states = { ...DEFAULT_SECTION_EXPANDED };
  const store = resolveStorage(storage);
  if (!store) return states;

  try {
    const raw = store.getItem(SECTION_STATES_KEY);
    if (raw !== null && raw !== undefined) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        for (const id of SECTION_IDS) {
          if (typeof parsed[id] === "boolean") {
            states[id] = parsed[id];
          }
        }
        return states;
      }
    }

    const legacyPrice = store.getItem(LEGACY_PRICE_EXPANDED_KEY);
    if (legacyPrice === "1") states.price = true;
    else if (legacyPrice === "0") states.price = false;
  } catch {
    // ignore storage or JSON parse errors
  }

  return states;
}

/**
 * Persist normalized section expanded states to localStorage (and sync legacy price key).
 */
export function saveSectionStates(states, storage) {
  const normalized = {};
  for (const id of SECTION_IDS) {
    normalized[id] = Boolean(states?.[id] ?? DEFAULT_SECTION_EXPANDED[id]);
  }

  const store = resolveStorage(storage);
  if (!store) return normalized;

  try {
    store.setItem(SECTION_STATES_KEY, JSON.stringify(normalized));
    store.setItem(LEGACY_PRICE_EXPANDED_KEY, normalized.price ? "1" : "0");
  } catch {
    // ignore storage errors
  }

  return normalized;
}

/**
 * Return a new states object with `sectionId` updated (no-op for unknown IDs).
 */
export function setSectionState(states, sectionId, expanded) {
  const next = { ...DEFAULT_SECTION_EXPANDED, ...(states || {}) };
  if (!SECTION_IDS.includes(sectionId)) return next;
  next[sectionId] = Boolean(expanded);
  return next;
}

/**
 * Toggle a section's expanded state immutably.
 */
export function toggleSectionState(states, sectionId) {
  const current = states?.[sectionId] ?? DEFAULT_SECTION_EXPANDED[sectionId];
  return setSectionState(states, sectionId, !current);
}
