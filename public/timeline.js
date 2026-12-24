// Compact Net-Pressure Activity Timeline SVG (green inflows upward, red outflows downward).

import { formatCompactUsd, formatBucketLabelArg, formatTimestampArg, escapeHtml } from "./format.js";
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

export function renderTimeline(container, buckets, { hours = 24, tooltipEl, lang = "en" } = {}) {
  container.innerHTML = "";
  if (!buckets || !buckets.length) return;

  const maxVal = Math.max(
    1,
    ...buckets.map((b) => Math.max(b.inflowUsd, b.outflowUsd, b.neutralUsd))
  );

  const width = 960;
  const height = 112;
  const padL = 16;
  const padR = 16;
  const padT = 12;
  const padB = 22;
  const midY = padT + (height - padT - padB) / 2;
  const halfH = (height - padT - padB) / 2 - 2;
  const plotW = width - padL - padR;
  const colW = plotW / buckets.length;
  const barW = Math.max(4, colW * 0.62);

  const svg = el("svg", {
    viewBox: `0 0 ${width} ${height}`,
    class: "timeline-svg",
    role: "img",
    "aria-label": t("timelineAria", null, lang),
  });

  // Zero baseline
  svg.appendChild(
    el("line", {
      x1: padL,
      y1: midY,
      x2: width - padR,
      y2: midY,
      class: "timeline-axis",
    })
  );

  const labelStep = Math.max(1, Math.ceil(buckets.length / 6));

  buckets.forEach((b, i) => {
    const x = padL + i * colW + (colW - barW) / 2;
    const inH = b.inflowUsd > 0 ? Math.max(2, (b.inflowUsd / maxVal) * halfH) : 0;
    const outH = b.outflowUsd > 0 ? Math.max(2, (b.outflowUsd / maxVal) * halfH) : 0;

    const g = el("g", { class: "timeline-col" });

    // Invisible hover target
    g.appendChild(
      el("rect", {
        x: padL + i * colW,
        y: padT,
        width: colW,
        height: height - padT - padB,
        fill: "transparent",
      })
    );

    if (inH > 0) {
      g.appendChild(
        el("rect", {
          x,
          y: midY - inH,
          width: barW,
          height: inH,
          rx: 2,
          class: "tl-bar-in",
        })
      );
    }

    if (outH > 0) {
      g.appendChild(
        el("rect", {
          x,
          y: midY + 1,
          width: barW,
          height: outH,
          rx: 2,
          class: "tl-bar-out",
        })
      );
    }

    if (i % labelStep === 0 || i === buckets.length - 1) {
      svg.appendChild(
        el(
          "text",
          {
            x: x + barW / 2,
            y: height - 5,
            "text-anchor": i === 0 ? "start" : i === buckets.length - 1 ? "end" : "middle",
            class: "timeline-label",
          },
          formatBucketLabelArg(b.start, hours)
        )
      );
    }

    if (tooltipEl) {
      const show = (ev) => {
        const net = b.inflowUsd - b.outflowUsd;
        tooltipEl.innerHTML = `
          <div class="tip-title">${formatTimestampArg(b.start)}</div>
          <div class="tip-grid">
            <span class="c-bull">${escapeHtml(t("timelineTipIn", null, lang))}</span><strong>${formatCompactUsd(b.inflowUsd)}</strong>
            <span class="c-bear">${escapeHtml(t("timelineTipOut", null, lang))}</span><strong>${formatCompactUsd(b.outflowUsd)}</strong>
            <span>${escapeHtml(t("timelineTipNet", null, lang))}</span><strong class="${net >= 0 ? "c-bull" : "c-bear"}">${formatCompactUsd(net, { signed: true })}</strong>
            <span>${escapeHtml(t("timelineTipMoves", null, lang))}</span><strong>${b.txCount}</strong>
          </div>
        `;
        tooltipEl.classList.add("is-visible");
        const rect = container.getBoundingClientRect();
        const relX = ev.clientX - rect.left;
        const tipW = tooltipEl.offsetWidth || 210;
        const left = relX + 14 + tipW > rect.width ? Math.max(8, relX - tipW - 14) : relX + 14;
        tooltipEl.style.transform = `translate(${Math.round(left)}px, 6px)`;
      };
      g.addEventListener("mousemove", show);
      g.addEventListener("mouseenter", show);
      g.addEventListener("mouseleave", () => tooltipEl.classList.remove("is-visible"));
    }

    svg.appendChild(g);
  });

  container.appendChild(svg);
}
