// Keyless on-chain data fetcher: Ethereum public RPCs + Blockscout Top Holders + DexScreener + Pendle.
// Zero API keys, zero backend required, with smart caching and chunked eth_getLogs.

import { CHAIN, APYX_CONTRACTS, inferEntityFromBlockscout } from "./registry.js";
import { ZERO_ADDRESS } from "./format.js";

const RPC_ENDPOINTS = [
  "https://ethereum-rpc.publicnode.com",
  "https://rpc.mevblocker.io",
  "https://mainnet.gateway.tenderly.co",
  "https://eth.drpc.org",
];

// Archive-capable RPCs for historical eth_getTransactionReceipt lookups
// (publicnode prunes receipts older than ~10k blocks and returns null).
const ARCHIVE_RECEIPT_ENDPOINTS = [
  "https://rpc.mevblocker.io",
  "https://mainnet.gateway.tenderly.co",
  "https://eth.drpc.org",
];

// eth_getLogs providers with explicit block-range and archive-depth capabilities.
// publicnode enforces a ~10,000-block (~33h) non-archive cutoff (403 on older blocks),
// while drpc (100 blocks) and 1rpc (50 blocks) cannot serve multi-day log scans.
export const LOGS_RPC_PROVIDERS = [
  { url: "https://ethereum-rpc.publicnode.com", maxRange: 9500, maxDepthBlocks: 9500 },
  { url: "https://rpc.mevblocker.io", maxRange: 9500, maxDepthBlocks: Infinity },
  { url: "https://mainnet.gateway.tenderly.co", maxRange: 10000, maxDepthBlocks: Infinity },
  { url: "https://rpc.flashbots.net", maxRange: 1900, maxDepthBlocks: Infinity },
];

const TRANSFER_TOPIC = "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef";
const CHUNK_BLOCKS = 9500;
const CHUNK_CONCURRENCY = 3;
const CACHE_TTL_MS = 120_000; // 2 min in-memory cache

let activeRpcIdx = 0;
let activeLogsRpcUrl = null;
const memoryCache = new Map();
const enrichmentCache = new Map(); // Keeps last known Blockscout/DexScreener/Pendle labels & holder addresses per token

async function postJsonRpc(url, payload, { timeoutMs = 14_000, fetchFn = fetch } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchFn(url, {
      method: "POST",
      cache: "no-store",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      // non-JSON body
    }
    if (!res.ok) {
      const detail = json?.error?.message || text.slice(0, 140) || `HTTP ${res.status}`;
      throw new Error(`HTTP ${res.status} (${url}): ${detail}`);
    }
    if (Array.isArray(payload)) {
      if (!Array.isArray(json)) throw new Error(`Invalid batch RPC response (${url})`);
      if (json.length > 0 && json.every((item) => item?.error)) {
        throw new Error(json[0].error.message || `Batch RPC error (${url})`);
      }
      return json;
    }
    if (!json || typeof json !== "object") throw new Error(`Invalid RPC response (${url})`);
    if (json.error) throw new Error(json.error.message || `RPC error (${url})`);
    return json.result;
  } finally {
    clearTimeout(timer);
  }
}

