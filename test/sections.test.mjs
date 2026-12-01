import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  SECTION_STATES_KEY,
  LEGACY_PRICE_EXPANDED_KEY,
  SECTION_ORDER_KEY,
  SECTION_IDS,
  DEFAULT_SECTION_EXPANDED,
  DEFAULT_SECTION_ORDER,
  loadSectionStates,
  saveSectionStates,
  setSectionState,
  toggleSectionState,
  normalizeSectionOrder,
  loadSectionOrder,
  saveSectionOrder,
  isDefaultSectionOrder,
  reorderSection,
  moveSectionByStep,
  syncContainerOrder,
} from "../public/sections.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const INDEX_HTML_PATH = path.resolve(__dirname, "..", "public", "index.html");
const STYLES_CSS_PATH = path.resolve(__dirname, "..", "public", "styles.css");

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

    assert.match(
      html,
      new RegExp(`data-section-toggle="${sectionId}"[\\s\\S]*?draggable="true"`),
      `Missing draggable="true" on toggle bar for ${sectionId}`
    );
    assert.match(
      html,
      new RegExp(`data-section-drag="${sectionId}"`),
      `Missing drag grip handle for ${sectionId}`
    );
  }

  assert.ok(seen.has("sectionsStack"), "Missing #sectionsStack container");
  assert.ok(seen.has("resetOrderBtn"), "Missing #resetOrderBtn button");
});

test("normalizeSectionOrder deduplicates, drops unknown IDs, and appends missing sections", () => {
  assert.deepEqual(normalizeSectionOrder(null), [...DEFAULT_SECTION_ORDER]);
  assert.deepEqual(normalizeSectionOrder("invalid"), [...DEFAULT_SECTION_ORDER]);
  assert.deepEqual(
    normalizeSectionOrder(["detail", "price", "detail", "unknown", "flow"]),
    ["detail", "price", "flow", "supply", "redemptions"]
  );
});

test("loadSectionOrder, saveSectionOrder, and isDefaultSectionOrder handle persistence and fallbacks", () => {
  const empty = createMemoryStorage();
  assert.deepEqual(loadSectionOrder(empty), [...DEFAULT_SECTION_ORDER]);
  assert.equal(isDefaultSectionOrder(loadSectionOrder(empty)), true);

  const custom = ["flow", "detail", "price", "supply", "redemptions"];
  const saved = saveSectionOrder(custom, empty);
  assert.deepEqual(saved, custom);
  assert.equal(isDefaultSectionOrder(saved), false);
  assert.deepEqual(loadSectionOrder(empty), custom);

  const corrupt = createMemoryStorage({ [SECTION_ORDER_KEY]: "{bad-json" });
  assert.deepEqual(loadSectionOrder(corrupt), [...DEFAULT_SECTION_ORDER]);

  const throwing = {
    getItem() {
      throw new Error("denied");
    },
    setItem() {
      throw new Error("denied");
    },
  };
  assert.deepEqual(loadSectionOrder(throwing), [...DEFAULT_SECTION_ORDER]);
  assert.deepEqual(saveSectionOrder(custom, throwing), custom);
});

test("reorderSection moves dragged section before/after target immutably", () => {
  const base = ["price", "supply", "flow", "redemptions", "detail"];

  // Move detail to the top (before price)
  const movedUp = reorderSection(base, "detail", "price", "before");
  assert.deepEqual(movedUp, ["detail", "price", "supply", "flow", "redemptions"]);
  assert.deepEqual(base, ["price", "supply", "flow", "redemptions", "detail"]);

  // Move price after flow
  const movedDown = reorderSection(base, "price", "flow", "after");
  assert.deepEqual(movedDown, ["supply", "flow", "price", "redemptions", "detail"]);

  // Self-drop and unknown IDs are no-ops
  assert.deepEqual(reorderSection(base, "flow", "flow", "before"), base);
  assert.deepEqual(reorderSection(base, "unknown", "flow", "before"), base);
  assert.deepEqual(reorderSection(base, "flow", "unknown", "after"), base);
});

