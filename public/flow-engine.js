// Pure DeFi transaction collapsing, semantic classification, Sankey aggregation & Supply breakdown engine.
// 100% deterministic and offline-testable.

import { BUCKETS, QUOTE_TOKENS, resolveEntity } from "./registry.js";
import { ZERO_ADDRESS } from "./format.js";

const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const UNISWAP_V4_POOL_MANAGER = "0x000000000004444c5dc75cb358380d2e3de08a90";
const UNISWAP_V4_MODIFY_LIQUIDITY_TOPIC =
  "0xf208f4912782fd25c7f114ca3723a2d5dd6f3bcc3ac8db5af63baa85f711d5ec";
const UNISWAP_V4_SWAP_TOPIC =
  "0x40e9cecb9f5f1f1c5b9c97dec2917b7ee92e57ba5563708daca94dd84ad7112f";

const DUST_EPSILON = 1e-6;

export const ACTION_META = {
  dex_buy: { label: "Compra DEX", group: "dex", tone: "bull", color: "#22c55e" },
  dex_sell: { label: "Venta DEX", group: "dex", tone: "bear", color: "#ef4444" },
  dex_arb: { label: "Arbitraje DEX", group: "dex", tone: "neutral", color: "#a855f7" },
  mint: { label: "Mint / Emisión", group: "protocol", tone: "bull", color: "#a78bfa" },
  burn: { label: "Burn / Redención", group: "protocol", tone: "bear", color: "#f97316" },
  redemption_usdc: { label: "Redención → USDC", group: "protocol", tone: "bear", color: "#fb7185" },
  redemption_desk_out: { label: "Salida Redemption Desk", group: "protocol", tone: "neutral", color: "#fda4af" },
  stake: { label: "Stake → apyUSD", group: "protocol", tone: "bull", color: "#38bdf8" },
  unstake: { label: "Salida Vault", group: "protocol", tone: "bear", color: "#f59e0b" },
  unlock: { label: "Unlock (Cooldown)", group: "protocol", tone: "bear", color: "#f59e0b" },
  claim: { label: "Claim Unlock", group: "protocol", tone: "neutral", color: "#fbbf24" },
  morpho_deposit: { label: "Depósito Morpho", group: "morpho", tone: "bull", color: "#3b82f6" },
  morpho_withdraw: { label: "Retiro Morpho", group: "morpho", tone: "bear", color: "#60a5fa" },
  pendle_deposit: { label: "Depósito Pendle", group: "pendle", tone: "bull", color: "#14b8a6" },
  pendle_withdraw: { label: "Retiro Pendle", group: "pendle", tone: "bear", color: "#2dd4bf" },
  tranche_deposit: { label: "Depósito Tranche", group: "yield", tone: "bull", color: "#8b5cf6" },
  tranche_withdraw: { label: "Retiro Tranche", group: "yield", tone: "bear", color: "#a78bfa" },
  bridge_out: { label: "Bridge Salida", group: "bridge", tone: "neutral", color: "#fb923c" },
  bridge_in: { label: "Bridge Entrada", group: "bridge", tone: "bull", color: "#fdba74" },
  transfer: { label: "Transferencia", group: "transfer", tone: "neutral", color: "#94a3b8" },
};

const isDexBucket = (b) => b === "dex_curve" || b === "dex_uni" || b === "dex_other";

/**
 * Classify a collapsed directional flow (fromEntity -> toEntity) into a clean DeFi action.
 */
export function classifyFlow(fromEntity, toEntity, tokenId = "") {
  const fb = fromEntity.bucket;
  const tb = toEntity.bucket;

  // 1. Mint / Burn (0x0)
  if (fromEntity.address === ZERO_ADDRESS) {
    if (tokenId === "apyUSD") return { action: "stake", label: "Stake / Mint apyUSD" };
    return { action: "mint", label: ACTION_META.mint.label };
  }
  if (toEntity.address === ZERO_ADDRESS) {
    if (tokenId === "apyUSD") return { action: "unlock", label: "Unstake / Unlock apyUSD" };
    return { action: "burn", label: ACTION_META.burn.label };
  }

  // 2. Apyx Redemption Desk (apxUSD -> USDC) & Vault/Unlock flows
  if (tb === "redemption_desk") return { action: "redemption_usdc", label: ACTION_META.redemption_usdc.label };
  if (fb === "redemption_desk") return { action: "redemption_desk_out", label: ACTION_META.redemption_desk_out.label };
  if (tb === "apyx_vault") return { action: "stake", label: ACTION_META.stake.label };
  if (fb === "apyx_vault" && tb === "unlock") return { action: "unlock", label: "Inicio Unlock (Vault)" };
  if (tb === "unlock") return { action: "unlock", label: ACTION_META.unlock.label };
  if (fb === "unlock") return { action: "claim", label: ACTION_META.claim.label };
  if (fb === "apyx_vault") return { action: "unstake", label: ACTION_META.unstake.label };

  // 3. DEX activity
  if (isDexBucket(fb) && isDexBucket(tb)) {
    return { action: "dex_arb", label: ACTION_META.dex_arb.label };
  }
  if (isDexBucket(tb)) {
    return { action: "dex_sell", label: `Venta en ${BUCKETS[tb]?.shortLabel || "DEX"}` };
  }
  if (isDexBucket(fb)) {
    return { action: "dex_buy", label: `Compra en ${BUCKETS[fb]?.shortLabel || "DEX"}` };
  }

  // 4. Morpho Blue
  if (tb === "morpho") return { action: "morpho_deposit", label: ACTION_META.morpho_deposit.label };
  if (fb === "morpho") return { action: "morpho_withdraw", label: ACTION_META.morpho_withdraw.label };

  // 5. Pendle
  if (tb === "pendle") return { action: "pendle_deposit", label: ACTION_META.pendle_deposit.label };
  if (fb === "pendle") return { action: "pendle_withdraw", label: ACTION_META.pendle_withdraw.label };

  // 6. Tranche / Royco / Kernel
  if (tb === "tranche") return { action: "tranche_deposit", label: ACTION_META.tranche_deposit.label };
  if (fb === "tranche") return { action: "tranche_withdraw", label: ACTION_META.tranche_withdraw.label };

  // 7. Cross-chain bridge
  if (tb === "bridge") return { action: "bridge_out", label: ACTION_META.bridge_out.label };
  if (fb === "bridge") return { action: "bridge_in", label: ACTION_META.bridge_in.label };

  return { action: "transfer", label: ACTION_META.transfer.label };
}