async function rpcFetch(payload, endpoints = RPC_ENDPOINTS) {
  let lastErr;
  const startIdx = endpoints === RPC_ENDPOINTS ? activeRpcIdx : 0;
  for (let attempt = 0; attempt < endpoints.length; attempt++) {
    const idx = (startIdx + attempt) % endpoints.length;
    const url = endpoints[idx];
    try {
      const result = await postJsonRpc(url, payload);
      if (endpoints === RPC_ENDPOINTS) activeRpcIdx = idx;
      return result;
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error("Todos los RPC públicos fallaron");
}

export async function rpcCall(method, params = []) {
  return rpcFetch({ jsonrpc: "2.0", id: 1, method, params });
}

async function rpcBatch(calls, endpoints = RPC_ENDPOINTS) {
  if (!calls.length) return [];
  const payload = calls.map((c, i) => ({
    jsonrpc: "2.0",
    id: i + 1,
    method: c.method,
    params: c.params,
  }));
  const responses = await rpcFetch(payload, endpoints);
  const byId = new Map(responses.map((r) => [r.id, r]));
  return calls.map((_, i) => byId.get(i + 1)?.result ?? null);
}

function hexToNumber(hex, decimals = 18) {
  if (!hex || hex === "0x") return 0;
  try {
    const raw = BigInt(hex);
    if (decimals <= 6) return Number(raw) / 10 ** decimals;
    // Keep 6 decimal digits precision safely inside IEEE-754 double
    const scale = BigInt(decimals - 6);
    const wholeAndFrac = raw / 10n ** scale;
    return Number(wholeAndFrac) / 1e6;
  } catch {
    return 0;
  }
}

function decodeAbiString(hex) {
  if (!hex || hex === "0x") return "";
  try {
    const clean = hex.slice(2);
    if (clean.length >= 128) {
      const offset = parseInt(clean.slice(0, 64), 16) * 2;
      const len = parseInt(clean.slice(offset, offset + 64), 16) * 2;
      if (offset >= 0 && len > 0 && offset + 64 + len <= clean.length) {
        return hexToUtf8(clean.slice(offset + 64, offset + 64 + len));
      }
    }
    return hexToUtf8(clean);
  } catch {
    return "";
  }
}

function hexToUtf8(hexStr) {
  const bytes = new Uint8Array(hexStr.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(hexStr.slice(i * 2, i * 2 + 2), 16);
  }
  return new TextDecoder("utf-8").decode(bytes).replace(/\0/g, "").trim();
}

function encodeBalanceOf(holder) {
  return "0x70a08231" + holder.toLowerCase().replace(/^0x/, "").padStart(64, "0");
}

/**
 * Fetch ERC-20 metadata for a custom token address entered by the user.
 */
export async function fetchCustomTokenMeta(address) {
  const addr = String(address || "").trim().toLowerCase();
  if (!/^0x[a-f0-9]{40}$/.test(addr)) {
    throw new Error("Dirección Ethereum inválida (esperado 0x + 40 hex)");
  }
  const [symHex, nameHex, decHex, supHex] = await rpcBatch([
    { method: "eth_call", params: [{ to: addr, data: "0x95d89b41" }, "latest"] }, // symbol()
    { method: "eth_call", params: [{ to: addr, data: "0x06fdde03" }, "latest"] }, // name()
    { method: "eth_call", params: [{ to: addr, data: "0x313ce567" }, "latest"] }, // decimals()
    { method: "eth_call", params: [{ to: addr, data: "0x18160ddd" }, "latest"] }, // totalSupply()
  ]);
  const symbol = decodeAbiString(symHex) || `TKN-${addr.slice(2, 6)}`;
  const name = decodeAbiString(nameHex) || symbol;
  const decimals = decHex && decHex !== "0x" ? parseInt(decHex, 16) : 18;
  if (!supHex || supHex === "0x") throw new Error("El contrato no responde totalSupply() de ERC-20");

  return {
    id: addr,
    symbol,
    name,
    subtitle: `ERC-20 personalizado (${addr.slice(0, 6)}…${addr.slice(-4)})`,
    address: addr,
    decimals: Number.isFinite(decimals) && decimals <= 36 ? decimals : 18,
    priceMode: "dexscreener",
    accent: "#a855f7",
    trackedHolders: [],
    isCustom: true,
  };
}

/**
 * Fetch dynamic DEX pools & token price from DexScreener + Pendle markets + Blockscout Top Holders.
 * Non-fatal: individual external endpoints degrade gracefully.
 */
async function fetchExternalEnrichment(token, { forceRefresh = false } = {}) {
  const addr = token.address.toLowerCase();
  const prev = enrichmentCache.get(addr);
  const fetchOpts = forceRefresh ? { cache: "no-store" } : {};

  const [dsRes, bsRes, pendleRes] = await Promise.all([
    fetch(`https://api.dexscreener.com/token-pairs/v1/ethereum/${addr}`, fetchOpts)
      .then((r) => (r.ok ? r.json() : []))
      .catch(() => []),
    fetch(`https://eth.blockscout.com/api/v2/tokens/${addr}/holders`, fetchOpts)
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null),
    fetch("https://api-v2.pendle.finance/core/v1/1/markets?limit=100", fetchOpts)
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null),
  ]);

  const dynamicEntities = prev ? { ...prev.dynamicEntities } : {};
  let dexPriceUsd = null;

  // 1. DexScreener pairs -> label pools & extract spot price
  const pairs = Array.isArray(dsRes) ? dsRes : [];
  pairs.sort((a, b) => (b.liquidity?.usd || 0) - (a.liquidity?.usd || 0));
  for (const p of pairs) {
    if (dexPriceUsd === null && p.baseToken?.address?.toLowerCase() === addr && Number(p.priceUsd) > 0) {
      dexPriceUsd = Number(p.priceUsd);
    }
    const pairAddr = p.pairAddress?.toLowerCase();
    // Skip 32-byte Uniswap v4 poolIds (only register 20-byte pool contracts)
    if (pairAddr && /^0x[a-f0-9]{40}$/.test(pairAddr)) {
      const dexId = (p.dexId || "dex").toLowerCase();
      const bucket = dexId.includes("curve")
        ? "dex_curve"
        : dexId.includes("uniswap") || dexId.includes("pancake") || dexId.includes("sushi")
          ? "dex_uni"
          : "dex_other";
      dynamicEntities[pairAddr] = {
        label: `${p.dexId || "DEX"} ${p.baseToken?.symbol || ""}/${p.quoteToken?.symbol || ""}`.trim(),
        bucket,
        role: "dex",
        kind: "DEX",
      };
    }
  }

  // 2. Pendle markets -> label SY & market contracts for this token
  for (const m of pendleRes?.results || []) {
    const syAddr = m.sy?.address?.toLowerCase();
    const mktAddr = m.address?.toLowerCase();
    const underlying = m.underlyingAsset?.address?.toLowerCase() || "";
    const acc = m.accountingAsset?.address?.toLowerCase() || "";
    if (underlying === addr || acc === addr || (m.name || "").toLowerCase() === token.symbol.toLowerCase()) {
      if (syAddr) {
        dynamicEntities[syAddr] = {
          label: `Pendle SY-${m.name || token.symbol}`,
          bucket: "pendle",
          role: "yield",
          kind: "Yield",
        };
      }
      if (mktAddr) {
        dynamicEntities[mktAddr] = {
          label: `Pendle Market ${m.name || token.symbol}`,
          bucket: "pendle",
          role: "yield",
          kind: "Yield",
        };
      }
    }
  }

  // 3. Blockscout Top Holders -> exact holder list + inferred contract labels
  const blockscoutHolders = [];
  for (const item of bsRes?.items || []) {
    const hAddr = item.address?.hash?.toLowerCase();
    if (!hAddr) continue;
    const inferred = inferEntityFromBlockscout(item.address);
    if (inferred && !dynamicEntities[hAddr]) {
      dynamicEntities[hAddr] = inferred;
    }
    try {
      const raw = BigInt(item.value || "0");
      const scale = BigInt(Math.max(0, token.decimals - 6));
      const balance = token.decimals <= 6 ? Number(raw) / 10 ** token.decimals : Number(raw / 10n ** scale) / 1e6;
      blockscoutHolders.push({ address: hAddr, balance });
    } catch {
      // ignore malformed value
    }
  }

  // If Blockscout transiently failed/rate-limited on refresh, keep previous holder addresses so live RPC balanceOf still updates them.
  const finalBlockscoutHolders =
    blockscoutHolders.length > 0 ? blockscoutHolders : prev?.blockscoutHolders || [];
  const finalDexPriceUsd = dexPriceUsd ?? prev?.dexPriceUsd ?? null;

  const result = {
    dynamicEntities,
    dexPriceUsd: finalDexPriceUsd,
    blockscoutHolders: finalBlockscoutHolders,
  };
  enrichmentCache.set(addr, result);
  return result;
}

