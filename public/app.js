// Main UI controller for TokenFlow DeFi Dashboard.

import { CHAIN, TOKENS, BUCKETS } from "./registry.js";
import {
  collapseTransfersToFlows,
  filterFlows,
  buildSankeyData,
  computeKpis,
  buildTimelineBuckets,
  buildSupplyDistribution,
  pairApxUsdcRedemptions,
  extractExecutionPrice,
} from "./flow-engine.js";
import {
  loadTokenSnapshot,
  fetchCustomTokenMeta,
  loadApxRedemptions,
  fetchTxReceiptLogsBatch,
  loadDexPriceHistory,
} from "./rpc.js";
import { renderSankey } from "./sankey.js";
import { renderTimeline } from "./timeline.js";
import { renderPriceChart, computePriceStats } from "./price-chart.js";
import {
  AUTO_REFRESH_INTERVAL_MS,
  formatCountdown,
  createAutoRefreshController,
} from "./auto-refresh.js";
import {
  DEFAULT_SECTION_ORDER,
  loadSectionStates,
  saveSectionStates,
  setSectionState,
  toggleSectionState,
  loadSectionOrder,
  saveSectionOrder,
  isDefaultSectionOrder,
  reorderSection,
  moveSectionByStep,
  syncContainerOrder,
} from "./sections.js";
import {
  shortAddr,
  formatCompactUsd,
  formatExactUsd,
  formatCompactTokens,
  formatExactTokens,
  formatPct,
  formatDexPrice,
  formatTimestampArg,
  formatRelativeTime,
  escapeHtml,
} from "./format.js";
import {
  loadLang,
  saveLang,
  normalizeLang,
  t,
  isCustomToken,
  getTokenSubtitle,
  getBucketLabels,
  translateEntityKind,
  translateActionLabel,
} from "./i18n.js";

const CUSTOM_TOKENS_KEY = "tokenflow.customTokens.v1";
const AUTO_REFRESH_KEY = "tokenflow.autoRefresh.v1";

function loadSavedAutoRefresh() {
  try {
    return localStorage.getItem(AUTO_REFRESH_KEY) !== "0";
  } catch {
    return true;
  }
}

const state = {
  lang: loadLang(),
  tokens: loadTokenCatalog(),
  tokenId: "apyUSD",
  hours: 24,
  minUsd: 10_000,
  flowMode: "net",
  defiOnly: true,
  activeBucket: null,
  activeLinkKey: null,
  activeTab: "moves",
  actionGroup: "all",
  search: "",
  sortBy: "time",
  showLimit: 100,
  redemptionMinApx: 250_000,
  redemptionsData: null,
  // Collapsible & reorderable section states (persisted in localStorage)
  sections: loadSectionStates(),
  sectionOrder: loadSectionOrder(),
  // Independent DEX Price Chart state
  priceRange: "7d",
  apyQuote: "USDC", // "USDC" | "apxUSD"
  priceSeries: null,
  priceLoading: false,
  priceError: null,
  priceYDomain: null,
  priceYDomainKey: null,
  loading: false,
  snapshot: null,
  collapsed: null,
};

const $ = (id) => document.getElementById(id);

function loadTokenCatalog() {
  const catalog = { ...TOKENS };
  try {
    const saved = JSON.parse(localStorage.getItem(CUSTOM_TOKENS_KEY) || "[]");
    for (const t of saved) {
      if (t?.id && t?.address && t?.symbol) catalog[t.id] = t;
    }
  } catch {
    // ignore storage errors
  }
  return catalog;
}

function saveCustomToken(token) {
  state.tokens[token.id] = token;
  try {
    const customs = Object.values(state.tokens).filter((t) => t.isCustom);
    localStorage.setItem(CUSTOM_TOKENS_KEY, JSON.stringify(customs));
  } catch {
    // ignore storage errors
  }
}

