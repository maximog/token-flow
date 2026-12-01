// Pure persistence and state helpers for collapsible dashboard sections.

export const SECTION_STATES_KEY = "tokenflow.sectionsExpanded.v1";
export const LEGACY_PRICE_EXPANDED_KEY = "tokenflow.priceExpanded.v1";
export const SECTION_ORDER_KEY = "tokenflow.sectionsOrder.v1";

export const SECTION_IDS = Object.freeze([
  "price",
  "supply",
  "flow",
  "redemptions",
  "detail",
]);

export const DEFAULT_SECTION_ORDER = SECTION_IDS;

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

/**
 * Normalize an arbitrary array into a complete, deduplicated permutation of SECTION_IDS.
 */
export function normalizeSectionOrder(order) {
  const validSet = new Set(SECTION_IDS);
  const seen = new Set();
  const out = [];

  if (Array.isArray(order)) {
    for (const id of order) {
      if (validSet.has(id) && !seen.has(id)) {
        seen.add(id);
        out.push(id);
      }
    }
  }

  for (const id of DEFAULT_SECTION_ORDER) {
    if (!seen.has(id)) {
      seen.add(id);
      out.push(id);
    }
  }

  return out;
}

/**
 * Load saved vertical section order from localStorage with safe fallback.
 */
export function loadSectionOrder(storage) {
  const store = resolveStorage(storage);
  if (!store) return [...DEFAULT_SECTION_ORDER];

  try {
    const raw = store.getItem(SECTION_ORDER_KEY);
    if (!raw) return [...DEFAULT_SECTION_ORDER];
    const parsed = JSON.parse(raw);
    return normalizeSectionOrder(parsed);
  } catch {
    return [...DEFAULT_SECTION_ORDER];
  }
}

/**
 * Persist normalized section order to localStorage.
 */
export function saveSectionOrder(order, storage) {
  const normalized = normalizeSectionOrder(order);
  const store = resolveStorage(storage);
  if (!store) return normalized;

  try {
    store.setItem(SECTION_ORDER_KEY, JSON.stringify(normalized));
  } catch {
    // ignore storage errors
  }

  return normalized;
}

/**
 * Return true iff `order` matches DEFAULT_SECTION_ORDER element-for-element.
 */
export function isDefaultSectionOrder(order) {
  const normalized = normalizeSectionOrder(order);
  return DEFAULT_SECTION_ORDER.every((id, idx) => normalized[idx] === id);
}

/**
 * Reorder `draggedId` before or after `targetId` immutably.
 */
export function reorderSection(order, draggedId, targetId, position = "before") {
  const normalized = normalizeSectionOrder(order);
  if (
    !SECTION_IDS.includes(draggedId) ||
    !SECTION_IDS.includes(targetId) ||
    draggedId === targetId
  ) {
    return normalized;
  }

  const remaining = normalized.filter((id) => id !== draggedId);
  const targetIdx = remaining.indexOf(targetId);
  if (targetIdx === -1) return normalized;

  const insertIdx = position === "after" ? targetIdx + 1 : targetIdx;
  remaining.splice(insertIdx, 0, draggedId);
  return remaining;
}

/**
 * Move `sectionId` up (delta < 0) or down (delta > 0) among visible sections.
 */
export function moveSectionByStep(order, sectionId, delta, visibleIds = SECTION_IDS) {
  const normalized = normalizeSectionOrder(order);
  if (!SECTION_IDS.includes(sectionId) || !Number.isFinite(delta) || delta === 0) {
    return normalized;
  }

  const visibleSet = new Set(visibleIds);
  const visibleOrder = normalized.filter((id) => visibleSet.has(id));
  const vIdx = visibleOrder.indexOf(sectionId);
  if (vIdx === -1) return normalized;

  const targetVIdx = vIdx + (delta < 0 ? -1 : 1);
  if (targetVIdx < 0 || targetVIdx >= visibleOrder.length) {
    return normalized;
  }

  const targetId = visibleOrder[targetVIdx];
  return reorderSection(normalized, sectionId, targetId, delta < 0 ? "before" : "after");
}

/**
 * Reorder children inside `container` to match `desiredNodes` with minimal DOM
 * mutations (at most 1 `insertBefore` when moving a single node), preventing
 * unnecessary detachments that trigger browser scroll-to-top jumps.
 */
export function syncContainerOrder(container, desiredNodes, movedNode = null) {
  if (!container || !Array.isArray(desiredNodes)) return 0;
  let moves = 0;

  if (movedNode) {
    const idx = desiredNodes.indexOf(movedNode);
    if (idx !== -1) {
      const nextSibling = desiredNodes[idx + 1] || null;
      if (movedNode.nextSibling !== nextSibling || movedNode.parentNode !== container) {
        container.insertBefore(movedNode, nextSibling);
        moves++;
      }
    }
  }

  for (let i = 0; i < desiredNodes.length; i++) {
    const node = desiredNodes[i];
    if (!node) continue;
    const currentAtIdx = container.children[i] || null;
    if (currentAtIdx !== node) {
      container.insertBefore(node, currentAtIdx);
      moves++;
    }
  }

  return moves;
}
