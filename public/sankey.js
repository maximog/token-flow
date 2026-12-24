// Clean 2-column semantic SVG Sankey Diagram renderer (Origin -> Destination).
// Zero external dependencies, razor-sharp vector curves, hover tooltips & click-to-filter.

import { formatCompactUsd, formatCompactTokens, formatExactUsd, escapeHtml } from "./format.js";
import { t, getBucketLabels, translateActionLabel } from "./i18n.js";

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
 * Render the 2-column Sankey SVG into `container`.
 */
export function renderSankey(
  container,
  sankeyData,
  {
    symbol = "",
    activeBucket = null,
    activeLinkKey = null,
    onSelectBucket,
    onSelectLink,
    tooltipEl,
    lang = "en",
  } = {}
) {
  container.innerHTML = "";

  if (!sankeyData || !sankeyData.links.length) {
    container.innerHTML = `
      <div class="empty-diagram">
        <div class="empty-icon">⇄</div>
        <p class="empty-title">${escapeHtml(t("sankeyEmptyTitle", null, lang))}</p>
        <p class="empty-sub">${escapeHtml(t("sankeyEmptySub", null, lang))}</p>
      </div>`;
    return;
  }

  const { leftNodes, rightNodes, links, totalDisplayedUsd, mode } = sankeyData;

  const width = 960;
  const maxNodes = Math.max(leftNodes.length, rightNodes.length);
  const height = Math.max(360, Math.min(540, maxNodes * 64 + 80));

  const padTop = 36;
  const padBottom = 22;
  const usableH = height - padTop - padBottom;
  const nodeGap = 14;
  const nodeWidth = 14;
  const leftX = 186;
  const rightX = width - 186 - nodeWidth;

  function layoutColumn(nodes) {
    const totalUsd = nodes.reduce((s, n) => s + n.usd, 0) || 1;
    const minH = 18;
    const totalGaps = Math.max(0, nodes.length - 1) * nodeGap;
    const availH = Math.max(80, usableH - totalGaps);

    // Reserve minimum height for small nodes, distribute remainder proportionally
    const rawHeights = nodes.map((n) => Math.max(minH, (n.usd / totalUsd) * availH));
    const sumH = rawHeights.reduce((s, h) => s + h, 0);
    const scale = sumH > availH ? availH / sumH : 1;

    const map = new Map();
    let y = padTop + Math.max(0, (usableH - (sumH * scale + totalGaps)) / 2);
    nodes.forEach((n, i) => {
      const h = Math.max(10, rawHeights[i] * scale);
      map.set(n.id, { ...n, y, h, offset: 0 });
      y += h + nodeGap;
    });
    return map;
  }

  const leftMap = layoutColumn(leftNodes);
  const rightMap = layoutColumn(rightNodes);

  // Order links to reduce crossings: sort by left node y, then right node y
  const orderedLinks = [...links].sort((a, b) => {
    const la = leftMap.get(a.source)?.y ?? 0;
    const lb = leftMap.get(b.source)?.y ?? 0;
    if (la !== lb) return la - lb;
    const ra = rightMap.get(a.target)?.y ?? 0;
    const rb = rightMap.get(b.target)?.y ?? 0;
    return ra - rb;
  });

  const svg = el("svg", {
    viewBox: `0 0 ${width} ${height}`,
    class: "sankey-svg",
    role: "img",
    "aria-label": t("sankeyAria", null, lang),
  });

  const defs = el("defs");
  svg.appendChild(defs);

  // Column headers
  svg.appendChild(
    el(
      "text",
      { x: leftX + nodeWidth, y: 18, "text-anchor": "end", class: "sankey-col-title" },
      t("sankeyColOrigin", null, lang)
    )
  );
  svg.appendChild(
    el(
      "text",
      { x: width / 2, y: 18, "text-anchor": "middle", class: "sankey-col-sub" },
      mode === "net" ? t("sankeySubNet", null, lang) : t("sankeySubGross", null, lang)
    )
  );
  svg.appendChild(
    el(
      "text",
      { x: rightX, y: 18, "text-anchor": "start", class: "sankey-col-title" },
      t("sankeyColDest", null, lang)
    )
  );

  // Ribbons layer
  const linksLayer = el("g", { class: "sankey-links" });
  const hasFilter = Boolean(activeBucket || activeLinkKey);

  orderedLinks.forEach((link, idx) => {
    const src = leftMap.get(link.source);
    const dst = rightMap.get(link.target);
    if (!src || !dst) return;

    const srcThickness = Math.max(2.5, (link.usd / (src.usd || 1)) * src.h);
    const dstThickness = Math.max(2.5, (link.usd / (dst.usd || 1)) * dst.h);

    const y0Top = src.y + src.offset;
    const y0Bot = Math.min(src.y + src.h, y0Top + srcThickness);
    src.offset += srcThickness;

    const y1Top = dst.y + dst.offset;
    const y1Bot = Math.min(dst.y + dst.h, y1Top + dstThickness);
    dst.offset += dstThickness;

    const x0 = leftX + nodeWidth + 2;
    const x1 = rightX - 2;
    const cx = (x0 + x1) / 2;

    const d = [
      `M ${x0} ${y0Top}`,
      `C ${cx} ${y0Top}, ${cx} ${y1Top}, ${x1} ${y1Top}`,
      `L ${x1} ${y1Bot}`,
      `C ${cx} ${y1Bot}, ${cx} ${y0Bot}, ${x0} ${y0Bot}`,
      "Z",
    ].join(" ");

    const gradId = `sg-${idx}-${link.source}-${link.target}`;
    const grad = el("linearGradient", { id: gradId, gradientUnits: "userSpaceOnUse", x1: x0, x2: x1 });
    const startColor = link.tone === "bull" ? "#22c55e" : link.tone === "bear" ? "#ef4444" : src.color;
    const endColor = link.tone === "bull" ? "#10b981" : link.tone === "bear" ? "#f97316" : dst.color;
    grad.appendChild(el("stop", { offset: "0%", "stop-color": startColor, "stop-opacity": "0.62" }));
    grad.appendChild(el("stop", { offset: "100%", "stop-color": endColor, "stop-opacity": "0.78" }));
    defs.appendChild(grad);

    const isSelected = activeLinkKey === link.key;
    const matchesBucket = activeBucket && (link.source === activeBucket || link.target === activeBucket);
    const isDimmed = hasFilter && !isSelected && !matchesBucket;
    const srcLabel = getBucketLabels(src.id, src, lang).label;
    const dstLabel = getBucketLabels(dst.id, dst, lang).label;
    const actionLabel = translateActionLabel(link.label, lang);

    const path = el("path", {
      d,
      fill: `url(#${gradId})`,
      class: `sankey-ribbon${isSelected ? " is-active" : ""}${isDimmed ? " is-dimmed" : ""}`,
      tabindex: "0",
      role: "button",
      "aria-label": `${srcLabel} ${t("sankeyTo", null, lang)} ${dstLabel}: ${formatCompactUsd(link.usd)}`,
    });

    const showTip = (ev) => {
      if (!tooltipEl) return;
      const share = totalDisplayedUsd > 0 ? ((link.usd / totalDisplayedUsd) * 100).toFixed(1) : "0.0";
      const netNote =
        mode === "net" && link.reverseUsd > 0
          ? `<div class="tip-meta">${escapeHtml(t("sankeyTipGrossNote", { gross: formatCompactUsd(link.grossUsd), reverse: formatCompactUsd(link.reverseUsd) }, lang))}</div>`
          : "";
      tooltipEl.innerHTML = `
        <div class="tip-title">${escapeHtml(srcLabel)} → ${escapeHtml(dstLabel)}</div>
        <div class="tip-badge" style="color:${link.color}">${escapeHtml(actionLabel)}</div>
        <div class="tip-grid">
          <span>${escapeHtml(mode === "net" ? t("sankeyTipNet", null, lang) : t("sankeyTipVol", null, lang))}</span><strong>${formatExactUsd(link.usd)}</strong>
          <span>${escapeHtml(t("sankeyTipTokens", null, lang))}</span><strong>${formatCompactTokens(link.amount, symbol)}</strong>
          <span>${escapeHtml(t("sankeyTipTxs", null, lang))}</span><strong>${link.txCount} (${share}%)</strong>
        </div>
        ${netNote}
        <div class="tip-hint">${escapeHtml(t("sankeyTipHint", null, lang))}</div>
      `;
      positionTooltip(tooltipEl, ev, container);
    };

    path.addEventListener("mousemove", showTip);
    path.addEventListener("mouseenter", showTip);
    path.addEventListener("mouseleave", () => hideTooltip(tooltipEl));
    path.addEventListener("click", () => onSelectLink?.(isSelected ? null : link.key));
    path.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        onSelectLink?.(isSelected ? null : link.key);
      }
    });

    linksLayer.appendChild(path);

    // Inline pill label on thick ribbons so you read top flows without even hovering!
    const midThickness = (srcThickness + dstThickness) / 2;
    if (midThickness >= 22 && !isDimmed) {
      const midY = ((y0Top + y0Bot) / 2 + (y1Top + y1Bot) / 2) / 2;
      const lbl = el(
        "text",
        {
          x: cx,
          y: midY + 4,
          "text-anchor": "middle",
          class: "sankey-ribbon-label",
        },
        `${actionLabel} · ${formatCompactUsd(link.usd)}`
      );
      linksLayer.appendChild(lbl);
    }
  });
  svg.appendChild(linksLayer);

  // Nodes layer
  const nodesLayer = el("g", { class: "sankey-nodes" });

  function drawColumnNodes(map, side) {
    for (const n of map.values()) {
      const x = side === "left" ? leftX : rightX;
      const isSelected = activeBucket === n.id;
      const linkParts = activeLinkKey ? activeLinkKey.split("->") : [];
      const isDimmed = hasFilter && !isSelected && !linkParts.includes(n.id);
      const nLabel = getBucketLabels(n.id, n, lang).label;
      const g = el("g", {
        class: `sankey-node${isSelected ? " is-active" : ""}${isDimmed ? " is-dimmed" : ""}`,
        tabindex: "0",
        role: "button",
        "aria-label": `${nLabel}: ${formatCompactUsd(n.usd)}`,
      });

      g.appendChild(
        el("rect", {
          x,
          y: n.y,
          width: nodeWidth,
          height: n.h,
          rx: 4,
          fill: n.color,
        })
      );

      const labelX = side === "left" ? x - 12 : x + nodeWidth + 12;
      const anchor = side === "left" ? "end" : "start";
      const cy = n.y + n.h / 2;

      g.appendChild(
        el("text", { x: labelX, y: cy - 2, "text-anchor": anchor, class: "sankey-node-name" }, nLabel)
      );
      g.appendChild(
        el(
          "text",
          { x: labelX, y: cy + 13, "text-anchor": anchor, class: "sankey-node-val" },
          formatCompactUsd(n.usd)
        )
      );

      g.addEventListener("click", () => onSelectBucket?.(isSelected ? null : n.id));
      g.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelectBucket?.(isSelected ? null : n.id);
        }
      });

      nodesLayer.appendChild(g);
    }
  }

  drawColumnNodes(leftMap, "left");
  drawColumnNodes(rightMap, "right");
  svg.appendChild(nodesLayer);

  container.appendChild(svg);
}

function positionTooltip(tooltipEl, ev, container) {
  tooltipEl.classList.add("is-visible");
  const rect = container.getBoundingClientRect();
  const relX = ev.clientX - rect.left;
  const relY = ev.clientY - rect.top;
  const tipW = tooltipEl.offsetWidth || 240;
  const tipH = tooltipEl.offsetHeight || 110;
  const left = relX + 16 + tipW > rect.width ? Math.max(8, relX - tipW - 14) : relX + 16;
  const top = relY + 12 + tipH > rect.height ? Math.max(8, relY - tipH - 12) : relY + 12;
  tooltipEl.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
}

function hideTooltip(tooltipEl) {
  if (tooltipEl) tooltipEl.classList.remove("is-visible");
}