/**
 * Return eligible eth_getLogs providers for a range starting at `fromBlock`,
 * excluding pruned non-archive endpoints whose retention window is too shallow.
 */
export function selectLogProviders(
  fromBlock,
  latestBlock,
  providers = LOGS_RPC_PROVIDERS,
  preferredUrl = activeLogsRpcUrl
) {
  const depth = Math.max(0, latestBlock - fromBlock);
  const eligible = providers.filter((p) => depth <= p.maxDepthBlocks);
  const list = eligible.length ? eligible : providers;
  if (!preferredUrl) return [...list];
  const idx = list.findIndex((p) => p.url === preferredUrl);
  if (idx <= 0) return [...list];
  return [list[idx], ...list.slice(0, idx), ...list.slice(idx + 1)];
}

/**
 * Detect RPC errors caused by too many logs or block-range size (where subdividing
 * helps) vs. auth/archive/rate-limit/network failures (where failing over to another
 * provider is the right response).
 */
export function isLogOverflowError(err) {
  const msg = String(err?.message || err || "");
  if (
    /archive|personal token|unauthorized|api.?key|rate limit|too many requests|\b429\b|\b403\b|timeout|abort|failed to fetch|network/i.test(
      msg
    )
  ) {
    return false;
  }
  return /more than \d+|query returned|response size|too many|exceed|max.*results|log.*limit|block range|range.*limit/i.test(
    msg
  );
}