function parseInitialHash() {
  const hash = window.location.hash.replace(/^#/, "");
  if (!hash) return;
  const [tok, win] = hash.split("/");
  if (tok && state.tokens[tok]) state.tokenId = tok;
  const hNum = parseInt(win, 10);
  if ([6, 24, 72, 168].includes(hNum)) state.hours = hNum;
}

function syncHash() {
  const next = `#${state.tokenId}/${state.hours}h`;
  if (window.location.hash !== next) {
    history.replaceState(null, "", next);
  }
}

function currentToken() {
  return state.tokens[state.tokenId] || state.tokens.apyUSD;
}

function windowLabel(hours) {
  if (hours === 6) return "6h";
  if (hours === 24) return "24h";
  if (hours === 72) return "3d";
  if (hours === 168) return "7d";
  return `${hours}h`;
}

let loadSeq = 0;
let priceSeq = 0;
let chartSeq = 0;
let priceChartCtrl = null;
const execPriceByFlowId = new Map(); // flow.id -> result | null (cached per flow leg)

function tr(key, vars = null) {
  return t(key, vars, state.lang);
}

let lastStatusKey = null;
let lastStatusVars = null;
let lastStatusKind = "ok";

function renderTokenSubtitle(token) {
  const el = $("tokenSubtitle");
  if (!el) return;
  if (isCustomToken(token) && token?.address) {
    const addr = String(token.address).toLowerCase();
    const href = `${CHAIN.explorer}/token/${addr}`;
    el.innerHTML =
      `${escapeHtml(tr("customTokenPrefix"))} · ` +
      `<a class="inline-link token-addr-link" href="${escapeHtml(href)}" target="_blank" rel="noopener">${escapeHtml(addr)} ↗</a>`;
    return;
  }
  el.textContent = getTokenSubtitle(token, state.lang);
}

function applyStaticI18n() {
  const lang = state.lang;
  document.documentElement.lang = lang;
  document.title = t("pageTitle", null, lang);

  document.querySelectorAll("[data-i18n]").forEach((el) => {
    const key = el.getAttribute("data-i18n");
    if (key) el.textContent = t(key, null, lang);
  });
  document.querySelectorAll("[data-i18n-html]").forEach((el) => {
    const key = el.getAttribute("data-i18n-html");
    if (key) el.innerHTML = t(key, null, lang);
  });
  document.querySelectorAll("[data-i18n-title]").forEach((el) => {
    const key = el.getAttribute("data-i18n-title");
    if (key) el.title = t(key, null, lang);
  });
  document.querySelectorAll("[data-i18n-aria]").forEach((el) => {
    const key = el.getAttribute("data-i18n-aria");
    if (key) el.setAttribute("aria-label", t(key, null, lang));
  });
  document.querySelectorAll("[data-i18n-placeholder]").forEach((el) => {
    const key = el.getAttribute("data-i18n-placeholder");
    if (key) el.placeholder = t(key, null, lang);
  });

  const langGroup = $("langGroup");
  if (langGroup) {
    langGroup.querySelectorAll("[data-lang]").forEach((btn) => {
      const active = btn.dataset.lang === lang;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", String(active));
    });
  }

  const token = currentToken();
  renderTokenSubtitle(token);
  $("holderDeltaCol").textContent = t("colChange", { window: windowLabel(state.hours) }, lang);

  const blockEl = $("blockBadge");
  if (blockEl) {
    blockEl.textContent = state.snapshot?.latestBlock
      ? `${t("blockLabel", null, lang)} #${state.snapshot.latestBlock.toLocaleString("en-US")}`
      : `${t("blockLabel", null, lang)} —`;
  }

  syncAllSectionsChrome();
  updateAutoRefreshUi(autoRefresh.getState());

  if (state.snapshot && state.collapsed) {
    const { rawTransferCount, flashLoanTxCount, collapsedHopsCount } = state.collapsed.stats;
    setStatus(buildSnapshotStatusText(token, rawTransferCount, collapsedHopsCount, flashLoanTxCount, state.snapshot.fromCache), "ok");
  } else if (lastStatusKey) {
    setStatus(t(lastStatusKey, lastStatusVars, lang), lastStatusKind);
  }
}

function buildSnapshotStatusText(token, rawTransferCount, collapsedHopsCount, flashLoanTxCount, fromCache) {
  const numLocale = state.lang === "es" ? "es-AR" : "en-US";
  return (
    `${token.symbol} · ${tr("statusTransfersAnalyzed", { count: rawTransferCount.toLocaleString(numLocale) })}` +
    (collapsedHopsCount ? ` · ${tr("statusHopsCollapsed", { count: collapsedHopsCount })}` : "") +
    (flashLoanTxCount ? ` · ${tr("statusFlashLoans", { count: flashLoanTxCount })}` : "") +
    (fromCache ? tr("statusCache") : "")
  );
}

function setLanguage(lang) {
  const next = normalizeLang(lang);
  if (next === state.lang) return;
  state.lang = saveLang(next);
  applyStaticI18n();
  renderTokenSwitcher();
  syncPricePanelChrome();
  if (state.snapshot && state.collapsed) {
    renderAll();
  } else {
    renderPricePanel();
  }
}

function updateAutoRefreshUi(arState) {
  const btn = $("autoRefreshBtn");
  const label = $("autoRefreshLabel");
  if (!btn || !label) return;

  btn.classList.toggle("is-active", arState.enabled && !arState.paused);
  btn.classList.toggle("is-paused", arState.enabled && arState.paused);
  btn.setAttribute("aria-pressed", String(arState.enabled));

  if (!arState.enabled) {
    label.textContent = tr("autoOff");
    btn.title = tr("autoTitleOff");
  } else if (arState.busy) {
    label.textContent = tr("autoBusy");
    btn.title = tr("autoTitleBusy");
  } else if (arState.paused) {
    label.textContent = tr("autoPaused");
    btn.title = tr("autoTitlePaused");
  } else {
    label.textContent = `Auto ${formatCountdown(arState.remainingMs)}`;
    btn.title = tr("autoTitleOn");
  }
}

const autoRefresh = createAutoRefreshController({
  intervalMs: AUTO_REFRESH_INTERVAL_MS,
  enabled: loadSavedAutoRefresh(),
  isHiddenFn: () => document.hidden,
  isBusyFn: () => state.loading || state.priceLoading,
  onRefresh: () => {
    loadAndRender({ forceRefresh: true });
    if (isSectionExpanded("price")) loadAndRenderPriceChart({ forceRefresh: true });
  },
  onTick: updateAutoRefreshUi,
});

const SECTION_DOM = {
  price: {
    panel: "priceSection",
    toggle: "priceToggleBar",
    body: "priceChartBody",
    hint: "priceToggleHint",
  },
  supply: {
    panel: "supplySection",
    toggle: "supplyToggleBar",
    body: "supplySectionBody",
    hint: "supplyToggleHint",
  },
  flow: {
    panel: "flowSection",
    toggle: "flowToggleBar",
    body: "flowSectionBody",
    hint: "flowToggleHint",
  },
  redemptions: {
    panel: "redemptionsSection",
    toggle: "redemptionsToggleBar",
    body: "redemptionsSectionBody",
    hint: "redemptionsToggleHint",
  },
  detail: {
    panel: "detailSection",
    toggle: "detailToggleBar",
    body: "detailSectionBody",
    hint: "detailToggleHint",
  },
};

function isSectionExpanded(id) {
  return Boolean(state.sections[id]);
}

function syncSectionChrome(id) {
  const dom = SECTION_DOM[id];
  if (!dom) return;
  const expanded = isSectionExpanded(id);
  const panel = $(dom.panel);
  const toggleBar = $(dom.toggle);
  const body = $(dom.body);
  const hint = $(dom.hint);
  if (panel) panel.classList.toggle("is-expanded", expanded);
  if (toggleBar) toggleBar.setAttribute("aria-expanded", String(expanded));
  if (body) body.hidden = !expanded;
  if (hint) hint.textContent = expanded ? tr("collapse") : tr("expand");
}

function syncAllSectionsChrome() {
  for (const id of Object.keys(SECTION_DOM)) {
    syncSectionChrome(id);
  }
}

function setSectionExpanded(id, expanded) {
  state.sections = setSectionState(state.sections, id, expanded);
  saveSectionStates(state.sections);
  syncSectionChrome(id);

  if (id === "price" && isSectionExpanded("price")) {
    const token = currentToken();
    const quote = effectivePriceQuote(token);
    const s = state.priceSeries;
    if (!s || s.tokenId !== token.id || s.quote !== quote || s.rangeId !== state.priceRange) {
      loadAndRenderPriceChart();
    } else {
      renderPricePanel();
    }
  }
}

function toggleSection(id) {
  const next = toggleSectionState(state.sections, id);
  setSectionExpanded(id, next[id]);
}

let scrollRestoreRafId = null;

function restoreScrollPosition(x, y) {
  if (window.scrollX !== x || window.scrollY !== y) {
    window.scrollTo(x, y);
  }
  if (scrollRestoreRafId !== null) {
    cancelAnimationFrame(scrollRestoreRafId);
  }
  scrollRestoreRafId = requestAnimationFrame(() => {
    scrollRestoreRafId = null;
    if (window.scrollX !== x || window.scrollY !== y) {
      window.scrollTo(x, y);
    }
  });
}

function applySectionOrder({ movedId = null, preserveScroll = false } = {}) {
  const stack = $("sectionsStack");
  if (!stack) return;

  const prevX = preserveScroll ? window.scrollX : 0;
  const prevY = preserveScroll ? window.scrollY : 0;
  if (preserveScroll) {
    stack.style.minHeight = `${stack.offsetHeight}px`;
  }

  const desiredPanels = [];
  for (const id of state.sectionOrder) {
    const dom = SECTION_DOM[id];
    const panel = dom ? $(dom.panel) : null;
    if (panel) desiredPanels.push(panel);
  }
  const movedPanel = movedId ? $(SECTION_DOM[movedId]?.panel) : null;
  syncContainerOrder(stack, desiredPanels, movedPanel);

  const resetBtn = $("resetOrderBtn");
  if (resetBtn) {
    resetBtn.hidden = isDefaultSectionOrder(state.sectionOrder);
  }

  if (preserveScroll) {
    stack.style.minHeight = "";
    restoreScrollPosition(prevX, prevY);
  }
}

function commitSectionOrder(nextOrder, { movedId = null, preserveScroll = true } = {}) {
  state.sectionOrder = saveSectionOrder(nextOrder);
  applySectionOrder({ movedId, preserveScroll });
}

function getVisibleSectionIds() {
  return state.sectionOrder.filter((id) => {
    const dom = SECTION_DOM[id];
    const panel = dom ? $(dom.panel) : null;
    return Boolean(panel && !panel.hidden);
  });
}

function bindSectionDragAndDrop() {
  const stack = $("sectionsStack");
  if (!stack) return;

  let draggedId = null;
  let dropTargetId = null;
  let dropPosition = null;
  let pendingDragEndScroll = null;

  function clearDropIndicators() {
    draggedId = null;
    dropTargetId = null;
    dropPosition = null;
    for (const dom of Object.values(SECTION_DOM)) {
      const panel = $(dom.panel);
      if (panel) panel.classList.remove("is-dragging", "is-drop-before", "is-drop-after");
    }
  }

  function setDropTarget(targetId, position) {
    if (dropTargetId === targetId && dropPosition === position) return;
    for (const dom of Object.values(SECTION_DOM)) {
      const panel = $(dom.panel);
      if (panel) panel.classList.remove("is-drop-before", "is-drop-after");
    }
    dropTargetId = targetId;
    dropPosition = position;
    if (targetId && position) {
      const targetPanel = $(SECTION_DOM[targetId]?.panel);
      if (targetPanel) {
        targetPanel.classList.add(position === "after" ? "is-drop-after" : "is-drop-before");
      }
    }
  }

  function computeDropPosition(panel, clientY) {
    const rect = panel.getBoundingClientRect();
    return clientY < rect.top + rect.height / 2 ? "before" : "after";
  }

  function commitActiveDrop() {
    if (draggedId && dropTargetId && draggedId !== dropTargetId) {
      pendingDragEndScroll = { x: window.scrollX, y: window.scrollY };
      const nextOrder = reorderSection(
        state.sectionOrder,
        draggedId,
        dropTargetId,
        dropPosition || "before"
      );
      commitSectionOrder(nextOrder, { movedId: draggedId, preserveScroll: true });
    }
    clearDropIndicators();
  }

  for (const [id, dom] of Object.entries(SECTION_DOM)) {
    const panel = $(dom.panel);
    const toggleBar = $(dom.toggle);
    if (!panel || !toggleBar) continue;

    // Desktop HTML5 Drag & Drop on section header (with compact header drag ghost)
    toggleBar.addEventListener("dragstart", (e) => {
      if (e.target.closest("a")) {
        e.preventDefault();
        return;
      }
      if (document.activeElement instanceof HTMLElement && stack.contains(document.activeElement)) {
        document.activeElement.blur();
      }
      draggedId = id;
      pendingDragEndScroll = null;
      panel.classList.add("is-dragging");
      if (e.dataTransfer) {
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", id);
        if (typeof e.dataTransfer.setDragImage === "function") {
          const rect = toggleBar.getBoundingClientRect();
          const offX = Math.max(0, Math.min(rect.width - 10, (e.clientX || rect.left + 20) - rect.left));
          const offY = Math.max(0, Math.min(rect.height - 4, (e.clientY || rect.top + 20) - rect.top));
          e.dataTransfer.setDragImage(toggleBar, offX, offY);
        }
      }
    });

    toggleBar.addEventListener("dragend", () => {
      const savedScroll = pendingDragEndScroll;
      pendingDragEndScroll = null;
      clearDropIndicators();
      if (savedScroll) {
        restoreScrollPosition(savedScroll.x, savedScroll.y);
      }
    });

    panel.addEventListener("dragover", (e) => {
      if (!draggedId || draggedId === id) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
      setDropTarget(id, computeDropPosition(panel, e.clientY));
    });

    panel.addEventListener("drop", (e) => {
      if (!draggedId) return;
      e.preventDefault();
      e.stopPropagation();
      if (draggedId !== id) {
        setDropTarget(id, computeDropPosition(panel, e.clientY));
      }
      commitActiveDrop();
    });

    // Touch Drag & Drop + Keyboard ArrowUp/ArrowDown on the grip handle
    const handle = toggleBar.querySelector(`[data-section-drag="${id}"]`);
    if (handle) {
      handle.addEventListener("touchstart", (e) => {
        if (e.touches.length !== 1) return;
        draggedId = id;
        pendingDragEndScroll = null;
        panel.classList.add("is-dragging");
      });

      handle.addEventListener(
        "touchmove",
        (e) => {
          if (!draggedId || !e.touches[0]) return;
          e.preventDefault();
          const t = e.touches[0];
          const hovered = document.elementFromPoint(t.clientX, t.clientY)?.closest(".collapsible-panel");
          const targetId = hovered?.dataset?.section;
          if (targetId && targetId !== draggedId && SECTION_DOM[targetId]) {
            setDropTarget(targetId, computeDropPosition(hovered, t.clientY));
          } else if (hovered?.dataset?.section === draggedId) {
            setDropTarget(null, null);
          }
        },
        { passive: false }
      );

      handle.addEventListener("touchend", () => {
        commitActiveDrop();
        pendingDragEndScroll = null;
      });
      handle.addEventListener("touchcancel", () => {
        pendingDragEndScroll = null;
        clearDropIndicators();
      });

      handle.addEventListener("keydown", (e) => {
        if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
        e.preventDefault();
        const delta = e.key === "ArrowUp" ? -1 : 1;
        const nextOrder = moveSectionByStep(state.sectionOrder, id, delta, getVisibleSectionIds());
        commitSectionOrder(nextOrder, { movedId: id, preserveScroll: true });
        handle.focus({ preventScroll: true });
        panel.scrollIntoView({ block: "nearest" });
      });
    }
  }

  // Allow dropping in the vertical gap between panels
  stack.addEventListener("dragover", (e) => {
    if (!draggedId) return;
    e.preventDefault();
    if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
  });

  stack.addEventListener("drop", (e) => {
    if (!draggedId) return;
    e.preventDefault();
    commitActiveDrop();
  });

  $("resetOrderBtn")?.addEventListener("click", () => {
    commitSectionOrder([...DEFAULT_SECTION_ORDER], { preserveScroll: true });
  });
}

function effectivePriceQuote(token) {
  if (token.id === "apyUSD") return state.apyQuote === "apxUSD" ? "apxUSD" : "USDC";
  if (token.id === "apxUSD") return "USDC";
  return "USD";
}

function syncPricePanelChrome() {
  const token = currentToken();
  const quote = effectivePriceQuote(token);
  const quoteWrap = $("priceQuoteWrap");

  syncSectionChrome("price");

  $("pricePairLabel").textContent = `${token.symbol} / ${quote}`;
  quoteWrap.hidden = token.id !== "apyUSD";

  $("priceQuoteGroup")
    .querySelectorAll(".pill")
    .forEach((p) => p.classList.toggle("is-active", p.dataset.quote === state.apyQuote));
  $("priceRangeGroup")
    .querySelectorAll(".pill")
    .forEach((p) => p.classList.toggle("is-active", p.dataset.range === state.priceRange));

  renderPriceHeaderSpot(token, quote);
}

function renderPriceHeaderSpot(token, quote) {
  const spotEl = $("priceSpotBadge");
  const chgEl = $("priceChangeBadge");
  const s = state.priceSeries;
  const matchesSeries =
    s && s.tokenId === token.id && s.quote === quote && s.rangeId === state.priceRange && s.points?.length >= 2;

  if (matchesSeries) {
    const stats = computePriceStats(s.points);
    spotEl.textContent = formatDexPrice(stats.last, quote);
    const sign = stats.changePct > 0 ? "+" : stats.changePct < 0 ? "−" : "";
    chgEl.textContent = `${sign}${Math.abs(stats.changePct).toFixed(2)}% (${s.rangeId})`;
    chgEl.className = `price-change-pill ${stats.changePct > 0.02 ? "is-pos" : stats.changePct < -0.02 ? "is-neg" : "is-flat"}`;
    chgEl.hidden = false;
    return;
  }

  // Fallback to live spot price already fetched in snapshot (zero extra requests while collapsed)
  const snap = state.snapshot?.token?.id === token.id ? state.snapshot : null;
  let spotVal = null;
  if (snap) {
    if (token.id === "apxUSD") {
      spotVal = snap.dexSpot?.usdc ?? snap.dexSpot?.usd ?? snap.priceUsd;
    } else if (token.id === "apyUSD") {
      spotVal = quote === "apxUSD" ? snap.dexSpot?.apx ?? null : snap.dexSpot?.usd ?? null;
    } else {
      spotVal = snap.dexSpot?.usd ?? snap.priceUsd;
    }
  }
  spotEl.textContent = Number.isFinite(spotVal) && spotVal > 0 ? formatDexPrice(spotVal, quote) : "—";
  chgEl.hidden = true;
}

function getPriceRefLine(token, quote) {
  if (token.id === "apxUSD" && quote === "USDC") {
    return { value: 1.0, label: "Peg" };
  }
  if (
    token.id === "apyUSD" &&
    quote === "apxUSD" &&
    state.snapshot?.token?.id === "apyUSD" &&
    Number.isFinite(state.snapshot.sharePrice) &&
    state.snapshot.sharePrice > 0
  ) {
    return { value: state.snapshot.sharePrice, label: "Fair NAV" };
  }
  return null;
}

function priceSeriesKey(token, quote, rangeId) {
  return `${token.id}:${quote}:${rangeId}`;
}

function syncPriceYResetBtn() {
  const btn = $("priceYResetBtn");
  if (btn) btn.hidden = !state.priceYDomain;
}

function resetPriceYDomain() {
  state.priceYDomain = null;
  state.priceYDomainKey = null;
  syncPriceYResetBtn();
}

function renderPricePanel() {
  const token = currentToken();
  const quote = effectivePriceQuote(token);
  syncPricePanelChrome();
  if (!isSectionExpanded("price")) return;

  const container = $("priceChartContainer");
  const lowEl = $("priceStatLow");
  const highEl = $("priceStatHigh");
  const refWrap = $("priceStatRefWrap");
  const refLabel = $("priceStatRefLabel");
  const refVal = $("priceStatRefVal");
  const srcChip = $("priceSourceChip");

  if (state.priceLoading) {
    priceChartCtrl = null;
    $("priceYResetBtn").hidden = true;
    container.innerHTML = `<div class="price-empty">${escapeHtml(tr("priceLoading", { symbol: token.symbol, quote, range: state.priceRange }))}</div>`;
    lowEl.textContent = "—";
    highEl.textContent = "—";
    refWrap.hidden = true;
    return;
  }

  if (state.priceError) {
    priceChartCtrl = null;
    $("priceYResetBtn").hidden = true;
    container.innerHTML = `<div class="price-empty">${escapeHtml(state.priceError)}</div>`;
    lowEl.textContent = "—";
    highEl.textContent = "—";
    refWrap.hidden = true;
    return;
  }

  const s = state.priceSeries;
  if (!s || s.tokenId !== token.id || s.quote !== quote || s.rangeId !== state.priceRange) {
    return;
  }

  const stats = computePriceStats(s.points);
  const refLine = getPriceRefLine(token, quote);

  if (stats) {
    lowEl.textContent = formatDexPrice(stats.min);
    highEl.textContent = formatDexPrice(stats.max);
    if (refLine && refLine.value > 0) {
      const diffPct = ((stats.last - refLine.value) / refLine.value) * 100;
      const sign = diffPct > 0 ? "+" : diffPct < 0 ? "−" : "";
      const cls = diffPct < -0.05 ? "c-bear" : diffPct > 0.05 ? "c-bull" : "c-muted";
      refLabel.textContent = `vs ${refLine.label}`;
      refVal.innerHTML = `<span class="${cls}">${sign}${Math.abs(diffPct).toFixed(2)}%</span>`;
      refVal.title = `${refLine.label}: ${formatDexPrice(refLine.value, quote)}`;
      refWrap.hidden = false;
    } else {
      refWrap.hidden = true;
    }
  } else {
    lowEl.textContent = "—";
    highEl.textContent = "—";
    refWrap.hidden = true;
  }

  srcChip.textContent = s.source || "DEX";
  if (s.poolUrl) {
    srcChip.href = s.poolUrl;
    srcChip.style.pointerEvents = "";
  } else {
    srcChip.removeAttribute("href");
    srcChip.style.pointerEvents = "none";
  }

  const seriesKey = priceSeriesKey(token, quote, state.priceRange);
  if (state.priceYDomainKey !== seriesKey) {
    state.priceYDomain = null;
    state.priceYDomainKey = null;
  }

  priceChartCtrl = renderPriceChart(container, s, {
    quote,
    rangeId: state.priceRange,
    refLine,
    tooltipEl: $("priceTooltip"),
    accent: token.accent || "#38bdf8",
    yDomain: state.priceYDomain,
    lang: state.lang,
    onYDomainChange: (dom) => {
      state.priceYDomain = dom;
      state.priceYDomainKey = dom ? seriesKey : null;
      syncPriceYResetBtn();
    },
  });
  syncPriceYResetBtn();
}

async function loadAndRenderPriceChart({ forceRefresh = false } = {}) {
  const mySeq = ++chartSeq;
  const token = currentToken();
  const quote = effectivePriceQuote(token);
  const rangeId = state.priceRange;

  state.priceLoading = true;
  state.priceError = null;
  renderPricePanel();

  try {
    const topPoolAddress =
      state.snapshot?.token?.id === token.id ? state.snapshot?.dexSpot?.topPoolAddress : null;
    const series = await loadDexPriceHistory(token, {
      rangeId,
      quote,
      topPoolAddress,
      forceRefresh,
    });
    if (mySeq !== chartSeq || token.id !== state.tokenId || rangeId !== state.priceRange || quote !== effectivePriceQuote(currentToken())) {
      return;
    }
    state.priceSeries = series;
    state.priceLoading = false;
    renderPricePanel();
  } catch (err) {
    if (mySeq !== chartSeq) return;
    console.error(err);
    state.priceLoading = false;
    state.priceError = tr("priceLoadError", { err: err?.message || err });
    renderPricePanel();
  }
}

function setStatus(text, kind = "ok", key = null, vars = null) {
  lastStatusKey = key;
  lastStatusVars = vars;
  lastStatusKind = kind;
  $("statusText").textContent = text;
  const dot = $("statusDot");
  dot.classList.toggle("is-loading", kind === "loading");
  dot.classList.toggle("is-error", kind === "error");
  const btn = $("refreshBtn");
  btn.classList.toggle("is-loading", kind === "loading");
  btn.disabled = kind === "loading";
}

function setError(msg) {
  const el = $("errorBanner");
  if (!msg) {
    el.hidden = true;
    el.textContent = "";
  } else {
    el.hidden = false;
    el.textContent = msg;
  }
}

function renderTokenSwitcher() {
  const wrap = $("tokenSwitcher");
  wrap.innerHTML = "";
  for (const tok of Object.values(state.tokens)) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `token-btn${tok.id === state.tokenId ? " is-active" : ""}`;
    btn.setAttribute("role", "tab");
    btn.setAttribute("aria-selected", String(tok.id === state.tokenId));
    btn.innerHTML = `<span class="token-dot" style="background:${tok.accent || "#38bdf8"}"></span>${escapeHtml(tok.symbol)}`;
    btn.addEventListener("click", () => {
      if (state.tokenId === tok.id) return;
      state.tokenId = tok.id;
      state.activeBucket = null;
      state.activeLinkKey = null;
      state.showLimit = 100;
      state.priceSeries = null;
      state.priceError = null;
      resetPriceYDomain();
      renderTokenSwitcher();
      syncPricePanelChrome();
      loadAndRender();
      if (isSectionExpanded("price")) loadAndRenderPriceChart();
    });
    wrap.appendChild(btn);
  }

  const addBtn = document.createElement("button");
  addBtn.type = "button";
  addBtn.className = "token-btn token-btn-add";
  addBtn.title = tr("addTokenTitle");
  addBtn.textContent = "+ ERC-20";
  addBtn.addEventListener("click", openCustomModal);
  wrap.appendChild(addBtn);
}

