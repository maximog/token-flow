// Interactive Vector SVG DEX Price Chart (zero dependencies, UTC-3 / ART axis & crosshair tooltip).

import {
  formatDexPrice,
  formatPriceAxisLabelArg,
  formatTimestampArg,
  escapeHtml,
} from "./format.js";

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
 * Render an interactive SVG DEX price line + area chart with crosshair hover tooltip.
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
  } = {}
) {
  container.innerHTML = "";
  const points = series?.points || [];
  if (points.length < 2) {
    container.innerHTML = `
      <div class="price-empty">
        Sin historial DEX suficiente para este intervalo (${escapeHtml(rangeId)}).
      </div>`;
    return;
  }

  const stats = computePriceStats(points);
  const { yMin, yMax } = computeYDomain(points, { refValue: refLine?.value });

  const width = 960;
  const height = 228;
  const padL = 66;
  const padR = 18;
  const padT = 16;
  const padB = 28;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const tMin = points[0].time;
  const tMax = points[points.length - 1].time;
  const tSpan = Math.max(1, tMax - tMin);
  const ySpan = Math.max(1e-9, yMax - yMin);

  const xOf = (t) => padL + ((t - tMin) / tSpan) * plotW;
  const yOf = (v) => padT + (1 - (v - yMin) / ySpan) * plotH;

  const strokeColor =
    stats.changePct > 0.02
      ? "#22c55e"
      : stats.changePct < -0.02
        ? "#f43f5e"
        : accent;

  const svg = el("svg", {
    viewBox: `0 0 ${width} ${height}`,
    class: "price-svg",
    role: "img",
    "aria-label": `Gráfico de precio DEX ${series.symbol} vs ${quote} (${rangeId})`,
  });

  const defs = el("defs");
  const gradId = `px-area-${Math.random().toString(36).slice(2, 8)}`;
  const grad = el("linearGradient", { id: gradId, x1: "0", y1: "0", x2: "0", y2: "1" });
  grad.appendChild(el("stop", { offset: "0%", "stop-color": strokeColor, "stop-opacity": "0.28" }));
  grad.appendChild(el("stop", { offset: "100%", "stop-color": strokeColor, "stop-opacity": "0.01" }));
  defs.appendChild(grad);
  svg.appendChild(defs);

  // Horizontal gridlines & Y-axis labels (4 ticks)
  const tickCount = 4;
  for (let i = 0; i <= tickCount; i++) {
    const frac = i / tickCount;
    const val = yMax - frac * ySpan;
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
    svg.appendChild(
      el(
        "text",
        {
          x: padL - 8,
          y: y + 3.5,
          "text-anchor": "end",
          class: "price-axis-label",
        },
        formatDexPrice(val)
      )
    );
  }

  // Optional reference line (e.g., $1.00 peg or ERC-4626 Fair NAV)
  if (refLine && Number.isFinite(refLine.value) && refLine.value >= yMin && refLine.value <= yMax) {
    const ry = yOf(refLine.value);
    svg.appendChild(
      el("line", {
        x1: padL,
        y1: ry,
        x2: width - padR,
        y2: ry,
        class: "price-ref-line",
      })
    );
    const labelY = ry < padT + 14 ? ry + 12 : ry - 5;
    svg.appendChild(
      el(
        "text",
        {
          x: width - padR - 4,
          y: labelY,
          "text-anchor": "end",
          class: "price-ref-label",
        },
        `${refLine.label} (${formatDexPrice(refLine.value)})`
      )
    );
  }

  // Build SVG path for area + price line
  const coords = points.map((p) => ({ x: xOf(p.time), y: yOf(p.close), pt: p }));
  const lineParts = coords.map((c, idx) => `${idx === 0 ? "M" : "L"} ${c.x.toFixed(2)} ${c.y.toFixed(2)}`);
  const lineD = lineParts.join(" ");
  const baselineY = (padT + plotH).toFixed(2);
  const areaD = `${lineD} L ${coords[coords.length - 1].x.toFixed(2)} ${baselineY} L ${coords[0].x.toFixed(2)} ${baselineY} Z`;

  svg.appendChild(el("path", { d: areaD, fill: `url(#${gradId})` }));
  svg.appendChild(
    el("path", {
      d: lineD,
      fill: "none",
      stroke: strokeColor,
      "stroke-width": 2,
      "stroke-linejoin": "round",
      "stroke-linecap": "round",
    })
  );

  // Subtle end-point dot
  const lastC = coords[coords.length - 1];
  svg.appendChild(
    el("circle", {
      cx: lastC.x.toFixed(2),
      cy: lastC.y.toFixed(2),
      r: 3.5,
      fill: strokeColor,
      stroke: "#0b0e16",
      "stroke-width": 1.5,
    })
  );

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
    activeRing.setAttribute("cx", c.x.toFixed(2));
    activeRing.setAttribute("cy", c.y.toFixed(2));
    activeDot.setAttribute("cx", c.x.toFixed(2));
    activeDot.setAttribute("cy", c.y.toFixed(2));

    if (!tooltipEl) return;
    const pt = c.pt;
    const deltaPct = stats.first > 0 ? ((pt.close - stats.first) / stats.first) * 100 : 0;
    const sign = deltaPct > 0 ? "+" : deltaPct < 0 ? "−" : "";
    const deltaCls = deltaPct > 0.01 ? "c-bull" : deltaPct < -0.01 ? "c-bear" : "c-muted";

    const hasSpread = Number.isFinite(pt.high) && Number.isFinite(pt.low) && Math.abs(pt.high - pt.low) > 1e-7;
    const spreadRows = hasSpread
      ? `<span>Máx / Mín vela</span><strong>${formatDexPrice(pt.high)} / ${formatDexPrice(pt.low)}</strong>`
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
        <span>Precio DEX</span><strong>${formatDexPrice(pt.close, quote)}</strong>
        <span>Cambio (${escapeHtml(rangeId)})</span><strong class="${deltaCls}">${sign}${Math.abs(deltaPct).toFixed(2)}%</strong>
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

  hitRect.addEventListener("mousemove", (e) => handlePointer(e.clientX));
  hitRect.addEventListener("mouseenter", (e) => handlePointer(e.clientX));
  hitRect.addEventListener("mouseleave", hideCrosshair);
  hitRect.addEventListener(
    "touchmove",
    (e) => {
      if (e.touches?.[0]) handlePointer(e.touches[0].clientX);
    },
    { passive: true }
  );
  hitRect.addEventListener("touchend", hideCrosshair);

  svg.appendChild(hitRect);
  container.appendChild(svg);
}
