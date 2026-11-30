import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  SECTION_STATES_KEY,
  LEGACY_PRICE_EXPANDED_KEY,
  SECTION_IDS,
  DEFAULT_SECTION_EXPANDED,
  loadSectionStates,
  saveSectionStates,
  setSectionState,
  toggleSectionState,
} from "../public/sections.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const INDEX_HTML_PATH = path.resolve(__dirname, "..", "public", "index.html");

function createMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem(k) {
      return map.has(k) ? map.get(k) : null;
    },
    setItem(k, v) {
      map.set(k, String(v));
    },
    _dump() {
      return Object.fromEntries(map.entries());
    },
  };
}

test("loadSectionStates returns defaults when storage is empty or missing", () => {
  const store = createMemoryStorage();
  assert.deepEqual(loadSectionStates(store), {
    price: false,
    supply: true,
    flow: true,
    redemptions: true,
    detail: true,
  });
  assert.deepEqual(loadSectionStates(null), { ...DEFAULT_SECTION_EXPANDED });
});

test("loadSectionStates migrates legacy tokenflow.priceExpanded.v1 when new key is absent", () => {
  const storeExpanded = createMemoryStorage({ [LEGACY_PRICE_EXPANDED_KEY]: "1" });
  const loadedExpanded = loadSectionStates(storeExpanded);
  assert.equal(loadedExpanded.price, true);
  assert.equal(loadedExpanded.supply, true);

  const storeCollapsed = createMemoryStorage({ [LEGACY_PRICE_EXPANDED_KEY]: "0" });
  const loadedCollapsed = loadSectionStates(storeCollapsed);
  assert.equal(loadedCollapsed.price, false);
  assert.equal(loadedCollapsed.flow, true);
});

test("saveSectionStates persists JSON and syncs legacy price key cleanly", () => {
  const store = createMemoryStorage();
  const saved = saveSectionStates(
    {
      price: true,
      supply: false,
      flow: true,
      redemptions: false,
      detail: false,
    },
    store
  );

  assert.deepEqual(saved, {
    price: true,
    supply: false,
    flow: true,
    redemptions: false,
    detail: false,
  });
  assert.equal(store.getItem(LEGACY_PRICE_EXPANDED_KEY), "1");
  assert.deepEqual(loadSectionStates(store), saved);
});

test("loadSectionStates and saveSectionStates handle corrupt JSON and throwing storage", () => {
  const corrupt = createMemoryStorage({ [SECTION_STATES_KEY]: "{not-valid-json" });
  assert.deepEqual(loadSectionStates(corrupt), { ...DEFAULT_SECTION_EXPANDED });

  const nonBool = createMemoryStorage({
    [SECTION_STATES_KEY]: JSON.stringify({ price: "yes", supply: false, extra: true }),
  });
  const loaded = loadSectionStates(nonBool);
  assert.equal(loaded.price, false);
  assert.equal(loaded.supply, false);
  assert.equal("extra" in loaded, false);

  const throwingStore = {
    getItem() {
      throw new Error("quota/disabled");
    },
    setItem() {
      throw new Error("quota/disabled");
    },
  };
  assert.deepEqual(loadSectionStates(throwingStore), { ...DEFAULT_SECTION_EXPANDED });
  const saved = saveSectionStates({ price: true }, throwingStore);
  assert.equal(saved.price, true);
  assert.equal(saved.supply, true);
});

test("setSectionState and toggleSectionState are immutable and ignore unknown IDs", () => {
  const initial = { ...DEFAULT_SECTION_EXPANDED };
  const collapsedSupply = setSectionState(initial, "supply", false);
  assert.equal(initial.supply, true);
  assert.equal(collapsedSupply.supply, false);

  const toggledBack = toggleSectionState(collapsedSupply, "supply");
  assert.equal(toggledBack.supply, true);

  const toggledPrice = toggleSectionState(initial, "price");
  assert.equal(toggledPrice.price, true);

  const unknown = setSectionState(initial, "nonexistent", false);
  assert.deepEqual(unknown, initial);
  assert.equal("nonexistent" in unknown, false);
});

test("index.html declares matching collapsible markup for every SECTION_ID with unique IDs", () => {
  const html = fs.readFileSync(INDEX_HTML_PATH, "utf8");

  // Ensure zero duplicate element IDs across index.html
  const idMatches = [...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]);
  const seen = new Set();
  for (const id of idMatches) {
    assert.equal(seen.has(id), false, `Duplicate HTML id found: ${id}`);
    seen.add(id);
  }

  for (const sectionId of SECTION_IDS) {
    assert.match(
      html,
      new RegExp(`data-section="${sectionId}"`),
      `Missing data-section="${sectionId}"`
    );

    const toggleMatch = html.match(
      new RegExp(
        `data-section-toggle="${sectionId}"[\\s\\S]*?aria-controls="([^"]+)"`
      )
    );
    assert.ok(toggleMatch, `Missing toggle bar with aria-controls for ${sectionId}`);

    const bodyId = toggleMatch[1];
    assert.ok(
      seen.has(bodyId),
      `Missing aria-controls target #${bodyId} for section ${sectionId}`
    );
  }
});