async function loadAndRender({ forceRefresh = false } = {}) {
  const mySeq = ++loadSeq;
  const token = currentToken();
  syncHash();
  renderTokenSubtitle(token);
  $("flowTokenLabel").textContent = token.symbol;
  $("tokenExplorerLink").href = `${CHAIN.explorer}/token/${token.address}`;
  $("holderDeltaCol").textContent = tr("colChange", { window: windowLabel(state.hours) });
  $("kpiDexWindow").textContent = windowLabel(state.hours);

  setError(null);
  state.loading = true;
  autoRefresh.markRefreshed();
  setStatus(
    tr("statusQuerying", { symbol: token.symbol, window: windowLabel(state.hours) }),
    "loading",
    "statusQuerying",
    { symbol: token.symbol, window: windowLabel(state.hours) }
  );

  try {
    const [snapshot, redemptions] = await Promise.all([
      loadTokenSnapshot(token, state.hours, {
        forceRefresh,
        onStatus: (msg) => {
          if (mySeq === loadSeq) setStatus(msg, "loading");
        },
      }),
      token.id === "apxUSD"
        ? loadApxRedemptions({ forceRefresh }).catch(() => null)
        : Promise.resolve(null),
    ]);

    // Guard against stale async responses if user switched token/window or clicked refresh again
    if (mySeq !== loadSeq || token.id !== state.tokenId || snapshot.hours !== state.hours) return;

    state.snapshot = snapshot;
    if (token.id === "apxUSD" && redemptions) {
      state.redemptionsData = redemptions;
    }
    state.collapsed = collapseTransfersToFlows(snapshot.transfers, {
      priceUsd: snapshot.priceUsd,
      tokenId: token.id,
      dynamicEntities: snapshot.dynamicEntities,
    });

    $("blockBadge").textContent = `${tr("blockLabel")} #${snapshot.latestBlock.toLocaleString("en-US")}`;
    $("updatedBadge").textContent = formatTimestampArg(snapshot.latestTs);

    const { rawTransferCount, flashLoanTxCount, collapsedHopsCount } = state.collapsed.stats;
    setStatus(
      buildSnapshotStatusText(token, rawTransferCount, collapsedHopsCount, flashLoanTxCount, snapshot.fromCache),
      "ok"
    );

    renderAll();
  } catch (err) {
    if (mySeq !== loadSeq) return;
    console.error(err);
    setStatus(tr("statusRpcError"), "error", "statusRpcError");
    setError(tr("errorLoadOnchain", { err: err?.message || err }));
  } finally {
    if (mySeq === loadSeq) {
      state.loading = false;
      autoRefresh.markRefreshed();
    }
  }
}