async function fetchRangeOnProvider(provider, tokenAddress, start, end, { rpcPost, depth = 0 }) {
  // Respect smaller provider maxRange (e.g. Flashbots 1900 blocks) by slicing sequentially
  if (end - start + 1 > provider.maxRange) {
    const combined = [];
    for (let s = start; s <= end; s += provider.maxRange) {
      const e = Math.min(end, s + provider.maxRange - 1);
      const sub = await fetchRangeOnProvider(provider, tokenAddress, s, e, { rpcPost, depth });
      combined.push(...sub);
    }
    return combined;
  }

  const payload = {
    jsonrpc: "2.0",
    id: 1,
    method: "eth_getLogs",
    params: [
      {
        address: tokenAddress,
        topics: [TRANSFER_TOPIC],
        fromBlock: "0x" + start.toString(16),
        toBlock: "0x" + end.toString(16),
      },
    ],
  };

  try {
    const res = await rpcPost(provider.url, payload);
    return Array.isArray(res) ? res : [];
  } catch (err) {
    // Only subdivide when the RPC reports log/size overflow, never on 403/429/archive errors
    if (isLogOverflowError(err) && depth < 5 && end - start > 100) {
      const mid = Math.floor((start + end) / 2);
      const left = await fetchRangeOnProvider(provider, tokenAddress, start, mid, {
        rpcPost,
        depth: depth + 1,
      });
      const right = await fetchRangeOnProvider(provider, tokenAddress, mid + 1, end, {
        rpcPost,
        depth: depth + 1,
      });
      return [...left, ...right];
    }
    throw err;
  }
}

/**
 * Fetch Transfer logs across [fromBlock, toBlock] in parallel chunks using
 * capability-aware provider selection and failover.
 */
export async function fetchTransferLogsChunked(
  tokenAddress,
  fromBlock,
  toBlock,
  {
    latestBlock = toBlock,
    onProgress,
    providers = LOGS_RPC_PROVIDERS,
    rpcPost = postJsonRpc,
    chunkBlocks,
    concurrency = CHUNK_CONCURRENCY,
  } = {}
) {
  let preferredUrl = providers === LOGS_RPC_PROVIDERS ? activeLogsRpcUrl : null;
  const initialProviders = selectLogProviders(fromBlock, latestBlock, providers, preferredUrl);
  const step = Math.max(100, chunkBlocks || Math.min(CHUNK_BLOCKS, initialProviders[0]?.maxRange || CHUNK_BLOCKS));

  const ranges = [];
  for (let start = fromBlock; start <= toBlock; start += step) {
    ranges.push([start, Math.min(toBlock, start + step - 1)]);
  }

  const allLogs = [];
  let completed = 0;

  // Worker pool with limited concurrency
  let cursor = 0;
  async function worker() {
    while (cursor < ranges.length) {
      const myIdx = cursor++;
      const [start, end] = ranges[myIdx];
      const candidates = selectLogProviders(start, latestBlock, providers, preferredUrl);
      let logs = null;
      let lastErr;
      for (const provider of candidates) {
        try {
          logs = await fetchRangeOnProvider(provider, tokenAddress, start, end, { rpcPost });
          preferredUrl = provider.url;
          if (providers === LOGS_RPC_PROVIDERS) activeLogsRpcUrl = provider.url;
          break;
        } catch (err) {
          lastErr = err;
        }
      }
      if (logs === null) {
        throw lastErr || new Error("No se pudieron cargar los logs históricos desde los RPC públicos");
      }
      allLogs.push(...logs);
      completed++;
      onProgress?.({ completed, total: ranges.length });
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, ranges.length) }, () => worker());
  await Promise.all(workers);

  // Keep deterministic block + logIndex ordering regardless of worker completion timing
  allLogs.sort((a, b) => {
    const blkDiff = parseInt(a.blockNumber || "0x0", 16) - parseInt(b.blockNumber || "0x0", 16);
    if (blkDiff !== 0) return blkDiff;
    return parseInt(a.logIndex || "0x0", 16) - parseInt(b.logIndex || "0x0", 16);
  });
  return allLogs;
}