/**
 * Collapse raw ERC-20 Transfer logs into clean, deduplicated semantic DeFi Flow Events.
 *
 * Key insight: by computing each address's NET delta per transaction hash:
 * - Intermediate router hops (ParaSwap, CoW, 1inch, Bundler3, Pendle Router, Morpho Adapters) net to 0 and disappear!
 * - Flash loans and atomic round-trips net to 0 and are counted as filtered noise instead of fake volume!
 * - True source(s) and destination(s) remain and are matched cleanly.
 *
 * @param {Array<{txHash:string, blockNumber:number, timestamp:number, from:string, to:string, amount:number}>} transfers
 * @param {Object} opts
 * @param {number} opts.priceUsd
 * @param {string} opts.tokenId
 * @param {Object} opts.dynamicEntities
 */
export function collapseTransfersToFlows(
  transfers,
  { priceUsd = 1, tokenId = "", dynamicEntities = {} } = {}
) {
  const byTx = new Map();
  for (const t of transfers || []) {
    if (!t || !Number.isFinite(t.amount) || t.amount <= DUST_EPSILON) continue;
    const from = String(t.from || "").toLowerCase();
    const to = String(t.to || "").toLowerCase();
    if (!from || !to || from === to) continue;
    let group = byTx.get(t.txHash);
    if (!group) {
      group = {
        txHash: t.txHash,
        blockNumber: t.blockNumber,
        timestamp: t.timestamp,
        transfers: [],
      };
      byTx.set(t.txHash, group);
    }
    group.transfers.push({ from, to, amount: t.amount });
  }

  const flows = [];
  let flashLoanTxCount = 0;
  let collapsedHopsCount = 0;

  for (const tx of byTx.values()) {
    const netByAddr = new Map();
    let touchedDexRouter = null;

    for (const tr of tx.transfers) {
      netByAddr.set(tr.from, (netByAddr.get(tr.from) || 0) - tr.amount);
      netByAddr.set(tr.to, (netByAddr.get(tr.to) || 0) + tr.amount);

      const fe = resolveEntity(tr.from, dynamicEntities);
      const te = resolveEntity(tr.to, dynamicEntities);
      if (fe.passthrough && isDexBucket(fe.bucket)) touchedDexRouter = fe;
      if (te.passthrough && isDexBucket(te.bucket)) touchedDexRouter = te;
    }

    const senders = [];
    const receivers = [];
    for (const [addr, delta] of netByAddr.entries()) {
      if (delta < -DUST_EPSILON) senders.push({ addr, amount: -delta });
      else if (delta > DUST_EPSILON) receivers.push({ addr, amount: delta });
      else collapsedHopsCount++;
    }

    // Pure flash loan / self-loop tx where every address ends at 0 net delta.
    if (senders.length === 0 || receivers.length === 0) {
      flashLoanTxCount++;
      continue;
    }

    // Sort largest first for deterministic greedy matching
    senders.sort((a, b) => b.amount - a.amount);
    receivers.sort((a, b) => b.amount - a.amount);

    const totalOut = senders.reduce((s, x) => s + x.amount, 0);
    if (totalOut <= DUST_EPSILON) continue;

    // Match senders to receivers (greedy largest-first keeps 1-to-1 and 1-to-N crisp without N*M explosion)
    let si = 0;
    let ri = 0;
    let sRem = senders[0].amount;
    let rRem = receivers[0].amount;
    let legIndex = 0;

    while (si < senders.length && ri < receivers.length) {
      const matched = Math.min(sRem, rRem);
      if (matched > DUST_EPSILON) {
        const fromEntity = resolveEntity(senders[si].addr, dynamicEntities);
        const toEntity = resolveEntity(receivers[ri].addr, dynamicEntities);
        let cls = classifyFlow(fromEntity, toEntity, tokenId);

        // Special case: CoW P2P / aggregator settlement directly between two wallets
        // (neither is a DEX pool, yet the tx routed through CoW/1inch/ParaSwap).
        let effectiveFrom = fromEntity;
        let effectiveTo = toEntity;
        if (cls.action === "transfer" && touchedDexRouter) {
          cls = { action: "dex_sell", label: `Swap vía ${touchedDexRouter.label}` };
          // Keep wallet labels for table, mark router detail
          effectiveTo = { ...toEntity, viaRouter: touchedDexRouter.label };
        }

        const meta = ACTION_META[cls.action] || ACTION_META.transfer;
        flows.push({
          id: `${tx.txHash}:${legIndex++}`,
          txHash: tx.txHash,
          blockNumber: tx.blockNumber,
          timestamp: tx.timestamp,
          from: effectiveFrom.address,
          to: effectiveTo.address,
          fromLabel: effectiveFrom.label,
          toLabel: effectiveTo.label,
          fromBucket: effectiveFrom.bucket,
          toBucket: effectiveTo.bucket,
          amount: matched,
          usdValue: matched * priceUsd,
          action: cls.action,
          actionLabel: cls.label,
          actionGroup: meta.group,
          tone: meta.tone,
          color: meta.color,
          hopsCollapsed: Math.max(0, tx.transfers.length - 1),
          viaRouter: touchedDexRouter ? touchedDexRouter.label : null,
        });
      }

      sRem -= matched;
      rRem -= matched;
      if (sRem <= DUST_EPSILON) {
        si++;
        sRem = si < senders.length ? senders[si].amount : 0;
      }
      if (rRem <= DUST_EPSILON) {
        ri++;
        rRem = ri < receivers.length ? receivers[ri].amount : 0;
      }
    }
  }

  flows.sort((a, b) => b.timestamp - a.timestamp || b.usdValue - a.usdValue);

  return {
    flows,
    stats: {
      rawTransferCount: (transfers || []).length,
      txCount: byTx.size,
      flashLoanTxCount,
      collapsedHopsCount,
    },
  };
}