function renderAll() {
  if (!state.snapshot || !state.collapsed) return;
  const snap = state.snapshot;
  const token = snap.token;
  const allFlows = state.collapsed.flows;

  // Flows passing minimum USD threshold (for KPIs, Sankey & Timeline)
  const thresholdFlows = filterFlows(allFlows, { minUsd: state.minUsd });

  // Sankey uses thresholdFlows + defiOnly + mode (net/gross)
  const sankeyData = buildSankeyData(thresholdFlows, {
    mode: state.flowMode,
    defiOnly: state.defiOnly,
  });

  // Full bucket deltas (even below threshold) for accurate Supply card period changes
  const fullDeltas = buildSankeyData(allFlows, { mode: "gross", defiOnly: false }).bucketDeltas;

  const supply = buildSupplyDistribution({
    totalSupply: snap.totalSupply,
    priceUsd: snap.priceUsd,
    holders: snap.holders,
    bucketDeltas: fullDeltas,
    flows: allFlows,
    dynamicEntities: snap.dynamicEntities,
  });

  const kpis = computeKpis(thresholdFlows);

  // Table flows apply interactive Sankey/Supply filter + action chip + search
  const tableFlows = filterFlows(allFlows, {
    minUsd: state.minUsd,
    defiOnly: state.defiOnly && state.actionGroup !== "transfer",
    bucket: state.activeBucket,
    linkKey: state.activeLinkKey,
    actionGroup: state.actionGroup,
    search: state.search,
  });

  if (state.sortBy === "amount") {
    tableFlows.sort((a, b) => b.usdValue - a.usdValue || b.timestamp - a.timestamp);
  } else {
    tableFlows.sort((a, b) => b.timestamp - a.timestamp || b.usdValue - a.usdValue);
  }

  renderKpis(kpis, supply, snap);
  renderPricePanel();
  renderSupplySection(supply, token);
  renderActiveFilterBanner();

  renderSankey($("sankeyContainer"), sankeyData, {
    symbol: token.symbol,
    activeBucket: state.activeBucket,
    activeLinkKey: state.activeLinkKey,
    tooltipEl: $("sankeyTooltip"),
    lang: state.lang,
    onSelectBucket: (bucketId) => {
      state.activeLinkKey = null;
      state.activeBucket = bucketId;
      state.showLimit = 100;
      renderAll();
    },
    onSelectLink: (linkKey) => {
      state.activeBucket = null;
      state.activeLinkKey = linkKey;
      state.showLimit = 100;
      renderAll();
    },
  });

  const timelineFlows = state.activeBucket || state.activeLinkKey ? tableFlows : thresholdFlows;
  const bucketCount = state.hours <= 6 ? 12 : state.hours <= 24 ? 24 : state.hours <= 72 ? 18 : 28;
  const timelineBuckets = buildTimelineBuckets(timelineFlows, {
    fromTs: snap.fromTs,
    toTs: snap.latestTs,
    bucketCount,
  });
  renderTimeline($("timelineContainer"), timelineBuckets, {
    hours: state.hours,
    tooltipEl: $("timelineTooltip"),
    lang: state.lang,
  });

  renderMovesTable(tableFlows, token);
  renderHoldersTable(supply.topHolders, token);
  renderRedemptionsPanel(token);

  $("movesCount").textContent = String(tableFlows.length);
  $("holdersCount").textContent = String(supply.topHolders.length);
  $("detailMovesBadge").textContent =
    tableFlows.length === 1
      ? tr("movesBadgeOne", { count: tableFlows.length })
      : tr("movesBadgeMany", { count: tableFlows.length });
  $("detailHoldersBadge").textContent =
    supply.topHolders.length === 1
      ? tr("holdersBadgeOne", { count: supply.topHolders.length })
      : tr("holdersBadgeMany", { count: supply.topHolders.length });

  const flowSummaryEl = $("flowSummaryBadge");
  flowSummaryEl.textContent = `${state.flowMode === "net" ? tr("flowSummaryNet") : tr("flowSummaryGross")} · ${formatCompactUsd(sankeyData.totalDisplayedUsd)}`;
  flowSummaryEl.hidden = false;
  $("flowFilterBadge").hidden = !(state.activeBucket || state.activeLinkKey);

  $("footerStats").textContent = tr("footerStats", {
    symbol: token.symbol,
    supply: formatCompactTokens(snap.totalSupply),
    price: formatExactUsd(snap.priceUsd),
  });
}