/**
 * Master loader for a token + timeframe window (in hours).
 * Returns live supply, price, top holders, dynamic labels, and normalized Transfer logs.
 */
export async function loadTokenSnapshot(token, hours = 24, { forceRefresh = false, onStatus } = {}) {
  const cacheKey = `${token.address.toLowerCase()}:${hours}h`;
  const cached = memoryCache.get(cacheKey);
  if (!forceRefresh && cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return { ...cached.data, fromCache: true };
  }

  onStatus?.("Consultando bloque actual y supply on-chain…");

  // Step 1: Latest block header + totalSupply + optional ERC-4626 sharePrice + external enrichment in parallel
  const rpcCalls = [
    { method: "eth_getBlockByNumber", params: ["latest", false] },
    { method: "eth_call", params: [{ to: token.address, data: "0x18160ddd" }, "latest"] }, // totalSupply()
  ];
  if (token.priceMode === "erc4626") {
    // convertToAssets(1e18) -> 0x07a2d13a + 1e18
    const oneEth = (10n ** 18n).toString(16).padStart(64, "0");
    rpcCalls.push({ method: "eth_call", params: [{ to: token.address, data: "0x07a2d13a" + oneEth }, "latest"] });
  }

  const [batchRes, enrichment] = await Promise.all([
    rpcBatch(rpcCalls),
    fetchExternalEnrichment(token, { forceRefresh }),
  ]);

  const latestBlockObj = batchRes[0];
  const latestBlock = parseInt(latestBlockObj?.number || "0x0", 16);
  const latestTs = parseInt(latestBlockObj?.timestamp || "0x0", 16) || Math.floor(Date.now() / 1000);
  const totalSupply = hexToNumber(batchRes[1], token.decimals);

  let sharePrice = null;
  let priceUsd = 1;
  if (token.priceMode === "erc4626" && batchRes[2] && batchRes[2] !== "0x") {
    sharePrice = hexToNumber(batchRes[2], 18);
    priceUsd = sharePrice > 0 ? sharePrice : enrichment.dexPriceUsd || 1;
  } else if (token.priceMode === "peg_usd") {
    priceUsd = enrichment.dexPriceUsd && Math.abs(enrichment.dexPriceUsd - 1) < 0.15 ? enrichment.dexPriceUsd : 1;
  } else {
    priceUsd = enrichment.dexPriceUsd || 1;
  }

  const blockSpan = Math.max(100, Math.round((hours * 3600) / CHAIN.blockSeconds));
  const fromBlock = Math.max(1, latestBlock - blockSpan);

  // Step 2: Live balanceOf for ALL tracked protocols + top Blockscout holders (Safes/whales)
  // so pressing "Actualizar" always refreshes every Grandes Posiciones row straight from Ethereum mainnet.
  const liveHolderSet = new Set((token.trackedHolders || []).map((a) => a.toLowerCase()));
  for (const [addr, meta] of Object.entries(enrichment.dynamicEntities)) {
    if (meta.bucket === "pendle" || meta.bucket === "dex_curve") liveHolderSet.add(addr);
  }
  for (const h of enrichment.blockscoutHolders.slice(0, 40)) {
    if (h.address) liveHolderSet.add(h.address.toLowerCase());
  }
  const liveHolderList = [...liveHolderSet];

  async function fetchLiveBalancesChunked(addresses) {
    const out = new Map();
    const BATCH_SIZE = 25;
    for (let i = 0; i < addresses.length; i += BATCH_SIZE) {
      const slice = addresses.slice(i, i + BATCH_SIZE);
      const res = await rpcBatch(
        slice.map((holder) => ({
          method: "eth_call",
          params: [{ to: token.address, data: encodeBalanceOf(holder) }, "latest"],
        }))
      ).catch(() => []);
      slice.forEach((addr, idx) => {
        const hex = res[idx];
        if (typeof hex === "string" && hex.startsWith("0x") && hex.length > 2) {
          out.set(addr, hexToNumber(hex, token.decimals));
        }
      });
    }
    return out;
  }

  onStatus?.(`Escaneando transfers de las últimas ${hours}h (${blockSpan.toLocaleString("es-AR")} bloques)…`);

  const [startBlockObj, liveBalanceMap, rawLogs] = await Promise.all([
    rpcCall("eth_getBlockByNumber", ["0x" + fromBlock.toString(16), false]).catch(() => null),
    liveHolderList.length ? fetchLiveBalancesChunked(liveHolderList) : Promise.resolve(new Map()),
    fetchTransferLogsChunked(token.address, fromBlock, latestBlock, {
      latestBlock,
      onProgress: ({ completed, total }) => {
        if (total > 2) {
          onStatus?.(`Escaneando logs on-chain (${completed}/${total} lotes)…`);
        }
      },
    }),
  ]);

  const fromTs =
    parseInt(startBlockObj?.timestamp || "0x0", 16) ||
    latestTs - blockSpan * CHAIN.blockSeconds;

  // Merge exact live RPC balances with Blockscout top holders (live on-chain RPC always wins)
  const holderMap = new Map();
  for (const h of enrichment.blockscoutHolders) {
    holderMap.set(h.address, h.balance);
  }
  for (const [addr, bal] of liveBalanceMap.entries()) {
    holderMap.set(addr, bal);
  }
  const holders = [...holderMap.entries()].map(([address, balance]) => ({ address, balance }));

  // Normalize Transfer logs with accurate interpolated timestamps
  const blockRange = Math.max(1, latestBlock - fromBlock);
  const tsRange = Math.max(1, latestTs - fromTs);
  const transfers = rawLogs.map((log) => {
    const blk = parseInt(log.blockNumber, 16);
    const ratio = Math.min(1, Math.max(0, (blk - fromBlock) / blockRange));
    const ts = Math.round(fromTs + ratio * tsRange);
    return {
      txHash: log.transactionHash,
      blockNumber: blk,
      timestamp: ts,
      from: "0x" + (log.topics?.[1] || "").slice(26).toLowerCase(),
      to: "0x" + (log.topics?.[2] || "").slice(26).toLowerCase(),
      amount: hexToNumber(log.data, token.decimals),
    };
  });

  const data = {
    token,
    hours,
    latestBlock,
    fromBlock,
    latestTs,
    fromTs,
    totalSupply,
    priceUsd,
    sharePrice,
    holders,
    transfers,
    dynamicEntities: enrichment.dynamicEntities,
    fetchedAt: Date.now(),
    fromCache: false,
  };

  memoryCache.set(cacheKey, { fetchedAt: Date.now(), data });
  return data;
}