/**
 * Filter flows by minimum USD threshold, optional DeFi-only flag, and optional bucket/action filter.
 */
export function filterFlows(
  flows,
  { minUsd = 0, defiOnly = false, bucket = null, linkKey = null, actionGroup = "all", search = "" } = {}
) {
  const q = String(search || "").trim().toLowerCase();
  return (flows || []).filter((f) => {
    if (f.usdValue < minUsd) return false;
    if (defiOnly && f.action === "transfer") return false;
    if (linkKey) {
      const [src, dst] = linkKey.split("->");
      const matchesDirect = f.fromBucket === src && f.toBucket === dst;
      const matchesReverse = f.fromBucket === dst && f.toBucket === src;
      if (!matchesDirect && !matchesReverse) return false;
    } else if (bucket) {
      if (f.fromBucket !== bucket && f.toBucket !== bucket) return false;
    }
    if (actionGroup && actionGroup !== "all") {
      if (actionGroup === "dex" && f.actionGroup !== "dex") return false;
      else if (actionGroup === "protocol" && f.actionGroup !== "protocol") return false;
      else if (actionGroup === "morpho" && f.actionGroup !== "morpho") return false;
      else if (actionGroup === "pendle" && f.actionGroup !== "pendle" && f.actionGroup !== "yield") return false;
      else if (actionGroup === "bridge" && f.actionGroup !== "bridge") return false;
      else if (actionGroup === "transfer" && f.actionGroup !== "transfer") return false;
    }
    if (q) {
      const hay = `${f.from} ${f.to} ${f.fromLabel} ${f.toLabel} ${f.actionLabel} ${f.txHash}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

/**
 * Build clean 2-column Sankey data (Origin Bucket -> Destination Bucket).
 *
 * - mode === "net": Cancels opposing pairs (A->B vs B->A) so only net directional ribbons remain.
 * - mode === "gross": Keeps both A->B and B->A ribbons for total volume inspection.
 */
export function buildSankeyData(flows, { mode = "net", defiOnly = false } = {}) {
  const pairMap = new Map();
  const bucketTotals = new Map(); // per bucket net inflow/outflow

  for (const f of flows || []) {
    if (defiOnly && f.action === "transfer") continue;
    // Skip self-bucket loops (e.g., wallet -> wallet) in net mode unless explicitly included
    if (f.fromBucket === f.toBucket && defiOnly) continue;

    const key = `${f.fromBucket}->${f.toBucket}`;
    let entry = pairMap.get(key);
    if (!entry) {
      entry = {
        source: f.fromBucket,
        target: f.toBucket,
        usd: 0,
        amount: 0,
        txCount: 0,
        txHashes: new Set(),
        dominantAction: f.action,
        dominantLabel: f.actionLabel,
        dominantUsd: 0,
        actionBreakdown: new Map(),
      };
      pairMap.set(key, entry);
    }
    entry.usd += f.usdValue;
    entry.amount += f.amount;
    entry.txHashes.add(f.txHash);
    entry.txCount = entry.txHashes.size;
    const prevAct = entry.actionBreakdown.get(f.action) || { usd: 0, label: f.actionLabel, color: f.color, tone: f.tone };
    prevAct.usd += f.usdValue;
    entry.actionBreakdown.set(f.action, prevAct);
    if (prevAct.usd >= entry.dominantUsd) {
      entry.dominantUsd = prevAct.usd;
      entry.dominantAction = f.action;
      entry.dominantLabel = prevAct.label;
      entry.color = prevAct.color;
      entry.tone = prevAct.tone;
    }

    // Track bucket-level inflows/outflows
    if (f.fromBucket !== f.toBucket) {
      const outB = bucketTotals.get(f.fromBucket) || { inUsd: 0, outUsd: 0, inTokens: 0, outTokens: 0 };
      outB.outUsd += f.usdValue;
      outB.outTokens += f.amount;
      bucketTotals.set(f.fromBucket, outB);

      const inB = bucketTotals.get(f.toBucket) || { inUsd: 0, outUsd: 0, inTokens: 0, outTokens: 0 };
      inB.inUsd += f.usdValue;
      inB.inTokens += f.amount;
      bucketTotals.set(f.toBucket, inB);
    }
  }

  const links = [];
  const visitedUndirected = new Set();

  if (mode === "net") {
    for (const [key, ab] of pairMap.entries()) {
      if (ab.source === ab.target) {
        // Keep wallet-to-wallet transfers if not defiOnly as a clear gray ribbon
        if (!defiOnly && ab.usd > 0) {
          links.push({
            key,
            source: ab.source,
            target: ab.target,
            usd: ab.usd,
            grossUsd: ab.usd,
            reverseUsd: 0,
            amount: ab.amount,
            txCount: ab.txCount,
            action: ab.dominantAction,
            label: ab.dominantLabel,
            color: ab.color || "#94a3b8",
            tone: ab.tone || "neutral",
          });
        }
        continue;
      }

      const undir = ab.source < ab.target ? `${ab.source}|${ab.target}` : `${ab.target}|${ab.source}`;
      if (visitedUndirected.has(undir)) continue;
      visitedUndirected.add(undir);

      const ba = pairMap.get(`${ab.target}->${ab.source}`);
      const abUsd = ab.usd;
      const baUsd = ba ? ba.usd : 0;
      const netUsd = Math.abs(abUsd - baUsd);
      if (netUsd <= 1) continue;

      const winner = abUsd >= baUsd ? ab : ba;
      const loser = abUsd >= baUsd ? ba : ab;
      const netTokens = Math.abs(ab.amount - (ba ? ba.amount : 0));

      links.push({
        key: `${winner.source}->${winner.target}`,
        source: winner.source,
        target: winner.target,
        usd: netUsd,
        grossUsd: winner.usd,
        reverseUsd: loser ? loser.usd : 0,
        amount: netTokens,
        txCount: winner.txCount + (loser ? loser.txCount : 0),
        action: winner.dominantAction,
        label: winner.dominantLabel,
        color: winner.color || BUCKETS[winner.target]?.color || "#64748b",
        tone: winner.tone || "neutral",
      });
    }
  } else {
    for (const [key, ab] of pairMap.entries()) {
      if (ab.usd <= 1) continue;
      links.push({
        key,
        source: ab.source,
        target: ab.target,
        usd: ab.usd,
        grossUsd: ab.usd,
        reverseUsd: 0,
        amount: ab.amount,
        txCount: ab.txCount,
        action: ab.dominantAction,
        label: ab.dominantLabel,
        color: ab.color || BUCKETS[ab.target]?.color || "#64748b",
        tone: ab.tone || "neutral",
      });
    }
  }

  links.sort((a, b) => b.usd - a.usd);

  // Build left (origin) and right (destination) node lists
  const leftTotals = new Map();
  const rightTotals = new Map();
  for (const l of links) {
    leftTotals.set(l.source, (leftTotals.get(l.source) || 0) + l.usd);
    rightTotals.set(l.target, (rightTotals.get(l.target) || 0) + l.usd);
  }

  const toNodeList = (map) =>
    [...map.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([id, usd]) => ({
        id,
        label: BUCKETS[id]?.label || id,
        shortLabel: BUCKETS[id]?.shortLabel || id,
        color: BUCKETS[id]?.color || "#94a3b8",
        usd,
      }));

  const leftNodes = toNodeList(leftTotals);
  const rightNodes = toNodeList(rightTotals);
  const totalDisplayedUsd = links.reduce((s, l) => s + l.usd, 0);

  // Bucket net deltas for Supply cards
  const bucketDeltas = {};
  for (const [id, v] of bucketTotals.entries()) {
    bucketDeltas[id] = {
      inUsd: v.inUsd,
      outUsd: v.outUsd,
      netUsd: v.inUsd - v.outUsd,
      inTokens: v.inTokens,
      outTokens: v.outTokens,
      netTokens: v.inTokens - v.outTokens,
    };
  }

  return {
    mode,
    leftNodes,
    rightNodes,
    links,
    totalDisplayedUsd,
    bucketDeltas,
  };
}

/**
 * Compute executive KPI summary metrics from filtered flows.
 */
export function computeKpis(flows) {
  let dexBuyUsd = 0;
  let dexSellUsd = 0;
  let dexArbUsd = 0;
  let morphoNetUsd = 0;
  let pendleNetUsd = 0;
  let unlockUsd = 0;
  let stakeOrMintUsd = 0;
  let totalVolumeUsd = 0;
  const uniqueTxs = new Set();

  for (const f of flows || []) {
    totalVolumeUsd += f.usdValue;
    uniqueTxs.add(f.txHash);
    if (f.action === "dex_buy") dexBuyUsd += f.usdValue;
    else if (f.action === "dex_sell") dexSellUsd += f.usdValue;
    else if (f.action === "dex_arb") dexArbUsd += f.usdValue;
    else if (f.action === "morpho_deposit") morphoNetUsd += f.usdValue;
    else if (f.action === "morpho_withdraw") morphoNetUsd -= f.usdValue;
    else if (f.action === "pendle_deposit") pendleNetUsd += f.usdValue;
    else if (f.action === "pendle_withdraw") pendleNetUsd -= f.usdValue;
    else if (f.action === "unlock" || f.action === "burn") unlockUsd += f.usdValue;
    else if (f.action === "stake" || f.action === "mint") stakeOrMintUsd += f.usdValue;
  }

  return {
    dexBuyUsd,
    dexSellUsd,
    dexNetUsd: dexBuyUsd - dexSellUsd,
    dexArbUsd,
    morphoNetUsd,
    pendleNetUsd,
    protocolNetUsd: morphoNetUsd + pendleNetUsd + stakeOrMintUsd - unlockUsd,
    unlockUsd,
    stakeOrMintUsd,
    totalVolumeUsd,
    txCount: uniqueTxs.size,
    eventCount: (flows || []).length,
  };
}

/**
 * Compute hourly / multi-hour activity buckets for the timeline chart.
 */
export function buildTimelineBuckets(flows, { fromTs, toTs, bucketCount = 24 } = {}) {
  if (!Number.isFinite(fromTs) || !Number.isFinite(toTs) || toTs <= fromTs) return [];
  const step = Math.max(60, Math.ceil((toTs - fromTs) / bucketCount));
  const buckets = [];
  for (let i = 0; i < bucketCount; i++) {
    const start = fromTs + i * step;
    buckets.push({
      start,
      end: start + step,
      inflowUsd: 0, // bull: dex_buy, mint, stake, deposits
      outflowUsd: 0, // bear: dex_sell, burn, unlock, withdraws
      neutralUsd: 0, // transfers, arb, claims
      txCount: 0,
    });
  }
  for (const f of flows || []) {
    if (f.timestamp < fromTs || f.timestamp > toTs) continue;
    const idx = Math.min(bucketCount - 1, Math.max(0, Math.floor((f.timestamp - fromTs) / step)));
    const b = buckets[idx];
    b.txCount++;
    if (f.tone === "bull") b.inflowUsd += f.usdValue;
    else if (f.tone === "bear") b.outflowUsd += f.usdValue;
    else b.neutralUsd += f.usdValue;
  }
  return buckets;
}

/**
 * Build Current Supply Distribution ("¿Dónde están los tokens hoy?") by protocol bucket
 * + Top Holders enriched with period net balance delta.
 */
export function buildSupplyDistribution({
  totalSupply = 0,
  priceUsd = 1,
  holders = [],
  bucketDeltas = {},
  flows = [],
  dynamicEntities = {},
} = {}) {
  const seen = new Set();
  const bucketHoldings = new Map();
  const enrichedHolders = [];

  // Per-address net delta from flows in the selected window
  const addrDelta = new Map();
  for (const f of flows || []) {
    addrDelta.set(f.from, (addrDelta.get(f.from) || 0) - f.amount);
    addrDelta.set(f.to, (addrDelta.get(f.to) || 0) + f.amount);
  }

  let trackedProtocolSum = 0;

  for (const h of holders || []) {
    const addr = String(h.address || "").toLowerCase();
    if (!addr || seen.has(addr)) continue;
    seen.add(addr);
    const balance = Number(h.balance) || 0;
    if (balance <= DUST_EPSILON) continue;

    const ent = resolveEntity(addr, dynamicEntities);
    const deltaTokens = addrDelta.get(addr) || 0;

    enrichedHolders.push({
      address: addr,
      label: ent.label,
      kind: ent.kind || (ent.bucket === "wallets" ? "Wallet" : "Protocolo"),
      bucket: ent.bucket,
      color: BUCKETS[ent.bucket]?.color || "#94a3b8",
      balance,
      usdValue: balance * priceUsd,
      share: totalSupply > 0 ? balance / totalSupply : 0,
      deltaTokens,
      deltaUsd: deltaTokens * priceUsd,
    });

    if (ent.bucket !== "wallets" && ent.bucket !== "mint_burn") {
      trackedProtocolSum += balance;
      const cur = bucketHoldings.get(ent.bucket) || { balance: 0, count: 0, topEntities: [] };
      cur.balance += balance;
      cur.count += 1;
      cur.topEntities.push({ label: ent.label, balance, address: addr });
      bucketHoldings.set(ent.bucket, cur);
    }
  }

  // Remaining supply lives in Wallets, Safes & other contracts not in DeFi protocol buckets
  const walletsBalance = Math.max(0, totalSupply - trackedProtocolSum);
  if (walletsBalance > DUST_EPSILON) {
    bucketHoldings.set("wallets", {
      balance: walletsBalance,
      count: enrichedHolders.filter((h) => h.bucket === "wallets").length,
      topEntities: [],
    });
  }

  const segments = [...bucketHoldings.entries()]
    .map(([id, data]) => {
      const meta = BUCKETS[id] || { label: id, shortLabel: id, color: "#94a3b8" };
      const delta = bucketDeltas[id] || { netUsd: 0, netTokens: 0 };
      return {
        id,
        label: meta.label,
        shortLabel: meta.shortLabel,
        color: meta.color,
        balance: data.balance,
        usdValue: data.balance * priceUsd,
        share: totalSupply > 0 ? data.balance / totalSupply : 0,
        deltaUsd: delta.netUsd,
        deltaTokens: delta.netTokens,
        topEntities: data.topEntities.sort((a, b) => b.balance - a.balance),
      };
    })
    .filter((s) => s.balance > DUST_EPSILON)
    .sort((a, b) => {
      // Put DeFi protocols ordered by balance first, Wallets last if helpful — or strictly by balance!
      if (a.id === "wallets") return 1;
      if (b.id === "wallets") return -1;
      return b.balance - a.balance;
    });

  enrichedHolders.sort((a, b) => b.balance - a.balance);

  return {
    totalSupply,
    totalSupplyUsd: totalSupply * priceUsd,
    defiLockedTokens: trackedProtocolSum,
    defiLockedShare: totalSupply > 0 ? trackedProtocolSum / totalSupply : 0,
    segments,
    topHolders: enrichedHolders.slice(0, 30),
  };
}

/**
 * Pair apxUSD deposits into Apyx Redemption Desk (0xe6f8...) with their matching USDC payouts
 * sent back to the same counterparty.
 *
 * @param {Object} params
 * @param {Array<{txHash:string, timestamp:number, from:string, amount:number}>} params.apxIn
 * @param {Array<{txHash:string, timestamp:number, to:string, amount:number}>} params.usdcOut
 * @param {number} [params.minApx=250000]
 * @param {number} [params.maxLagSec=172800] Max 48h window between apxUSD sent and USDC payout
 * @param {number} [params.nowSec]
 */
export function pairApxUsdcRedemptions({
  apxIn = [],
  usdcOut = [],
  minApx = 250_000,
  maxLagSec = 48 * 3600,
  nowSec = Math.floor(Date.now() / 1000),
} = {}) {
  // Sort chronologically ascending so multiple redemptions by the same address match FIFO
  const deposits = apxIn
    .filter((d) => Number.isFinite(d.amount) && d.amount >= minApx)
    .map((d) => ({
      txHash: d.txHash,
      timestamp: Number(d.timestamp) || 0,
      redeemer: String(d.from || "").toLowerCase(),
      apxAmount: Number(d.amount),
    }))
    .sort((a, b) => a.timestamp - b.timestamp);

  const payouts = usdcOut
    .filter((p) => Number.isFinite(p.amount) && p.amount > 0)
    .map((p, idx) => ({
      id: idx,
      txHash: p.txHash,
      timestamp: Number(p.timestamp) || 0,
      recipient: String(p.to || "").toLowerCase(),
      usdcAmount: Number(p.amount),
    }))
    .sort((a, b) => a.timestamp - b.timestamp);

  const usedPayoutIds = new Set();
  const items = [];

  for (const dep of deposits) {
    // Match earliest unused USDC payout to same address within [-120s, +maxLagSec] and plausible redemption rate [0.80, 1.05]
    let best = null;
    for (const pay of payouts) {
      if (usedPayoutIds.has(pay.id)) continue;
      if (pay.recipient !== dep.redeemer) continue;
      const lag = pay.timestamp - dep.timestamp;
      if (lag < -120 || lag > maxLagSec) continue;
      const ratio = pay.usdcAmount / dep.apxAmount;
      if (ratio < 0.8 || ratio > 1.05) continue;
      best = { pay, lag: Math.max(0, lag), ratio };
      break;
    }

    if (best) {
      usedPayoutIds.add(best.pay.id);
      items.push({
        redeemer: dep.redeemer,
        apxTxHash: dep.txHash,
        apxTimestamp: dep.timestamp,
        apxAmount: dep.apxAmount,
        usdcTxHash: best.pay.txHash,
        usdcTimestamp: best.pay.timestamp,
        usdcAmount: best.pay.usdcAmount,
        rate: best.ratio,
        discountPct: (1 - best.ratio) * 100,
        lagSec: best.lag,
        status: "settled",
      });
    } else {
      const isRecent = nowSec - dep.timestamp <= maxLagSec;
      items.push({
        redeemer: dep.redeemer,
        apxTxHash: dep.txHash,
        apxTimestamp: dep.timestamp,
        apxAmount: dep.apxAmount,
        usdcTxHash: null,
        usdcTimestamp: null,
        usdcAmount: null,
        rate: null,
        discountPct: null,
        lagSec: null,
        status: isRecent ? "pending" : "unmatched",
      });
    }
  }

  // Return newest first for UI display
  items.sort((a, b) => b.apxTimestamp - a.apxTimestamp);

  const cutoff7d = nowSec - 7 * 86400;
  const cutoff30d = nowSec - 30 * 86400;
  let totalApx7d = 0;
  let totalApx30d = 0;
  let totalApxAll = 0;
  let settledApx = 0;
  let settledUsdc = 0;
  let pendingCount = 0;
  let pendingApx = 0;

  for (const it of items) {
    totalApxAll += it.apxAmount;
    if (it.apxTimestamp >= cutoff7d) totalApx7d += it.apxAmount;
    if (it.apxTimestamp >= cutoff30d) totalApx30d += it.apxAmount;
    if (it.status === "settled") {
      settledApx += it.apxAmount;
      settledUsdc += it.usdcAmount;
    } else if (it.status === "pending") {
      pendingCount++;
      pendingApx += it.apxAmount;
    }
  }

  const latestSettled = items.find((i) => i.status === "settled") || null;

  return {
    items,
    summary: {
      count: items.length,
      totalApx7d,
      totalApx30d,
      totalApxAll,
      settledUsdc,
      avgRate: settledApx > 0 ? settledUsdc / settledApx : null,
      latestRate: latestSettled ? latestSettled.rate : null,
      latestDiscountPct: latestSettled ? latestSettled.discountPct : null,
      latestTimestamp: latestSettled ? latestSettled.usdcTimestamp : null,
      pendingCount,
      pendingApx,
    },
  };
}

function hexAmount(hex, decimals) {
  if (!hex || hex === "0x") return 0;
  try {
    const raw = BigInt(hex);
    if (decimals <= 6) return Number(raw) / 10 ** decimals;
    const scale = BigInt(decimals - 6);
    return Number(raw / 10n ** scale) / 1e6;
  } catch {
    return 0;
  }
}

/**
 * Extract the exact effective execution price of a DEX buy/sell flow from its transaction receipt logs.
 *
 * Strategy:
 * 1. Inspect the DEX pool's net delta across known quote tokens (USDC, USDT, DAI, apxUSD, etc.).
 *    Using the pool's leg directly avoids distortion when aggregators split a user swap across multiple pools.
 * 2. If the pool moved both tokens in the SAME direction, flag it as liquidity provisioning ("lp") rather than a swap.
 * 3. For pool-less router/CoW P2P swaps (e.g., "Swap vía CoW Protocol"), fall back to the trader's net quote delta.
 *
 * @param {Object} flow Collapsed flow event from collapseTransfersToFlows
 * @param {Array} receiptLogs ERC-20 logs array from eth_getTransactionReceipt
 * @param {Object} opts
 * @param {string} opts.tokenAddress Target token address (lowercase)
 * @param {number|null} [opts.referencePrice] Optional reference price (e.g. sharePrice for apyUSD or 1.0 for apxUSD)
 */
export function extractExecutionPrice(
  flow,
  receiptLogs,
  { tokenAddress = "", tokenDecimals = 18, referencePrice = null } = {}
) {
  if (!flow || !Array.isArray(receiptLogs) || !flow.amount || flow.amount <= DUST_EPSILON) {
    return null;
  }
  if (flow.action !== "dex_buy" && flow.action !== "dex_sell") {
    return null;
  }

  const targetAddr = String(tokenAddress || "").toLowerCase();
  const isBuy = flow.action === "dex_buy";
  const hasPoolEndpoint = isBuy ? isDexBucket(flow.fromBucket) : isDexBucket(flow.toBucket);
  const poolAddr = hasPoolEndpoint ? (isBuy ? flow.from : flow.to).toLowerCase() : null;
  const traderAddr = (isBuy ? flow.to : flow.from).toLowerCase();

  // Compute net quote-token deltas for both poolAddr and traderAddr, plus trader's total target-token delta
  // (needed to prevent split-route aggregator distortions when falling back to traderDeltas).
  const poolDeltas = new Map();
  const traderDeltas = new Map();
  let traderTargetDelta = 0;
  let hasV4ModifyLiquidity = false;
  let hasV4Swap = false;
  let lpHintQuote = null;

  for (const log of receiptLogs) {
    const topic0 = log?.topics?.[0];
    const logToken = String(log?.address || "").toLowerCase();
    if (logToken === UNISWAP_V4_POOL_MANAGER) {
      if (topic0 === UNISWAP_V4_MODIFY_LIQUIDITY_TOPIC) hasV4ModifyLiquidity = true;
      else if (topic0 === UNISWAP_V4_SWAP_TOPIC) hasV4Swap = true;
    }
    if (!log || topic0 !== TRANSFER_TOPIC || (log.topics?.length || 0) < 3) continue;

    const from = "0x" + log.topics[1].slice(26).toLowerCase();
    const to = "0x" + log.topics[2].slice(26).toLowerCase();

    if (logToken === targetAddr) {
      const targetAmt = hexAmount(log.data, tokenDecimals);
      if (targetAmt > DUST_EPSILON) {
        if (from === traderAddr) traderTargetDelta -= targetAmt;
        if (to === traderAddr) traderTargetDelta += targetAmt;
      }
      continue;
    }

    const quote = QUOTE_TOKENS[logToken];
    if (!quote) continue;

    const amt = hexAmount(log.data, quote.decimals);
    if (amt <= DUST_EPSILON) continue;

    if (poolAddr) {
      if (from === poolAddr) poolDeltas.set(logToken, (poolDeltas.get(logToken) || 0) - amt);
      if (to === poolAddr) poolDeltas.set(logToken, (poolDeltas.get(logToken) || 0) + amt);
    }
    if (from === traderAddr) traderDeltas.set(logToken, (traderDeltas.get(logToken) || 0) - amt);
    if (to === traderAddr) traderDeltas.set(logToken, (traderDeltas.get(logToken) || 0) + amt);
    if (!lpHintQuote || amt > lpHintQuote.quoteAmount) {
      lpHintQuote = { quoteSymbol: quote.symbol, quoteAmount: amt };
    }
  }

  // Uniswap v4 ModifyLiquidity without Swap is an LP deposit/withdrawal (often single-sided).
  if (poolAddr === UNISWAP_V4_POOL_MANAGER && hasV4ModifyLiquidity && !hasV4Swap) {
    return {
      kind: "lp",
      label: isBuy ? "Retiro LP" : "Depósito LP",
      quoteSymbol: lpHintQuote?.quoteSymbol || "LP",
      quoteAmount: lpHintQuote?.quoteAmount || 0,
    };
  }

  const pickBest = (deltaMap, expectedSign, baseAmount = flow.amount) => {
    let best = null;
    if (!baseAmount || baseAmount <= DUST_EPSILON) return null;
    for (const [qAddr, delta] of deltaMap.entries()) {
      if (Math.abs(delta) <= DUST_EPSILON) continue;
      if (Math.sign(delta) !== expectedSign) continue;
      const quote = QUOTE_TOKENS[qAddr];
      const absQuote = Math.abs(delta);
      const price = absQuote / baseAmount;
      // Sanity bounds: avoid misattributed unrelated contract transfers
      if (price < 0.05 || price > 25) continue;
      if (!best || absQuote > best.quoteAmount) {
        best = {
          kind: "swap",
          price,
          quoteAmount: absQuote,
          quoteSymbol: quote.symbol,
          isUsdPeg: quote.isUsdPeg,
        };
      }
    }
    return best;
  };

  // 1. Pool-side match (most accurate when aggregators split routes across multiple pools)
  let match = null;
  if (poolAddr) {
    // Buy: pool sent target token (-), so pool must receive quote token (+)
    // Sell: pool received target token (+), so pool must send quote token (-)
    const expectedPoolSign = isBuy ? 1 : -1;
    match = pickBest(poolDeltas, expectedPoolSign, flow.amount);

    // Detect LP deposit/withdrawal: pool received/sent BOTH tokens in the same direction
    if (!match) {
      const sameSign = pickBest(poolDeltas, -expectedPoolSign, flow.amount);
      if (sameSign) {
        return {
          kind: "lp",
          label: isBuy ? "Retiro LP" : "Depósito LP",
          quoteSymbol: sameSign.quoteSymbol,
          quoteAmount: sameSign.quoteAmount,
        };
      }
    }
  }

  // 2. Fallback to trader-side net delta (handles CoW P2P & multi-hop settlements without a direct pool).
  // Use the trader's total net target-token delta as denominator when it differs from flow.amount
  // (split routes across multiple pools) so we report the true weighted-average execution price
  // instead of dividing total quote spent/received by a single pool leg.
  if (!match) {
    const expectedTraderSign = isBuy ? -1 : 1;
    const expectedTargetSign = isBuy ? 1 : -1;
    const useTraderTarget =
      Math.sign(traderTargetDelta) === expectedTargetSign &&
      Math.abs(traderTargetDelta) > DUST_EPSILON &&
      Math.abs(Math.abs(traderTargetDelta) - flow.amount) / flow.amount > 0.01;
    const baseAmount = useTraderTarget ? Math.abs(traderTargetDelta) : flow.amount;
    match = pickBest(traderDeltas, expectedTraderSign, baseAmount);
  }

  if (!match) return null;

  // Compute spread vs reference price when unit matches (e.g. USDC vs $1 peg, or apxUSD vs ERC-4626 sharePrice)
  let diffPct = null;
  if (Number.isFinite(referencePrice) && referencePrice > 0) {
    if (match.quoteSymbol === "apxUSD" || match.isUsdPeg) {
      const pct = (match.price / referencePrice - 1) * 100;
      if (Math.abs(pct) <= 25) diffPct = pct;
    }
  }

  return {
    ...match,
    diffPct,
  };
}