test("moveSectionByStep steps through visible sections cleanly and skips hidden ones", () => {
  const base = ["price", "supply", "flow", "redemptions", "detail"];
  const visibleNoRedemptions = ["price", "supply", "flow", "detail"];

  // Moving detail up when redemptions is hidden skips redemptions to sit before flow
  const stepUp = moveSectionByStep(base, "detail", -1, visibleNoRedemptions);
  assert.deepEqual(stepUp, ["price", "supply", "detail", "flow", "redemptions"]);

  // Moving flow down when redemptions is hidden skips redemptions to sit after detail
  const stepDown = moveSectionByStep(base, "flow", 1, visibleNoRedemptions);
  assert.deepEqual(stepDown, ["price", "supply", "redemptions", "detail", "flow"]);

  // Boundary clamps cleanly
  assert.deepEqual(moveSectionByStep(base, "price", -1, visibleNoRedemptions), base);
  assert.deepEqual(moveSectionByStep(base, "detail", 1, visibleNoRedemptions), base);
});

function createFakeDomContainer(ids) {
  const children = [];
  const container = {
    get children() {
      return children;
    },
    insertBeforeCalls: [],
    insertBefore(node, refNode) {
      this.insertBeforeCalls.push({ id: node.id, refId: refNode ? refNode.id : null });
      const oldIdx = children.indexOf(node);
      if (oldIdx !== -1) children.splice(oldIdx, 1);
      if (refNode) {
        const refIdx = children.indexOf(refNode);
        children.splice(refIdx === -1 ? children.length : refIdx, 0, node);
      } else {
        children.push(node);
      }
      node.parentNode = container;
      for (let i = 0; i < children.length; i++) {
        children[i].nextSibling = children[i + 1] || null;
      }
    },
  };
  const nodes = {};
  for (const id of ids) {
    const node = { id, parentNode: null, nextSibling: null };
    nodes[id] = node;
    container.insertBefore(node, null);
  }
  container.insertBeforeCalls.length = 0;
  return { container, nodes };
}

test("syncContainerOrder avoids unnecessary DOM mutations and moves only the dragged node", () => {
  const { container, nodes } = createFakeDomContainer(["price", "supply", "flow", "detail"]);

  // Already ordered -> 0 insertBefore calls
  const noOps = syncContainerOrder(
    container,
    [nodes.price, nodes.supply, nodes.flow, nodes.detail]
  );
  assert.equal(noOps, 0);
  assert.equal(container.insertBeforeCalls.length, 0);

  // Move detail up before supply -> exactly 1 insertBefore call
  const movesUp = syncContainerOrder(
    container,
    [nodes.price, nodes.detail, nodes.supply, nodes.flow],
    nodes.detail
  );
  assert.equal(movesUp, 1);
  assert.equal(container.insertBeforeCalls.length, 1);
  assert.deepEqual(
    container.children.map((n) => n.id),
    ["price", "detail", "supply", "flow"]
  );

  // Move price down to the end -> exactly 1 insertBefore call
  container.insertBeforeCalls.length = 0;
  const movesDown = syncContainerOrder(
    container,
    [nodes.detail, nodes.supply, nodes.flow, nodes.price],
    nodes.price
  );
  assert.equal(movesDown, 1);
  assert.equal(container.insertBeforeCalls.length, 1);
  assert.deepEqual(
    container.children.map((n) => n.id),
    ["detail", "supply", "flow", "price"]
  );

  // Arbitrary permutation without movedNode reconciles cleanly
  container.insertBeforeCalls.length = 0;
  syncContainerOrder(container, [nodes.flow, nodes.price, nodes.detail, nodes.supply]);
  assert.deepEqual(
    container.children.map((n) => n.id),
    ["flow", "price", "detail", "supply"]
  );
});

test("styles.css disables CSS scroll anchoring on sections stack and panels", () => {
  const css = fs.readFileSync(STYLES_CSS_PATH, "utf8");
  assert.match(css, /\.sections-stack\s*\{[^}]*overflow-anchor:\s*none;/);
  assert.match(css, /\.collapsible-panel[\s\S]*?overflow-anchor:\s*none;/);
});