const redemptionCache = { data: null, fetchedAt: 0 };

function parseBlockscoutTransfer(item, decimals) {
  const ts = item.timestamp ? Math.floor(Date.parse(item.timestamp) / 1000) : 0;
  let amount = 0;
  try {
    const raw = BigInt(item.total?.value || "0");
    const scale = BigInt(Math.max(0, decimals - 6));
    amount = decimals <= 6 ? Number(raw) / 10 ** decimals : Number(raw / 10n ** scale) / 1e6;
  } catch {
    amount = 0;
  }
  return {
    txHash: item.transaction_hash || "",
    timestamp: ts,
    from: String(item.from?.hash || "").toLowerCase(),
    to: String(item.to?.hash || "").toLowerCase(),
    amount,
  };
}

/**
 * Load primary apxUSD -> USDC redemption desk data:
 * - Live on-chain apxUSD & USDC balances of the Redemption Desk Safe (0xe6f8...)
 * - Recent apxUSD deposits IN and USDC payouts OUT from Blockscout
 * - Recent periodic apxUSD burns executed by the Treasury Safe (0xf986...)
 */
export async function loadApxRedemptions({ forceRefresh = false } = {}) {
  if (!forceRefresh && redemptionCache.data && Date.now() - redemptionCache.fetchedAt < CACHE_TTL_MS) {
    return redemptionCache.data;
  }

  const desk = APYX_CONTRACTS.redemptionDesk;
  const treasury = APYX_CONTRACTS.treasuryBurnSafe;
  const apx = APYX_CONTRACTS.apxUSD;
  const usdc = APYX_CONTRACTS.usdc;
  const fetchOpts = forceRefresh ? { cache: "no-store" } : {};

  const [balancesHex, deskApxRes, deskUsdcRes, treasuryApxRes] = await Promise.all([
    rpcBatch([
      { method: "eth_call", params: [{ to: apx, data: encodeBalanceOf(desk) }, "latest"] },
      { method: "eth_call", params: [{ to: usdc, data: encodeBalanceOf(desk) }, "latest"] },
    ]).catch(() => []),
    fetch(`https://eth.blockscout.com/api/v2/addresses/${desk}/token-transfers?token=${apx}`, fetchOpts)
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null),
    fetch(`https://eth.blockscout.com/api/v2/addresses/${desk}/token-transfers?token=${usdc}`, fetchOpts)
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null),
    fetch(`https://eth.blockscout.com/api/v2/addresses/${treasury}/token-transfers?token=${apx}`, fetchOpts)
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null),
  ]);

  const prev = redemptionCache.data;
  const deskApxBalance =
    typeof balancesHex[0] === "string" && balancesHex[0].startsWith("0x")
      ? hexToNumber(balancesHex[0], 18)
      : prev?.deskApxBalance ?? 0;
  const deskUsdcBalance =
    typeof balancesHex[1] === "string" && balancesHex[1].startsWith("0x")
      ? hexToNumber(balancesHex[1], 6)
      : prev?.deskUsdcBalance ?? 0;

  // Fetch a second page of USDC payouts if available so 30d apxUSD deposits pair completely
  let deskUsdcItems = deskUsdcRes?.items ? [...deskUsdcRes.items] : null;
  if (deskUsdcItems && deskUsdcRes?.next_page_params) {
    const qs = new URLSearchParams({ token: usdc, ...deskUsdcRes.next_page_params }).toString();
    const page2 = await fetch(`https://eth.blockscout.com/api/v2/addresses/${desk}/token-transfers?${qs}`, fetchOpts)
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
    if (page2?.items?.length) deskUsdcItems.push(...page2.items);
  }

  const apxIn = deskApxRes?.items
    ? deskApxRes.items
        .map((i) => parseBlockscoutTransfer(i, 18))
        .filter((t) => t.to === desk && t.amount > 0)
    : prev?.apxIn || [];

  const usdcOut = deskUsdcItems
    ? deskUsdcItems
        .map((i) => parseBlockscoutTransfer(i, 6))
        .filter((t) => t.from === desk && t.amount > 0)
    : prev?.usdcOut || [];

  const recentBurns = treasuryApxRes?.items
    ? treasuryApxRes.items
        .map((i) => parseBlockscoutTransfer(i, 18))
        .filter((t) => t.to === ZERO_ADDRESS && t.amount >= 100_000)
        .slice(0, 6)
    : prev?.recentBurns || [];

  const data = {
    deskAddress: desk,
    treasuryAddress: treasury,
    deskApxBalance,
    deskUsdcBalance,
    apxIn,
    usdcOut,
    recentBurns,
    fetchedAt: Date.now(),
  };

  redemptionCache.data = data;
  redemptionCache.fetchedAt = Date.now();
  return data;
}