function renderKpis(kpis, supply, snap) {
  const tok = snap.token;
  $("kpiSupplyUsd").textContent = formatCompactUsd(supply.totalSupplyUsd);
  $("kpiSupplyUsd").title = formatExactUsd(supply.totalSupplyUsd);
  $("kpiSupplyTokens").textContent = formatCompactTokens(supply.totalSupply, tok.symbol);
  $("kpiPriceMeta").textContent = snap.sharePrice
    ? `1 ${tok.symbol} = ${snap.sharePrice.toFixed(4)} ${tok.underlyingSymbol || "USD"}`
    : `${tr("kpiRef")} ${formatExactUsd(snap.priceUsd)}`;

  const dexEl = $("kpiDexNet");
  dexEl.textContent = formatCompactUsd(kpis.dexNetUsd, { signed: true });
  dexEl.title = formatExactUsd(kpis.dexNetUsd, { signed: true });
  dexEl.className = `kpi-value ${kpis.dexNetUsd > 0 ? "c-bull" : kpis.dexNetUsd < 0 ? "c-bear" : ""}`;
  $("kpiDexSplit").innerHTML =
    `<span class="c-bull">${escapeHtml(tr("kpiBuys"))} ${formatCompactUsd(kpis.dexBuyUsd)}</span> · ` +
    `<span class="c-bear">${escapeHtml(tr("kpiSells"))} ${formatCompactUsd(kpis.dexSellUsd)}</span>`;

  $("kpiDefiUsd").textContent = formatCompactUsd(supply.defiLockedTokens * snap.priceUsd);
  $("kpiDefiShare").textContent = tr("kpiOfSupply", { pct: formatPct(supply.defiLockedShare) });
  const pNet = kpis.protocolNetUsd;
  $("kpiDefiDelta").innerHTML =
    `${escapeHtml(tr("kpiNetProtocolFlow", { window: windowLabel(state.hours) }))} ` +
    `<strong class="${pNet >= 0 ? "c-bull" : "c-bear"}">${formatCompactUsd(pNet, { signed: true })}</strong>`;

  $("kpiThresholdLabel").textContent = state.minUsd > 0 ? `≥ ${formatCompactUsd(state.minUsd)}` : tr("minAll");
  $("kpiVolUsd").textContent = formatCompactUsd(kpis.totalVolumeUsd);
  $("kpiTxMeta").textContent = tr("kpiTxsFlows", { txs: kpis.txCount, events: kpis.eventCount });
}

function renderSupplySection(supply, token) {
  const summaryEl = $("supplySummaryBadge");
  const topEl = $("supplyTopBadge");
  summaryEl.textContent = tr("supplyInDefiBadge", { pct: formatPct(supply.defiLockedShare) });
  summaryEl.hidden = false;
  if (supply.segments.length) {
    const top = supply.segments[0];
    const topLabels = getBucketLabels(top.id, top, state.lang);
    topEl.textContent = `${topLabels.shortLabel} ${formatPct(top.share)}`;
    topEl.hidden = false;
  } else {
    topEl.hidden = true;
  }

  const bar = $("supplyBar");
  const cards = $("supplyCards");
  const tip = $("supplyTooltip");
  bar.innerHTML = "";
  cards.innerHTML = "";

  for (const seg of supply.segments) {
    const segLabels = getBucketLabels(seg.id, seg, state.lang);
    const pct = Math.max(0.4, seg.share * 100);
    const segEl = document.createElement("div");
    segEl.className = `supply-seg${state.activeBucket && state.activeBucket !== seg.id ? " is-dimmed" : ""}`;
    segEl.style.width = `${pct}%`;
    segEl.style.background = seg.color;
    segEl.setAttribute("title", `${segLabels.label}: ${formatCompactUsd(seg.usdValue)} (${formatPct(seg.share)})`);

    segEl.addEventListener("mousemove", (ev) => {
      const topList = seg.topEntities
        .slice(0, 3)
        .map((e) => `<span>${escapeHtml(e.label)}</span><strong>${formatCompactTokens(e.balance)}</strong>`)
        .join("");
      tip.innerHTML = `
        <div class="tip-title">${escapeHtml(segLabels.label)}</div>
        <div class="tip-grid">
          <span>${escapeHtml(tr("supplyTipCurrent"))}</span><strong>${formatExactUsd(seg.usdValue)}</strong>
          <span>${escapeHtml(tr("supplyTipTokens"))}</span><strong>${formatCompactTokens(seg.balance, token.symbol)}</strong>
          <span>${escapeHtml(tr("supplyTipShare"))}</span><strong>${formatPct(seg.share)}</strong>
          <span>${escapeHtml(tr("supplyTipChange", { window: windowLabel(state.hours) }))}</span><strong class="${seg.deltaUsd >= 0 ? "c-bull" : "c-bear"}">${formatCompactUsd(seg.deltaUsd, { signed: true })}</strong>
          ${topList}
        </div>
      `;
      tip.classList.add("is-visible");
      const rect = bar.parentElement.getBoundingClientRect();
      const relX = ev.clientX - rect.left;
      const tipW = tip.offsetWidth || 240;
      const left = relX + 12 + tipW > rect.width ? Math.max(4, relX - tipW - 12) : relX + 12;
      tip.style.transform = `translate(${Math.round(left)}px, 28px)`;
    });
    segEl.addEventListener("mouseleave", () => tip.classList.remove("is-visible"));
    segEl.addEventListener("click", () => toggleBucketFilter(seg.id));
    bar.appendChild(segEl);

    const card = document.createElement("button");
    card.type = "button";
    card.className = `supply-card${state.activeBucket === seg.id ? " is-active" : ""}`;
    const hasDelta = Math.abs(seg.deltaUsd) >= 500;
    const deltaHtml = hasDelta
      ? `<span class="delta-pill ${seg.deltaUsd > 0 ? "is-pos" : "is-neg"}">${formatCompactUsd(seg.deltaUsd, { signed: true })}</span>`
      : `<span class="c-muted">${escapeHtml(tr("supplyNoChange"))}</span>`;

    card.innerHTML = `
      <div class="supply-card-head">
        <span class="supply-card-name"><i class="swatch" style="background:${seg.color}"></i>${escapeHtml(segLabels.shortLabel)}</span>
        <span class="supply-card-pct">${formatPct(seg.share)}</span>
      </div>
      <div class="supply-card-val" title="${formatExactUsd(seg.usdValue)}">${formatCompactUsd(seg.usdValue)}</div>
      <div class="supply-card-meta">
        <span title="${formatExactTokens(seg.balance, token.symbol)}">${formatCompactTokens(seg.balance)}</span>
        ${deltaHtml}
      </div>
    `;
    card.addEventListener("click", () => toggleBucketFilter(seg.id));
    cards.appendChild(card);
  }
}

