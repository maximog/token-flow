// Interactive Vector SVG DEX Price Chart (zero dependencies, UTC-3 / ART axis & crosshair tooltip).

import {
  formatDexPrice,
  formatPriceAxisLabelArg,
  formatTimestampArg,
  escapeHtml,
} from "./format.js";
import { t } from "./i18n.js";

const SVG_NS = "http://www.w3.org/2000/svg";

function el(tag, attrs = {}, text = null) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== null && v !== undefined) node.setAttribute(k, String(v));
  }
  if (text !== null) node.textContent = text;
  return node;
}

/**
 * Pure summary metrics for a DEX OHLC/price series.
 */
export function computePriceStats(points) {
  if (!Array.isArray(points) || !points.length) {
    return null;
  }
  const first = points[0];
  const last = points[points.length - 1];
  let min = Infinity;
  let max = -Infinity;
  for (const p of points) {
    const lo = Number.isFinite(p.low) && p.low > 0 ? p.low : p.close;
    const hi = Number.isFinite(p.high) && p.high > 0 ? p.high : p.close;
    if (lo < min) min = lo;
    if (hi > max) max = hi;
  }
  const changeAbs = last.close - first.close;
  const changePct = first.close > 0 ? (changeAbs / first.close) * 100 : 0;
  return {
    first: first.close,
    last: last.close,
    min,
    max,
    changeAbs,
    changePct,
    firstTime: first.time,
    lastTime: last.time,
  };
}

/**
 * Compute clean Y-axis domain with padding and optional reference line inclusion.
 */
export function computeYDomain(points, { refValue = null } = {}) {
  let min = Infinity;
  let max = -Infinity;
  for (const p of points || []) {
    if (Number.isFinite(p.close)) {
      if (p.close < min) min = p.close;
      if (p.close > max) max = p.close;
    }
  }
  if (!Number.isFinite(min) || !Number.isFinite(max)) {
    return { yMin: 0, yMax: 1 };
  }

  let span = max - min;
  const mid = (max + min) / 2;
  const minSpan = Math.max(mid * 0.002, 0.0008);
  if (span < minSpan) {
    min = mid - minSpan / 2;
    max = mid + minSpan / 2;
    span = minSpan;
  }

  // Include reference line (e.g., $1.00 peg or ERC-4626 Fair NAV) only when reasonably close so curve isn't squashed
  if (Number.isFinite(refValue) && refValue > 0) {
    const dist = Math.abs(refValue - mid);
    if (dist <= Math.max(span * 1.6, mid * 0.08)) {
      min = Math.min(min, refValue);
      max = Math.max(max, refValue);
      span = max - min;
    }
  }

  const pad = Math.max(span * 0.12, minSpan * 0.15);
  return {
    yMin: Math.max(0, min - pad),
    yMax: max + pad,
  };
}

/**
 * Compute a new Y-axis domain when zooming vertically via Y-axis drag or wheel.
 * deltaY < 0 zooms IN (higher price resolution); deltaY > 0 zooms OUT.
 */
export function scaleYDomain(
  startDomain,
  deltaY,
  { dataMin, dataMax, autoSpan, sensitivity = 0.008 } = {}
) {
  const startMin = startDomain.yMin;
  const startMax = startDomain.yMax;
  const startSpan = Math.max(1e-9, startMax - startMin);

  const dataMid =
    Number.isFinite(dataMin) && Number.isFinite(dataMax)
      ? (dataMin + dataMax) / 2
      : (startMin + startMax) / 2;
  const anchor = Math.max(startMin, Math.min(startMax, dataMid));

  const minSpan = Math.max(Math.abs(dataMid) * 0.00005, 1e-6);
  const baseSpan = Number.isFinite(autoSpan) && autoSpan > 0 ? autoSpan : startSpan;
  const maxSpan = Math.max(baseSpan * 20, Math.abs(dataMid) * 2, 0.05);

  const factor = Math.exp(deltaY * sensitivity);
  const newSpan = Math.max(minSpan, Math.min(maxSpan, startSpan * factor));

  if (deltaY === 0 || Math.abs(newSpan - startSpan) < 1e-12) {
    return { yMin: startMin, yMax: startMax };
  }

  if (newSpan < startSpan) {
    // Collapse off-center whitespace (such as a distant Peg/NAV line) first, then center around anchor.
    const newMin = Math.max(startMin, Math.min(anchor - newSpan / 2, startMax - newSpan));
    return { yMin: newMin, yMax: newMin + newSpan };
  }

  const mid = (startMin + startMax) / 2;
  let newMin = mid - newSpan / 2;
  let newMax = mid + newSpan / 2;
  if (startMin >= 0 && newMin < 0) {
    newMin = 0;
    newMax = newSpan;
  }
  return { yMin: newMin, yMax: newMax };
}

