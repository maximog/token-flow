import test from "node:test";
import assert from "node:assert/strict";

import {
  collapseTransfersToFlows,
  filterFlows,
  buildSankeyData,
  computeKpis,
  buildTimelineBuckets,
  buildSupplyDistribution,
  pairApxUsdcRedemptions,
  extractExecutionPrice,
} from "../public/flow-engine.js";
import {
  ZERO_ADDRESS,
  formatCompactUsd,
  formatTimestampArg,
  formatPct,
} from "../public/format.js";

const WALLET_A = "0x1111111111111111111111111111111111111111";
const WALLET_B = "0x2222222222222222222222222222222222222222";
const CURVE_APY_APX = "0xe41be7b340f7c2eda4da1e99b42ee1b228b526b7";
const CURVE_APX_USDC = "0x6f63deedc9870d6c16fc644c6654748352cdc87c";
const MORPHO = "0xbbbbbbbbbb9cc5e90e3b3af64bdaf62c37eeffcb";
const MORPHO_BUNDLER = "0x4095f064b8d3c3548a3bebfd0bbfd04750e30077";
const MORPHO_ADAPTER = "0x2cd020cb195673b4035073ae826e3c27a82efa81";
const PARASWAP = "0x6a000f20005980200259b80c5102003040001068";
const COW = "0x9008d19f58aabd9ed0d60971565aa8510560ab41";
const PENDLE_ROUTER = "0x888888888889758f76e7103c6cbf23abbf58f946";
const PENDLE_SY_APY = "0x04f8dca7bccd8997ac57ca6fef7c705e17d6bcb6";
const APY_VAULT = "0x38eeb52f0771140d10c4e9a9a72349a329fe8a6a";
const UNLOCK = "0x9bf51f33955ec70f87c4b5c49441815589043237";
const CCIP_APY = "0x0f1bac2ea0311130da778c1ca287204338739f73";

test("collapses multi-hop router transfers into a single semantic DEX sell", () => {
  const transfers = [
    { txHash: "0xtx1", blockNumber: 100, timestamp: 1700000100, from: WALLET_A, to: PARASWAP, amount: 50_000 },
    { txHash: "0xtx1", blockNumber: 100, timestamp: 1700000100, from: PARASWAP, to: CURVE_APY_APX, amount: 50_000 },
  ];
  const { flows, stats } = collapseTransfersToFlows(transfers, { priceUsd: 1.5, tokenId: "apyUSD" });

  assert.equal(flows.length, 1);
  assert.equal(flows[0].from, WALLET_A);
  assert.equal(flows[0].to, CURVE_APY_APX);
  assert.equal(flows[0].action, "dex_sell");
  assert.equal(flows[0].usdValue, 75_000);
  assert.equal(flows[0].hopsCollapsed, 1);
  assert.equal(stats.collapsedHopsCount, 1);
  assert.equal(stats.flashLoanTxCount, 0);
});

test("filters out pure flash-loan zero-net-delta round-trip transactions", () => {
  const transfers = [
    { txHash: "0xflash", blockNumber: 101, timestamp: 1700000200, from: MORPHO, to: MORPHO_BUNDLER, amount: 2_000_000 },
    { txHash: "0xflash", blockNumber: 101, timestamp: 1700000200, from: MORPHO_BUNDLER, to: MORPHO_ADAPTER, amount: 2_000_000 },
    { txHash: "0xflash", blockNumber: 101, timestamp: 1700000200, from: MORPHO_ADAPTER, to: MORPHO, amount: 2_000_000 },
  ];
  const { flows, stats } = collapseTransfersToFlows(transfers, { priceUsd: 1, tokenId: "apxUSD" });

  assert.equal(flows.length, 0);
  assert.equal(stats.flashLoanTxCount, 1);
});

