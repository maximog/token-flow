import test from "node:test";
import assert from "node:assert/strict";

import {
  PRICE_INTERVALS,
  composePriceSeries,
  dividePriceSeries,
  loadDexPriceHistory,
} from "../public/rpc.js";
import { computePriceStats, computeYDomain } from "../public/price-chart.js";
import { formatDexPrice, formatPriceAxisLabelArg } from "../public/format.js";
import { TOKENS, APYX_CONTRACTS } from "../public/registry.js";

test("PRICE_INTERVALS exposes 6h, 24h, 3d, 7d, 30d, and 90d with increasing durations", () => {
  const keys = Object.keys(PRICE_INTERVALS);
  assert.deepEqual(keys, ["6h", "24h", "3d", "7d", "30d", "90d"]);
  for (let i = 1; i < keys.length; i++) {
    assert.ok(PRICE_INTERVALS[keys[i]].seconds > PRICE_INTERVALS[keys[i - 1]].seconds);
  }
});

test("composePriceSeries multiplies apyUSD/apxUSD by apxUSD/USDC with exact and nearest-timestamp matching", () => {
  const apyApx = [
    { time: 1000, open: 1.44, high: 1.45, low: 1.43, close: 1.445 },
    { time: 4600, open: 1.445, high: 1.46, low: 1.44, close: 1.45 },
  ];
  const apxUsdc = [
    { time: 1000, open: 0.98, high: 0.982, low: 0.978, close: 0.98 },
    { time: 4590, open: 0.975, high: 0.98, low: 0.97, close: 0.975 }, // 10s skew still matches
  ];

  const out = composePriceSeries(apyApx, apxUsdc);
  assert.equal(out.length, 2);
  assert.equal(out[0].time, 1000);
  assert.ok(Math.abs(out[0].close - 1.445 * 0.98) < 1e-9);
  assert.equal(out[1].time, 4600);
  assert.ok(Math.abs(out[1].close - 1.45 * 0.975) < 1e-9);
  assert.ok(out[0].high >= out[0].close && out[0].low <= out[0].close);
});

test("dividePriceSeries computes apyUSD/apxUSD ratio from USD fallback series", () => {
  const apyUsd = [
    { time: 1000, open: 1.41, high: 1.41, low: 1.41, close: 1.41 },
    { time: 4600, open: 1.43, high: 1.43, low: 1.43, close: 1.43 },
  ];
  const apxUsd = [
    { time: 1000, open: 0.98, high: 0.98, low: 0.98, close: 0.98 },
    { time: 4600, open: 0.99, high: 0.99, low: 0.99, close: 0.99 },
  ];

  const ratio = dividePriceSeries(apyUsd, apxUsd);
  assert.equal(ratio.length, 2);
  assert.ok(Math.abs(ratio[0].close - 1.41 / 0.98) < 1e-9);
  assert.ok(Math.abs(ratio[1].close - 1.43 / 0.99) < 1e-9);
});