const receiptLogsCache = new Map(); // Immutable once mined: txHash -> logs[]

/**
 * Batch-fetch transaction receipt logs for a list of txHashes (cached permanently in memory).
 * Uses archive-capable RPC endpoints and retries any null receipts on fallback endpoints.
 * Returns a Map<txHash, logs[]>.
 */
export async function fetchTxReceiptLogsBatch(
  txHashes,
  { endpoints = ARCHIVE_RECEIPT_ENDPOINTS, rpcPost = postJsonRpc } = {}
) {
  const unique = [...new Set((txHashes || []).filter(Boolean))];
  let missing = unique.filter((h) => !receiptLogsCache.has(h));

  const BATCH_SIZE = 20;
  for (const url of endpoints) {
    if (!missing.length) break;
    const stillMissing = [];
    for (let i = 0; i < missing.length; i += BATCH_SIZE) {
      const slice = missing.slice(i, i + BATCH_SIZE);
      const payload = slice.map((hash, idx) => ({
        jsonrpc: "2.0",
        id: idx + 1,
        method: "eth_getTransactionReceipt",
        params: [hash],
      }));
      let responses = null;
      try {
        responses = await rpcPost(url, payload);
      } catch {
        stillMissing.push(...slice);
        continue;
      }
      const byId = new Map(responses.map((r) => [r.id, r]));
      slice.forEach((hash, idx) => {
        const rec = byId.get(idx + 1)?.result;
        if (rec && Array.isArray(rec.logs)) {
          receiptLogsCache.set(hash, rec.logs);
        } else {
          stillMissing.push(hash);
        }
      });
    }
    missing = stillMissing;
  }

  const out = new Map();
  for (const h of unique) {
    if (receiptLogsCache.has(h)) out.set(h, receiptLogsCache.get(h));
  }
  return out;
}