test("classifies DeFi actions accurately across Morpho, Pendle, Unlock, Stake, DEX Buy/Arb, Bridge, and CoW P2P", () => {
  const transfers = [
    // DEX Buy
    { txHash: "0x1", blockNumber: 1, timestamp: 1000, from: CURVE_APY_APX, to: WALLET_A, amount: 20_000 },
    // DEX Arb (pool -> pool)
    { txHash: "0x2", blockNumber: 2, timestamp: 1010, from: CURVE_APY_APX, to: CURVE_APX_USDC, amount: 30_000 },
    // Pendle deposit via Pendle Router
    { txHash: "0x3", blockNumber: 3, timestamp: 1020, from: WALLET_A, to: PENDLE_ROUTER, amount: 40_000 },
    { txHash: "0x3", blockNumber: 3, timestamp: 1020, from: PENDLE_ROUTER, to: PENDLE_SY_APY, amount: 40_000 },
    // Morpho deposit via Bundler3
    { txHash: "0x4", blockNumber: 4, timestamp: 1030, from: WALLET_B, to: MORPHO_BUNDLER, amount: 60_000 },
    { txHash: "0x4", blockNumber: 4, timestamp: 1030, from: MORPHO_BUNDLER, to: MORPHO, amount: 60_000 },
    // Apyx Vault -> UnlockReceipt
    { txHash: "0x5", blockNumber: 5, timestamp: 1040, from: APY_VAULT, to: UNLOCK, amount: 100_000 },
    // UnlockReceipt -> Wallet (claim)
    { txHash: "0x6", blockNumber: 6, timestamp: 1050, from: UNLOCK, to: WALLET_B, amount: 25_000 },
    // Mint apxUSD
    { txHash: "0x7", blockNumber: 7, timestamp: 1060, from: ZERO_ADDRESS, to: WALLET_A, amount: 500_000 },
    // CCIP Bridge Out
    { txHash: "0x8", blockNumber: 8, timestamp: 1070, from: WALLET_A, to: CCIP_APY, amount: 80_000 },
    // CoW P2P settlement directly between two wallets
    { txHash: "0x9", blockNumber: 9, timestamp: 1080, from: WALLET_A, to: COW, amount: 15_000 },
    { txHash: "0x9", blockNumber: 9, timestamp: 1080, from: COW, to: WALLET_B, amount: 15_000 },
  ];

  const { flows } = collapseTransfersToFlows(transfers, { priceUsd: 1, tokenId: "apxUSD" });
  const byTx = new Map(flows.map((f) => [f.txHash, f]));

  assert.equal(byTx.get("0x1").action, "dex_buy");
  assert.equal(byTx.get("0x2").action, "dex_arb");
  assert.equal(byTx.get("0x3").action, "pendle_deposit");
  assert.equal(byTx.get("0x4").action, "morpho_deposit");
  assert.equal(byTx.get("0x5").action, "unlock");
  assert.equal(byTx.get("0x6").action, "claim");
  assert.equal(byTx.get("0x7").action, "mint");
  assert.equal(byTx.get("0x8").action, "bridge_out");
  assert.equal(byTx.get("0x9").action, "dex_sell");
  assert.match(byTx.get("0x9").actionLabel, /CoW/);
});

test("buildSankeyData cancels opposing flows in net mode and preserves both in gross mode", () => {
  const transfers = [
    // $300k sold into Curve
    { txHash: "0xa", blockNumber: 1, timestamp: 1000, from: WALLET_A, to: CURVE_APY_APX, amount: 300_000 },
    // $120k bought from Curve
    { txHash: "0xb", blockNumber: 2, timestamp: 1010, from: CURVE_APY_APX, to: WALLET_B, amount: 120_000 },
  ];
  const { flows } = collapseTransfersToFlows(transfers, { priceUsd: 1, tokenId: "apxUSD" });

  const net = buildSankeyData(flows, { mode: "net", defiOnly: true });
  assert.equal(net.links.length, 1);
  assert.equal(net.links[0].source, "wallets");
  assert.equal(net.links[0].target, "dex_curve");
  assert.equal(net.links[0].usd, 180_000);
  assert.equal(net.links[0].grossUsd, 300_000);
  assert.equal(net.links[0].reverseUsd, 120_000);

  const gross = buildSankeyData(flows, { mode: "gross", defiOnly: true });
  assert.equal(gross.links.length, 2);
  assert.equal(gross.totalDisplayedUsd, 420_000);
});