function toggleBucketFilter(bucketId) {
  state.activeLinkKey = null;
  state.activeBucket = state.activeBucket === bucketId ? null : bucketId;
  state.showLimit = 100;
  renderAll();
}

function renderActiveFilterBanner() {
  const bar = $("activeFilterBar");
  const txt = $("activeFilterText");
  if (state.activeLinkKey) {
    const [src, dst] = state.activeLinkKey.split("->");
    const srcLabel = getBucketLabels(src, BUCKETS[src], state.lang).label;
    const dstLabel = getBucketLabels(dst, BUCKETS[dst], state.lang).label;
    txt.textContent = tr("flowFilteringLink", { src: srcLabel, dst: dstLabel });
    bar.hidden = false;
  } else if (state.activeBucket) {
    const bucketLabel = getBucketLabels(state.activeBucket, BUCKETS[state.activeBucket], state.lang).label;
    txt.textContent = tr("flowFilteringBucket", { bucket: bucketLabel });
    bar.hidden = false;
  } else {
    bar.hidden = true;
  }
}

function formatExecPriceCell(flow, token) {
  if (flow.action !== "dex_buy" && flow.action !== "dex_sell") {
    return `<span class="c-muted">—</span>`;
  }
  if (!execPriceByFlowId.has(flow.id)) {
    return `<span class="c-muted" title="${escapeHtml(tr("execPricePending"))}">…</span>`;
  }
  const info = execPriceByFlowId.get(flow.id);
  if (!info) return `<span class="c-muted">—</span>`;
  if (info.kind === "lp") {
    const lpLabel = translateActionLabel(info.label, state.lang);
    return `<span class="lp-pill" title="${escapeHtml(tr("execPriceLpTitle", { quote: formatCompactTokens(info.quoteAmount, info.quoteSymbol) }))}">${escapeHtml(lpLabel)}</span>`;
  }
  const priceStr = `${info.price.toFixed(4)} ${escapeHtml(info.quoteSymbol)}`;
  const tip = `${formatExactTokens(info.quoteAmount, info.quoteSymbol)} / ${formatExactTokens(flow.amount, token.symbol)}`;
  let subHtml = "";
  if (Number.isFinite(info.diffPct)) {
    const sign = info.diffPct > 0 ? "+" : "−";
    const cls = info.diffPct < -0.05 ? "c-bear" : info.diffPct > 0.05 ? "c-bull" : "c-muted";
    const refTag = token.priceMode === "erc4626" ? tr("execPriceFairTag") : "";
    subHtml = `<span class="price-sub ${cls}">${sign}${Math.abs(info.diffPct).toFixed(2)}%${refTag}</span>`;
  }
  return `<div class="price-main" title="${escapeHtml(tip)}">${priceStr}</div>${subHtml}`;
}

async function enrichVisibleDexPrices(slice, snap) {
  const token = snap.token;
  const needed = slice.filter(
    (f) => (f.action === "dex_buy" || f.action === "dex_sell") && !execPriceByFlowId.has(f.id)
  );
  if (!needed.length) return;

  const myPriceSeq = ++priceSeq;
  const txHashes = [...new Set(needed.map((f) => f.txHash))];
  const logsByTx = await fetchTxReceiptLogsBatch(txHashes);

  const refPrice =
    token.priceMode === "erc4626" && Number.isFinite(snap.sharePrice)
      ? snap.sharePrice
      : token.priceMode === "peg_usd"
        ? 1
        : null;

  for (const f of needed) {
    const logs = logsByTx.get(f.txHash);
    if (!logs) {
      execPriceByFlowId.set(f.id, null);
      continue;
    }
    const parsed = extractExecutionPrice(f, logs, {
      tokenAddress: token.address,
      tokenDecimals: token.decimals,
      referencePrice: refPrice,
    });
    execPriceByFlowId.set(f.id, parsed);
  }

  // Update visible DOM cells in-place without re-rendering the whole page
  if (myPriceSeq !== priceSeq || state.snapshot !== snap) return;
  for (const f of needed) {
    const cell = document.querySelector(`[data-price-id="${CSS.escape(f.id)}"]`);
    if (cell) cell.innerHTML = formatExecPriceCell(f, token);
  }
}

function renderMovesTable(flows, token) {
  const tbody = $("movesBody");
  const footer = $("movesFooter");
  if (!flows.length) {
    tbody.innerHTML = `<tr><td colspan="9" class="empty-cell">${escapeHtml(tr("movesEmpty"))}</td></tr>`;
    footer.innerHTML = "";
    return;
  }

  const slice = flows.slice(0, state.showLimit);
  tbody.innerHTML = slice
    .map((f) => {
      const fromColor = BUCKETS[f.fromBucket]?.color || "#94a3b8";
      const toColor = BUCKETS[f.toBucket]?.color || "#94a3b8";
      const actionLabel = translateActionLabel(f.actionLabel, state.lang);
      const hopsBadge =
        f.hopsCollapsed > 0
          ? `<span class="hops-tag" title="${escapeHtml(tr("hopsCollapsedTitle", { count: f.hopsCollapsed }))}">-${f.hopsCollapsed}h</span>`
          : "";
      return `
        <tr>
          <td title="${formatTimestampArg(f.timestamp)}">
            <div>${formatRelativeTime(f.timestamp, undefined, state.lang)}</div>
            <span class="entity-sub">${formatTimestampArg(f.timestamp)}</span>
          </td>
          <td>
            <span class="action-badge tone-${f.tone}">${escapeHtml(actionLabel)}</span>
          </td>
          <td>
            <a class="entity-link" href="${CHAIN.explorer}/address/${f.from}" target="_blank" rel="noopener">
              <i class="swatch" style="background:${fromColor}"></i>
              <span>${escapeHtml(f.fromLabel)}<span class="entity-sub">${shortAddr(f.from)}</span></span>
            </a>
          </td>
          <td class="c-muted">→</td>
          <td>
            <a class="entity-link" href="${CHAIN.explorer}/address/${f.to}" target="_blank" rel="noopener">
              <i class="swatch" style="background:${toColor}"></i>
              <span>${escapeHtml(f.toLabel)}<span class="entity-sub">${shortAddr(f.to)}</span></span>
            </a>
          </td>
          <td class="num" title="${formatExactTokens(f.amount, token.symbol)}">${formatCompactTokens(f.amount, token.symbol)}</td>
          <td class="num" data-price-id="${escapeHtml(f.id)}">${formatExecPriceCell(f, token)}</td>
          <td class="num" title="${formatExactUsd(f.usdValue)}"><strong>${formatCompactUsd(f.usdValue)}</strong></td>
          <td class="num">
            <a class="tx-link" href="${CHAIN.explorer}/tx/${f.txHash}" target="_blank" rel="noopener">${f.txHash.slice(0, 6)}… ↗</a>${hopsBadge}
          </td>
        </tr>`;
    })
    .join("");

  if (flows.length > state.showLimit) {
    footer.innerHTML = `<span>${escapeHtml(tr("movesShowingOf", { shown: slice.length, total: flows.length }))}</span><button type="button" class="btn-ghost" id="showMoreBtn">${escapeHtml(tr("movesShowMore"))}</button>`;
    $("showMoreBtn").addEventListener("click", () => {
      state.showLimit += 100;
      renderAll();
    });
  } else {
    footer.innerHTML = `<span>${escapeHtml(
      flows.length === 1 ? tr("movesShowingOne", { total: flows.length }) : tr("movesShowingMany", { total: flows.length })
    )}</span>`;
  }

  // Progressively resolve exact DEX execution prices from tx receipts in background batches
  if (state.snapshot) {
    enrichVisibleDexPrices(slice, state.snapshot);
  }
}