test("loadDexPriceHistory routes apxUSD vs USDC, apyUSD vs USDC, and apyUSD vs apxUSD to Curve OHLC", async () => {
  const requestedUrls = [];
  const mockFetch = async (url) => {
    requestedUrls.push(url);
    const isApyApx = url.includes(APYX_CONTRACTS.curveApyApx);
    const isApxUsdc = url.includes(APYX_CONTRACTS.curveApxUsdc);
    const data = isApyApx
      ? [
          { time: 1000, open: 1.44, high: 1.445, low: 1.438, close: 1.44 },
          { time: 4600, open: 1.44, high: 1.45, low: 1.44, close: 1.448 },
        ]
      : isApxUsdc
        ? [
            { time: 1000, open: 0.97, high: 0.975, low: 0.968, close: 0.972 },
            { time: 4600, open: 0.972, high: 0.982, low: 0.97, close: 0.98 },
          ]
        : [];
    return { ok: true, status: 200, json: async () => ({ data }) };
  };

  // 1. apxUSD always vs USDC (even if quote param is something else)
  const apxRes = await loadDexPriceHistory(TOKENS.apxUSD, {
    rangeId: "24h",
    quote: "apxUSD",
    forceRefresh: true,
    nowSec: 10000,
    fetchFn: mockFetch,
  });
  assert.equal(apxRes.quote, "USDC");
  assert.equal(apxRes.points.length, 2);
  assert.ok(Math.abs(apxRes.points[1].close - 0.98) < 1e-9);
  assert.match(requestedUrls[0], new RegExp(`main_token=${APYX_CONTRACTS.usdc}`));
  assert.match(requestedUrls[0], new RegExp(`reference_token=${APYX_CONTRACTS.apxUSD}`));

  // 2. apyUSD vs apxUSD uses Curve apyUSD/apxUSD directly
  const apyApxRes = await loadDexPriceHistory(TOKENS.apyUSD, {
    rangeId: "30d",
    quote: "apxUSD",
    forceRefresh: true,
    nowSec: 10000,
    fetchFn: mockFetch,
  });
  assert.equal(apyApxRes.quote, "apxUSD");
  assert.equal(apyApxRes.points.length, 2);
  assert.ok(Math.abs(apyApxRes.points[1].close - 1.448) < 1e-9);

  // 3. apyUSD vs USDC composes Curve apyUSD/apxUSD * Curve apxUSD/USDC
  const apyUsdcRes = await loadDexPriceHistory(TOKENS.apyUSD, {
    rangeId: "90d",
    quote: "USDC",
    forceRefresh: true,
    nowSec: 10000,
    fetchFn: mockFetch,
  });
  assert.equal(apyUsdcRes.quote, "USDC");
  assert.equal(apyUsdcRes.points.length, 2);
  assert.ok(Math.abs(apyUsdcRes.points[1].close - 1.448 * 0.98) < 1e-9);
});

test("loadDexPriceHistory falls back cleanly to DefiLlama when Curve API fails", async () => {
  const mockFetch = async (url) => {
    if (url.includes("prices.curve.finance")) {
      return { ok: false, status: 503, json: async () => ({}) };
    }
    if (url.includes("coins.llama.fi")) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          coins: {
            [`ethereum:${APYX_CONTRACTS.apxUSD}`]: {
              prices: [
                { timestamp: 1000, price: 0.96 },
                { timestamp: 4600, price: 0.98 },
              ],
            },
          },
        }),
      };
    }
    throw new Error(`Unexpected URL ${url}`);
  };

  const res = await loadDexPriceHistory(TOKENS.apxUSD, {
    rangeId: "6h",
    forceRefresh: true,
    nowSec: 10000,
    fetchFn: mockFetch,
  });
  assert.equal(res.points.length, 2);
  assert.match(res.source, /DefiLlama/);
  assert.equal(res.points[1].close, 0.98);
});

test("computePriceStats, computeYDomain, and formatDexPrice handle stablecoin and reference lines cleanly", () => {
  const pts = [
    { time: 1000, open: 0.96, high: 0.965, low: 0.955, close: 0.96 },
    { time: 2000, open: 0.96, high: 0.985, low: 0.96, close: 0.98 },
  ];
  const stats = computePriceStats(pts);
  assert.equal(stats.first, 0.96);
  assert.equal(stats.last, 0.98);
  assert.equal(stats.min, 0.955);
  assert.equal(stats.max, 0.985);
  assert.ok(Math.abs(stats.changePct - ((0.98 - 0.96) / 0.96) * 100) < 1e-9);

  // Peg 1.00 is within ~3% of 0.97 mid, so Y domain expands gently to include it
  const dom = computeYDomain(pts, { refValue: 1.0 });
  assert.ok(dom.yMin < 0.96);
  assert.ok(dom.yMax > 1.0);

  // Far-away reference value does not crush the chart
  const domFar = computeYDomain(pts, { refValue: 2.5 });
  assert.ok(domFar.yMax < 1.1);

  assert.equal(formatDexPrice(0.98, "USDC"), "0.9800 USDC");
  assert.equal(formatDexPrice(1.445, "apxUSD"), "1.4450 apxUSD");
  assert.equal(formatDexPrice(2540.5, "USD"), "2,540.50 USD");
  assert.equal(formatDexPrice(0.001234, "USD"), "0.001234 USD");
  assert.equal(formatDexPrice(NaN, "USDC"), "—");

  // Axis formatting in ART (UTC-3)
  assert.match(formatPriceAxisLabelArg(1795894200, "24h"), /^\d{2}:\d{2}$/);
  assert.match(formatPriceAxisLabelArg(1795894200, "90d"), /^\d{2}\/\d{2}$/);
});