test("buildSupplyDistribution accounts for totalSupply cleanly and computes holder period deltas", () => {
  const transfers = [
    { txHash: "0x1", blockNumber: 1, timestamp: 1000, from: WALLET_A, to: MORPHO, amount: 100_000 },
  ];
  const { flows } = collapseTransfersToFlows(transfers, { priceUsd: 1.5, tokenId: "apyUSD" });
  const { bucketDeltas } = buildSankeyData(flows, { mode: "gross", defiOnly: false });

  const supply = buildSupplyDistribution({
    totalSupply: 1_000_000,
    priceUsd: 1.5,
    holders: [
      { address: MORPHO, balance: 400_000 },
      { address: PENDLE_SY_APY, balance: 250_000 },
      { address: WALLET_A, balance: 120_000 },
    ],
    bucketDeltas,
    flows,
  });

  assert.equal(supply.defiLockedTokens, 650_000);
  assert.ok(Math.abs(supply.defiLockedShare - 0.65) < 1e-9);

  const sumSegments = supply.segments.reduce((s, x) => s + x.balance, 0);
  assert.equal(sumSegments, 1_000_000);

  const walletsSeg = supply.segments.find((s) => s.id === "wallets");
  assert.equal(walletsSeg.balance, 350_000);

  const morphoSeg = supply.segments.find((s) => s.id === "morpho");
  assert.equal(morphoSeg.deltaUsd, 150_000);

  const morphoHolder = supply.topHolders.find((h) => h.address === MORPHO);
  assert.equal(morphoHolder.deltaTokens, 100_000);
  const walletAHolder = supply.topHolders.find((h) => h.address === WALLET_A);
  assert.equal(walletAHolder.deltaTokens, -100_000);
});

test("filterFlows, computeKpis, buildTimelineBuckets, and format helpers work on edge cases", () => {
  const transfers = [
    { txHash: "0x1", blockNumber: 1, timestamp: 1700000100, from: CURVE_APY_APX, to: WALLET_A, amount: 50_000 },
    { txHash: "0x2", blockNumber: 2, timestamp: 1700000500, from: WALLET_A, to: WALLET_B, amount: 20_000 },
  ];
  const { flows } = collapseTransfersToFlows(transfers, { priceUsd: 1, tokenId: "apxUSD" });

  assert.equal(filterFlows(flows, { minUsd: 30_000 }).length, 1);
  assert.equal(filterFlows(flows, { defiOnly: true }).length, 1);

  const kpis = computeKpis(flows);
  assert.equal(kpis.dexBuyUsd, 50_000);
  assert.equal(kpis.dexNetUsd, 50_000);
  assert.equal(kpis.txCount, 2);

  const buckets = buildTimelineBuckets(flows, { fromTs: 1700000000, toTs: 1700001000, bucketCount: 5 });
  assert.equal(buckets.length, 5);
  assert.equal(buckets.reduce((s, b) => s + b.inflowUsd, 0), 50_000);

  assert.equal(formatCompactUsd(NaN), "—");
  assert.equal(formatCompactUsd(-250_000, { signed: true }), "−$250k");
  assert.equal(formatCompactUsd(1_450_000, { signed: true }), "+$1.45M");
  assert.equal(formatPct(0.0002), "<0.1%");
  assert.match(formatTimestampArg(1700000100), /ART$/);
});