function renderHoldersTable(holders, token) {
  const tbody = $("holdersBody");
  const filtered = state.activeBucket
    ? holders.filter((h) => h.bucket === state.activeBucket)
    : holders;

  if (!filtered.length) {
    tbody.innerHTML = `<tr><td colspan="7" class="empty-cell">${escapeHtml(tr("holdersEmpty"))}</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered
    .map((h, i) => {
      const pctWidth = Math.min(100, Math.max(1.5, h.share * 100));
      const hasDelta = Math.abs(h.deltaUsd) >= 100;
      const deltaCell = hasDelta
        ? `<span class="${h.deltaUsd > 0 ? "c-bull" : "c-bear"}" title="${formatExactUsd(h.deltaUsd, { signed: true })}">${formatCompactUsd(h.deltaUsd, { signed: true })}</span>`
        : `<span class="c-muted">—</span>`;
      const kindLabel = translateEntityKind(h.kind, state.lang);
      return `
        <tr>
          <td class="c-muted">${i + 1}</td>
          <td>
            <a class="entity-link" href="${CHAIN.explorer}/address/${h.address}" target="_blank" rel="noopener">
              <i class="swatch" style="background:${h.color}"></i>
              <span>${escapeHtml(h.label)}<span class="entity-sub">${h.address}</span></span>
            </a>
          </td>
          <td><span class="kind-pill">${escapeHtml(kindLabel)}</span></td>
          <td class="num" title="${formatExactTokens(h.balance, token.symbol)}">${formatCompactTokens(h.balance, token.symbol)}</td>
          <td class="num" title="${formatExactUsd(h.usdValue)}"><strong>${formatCompactUsd(h.usdValue)}</strong></td>
          <td class="share-cell">
            <div>${formatPct(h.share)}</div>
            <div class="share-bar-bg"><div class="share-bar-fill" style="width:${pctWidth}%;background:${h.color}"></div></div>
          </td>
          <td class="num">${deltaCell}</td>
        </tr>`;
    })
    .join("");
}

function formatLag(sec) {
  if (!Number.isFinite(sec)) return "—";
  if (sec < 60) return `${sec}s`;
  if (sec < 3600) return `${Math.round(sec / 60)}m`;
  const h = Math.floor(sec / 3600);
  const m = Math.round((sec % 3600) / 60);
  return m ? `${h}h ${m}m` : `${h}h`;
}

function renderRedemptionsPanel(token) {
  const sec = $("redemptionsSection");
  if (token.id !== "apxUSD") {
    sec.hidden = true;
    return;
  }
  sec.hidden = false;

  const data = state.redemptionsData;
  const tbody = $("redemptionsBody");
  const burnsStrip = $("burnsStrip");
  const summaryBadge = $("redSummaryBadge");
  const rateBadge = $("redRateBadge");

  if (!data) {
    tbody.innerHTML = `<tr><td colspan="7" class="empty-cell">${escapeHtml(tr("redLoadError"))}</td></tr>`;
    burnsStrip.hidden = true;
    summaryBadge.hidden = true;
    rateBadge.hidden = true;
    return;
  }

  const paired = pairApxUsdcRedemptions({
    apxIn: data.apxIn,
    usdcOut: data.usdcOut,
    minApx: state.redemptionMinApx,
  });
  const s = paired.summary;

  summaryBadge.textContent = `7d: ${formatCompactTokens(s.totalApx7d, "apxUSD")}`;
  summaryBadge.hidden = false;
  if (Number.isFinite(s.latestRate)) {
    rateBadge.textContent = `${s.latestRate.toFixed(4)} USDC`;
    rateBadge.hidden = false;
  } else {
    rateBadge.hidden = true;
  }

  $("redKpi7d").textContent = formatCompactTokens(s.totalApx7d, "apxUSD");
  $("redKpi30d").textContent = `30d: ${formatCompactTokens(s.totalApx30d, "apxUSD")} (${s.count} ops)`;

  if (Number.isFinite(s.latestRate)) {
    $("redKpiRate").textContent = `${s.latestRate.toFixed(4)} USDC`;
    const disc = s.latestDiscountPct;
    $("redKpiDiscount").innerHTML =
      `${escapeHtml(tr("redKpiDiscount"))} <strong class="${disc > 0 ? "c-bear" : "c-bull"}">${disc > 0 ? "−" : "+"}${Math.abs(disc).toFixed(2)}%</strong> · ${formatRelativeTime(s.latestTimestamp, undefined, state.lang)}`;
  } else {
    $("redKpiRate").textContent = "—";
    $("redKpiDiscount").textContent = tr("redKpiNoSettled");
  }

  $("redKpiDeskApx").textContent = formatCompactTokens(data.deskApxBalance, "apxUSD");
  $("redKpiDeskApx").title = formatExactTokens(data.deskApxBalance, "apxUSD");
  $("redKpiDeskUsdc").textContent = tr("redKpiDeskUsdc", { val: formatCompactUsd(data.deskUsdcBalance) });

  const lastBurn = data.recentBurns?.[0];
  if (lastBurn) {
    $("redKpiBurn").textContent = formatCompactTokens(lastBurn.amount, "apxUSD");
    $("redKpiBurnSub").innerHTML = `<a class="inline-link" href="${CHAIN.explorer}/tx/${lastBurn.txHash}" target="_blank" rel="noopener">${formatTimestampArg(lastBurn.timestamp)} ↗</a>`;
  } else {
    $("redKpiBurn").textContent = "—";
    $("redKpiBurnSub").textContent = tr("redKpiNoBurns");
  }

  if (!paired.items.length) {
    tbody.innerHTML = `<tr><td colspan="7" class="empty-cell">${escapeHtml(tr("redEmpty", { min: formatCompactTokens(state.redemptionMinApx, "apxUSD") }))}</td></tr>`;
  } else {
    tbody.innerHTML = paired.items
      .slice(0, 25)
      .map((r) => {
        const usdcCell =
          r.status === "settled"
            ? `<a class="tx-link" href="${CHAIN.explorer}/tx/${r.usdcTxHash}" target="_blank" rel="noopener" title="${formatExactUsd(r.usdcAmount)}"><strong>${formatCompactUsd(r.usdcAmount)}</strong> ↗</a>`
            : r.status === "pending"
              ? `<span class="status-pending">${escapeHtml(tr("redPending"))}</span>`
              : `<span class="c-muted" title="${escapeHtml(tr("redUnmatchedTitle"))}">${escapeHtml(tr("redUnmatched"))}</span>`;
        const rateCell = Number.isFinite(r.rate) ? `${r.rate.toFixed(4)}` : "—";
        const discCell = Number.isFinite(r.discountPct)
          ? `<span class="${r.discountPct > 0 ? "c-bear" : "c-bull"}">${r.discountPct > 0 ? "−" : "+"}${Math.abs(r.discountPct).toFixed(2)}%</span>`
          : "—";
        return `
          <tr>
            <td title="${formatTimestampArg(r.apxTimestamp)}">
              <div>${formatRelativeTime(r.apxTimestamp, undefined, state.lang)}</div>
              <span class="entity-sub">${formatTimestampArg(r.apxTimestamp)}</span>
            </td>
            <td>
              <a class="entity-link" href="${CHAIN.explorer}/address/${r.redeemer}" target="_blank" rel="noopener">
                <span>${shortAddr(r.redeemer)}<span class="entity-sub">${r.redeemer}</span></span>
              </a>
            </td>
            <td class="num">
              <a class="tx-link" href="${CHAIN.explorer}/tx/${r.apxTxHash}" target="_blank" rel="noopener" title="${formatExactTokens(r.apxAmount, "apxUSD")}">${formatCompactTokens(r.apxAmount, "apxUSD")} ↗</a>
            </td>
            <td class="num">${usdcCell}</td>
            <td class="num">${rateCell}</td>
            <td class="num">${discCell}</td>
            <td class="num c-muted">${formatLag(r.lagSec)}</td>
          </tr>`;
      })
      .join("");
  }

  if (data.recentBurns?.length) {
    burnsStrip.hidden = false;
    burnsStrip.innerHTML =
      `<span>${escapeHtml(tr("redBurnsLabel"))}</span>` +
      data.recentBurns
        .map(
          (b) =>
            `<a class="burn-chip" href="${CHAIN.explorer}/tx/${b.txHash}" target="_blank" rel="noopener" title="${formatExactTokens(b.amount, "apxUSD")} · ${formatTimestampArg(b.timestamp)}">🔥 ${formatCompactTokens(b.amount)} (${formatTimestampArg(b.timestamp).slice(0, 5)}) ↗</a>`
        )
        .join("");
  } else {
    burnsStrip.hidden = true;
  }
}

/* Custom ERC-20 Modal */
function openCustomModal() {
  $("customModalError").hidden = true;
  $("customAddressInput").value = "";
  $("customModal").hidden = false;
  setTimeout(() => $("customAddressInput").focus(), 20);
}

function closeCustomModal() {
  $("customModal").hidden = true;
}

function bindEvents() {
  $("windowGroup").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-hours]");
    if (!btn) return;
    const hrs = Number(btn.dataset.hours);
    if (hrs === state.hours) return;
    state.hours = hrs;
    $("windowGroup").querySelectorAll(".pill").forEach((p) => p.classList.toggle("is-active", Number(p.dataset.hours) === hrs));
    loadAndRender();
  });

  $("minUsdGroup").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-min]");
    if (!btn) return;
    state.minUsd = Number(btn.dataset.min);
    state.showLimit = 100;
    $("minUsdGroup").querySelectorAll(".pill").forEach((p) => p.classList.toggle("is-active", Number(p.dataset.min) === state.minUsd));
    renderAll();
  });

  $("flowModeGroup").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-mode]");
    if (!btn) return;
    state.flowMode = btn.dataset.mode;
    $("flowModeGroup").querySelectorAll(".pill").forEach((p) => p.classList.toggle("is-active", p.dataset.mode === state.flowMode));
    renderAll();
  });

  $("defiOnlyToggle").addEventListener("change", (e) => {
    state.defiOnly = e.target.checked;
    renderAll();
  });

  $("redemptionMinGroup").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-min-apx]");
    if (!btn) return;
    state.redemptionMinApx = Number(btn.dataset.minApx);
    $("redemptionMinGroup")
      .querySelectorAll(".pill")
      .forEach((p) => p.classList.toggle("is-active", Number(p.dataset.minApx) === state.redemptionMinApx));
    renderRedemptionsPanel(currentToken());
  });

  $("clearFilterBtn").addEventListener("click", () => {
    state.activeBucket = null;
    state.activeLinkKey = null;
    renderAll();
  });

  $("autoRefreshBtn").addEventListener("click", () => {
    const next = autoRefresh.toggle();
    try {
      localStorage.setItem(AUTO_REFRESH_KEY, next ? "1" : "0");
    } catch {
      // ignore storage errors
    }
  });

  $("langGroup")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-lang]");
    if (!btn) return;
    setLanguage(btn.dataset.lang);
  });

  document.addEventListener("visibilitychange", () => {
    autoRefresh.handleVisibilityChange();
  });

  $("refreshBtn").addEventListener("click", () => {
    loadAndRender({ forceRefresh: true });
    if (isSectionExpanded("price")) loadAndRenderPriceChart({ forceRefresh: true });
  });

  // Collapsible accordion sections (Precio DEX, Supply, Flujo DeFi, Redenciones, Movimientos)
  for (const [id, dom] of Object.entries(SECTION_DOM)) {
    const toggleBar = $(dom.toggle);
    if (!toggleBar) continue;
    toggleBar.addEventListener("click", (e) => {
      const interactive = e.target.closest("a, button, input, select, label");
      if (interactive && interactive !== toggleBar) return;
      toggleSection(id);
    });
    toggleBar.addEventListener("keydown", (e) => {
      if (e.target === toggleBar && (e.key === "Enter" || e.key === " ")) {
        e.preventDefault();
        toggleSection(id);
      }
    });
  }

  bindSectionDragAndDrop();

  $("priceRangeGroup").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-range]");
    if (!btn) return;
    const range = btn.dataset.range;
    if (!range || range === state.priceRange) return;
    state.priceRange = range;
    resetPriceYDomain();
    syncPricePanelChrome();
    loadAndRenderPriceChart();
  });

  $("priceQuoteGroup").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-quote]");
    if (!btn) return;
    const quote = btn.dataset.quote;
    if (!quote || quote === state.apyQuote) return;
    state.apyQuote = quote;
    resetPriceYDomain();
    syncPricePanelChrome();
    loadAndRenderPriceChart();
  });

  $("priceYResetBtn").addEventListener("click", () => {
    resetPriceYDomain();
    if (priceChartCtrl) priceChartCtrl.resetYScale();
    else renderPricePanel();
  });

  $("jumpHoldersBtn").addEventListener("click", () => {
    setSectionExpanded("detail", true);
    switchTab("holders");
    $("detailSection").scrollIntoView({ behavior: "smooth", block: "start" });
  });

  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => switchTab(btn.dataset.tab));
  });

  $("actionFilterRow").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-action]");
    if (!btn) return;
    state.actionGroup = btn.dataset.action;
    state.showLimit = 100;
    $("actionFilterRow").querySelectorAll(".chip").forEach((c) => c.classList.toggle("is-active", c.dataset.action === state.actionGroup));
    renderAll();
  });

  $("searchInput").addEventListener("input", (e) => {
    state.search = e.target.value;
    state.showLimit = 100;
    renderAll();
  });

  $("sortSelect").addEventListener("change", (e) => {
    state.sortBy = e.target.value;
    renderAll();
  });

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      if (!$("customModal").hidden) {
        closeCustomModal();
      } else if (state.activeBucket || state.activeLinkKey) {
        state.activeBucket = null;
        state.activeLinkKey = null;
        renderAll();
      }
    }
  });

  // Modal events
  $("closeModalBtn").addEventListener("click", closeCustomModal);
  $("cancelModalBtn").addEventListener("click", closeCustomModal);
  $("customModal").addEventListener("click", (e) => {
    if (e.target === $("customModal")) closeCustomModal();
  });
  $("customTokenForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const errEl = $("customModalError");
    const submitBtn = $("submitCustomBtn");
    errEl.hidden = true;
    submitBtn.disabled = true;
    submitBtn.textContent = tr("modalVerifying");
    try {
      const meta = await fetchCustomTokenMeta($("customAddressInput").value);
      saveCustomToken(meta);
      state.tokenId = meta.id;
      state.activeBucket = null;
      state.activeLinkKey = null;
      state.priceSeries = null;
      state.priceError = null;
      resetPriceYDomain();
      closeCustomModal();
      renderTokenSwitcher();
      syncPricePanelChrome();
      loadAndRender({ forceRefresh: true });
      if (isSectionExpanded("price")) loadAndRenderPriceChart({ forceRefresh: true });
    } catch (err) {
      errEl.textContent = err?.message || tr("modalErrorDefault");
      errEl.hidden = false;
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = tr("modalSubmit");
    }
  });
}

function switchTab(tab) {
  state.activeTab = tab;
  document.querySelectorAll(".tab-btn").forEach((b) => {
    const active = b.dataset.tab === tab;
    b.classList.toggle("is-active", active);
    b.setAttribute("aria-selected", String(active));
  });
  $("paneMoves").hidden = tab !== "moves";
  $("movesTools").hidden = tab !== "moves";
  $("paneHolders").hidden = tab !== "holders";
}

// Init
parseInitialHash();
$("windowGroup").querySelectorAll(".pill").forEach((p) => p.classList.toggle("is-active", Number(p.dataset.hours) === state.hours));
applyStaticI18n();
renderTokenSwitcher();
applySectionOrder();
syncAllSectionsChrome();
syncPricePanelChrome();
bindEvents();
autoRefresh.start();
loadAndRender();
if (isSectionExpanded("price")) loadAndRenderPriceChart();