/**
 * Shift a custom Y-axis domain vertically when dragging the plot area.
 */
export function panYDomain(startDomain, deltaY, plotPxHeight, { allowNegative = false } = {}) {
  const span = Math.max(1e-9, startDomain.yMax - startDomain.yMin);
  const shift = (deltaY / Math.max(1, plotPxHeight)) * span;
  let yMin = startDomain.yMin + shift;
  let yMax = startDomain.yMax + shift;
  if (!allowNegative && yMin < 0) {
    yMin = 0;
    yMax = span;
  }
  return { yMin, yMax };
}

/**
 * Format Y-axis tick labels with adaptive decimal precision as the vertical span narrows.
 */
export function formatYAxisTick(value, step) {
  if (!Number.isFinite(value) || value < 0) return "—";
  const abs = Math.abs(value);
  const baseDigits = abs >= 100 ? 2 : abs >= 0.01 ? 4 : 6;
  const stepDigits =
    Number.isFinite(step) && step > 0 ? Math.max(0, Math.ceil(-Math.log10(step / 2))) : baseDigits;
  const maxDigits = abs >= 0.01 ? 6 : 8;
  const digits = Math.min(maxDigits, Math.max(baseDigits, stepDigits));
  return value.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

/**
 * Render an interactive SVG DEX price line + area chart with crosshair hover tooltip
 * and TradingView-style draggable Y-axis scaling.
 */
export function renderPriceChart(
  container,
  series,
  {
    quote = "USDC",
    rangeId = "7d",
    refLine = null, // { value: number, label: string } | null
    tooltipEl = null,
    accent = "#38bdf8",
    yDomain = null,
    onYDomainChange = null,
    lang = "en",
  } = {}
) {
  container.innerHTML = "";
  const points = series?.points || [];
  if (points.length < 2) {
    container.innerHTML = `
      <div class="price-empty">
        ${escapeHtml(t("priceNotEnough", { range: rangeId }, lang))}
      </div>`;
    return null;
  }

  const stats = computePriceStats(points);
  let dataMin = Infinity;
  let dataMax = -Infinity;
  for (const p of points) {
    if (Number.isFinite(p.close)) {
      if (p.close < dataMin) dataMin = p.close;
      if (p.close > dataMax) dataMax = p.close;
    }
  }
  const autoDomain = computeYDomain(points, { refValue: refLine?.value });
  const autoSpan = Math.max(1e-9, autoDomain.yMax - autoDomain.yMin);

  let isCustomY =
    Boolean(yDomain) &&
    Number.isFinite(yDomain.yMin) &&
    Number.isFinite(yDomain.yMax) &&
    yDomain.yMax > yDomain.yMin;
  let currentDomain = isCustomY ? { yMin: yDomain.yMin, yMax: yDomain.yMax } : { ...autoDomain };

  const width = 960;
  const height = 228;
  const padL = 74;
  const padR = 18;
  const padT = 16;
  const padB = 28;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const tMin = points[0].time;
  const tMax = points[points.length - 1].time;
  const tSpan = Math.max(1, tMax - tMin);

  const xOf = (t) => padL + ((t - tMin) / tSpan) * plotW;
  const yOf = (v, dom = currentDomain) => {
    const span = Math.max(1e-9, dom.yMax - dom.yMin);
    return padT + (1 - (v - dom.yMin) / span) * plotH;
  };

  const strokeColor =
    stats.changePct > 0.02
      ? "#22c55e"
      : stats.changePct < -0.02
        ? "#f43f5e"
        : accent;

  const svg = el("svg", {
    viewBox: `0 0 ${width} ${height}`,
    class: `price-svg${isCustomY ? " has-custom-y" : ""}`,
    role: "img",
    "aria-label": t("priceAxisAria", { symbol: series.symbol, quote, range: rangeId }, lang),
  });

  const uid = Math.random().toString(36).slice(2, 8);
  const gradId = `px-area-${uid}`;
  const clipId = `px-plot-clip-${uid}`;

  const defs = el("defs");
  const grad = el("linearGradient", { id: gradId, x1: "0", y1: "0", x2: "0", y2: "1" });
  grad.appendChild(el("stop", { offset: "0%", "stop-color": strokeColor, "stop-opacity": "0.28" }));
  grad.appendChild(el("stop", { offset: "100%", "stop-color": strokeColor, "stop-opacity": "0.01" }));
  defs.appendChild(grad);

  const clipPath = el("clipPath", { id: clipId });
  clipPath.appendChild(el("rect", { x: padL, y: padT, width: plotW, height: plotH }));
  defs.appendChild(clipPath);
  svg.appendChild(defs);

  // Horizontal gridlines & reusable Y-axis tick labels (4 intervals -> 5 ticks)
  const tickCount = 4;
  const yTickLabels = [];
  for (let i = 0; i <= tickCount; i++) {
    const frac = i / tickCount;
    const y = padT + frac * plotH;
    svg.appendChild(
      el("line", {
        x1: padL,
        y1: y,
        x2: width - padR,
        y2: y,
        class: "price-grid-line",
      })
    );
  }

  // Interactive Y-axis group (background, divider, grip, tick labels, hit target)
  const yAxisG = el("g", { class: "price-yaxis-group" });
  yAxisG.appendChild(
    el("rect", {
      x: 2,
      y: padT - 4,
      width: padL - 4,
      height: plotH + 8,
      rx: 5,
      class: "price-yaxis-bg",
    })
  );
  yAxisG.appendChild(
    el("line", {
      x1: padL,
      y1: padT,
      x2: padL,
      y2: padT + plotH,
      class: "price-yaxis-divider",
    })
  );
  yAxisG.appendChild(
    el(
      "text",
      {
        x: 8,
        y: (padT + plotH / 2 + 3.5).toFixed(1),
        class: "price-yaxis-grip",
        "aria-hidden": "true",
      },
      "↕"
    )
  );

  for (let i = 0; i <= tickCount; i++) {
    const frac = i / tickCount;
    const y = padT + frac * plotH;
    const lbl = el(
      "text",
      {
        x: padL - 8,
        y: y + 3.5,
        "text-anchor": "end",
        class: "price-axis-label",
      },
      ""
    );
    yAxisG.appendChild(lbl);
    yTickLabels.push(lbl);
  }

  const yAxisHit = el("rect", {
    x: 0,
    y: padT - 6,
    width: padL,
    height: plotH + 12,
    fill: "transparent",
    class: "price-yaxis-hit",
  });
  yAxisHit.appendChild(
    el(
      "title",
      {},
      t("priceYDragTitle", null, lang)
    )
  );
  yAxisG.appendChild(yAxisHit);
  svg.appendChild(yAxisG);

  // Clipped plot group (reference line, area fill, price line)
  const plotClipG = el("g", { "clip-path": `url(#${clipId})` });

  let refLineEl = null;
  let refLabelEl = null;
  if (refLine && Number.isFinite(refLine.value)) {
    refLineEl = el("line", {
      x1: padL,
      y1: padT,
      x2: width - padR,
      y2: padT,
      class: "price-ref-line",
    });
    refLabelEl = el(
      "text",
      {
        x: width - padR - 4,
        y: padT,
        "text-anchor": "end",
        class: "price-ref-label",
      },
      `${refLine.label} (${formatDexPrice(refLine.value)})`
    );
    plotClipG.appendChild(refLineEl);
    plotClipG.appendChild(refLabelEl);
  }

  const coords = points.map((p) => ({ x: xOf(p.time), y: yOf(p.close), pt: p }));
  const baselineY = (padT + plotH).toFixed(2);
  const firstX = coords[0].x.toFixed(2);
  const lastX = coords[coords.length - 1].x.toFixed(2);

  const areaPath = el("path", { d: "", fill: `url(#${gradId})` });
  const linePath = el("path", {
    d: "",
    fill: "none",
    stroke: strokeColor,
    "stroke-width": 2,
    "stroke-linejoin": "round",
    "stroke-linecap": "round",
  });
  plotClipG.appendChild(areaPath);
  plotClipG.appendChild(linePath);
  svg.appendChild(plotClipG);

  // Subtle end-point dot (kept outside clipPath so it is never half-clipped at padL + plotW)
  const lastC = coords[coords.length - 1];
  const lastDot = el("circle", {
    cx: lastC.x.toFixed(2),
    cy: lastC.y.toFixed(2),
    r: 3.5,
    fill: strokeColor,
    stroke: "#0b0e16",
    "stroke-width": 1.5,
  });
  svg.appendChild(lastDot);

  // X-axis labels (6 evenly spaced timestamps in ART / UTC-3)
  const xLabelCount = Math.min(6, points.length);
  for (let i = 0; i < xLabelCount; i++) {
    const idx = i === xLabelCount - 1 ? points.length - 1 : Math.round((i / (xLabelCount - 1)) * (points.length - 1));
    const c = coords[idx];
    const anchor = i === 0 ? "start" : i === xLabelCount - 1 ? "end" : "middle";
    svg.appendChild(
      el(
        "text",
        {
          x: c.x.toFixed(2),
          y: height - 7,
          "text-anchor": anchor,
          class: "price-axis-label",
        },
        formatPriceAxisLabelArg(c.pt.time, rangeId)
      )
    );
  }

  // Interactive crosshair group
  const crossG = el("g", { class: "price-crosshair", style: "opacity:0; pointer-events:none;" });
  const vLine = el("line", {
    x1: padL,
    y1: padT,
    x2: padL,
    y2: padT + plotH,
    class: "price-cross-line",
  });
  const activeRing = el("circle", {
    cx: 0,
    cy: 0,
    r: 7,
    fill: strokeColor,
    "fill-opacity": "0.22",
  });
  const activeDot = el("circle", {
    cx: 0,
    cy: 0,
    r: 4,
    fill: strokeColor,
    stroke: "#f8fafc",
    "stroke-width": 1.6,
  });
  crossG.appendChild(vLine);
  crossG.appendChild(activeRing);
  crossG.appendChild(activeDot);
  svg.appendChild(crossG);

  // Hit-test overlay across the plot
  const hitRect = el("rect", {
    x: padL,
    y: padT,
    width: plotW,
    height: plotH,
    fill: "transparent",
    class: "price-hit-area",
  });

  function applyYDomain(nextDomain, { custom, notify = true } = {}) {
    currentDomain = { yMin: nextDomain.yMin, yMax: nextDomain.yMax };
    isCustomY = Boolean(custom);
    svg.classList.toggle("has-custom-y", isCustomY);

    const yMin = currentDomain.yMin;
    const yMax = currentDomain.yMax;
    const ySpan = Math.max(1e-9, yMax - yMin);
    const step = ySpan / tickCount;

    for (let i = 0; i <= tickCount; i++) {
      const val = yMax - (i / tickCount) * ySpan;
      yTickLabels[i].textContent = formatYAxisTick(val, step);
    }

    if (refLineEl && refLabelEl) {
      if (refLine.value >= yMin && refLine.value <= yMax) {
        const ry = yOf(refLine.value, currentDomain);
        const labelY = ry < padT + 14 ? ry + 12 : ry - 5;
        refLineEl.setAttribute("y1", ry.toFixed(2));
        refLineEl.setAttribute("y2", ry.toFixed(2));
        refLabelEl.setAttribute("y", labelY.toFixed(2));
        refLineEl.style.display = "";
        refLabelEl.style.display = "";
      } else {
        refLineEl.style.display = "none";
        refLabelEl.style.display = "none";
      }
    }

    const lineParts = new Array(coords.length);
    for (let i = 0; i < coords.length; i++) {
      const c = coords[i];
      c.y = yOf(c.pt.close, currentDomain);
      lineParts[i] = `${i === 0 ? "M" : "L"} ${c.x.toFixed(2)} ${c.y.toFixed(2)}`;
    }
    const lineD = lineParts.join(" ");
    const areaD = `${lineD} L ${lastX} ${baselineY} L ${firstX} ${baselineY} Z`;
    areaPath.setAttribute("d", areaD);
    linePath.setAttribute("d", lineD);

    lastDot.setAttribute("cy", lastC.y.toFixed(2));
    lastDot.setAttribute("opacity", lastC.y >= padT && lastC.y <= padT + plotH ? "1" : "0");

    if (notify && typeof onYDomainChange === "function") {
      onYDomainChange(isCustomY ? { ...currentDomain } : null);
    }
  }

  // Initial render pass (do not notify parent on initial mount)
  applyYDomain(currentDomain, { custom: isCustomY, notify: false });

  function nearestCoordBySvgX(svgX) {
    let lo = 0;
    let hi = coords.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (coords[mid].x < svgX) lo = mid + 1;
      else hi = mid;
    }
    if (lo > 0 && Math.abs(coords[lo - 1].x - svgX) < Math.abs(coords[lo].x - svgX)) {
      return coords[lo - 1];
    }
    return coords[lo];
  }

  function handlePointer(clientX) {
    const rect = svg.getBoundingClientRect();
    if (!rect.width) return;
    const svgX = ((clientX - rect.left) / rect.width) * width;
    const clampedX = Math.max(padL, Math.min(width - padR, svgX));
    const c = nearestCoordBySvgX(clampedX);
    if (!c) return;

    crossG.style.opacity = "1";
    vLine.setAttribute("x1", c.x.toFixed(2));
    vLine.setAttribute("x2", c.x.toFixed(2));
    const dotInPlot = c.y >= padT && c.y <= padT + plotH;
    activeRing.setAttribute("cx", c.x.toFixed(2));
    activeRing.setAttribute("cy", c.y.toFixed(2));
    activeRing.setAttribute("opacity", dotInPlot ? "1" : "0");
    activeDot.setAttribute("cx", c.x.toFixed(2));
    activeDot.setAttribute("cy", c.y.toFixed(2));
    activeDot.setAttribute("opacity", dotInPlot ? "1" : "0");

    if (!tooltipEl) return;
    const pt = c.pt;
    const deltaPct = stats.first > 0 ? ((pt.close - stats.first) / stats.first) * 100 : 0;
    const sign = deltaPct > 0 ? "+" : deltaPct < 0 ? "−" : "";
    const deltaCls = deltaPct > 0.01 ? "c-bull" : deltaPct < -0.01 ? "c-bear" : "c-muted";

    const hasSpread = Number.isFinite(pt.high) && Number.isFinite(pt.low) && Math.abs(pt.high - pt.low) > 1e-7;
    const spreadRows = hasSpread
      ? `<span>${escapeHtml(t("priceTipCandle", null, lang))}</span><strong>${formatDexPrice(pt.high)} / ${formatDexPrice(pt.low)}</strong>`
      : "";

    let refRow = "";
    if (refLine && Number.isFinite(refLine.value) && refLine.value > 0) {
      const rDiff = ((pt.close - refLine.value) / refLine.value) * 100;
      const rSign = rDiff > 0 ? "+" : rDiff < 0 ? "−" : "";
      const rCls = rDiff < -0.05 ? "c-bear" : rDiff > 0.05 ? "c-bull" : "c-muted";
      refRow = `<span>vs ${escapeHtml(refLine.label)}</span><strong class="${rCls}">${rSign}${Math.abs(rDiff).toFixed(2)}%</strong>`;
    }

    tooltipEl.innerHTML = `
      <div class="tip-title">${formatTimestampArg(pt.time)}</div>
      <div class="tip-grid">
        <span>${escapeHtml(t("priceTipLabel", null, lang))}</span><strong>${formatDexPrice(pt.close, quote)}</strong>
        <span>${escapeHtml(t("priceTipChange", { range: rangeId }, lang))}</span><strong class="${deltaCls}">${sign}${Math.abs(deltaPct).toFixed(2)}%</strong>
        ${spreadRows}
        ${refRow}
      </div>
    `;
    tooltipEl.classList.add("is-visible");

    const stageRect = container.parentElement.getBoundingClientRect();
    const relX = (c.x / width) * rect.width;
    const tipW = tooltipEl.offsetWidth || 230;
    const left = relX + 16 + tipW > stageRect.width ? Math.max(8, relX - tipW - 14) : relX + 16;
    tooltipEl.style.transform = `translate(${Math.round(left)}px, 10px)`;
  }

  function hideCrosshair() {
    crossG.style.opacity = "0";
    if (tooltipEl) tooltipEl.classList.remove("is-visible");
  }

  // Y-axis vertical drag to zoom & double-click / wheel
  let yDrag = null;
  yAxisHit.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    try {
      yAxisHit.setPointerCapture(e.pointerId);
    } catch {
      // ignore synthetic events without capture support
    }
    yDrag = {
      pointerId: e.pointerId,
      startY: e.clientY,
      startDomain: { ...currentDomain },
    };
    svg.classList.add("is-y-dragging");
    hideCrosshair();
  });

  yAxisHit.addEventListener("pointermove", (e) => {
    if (!yDrag || e.pointerId !== yDrag.pointerId) return;
    const next = scaleYDomain(yDrag.startDomain, e.clientY - yDrag.startY, {
      dataMin,
      dataMax,
      autoSpan,
    });
    applyYDomain(next, { custom: true });
  });

  function endYDrag(e) {
    if (!yDrag || e.pointerId !== yDrag.pointerId) return;
    yDrag = null;
    svg.classList.remove("is-y-dragging");
    try {
      yAxisHit.releasePointerCapture(e.pointerId);
    } catch {
      // ignore if not captured
    }
  }
  yAxisHit.addEventListener("pointerup", endYDrag);
  yAxisHit.addEventListener("pointercancel", endYDrag);

  yAxisHit.addEventListener("dblclick", (e) => {
    e.preventDefault();
    applyYDomain(autoDomain, { custom: false });
  });

  yAxisHit.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      const dy = Math.max(-120, Math.min(120, e.deltaY)) * 0.6;
      const next = scaleYDomain(currentDomain, dy, {
        dataMin,
        dataMax,
        autoSpan,
      });
      applyYDomain(next, { custom: true });
    },
    { passive: false }
  );

  // Desktop vertical plot panning when custom-scaled (preserves touch crosshair scrubbing)
  let plotPan = null;
  hitRect.addEventListener("pointerdown", (e) => {
    if (!isCustomY || e.pointerType !== "mouse" || e.button !== 0) return;
    e.preventDefault();
    try {
      hitRect.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    plotPan = {
      pointerId: e.pointerId,
      startY: e.clientY,
      startDomain: { ...currentDomain },
    };
    svg.classList.add("is-y-panning");
    hideCrosshair();
  });

  hitRect.addEventListener("pointermove", (e) => {
    if (!plotPan || e.pointerId !== plotPan.pointerId) return;
    const svgRect = svg.getBoundingClientRect();
    const plotPxH = svgRect.height ? (plotH / height) * svgRect.height : plotH;
    const next = panYDomain(plotPan.startDomain, e.clientY - plotPan.startY, plotPxH);
    applyYDomain(next, { custom: true });
  });

  function endPlotPan(e) {
    if (!plotPan || e.pointerId !== plotPan.pointerId) return;
    plotPan = null;
    svg.classList.remove("is-y-panning");
    try {
      hitRect.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  }
  hitRect.addEventListener("pointerup", endPlotPan);
  hitRect.addEventListener("pointercancel", endPlotPan);

  hitRect.addEventListener("mousemove", (e) => {
    if (yDrag || plotPan) return;
    handlePointer(e.clientX);
  });
  hitRect.addEventListener("mouseenter", (e) => {
    if (yDrag || plotPan) return;
    handlePointer(e.clientX);
  });
  hitRect.addEventListener("mouseleave", hideCrosshair);
  hitRect.addEventListener(
    "touchmove",
    (e) => {
      if (yDrag || plotPan) return;
      if (e.touches?.[0]) handlePointer(e.touches[0].clientX);
    },
    { passive: true }
  );
  hitRect.addEventListener("touchend", hideCrosshair);

  svg.appendChild(hitRect);
  container.appendChild(svg);

  return {
    resetYScale: () => applyYDomain(autoDomain, { custom: false }),
    getYDomain: () => ({ ...currentDomain }),
  };
}