test("pairApxUsdcRedemptions pairs apxUSD deposits with USDC payouts FIFO, respects minApx, and flags pending", () => {
  const now = 1_795_800_000;
  const RED_DESK = "0xe6f8ad24367c1038ad1ce15af72a62408ba33c46";

  // Verify flow classification for Redemption Desk
  const { flows } = collapseTransfersToFlows(
    [{ txHash: "0xred", blockNumber: 1, timestamp: now - 300, from: WALLET_A, to: RED_DESK, amount: 1_200_000 }],
    { priceUsd: 1, tokenId: "apxUSD" }
  );
  assert.equal(flows[0].action, "redemption_usdc");
  assert.equal(flows[0].toBucket, "redemption_desk");

  const paired = pairApxUsdcRedemptions({
    minApx: 250_000,
    nowSec: now,
    apxIn: [
      { txHash: "0xsmall", timestamp: now - 5000, from: WALLET_A, amount: 100_000 }, // filtered (<250k)
      { txHash: "0xa1", timestamp: now - 3600, from: WALLET_A, amount: 1_790_000 },
      { txHash: "0xb1", timestamp: now - 3500, from: WALLET_B, amount: 639_000 },
      { txHash: "0xa2", timestamp: now - 1800, from: WALLET_A, amount: 1_200_000 },
      { txHash: "0xpend", timestamp: now - 120, from: WALLET_B, amount: 300_000 }, // no USDC payout yet
    ],
    usdcOut: [
      { txHash: "0xu1", timestamp: now - 3250, to: WALLET_A, amount: 1_769_236 }, // matches 0xa1 (0.9884)
      { txHash: "0xu2", timestamp: now - 3080, to: WALLET_B, amount: 631_587 }, // matches 0xb1 (0.9884)
      { txHash: "0xu3", timestamp: now - 1620, to: WALLET_A, amount: 1_186_800 }, // matches 0xa2 (0.9890)
    ],
  });

  assert.equal(paired.items.length, 4); // 100k excluded
  assert.equal(paired.items[0].apxTxHash, "0xpend");
  assert.equal(paired.items[0].status, "pending");

  const a2 = paired.items.find((i) => i.apxTxHash === "0xa2");
  assert.equal(a2.status, "settled");
  assert.equal(a2.usdcTxHash, "0xu3");
  assert.ok(Math.abs(a2.rate - 0.989) < 1e-4);
  assert.equal(a2.lagSec, 180);

  const a1 = paired.items.find((i) => i.apxTxHash === "0xa1");
  assert.equal(a1.usdcTxHash, "0xu1");

  assert.equal(paired.summary.pendingCount, 1);
  assert.equal(paired.summary.totalApx7d, 3_929_000);
  assert.ok(Math.abs(paired.summary.latestRate - 0.989) < 1e-4);
});

test("extractExecutionPrice computes exact pool price, ignores split-route trader noise, handles CoW P2P, and detects LP adds", () => {
  const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
  const USDC = "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48";
  const APX = "0x98a878b1cd98131b271883b390f68d2c90674665";
  const APY = "0x38eeb52f0771140d10c4e9a9a72349a329fe8a6a";
  const pad = (addr) => "0x" + addr.slice(2).toLowerCase().padStart(64, "0");
  const hexVal = (amt, dec) => {
    const v = BigInt(Math.round(amt * 1e6)) * 10n ** BigInt(dec - 6);
    return "0x" + v.toString(16);
  };
  const mkLog = (token, from, to, amt, dec) => ({
    address: token,
    topics: [TRANSFER_TOPIC, pad(from), pad(to)],
    data: hexVal(amt, dec),
  });

  // 1. Curve apxUSD/USDC Buy where aggregator split trader's USDC across 2 pools
  const buyFlow = {
    action: "dex_buy",
    from: CURVE_APX_USDC,
    to: WALLET_A,
    fromBucket: "dex_curve",
    toBucket: "wallets",
    amount: 40_428,
  };
  const buyLogs = [
    mkLog(USDC, WALLET_A, CURVE_APX_USDC, 39_902.18, 6),
    mkLog(USDC, WALLET_A, WALLET_B, 678.65, 6), // other aggregator leg!
    mkLog(APX, CURVE_APX_USDC, WALLET_A, 40_428, 18),
  ];
  const buyPrice = extractExecutionPrice(buyFlow, buyLogs, { tokenAddress: APX, referencePrice: 1 });
  assert.equal(buyPrice.kind, "swap");
  assert.equal(buyPrice.quoteSymbol, "USDC");
  assert.ok(Math.abs(buyPrice.price - 0.987) < 0.001);
  assert.ok(buyPrice.diffPct < -1.0 && buyPrice.diffPct > -1.5);

  // 2. CoW P2P swap (no DEX pool -> falls back to trader net delta)
  const cowFlow = {
    action: "dex_sell",
    from: WALLET_A,
    to: WALLET_B,
    fromBucket: "wallets",
    toBucket: "wallets",
    amount: 43_997,
  };
  const cowLogs = [
    mkLog(APX, WALLET_A, WALLET_B, 43_997, 18),
    mkLog(USDC, WALLET_B, WALLET_A, 43_380.89, 6),
  ];
  const cowPrice = extractExecutionPrice(cowFlow, cowLogs, { tokenAddress: APX, referencePrice: 1 });
  assert.equal(cowPrice.kind, "swap");
  assert.equal(cowPrice.quoteSymbol, "USDC");
  assert.ok(Math.abs(cowPrice.price - 0.986) < 0.001);

  // 3. apyUSD Curve Sell -> apxUSD with discount vs ERC-4626 sharePrice
  const apySellFlow = {
    action: "dex_sell",
    from: WALLET_A,
    to: CURVE_APY_APX,
    fromBucket: "wallets",
    toBucket: "dex_curve",
    amount: 8_012,
  };
  const apySellLogs = [
    mkLog(APY, WALLET_A, CURVE_APY_APX, 8_012, 18),
    mkLog(APX, CURVE_APY_APX, WALLET_A, 11_563.02, 18),
  ];
  const apyPrice = extractExecutionPrice(apySellFlow, apySellLogs, { tokenAddress: APY, referencePrice: 1.4653 });
  assert.equal(apyPrice.kind, "swap");
  assert.equal(apyPrice.quoteSymbol, "apxUSD");
  assert.ok(Math.abs(apyPrice.price - 1.4432) < 0.001);
  assert.ok(apyPrice.diffPct < -1.4 && apyPrice.diffPct > -1.6);

  // 4. LP Deposit (both apyUSD and apxUSD go INTO pool -> flagged as "lp", not a bogus swap price!)
  const lpFlow = {
    action: "dex_sell",
    from: WALLET_A,
    to: CURVE_APY_APX,
    fromBucket: "wallets",
    toBucket: "dex_curve",
    amount: 34_075,
  };
  const lpLogs = [
    mkLog(APY, WALLET_A, CURVE_APY_APX, 34_075, 18),
    mkLog(APX, WALLET_A, CURVE_APY_APX, 49_127.32, 18),
  ];
  const lpRes = extractExecutionPrice(lpFlow, lpLogs, { tokenAddress: APY, referencePrice: 1.4653 });
  assert.equal(lpRes.kind, "lp");
  assert.equal(lpRes.label, "Depósito LP");
});

test("extractExecutionPrice handles frxUSD pools, split-route trader fallback denominator, and Uniswap v4 LP withdrawals", () => {
  const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
  const V4_MANAGER = "0x000000000004444c5dc75cb358380d2e3de08a90";
  const V4_MODIFY_LIQ = "0xf208f4912782fd25c7f114ca3723a2d5dd6f3bcc3ac8db5af63baa85f711d5ec";
  const USDC = "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48";
  const FRXUSD = "0xcacd6fd266af91b8aed52accc382b4e165586e29";
  const USD3 = "0x056b269eb1f75477a8666ae8c7fe01b64dd55ecc";
  const UNI_FRX_USD3 = "0xe11716e7e1bf7a9cbc56f485adf01f1e79409eed";
  const CURVE_USD3_FRX = "0x7ba89bc658c07569cfa6d7947adaa80181a24568";
  const ROUTER = "0x8f10b40000000000000000000000000000000001";
  const pad = (addr) => "0x" + addr.slice(2).toLowerCase().padStart(64, "0");
  const hexVal = (amt, dec) => {
    const v = BigInt(Math.round(amt * 1e6)) * 10n ** BigInt(dec - 6);
    return "0x" + v.toString(16);
  };
  const mkLog = (token, from, to, amt, dec) => ({
    address: token,
    topics: [TRANSFER_TOPIC, pad(from), pad(to)],
    data: hexVal(amt, dec),
  });

  // 1. Real USD3 split-route buy across Uniswap (frxUSD/USD3) + Curve (USD3/frxUSD)
  // Previously produced bogus 1.6988 USDC because frxUSD wasn't in QUOTE_TOKENS.
  const splitBuyFlow = {
    action: "dex_buy",
    from: UNI_FRX_USD3,
    to: WALLET_A,
    fromBucket: "dex_uni",
    toBucket: "wallets",
    amount: 29_432,
  };
  const splitBuyLogs = [
    mkLog(USDC, WALLET_A, ROUTER, 49_999.3, 6),
    mkLog(FRXUSD, ROUTER, UNI_FRX_USD3, 35_037.92, 18),
    mkLog(USD3, UNI_FRX_USD3, ROUTER, 29_432, 6),
    mkLog(FRXUSD, ROUTER, CURVE_USD3_FRX, 14_961.38, 18),
    mkLog(USD3, CURVE_USD3_FRX, ROUTER, 12_568, 6),
    mkLog(USD3, ROUTER, WALLET_A, 42_000, 6),
  ];
  const res1 = extractExecutionPrice(splitBuyFlow, splitBuyLogs, {
    tokenAddress: USD3,
    tokenDecimals: 6,
  });
  assert.equal(res1.kind, "swap");
  assert.equal(res1.quoteSymbol, "frxUSD");
  assert.ok(Math.abs(res1.price - 1.1905) < 0.002);

  // 2. Split-route fallback with NO pool match: uses trader's total target delta (42,000), not single leg (29,432)
  const noPoolFlow = {
    action: "dex_buy",
    from: ROUTER,
    to: WALLET_A,
    fromBucket: "wallets",
    toBucket: "wallets",
    amount: 29_432,
  };
  const noPoolLogs = [
    mkLog(USDC, WALLET_A, ROUTER, 49_999.3, 6),
    mkLog(USD3, ROUTER, WALLET_A, 42_000, 6),
  ];
  const res2 = extractExecutionPrice(noPoolFlow, noPoolLogs, {
    tokenAddress: USD3,
    tokenDecimals: 6,
  });
  assert.equal(res2.kind, "swap");
  assert.equal(res2.quoteSymbol, "USDC");
  assert.ok(Math.abs(res2.price - 49_999.3 / 42_000) < 0.001);

  // 3. Uniswap v4 ModifyLiquidity without Swap is classified as LP withdrawal
  const v4Flow = {
    action: "dex_buy",
    from: V4_MANAGER,
    to: WALLET_A,
    fromBucket: "dex_uni",
    toBucket: "wallets",
    amount: 42_774.58,
  };
  const v4Logs = [
    { address: V4_MANAGER, topics: [V4_MODIFY_LIQ], data: "0x" },
    mkLog(USD3, V4_MANAGER, WALLET_A, 42_774.58, 6),
    mkLog(USDC, V4_MANAGER, WALLET_A, 19.99, 6),
  ];
  const res3 = extractExecutionPrice(v4Flow, v4Logs, {
    tokenAddress: USD3,
    tokenDecimals: 6,
  });
  assert.equal(res3.kind, "lp");
  assert.equal(res3.label, "Retiro LP");
});
