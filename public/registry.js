// Token-agnostic DeFi registry & protocol entity directory.
// Starts with apyUSD and apxUSD on Ethereum Mainnet, and supports dynamic discovery + custom ERC-20 tokens.

import { ZERO_ADDRESS, shortAddr } from "./format.js";

export const CHAIN = {
  id: 1,
  name: "Ethereum",
  blockSeconds: 12,
  explorer: "https://etherscan.io",
};

export const APYX_CONTRACTS = {
  apxUSD: "0x98a878b1cd98131b271883b390f68d2c90674665",
  apyUSD: "0x38eeb52f0771140d10c4e9a9a72349a329fe8a6a",
  usdc: "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48",
  curveApxUsdc: "0x6f63deedc9870d6c16fc644c6654748352cdc87c", // Curve apxUSD/USDC
  curveApyApx: "0xe41be7b340f7c2eda4da1e99b42ee1b228b526b7", // Curve apyUSD/apxUSD
  redemptionDesk: "0xe6f8ad24367c1038ad1ce15af72a62408ba33c46", // Safe operativo que recibe apxUSD y paga USDC
  treasuryBurnSafe: "0xf9862efc1704ac05e687f66e5cd8c130e5663ce2", // Safe que ejecuta quemas periódicas de apxUSD
};

// Known quote tokens used to compute exact DEX execution prices from transaction receipts.
export const QUOTE_TOKENS = {
  "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48": { symbol: "USDC", decimals: 6, isUsdPeg: true },
  "0xdac17f958d2ee523a2206206994597c13d831ec7": { symbol: "USDT", decimals: 6, isUsdPeg: true },
  "0x6b175474e89094c44da98b954eedeac495271d0f": { symbol: "DAI", decimals: 18, isUsdPeg: true },
  "0xdc035d45d973e3ec169d2276ddab16f1e407384f": { symbol: "USDS", decimals: 18, isUsdPeg: true },
  "0x4c9edd5852cd905f086c759e8383e09bff1e68b3": { symbol: "USDe", decimals: 18, isUsdPeg: true },
  "0xf939e0a03fb07f59a73314e73794be0e57ac1b4e": { symbol: "crvUSD", decimals: 18, isUsdPeg: true },
  "0x6c3ea9036406852006290770bedfcaba0e23a0e8": { symbol: "PYUSD", decimals: 6, isUsdPeg: true },
  "0x40d16fc0246ad3160ccc09b8d0d3a2cd28ae6c2f": { symbol: "GHO", decimals: 18, isUsdPeg: true },
  "0x8292bb45bf1ee4d140127049757c2e0ff06317ed": { symbol: "RLUSD", decimals: 6, isUsdPeg: true },
  "0xcacd6fd266af91b8aed52accc382b4e165586e29": { symbol: "frxUSD", decimals: 18, isUsdPeg: true },
  "0x853d955acef822db058eb8505911ed77f175b99e": { symbol: "FRAX", decimals: 18, isUsdPeg: true },
  "0x5f98805a4e8be255a32880fdec7f6728c6568ba0": { symbol: "LUSD", decimals: 18, isUsdPeg: true },
  "0x865377367054516e17014ccded1e7d814edc9ce4": { symbol: "DOLA", decimals: 18, isUsdPeg: true },
  "0x98a878b1cd98131b271883b390f68d2c90674665": { symbol: "apxUSD", decimals: 18, isUsdPeg: false },
  "0x38eeb52f0771140d10c4e9a9a72349a329fe8a6a": { symbol: "apyUSD", decimals: 18, isUsdPeg: false },
};

export const TOKENS = {
  apyUSD: {
    id: "apyUSD",
    symbol: "apyUSD",
    name: "Apyx Yield USD",
    subtitle: "Vault ERC-4626 (staking de apxUSD con yield)",
    address: "0x38eeb52f0771140d10c4e9a9a72349a329fe8a6a",
    decimals: 18,
    priceMode: "erc4626", // Reads convertToAssets(1e18) live on-chain
    underlyingSymbol: "apxUSD",
    accent: "#38bdf8",
    trackedHolders: [
      "0xbbbbbbbbbb9cc5e90e3b3af64bdaf62c37eeffcb", // Morpho Blue
      "0x04f8dca7bccd8997ac57ca6fef7c705e17d6bcb6", // Pendle SY-apyUSD
      "0xe41be7b340f7c2eda4da1e99b42ee1b228b526b7", // Curve apyUSD/apxUSD
      "0x0f1bac2ea0311130da778c1ca287204338739f73", // CCIP LockReleaseTokenPool (apyUSD)
      "0xcfbdea0990f21b103c8d123d0d5273b4ea269cb4", // Royco / Kernel Tranche
      "0x000000000004444c5dc75cb358380d2e3de08a90", // Uniswap v4 PoolManager
      "0x7413522ca4b846ff826e6d757af70a2cb4083065", // Pancake/Dackie V3
    ],
  },
  apxUSD: {
    id: "apxUSD",
    symbol: "apxUSD",
    name: "Apyx USD",
    subtitle: "Stablecoin sintética base respaldada por dividendos",
    address: "0x98a878b1cd98131b271883b390f68d2c90674665",
    decimals: 18,
    priceMode: "peg_usd", // ~$1.00 (updated with DexScreener if available)
    accent: "#f43f5e",
    trackedHolders: [
      "0x38eeb52f0771140d10c4e9a9a72349a329fe8a6a", // apyUSD Vault
      "0xe6f8ad24367c1038ad1ce15af72a62408ba33c46", // Apyx Redemption Desk (apxUSD -> USDC)
      "0x9bf51f33955ec70f87c4b5c49441815589043237", // UnlockReceipt
      "0x17122d869d981d184118b301313bcd157c79871e", // CommitToken
      "0x0e9ca42bc60be25f9a67f52173067cc0bb405bb5", // CCIP LockReleaseTokenPool (apxUSD)
      "0x4f116ee5bcd227d1a1c4f57918d694a4abe7b3fc", // Pendle SY-apxUSD
      "0x000000000004444c5dc75cb358380d2e3de08a90", // Uniswap v4 PoolManager
      "0xe41be7b340f7c2eda4da1e99b42ee1b228b526b7", // Curve apyUSD/apxUSD
      "0x6f63deedc9870d6c16fc644c6654748352cdc87c", // Curve apxUSD/USDC
      "0xbbbbbbbbbb9cc5e90e3b3af64bdaf62c37eeffcb", // Morpho Blue
      "0x1d8177897fc90819cf644fa84b3247ac690985d5", // DackieV3 Pool
      "0x7413522ca4b846ff826e6d757af70a2cb4083065", // DackieV3 Pool apy/apx
    ],
  },
};

// High-level visual buckets for Sankey and Supply Distribution.
// Keeping 7–8 fixed semantic buckets avoids spiderweb clutter.
export const BUCKETS = {
  mint_burn: { id: "mint_burn", label: "Mint / Burn", shortLabel: "Mint/Burn", color: "#a78bfa", category: "protocol" },
  apyx_vault: { id: "apyx_vault", label: "Vault apyUSD", shortLabel: "Vault apyUSD", color: "#38bdf8", category: "protocol" },
  redemption_desk: { id: "redemption_desk", label: "Redemption Desk (USDC)", shortLabel: "Redemption Desk", color: "#fb7185", category: "protocol" },
  unlock: { id: "unlock", label: "Unlock / Cooldown", shortLabel: "Unlock", color: "#f59e0b", category: "protocol" },
  dex_curve: { id: "dex_curve", label: "Curve DEX", shortLabel: "Curve", color: "#22c55e", category: "dex" },
  dex_uni: { id: "dex_uni", label: "Uniswap / V3 DEX", shortLabel: "Uniswap/V3", color: "#ec4899", category: "dex" },
  dex_other: { id: "dex_other", label: "Otros DEX / CoW", shortLabel: "Otros DEX", color: "#10b981", category: "dex" },
  morpho: { id: "morpho", label: "Morpho Blue", shortLabel: "Morpho", color: "#3b82f6", category: "lending" },
  pendle: { id: "pendle", label: "Pendle Yield", shortLabel: "Pendle", color: "#14b8a6", category: "yield" },
  tranche: { id: "tranche", label: "Royco / Kernel", shortLabel: "Royco/Kernel", color: "#8b5cf6", category: "yield" },
  bridge: { id: "bridge", label: "CCIP Bridge", shortLabel: "Bridge CCIP", color: "#fb923c", category: "bridge" },
  wallets: { id: "wallets", label: "Wallets & Safes", shortLabel: "Wallets/Safes", color: "#94a3b8", category: "wallet" },
};

// Curated known addresses (all lowercase).
// `passthrough: true` identifies routers/bundlers/adapters whose net balance delta inside a tx is normally 0.
export const KNOWN_ENTITIES = {
  [ZERO_ADDRESS]: { label: "Mint / Burn (0x0)", bucket: "mint_burn", role: "mint_burn" },

  // Apyx core contracts
  "0x38eeb52f0771140d10c4e9a9a72349a329fe8a6a": {
    label: "apyUSD Vault (Stake)",
    bucket: "apyx_vault",
    role: "vault",
    kind: "Protocolo",
  },
  "0x9bf51f33955ec70f87c4b5c49441815589043237": {
    label: "Apyx UnlockReceipt",
    bucket: "unlock",
    role: "unlock",
    kind: "Protocolo",
  },
  "0x17122d869d981d184118b301313bcd157c79871e": {
    label: "Apyx CommitToken",
    bucket: "unlock",
    role: "unlock",
    kind: "Protocolo",
  },

  // Curve pools
  "0xe41be7b340f7c2eda4da1e99b42ee1b228b526b7": {
    label: "Curve apyUSD/apxUSD",
    bucket: "dex_curve",
    role: "dex",
    kind: "DEX",
  },
  "0x6f63deedc9870d6c16fc644c6654748352cdc87c": {
    label: "Curve apxUSD/USDC",
    bucket: "dex_curve",
    role: "dex",
    kind: "DEX",
  },
  "0xe1b96555bbeca40e583bbb41a11c68ca4706a414": {
    label: "Curve apxUSD/USDC (v2)",
    bucket: "dex_curve",
    role: "dex",
    kind: "DEX",
  },

  // Uniswap & V3 DEX pools
  "0x000000000004444c5dc75cb358380d2e3de08a90": {
    label: "Uniswap v4 PoolManager",
    bucket: "dex_uni",
    role: "dex",
    kind: "DEX",
  },
  "0x1d8177897fc90819cf644fa84b3247ac690985d5": {
    label: "Dackie/Pancake V3 Pool",
    bucket: "dex_uni",
    role: "dex",
    kind: "DEX",
  },
  "0x7413522ca4b846ff826e6d757af70a2cb4083065": {
    label: "Pancake V3 apyUSD/apxUSD",
    bucket: "dex_uni",
    role: "dex",
    kind: "DEX",
  },

  // Morpho Blue & adapters
  "0xbbbbbbbbbb9cc5e90e3b3af64bdaf62c37eeffcb": {
    label: "Morpho Blue",
    bucket: "morpho",
    role: "lending",
    kind: "Lending",
  },
  "0x3a618e9d4159dff94e90bd6239161de4dd7c0082": {
    label: "Morpho VaultV2 (Apyx apxUSD)",
    bucket: "morpho",
    role: "lending",
    kind: "Lending",
    passthrough: true,
  },
  "0x2cd020cb195673b4035073ae826e3c27a82efa81": {
    label: "Morpho MarketAdapter V2",
    bucket: "morpho",
    role: "lending",
    kind: "Lending",
    passthrough: true,
  },
  "0xe80499744451b8a056cd10e40ae57a469cce5b58": {
    label: "Morpho MarketAdapter V2",
    bucket: "morpho",
    role: "lending",
    kind: "Lending",
    passthrough: true,
  },
  "0x38b0c12ab81976e9417d4ebfe2a34db6df22e6ad": {
    label: "Morpho BlueBundles",
    bucket: "morpho",
    role: "router",
    kind: "Router",
    passthrough: true,
  },
  "0x4095f064b8d3c3548a3bebfd0bbfd04750e30077": {
    label: "Morpho Bundler3",
    bucket: "morpho",
    role: "router",
    kind: "Router",
    passthrough: true,
  },
  "0x6566194141eefa99af43bb5aa71460ca2dc90245": {
    label: "Morpho Bundler3 Adapter",
    bucket: "morpho",
    role: "router",
    kind: "Router",
    passthrough: true,
  },

  // Pendle SY & Markets
  "0x04f8dca7bccd8997ac57ca6fef7c705e17d6bcb6": {
    label: "Pendle SY-apyUSD",
    bucket: "pendle",
    role: "yield",
    kind: "Yield",
  },
  "0x4f116ee5bcd227d1a1c4f57918d694a4abe7b3fc": {
    label: "Pendle SY-apxUSD",
    bucket: "pendle",
    role: "yield",
    kind: "Yield",
  },
  "0x313826e7029fdf742f3076741ed220e0e7b4968d": {
    label: "Pendle Market apyUSD (Feb27)",
    bucket: "pendle",
    role: "yield",
    kind: "Yield",
  },
  "0x3c53fae231ad3c0408a8b6d33138bbff1caec330": {
    label: "Pendle Market apyUSD (Jun26)",
    bucket: "pendle",
    role: "yield",
    kind: "Yield",
  },
  "0x99f8c4d0038cda3adcbcd78eb37fcb5916d23e7a": {
    label: "Pendle Market apxUSD (Feb27)",
    bucket: "pendle",
    role: "yield",
    kind: "Yield",
  },
  "0x888888888889758f76e7103c6cbf23abbf58f946": {
    label: "Pendle Router v4",
    bucket: "pendle",
    role: "router",
    kind: "Router",
    passthrough: true,
  },

  // Royco / Kernel Tranche
  "0xcfbdea0990f21b103c8d123d0d5273b4ea269cb4": {
    label: "Royco / Kernel Tranche",
    bucket: "tranche",
    role: "yield",
    kind: "Vault",
  },

  // Chainlink CCIP Bridges
  "0x0e9ca42bc60be25f9a67f52173067cc0bb405bb5": {
    label: "CCIP Bridge (apxUSD)",
    bucket: "bridge",
    role: "bridge",
    kind: "Bridge",
  },
  "0x0f1bac2ea0311130da778c1ca287204338739f73": {
    label: "CCIP Bridge (apyUSD)",
    bucket: "bridge",
    role: "bridge",
    kind: "Bridge",
  },

  // DEX Aggregators & Routers (pass-through when net=0, otherwise DEX settlement)
  "0x9008d19f58aabd9ed0d60971565aa8510560ab41": {
    label: "CoW Protocol",
    bucket: "dex_other",
    role: "dex",
    kind: "DEX",
    passthrough: true,
  },
  "0x6a000f20005980200259b80c5102003040001068": {
    label: "Velora / ParaSwap",
    bucket: "dex_other",
    role: "dex",
    kind: "Router",
    passthrough: true,
  },
  "0x111111125421ca6dc452d289314280a0f8842a65": {
    label: "1inch Router v6",
    bucket: "dex_other",
    role: "dex",
    kind: "Router",
    passthrough: true,
  },
  "0x6131b5fae19ea4f9d964eac0408e4408b66337b5": {
    label: "KyberSwap Router",
    bucket: "dex_other",
    role: "dex",
    kind: "Router",
    passthrough: true,
  },
  "0xcf5540fffcdc3d510b18bfca6d2b9987b0772559": {
    label: "Odos Router",
    bucket: "dex_other",
    role: "dex",
    kind: "Router",
    passthrough: true,
  },
  "0x3fc91a3afd70395cd496c647d5a6cc9d4b2b7fad": {
    label: "Uniswap Universal Router",
    bucket: "dex_uni",
    role: "dex",
    kind: "Router",
    passthrough: true,
  },
  "0x66a9893cc07d91d95644aedd05d03f95e1dba8af": {
    label: "Uniswap Universal Router v2",
    bucket: "dex_uni",
    role: "dex",
    kind: "Router",
    passthrough: true,
  },
  "0x000000000022d473030f116ddee9f6b43ac78ba3": {
    label: "Permit2",
    bucket: "wallets",
    role: "router",
    kind: "Router",
    passthrough: true,
  },

  // Apyx Redemption Desk & Treasury Safes
  "0xe6f8ad24367c1038ad1ce15af72a62408ba33c46": {
    label: "Apyx Redemption Desk (USDC)",
    bucket: "redemption_desk",
    role: "redemption_desk",
    kind: "Redención",
  },
  "0x7860c40ea085a2b4c275900def5f894570b452d1": {
    label: "Safe 0x7860…52d1",
    bucket: "wallets",
    role: "safe",
    kind: "Safe",
  },
  "0xf9862efc1704ac05e687f66e5cd8c130e5663ce2": {
    label: "Apyx Treasury / Burn Safe",
    bucket: "wallets",
    role: "safe",
    kind: "Tesorería",
  },
  "0x55858ec09b82ee2d43fa0d33472242a1a9aa2ee2": {
    label: "Safe 0x5585…2ee2",
    bucket: "wallets",
    role: "safe",
    kind: "Safe",
  },
  "0x81f5d98ea5acf65640ce8bb68aa8449b7c304c50": {
    label: "Safe 0x81f5…4c50",
    bucket: "wallets",
    role: "safe",
    kind: "Safe",
  },
};

/**
 * Resolve metadata for any Ethereum address, merging curated entities with
 * dynamically discovered labels (Blockscout / DexScreener / Pendle).
 */
export function resolveEntity(address, dynamicMap = {}) {
  const addr = String(address || "").toLowerCase();
  if (KNOWN_ENTITIES[addr]) return { address: addr, ...KNOWN_ENTITIES[addr] };
  if (dynamicMap[addr]) return { address: addr, ...dynamicMap[addr] };
  return {
    address: addr,
    label: shortAddr(addr),
    bucket: "wallets",
    role: "wallet",
    kind: "Wallet",
  };
}

/**
 * Infer a clean label & bucket from Blockscout address metadata when an address
 * is not already in KNOWN_ENTITIES.
 */
export function inferEntityFromBlockscout(addrObj) {
  if (!addrObj?.hash) return null;
  const addr = addrObj.hash.toLowerCase();
  if (KNOWN_ENTITIES[addr]) return null;
  const name = addrObj.name || "";
  const impl = (addrObj.implementations || []).map((i) => i.name).filter(Boolean).join(" ");
  const full = `${name} ${impl}`.trim();
  const lc = full.toLowerCase();

  if (!addrObj.is_contract) {
    return { label: `EOA ${shortAddr(addr)}`, bucket: "wallets", role: "wallet", kind: "Wallet" };
  }
  if (lc.includes("safe")) {
    return { label: `Safe ${shortAddr(addr)}`, bucket: "wallets", role: "safe", kind: "Safe" };
  }
  if (lc.includes("curve")) {
    return { label: `Curve ${shortAddr(addr)}`, bucket: "dex_curve", role: "dex", kind: "DEX" };
  }
  if (lc.includes("uniswap") || lc.includes("v3pool") || lc.includes("v2pair") || lc.includes("poolmanager") || lc.includes("pancake")) {
    return { label: `${name || "DEX Pool"} ${shortAddr(addr)}`, bucket: "dex_uni", role: "dex", kind: "DEX" };
  }
  if (lc.includes("pendle") || lc.includes("sy ")) {
    return { label: `Pendle ${shortAddr(addr)}`, bucket: "pendle", role: "yield", kind: "Yield" };
  }
  if (lc.includes("morpho")) {
    return { label: `Morpho ${shortAddr(addr)}`, bucket: "morpho", role: "lending", kind: "Lending" };
  }
  if (lc.includes("lockrelease") || lc.includes("bridge") || lc.includes("oft")) {
    return { label: `Bridge ${shortAddr(addr)}`, bucket: "bridge", role: "bridge", kind: "Bridge" };
  }
  if (lc.includes("delegate") || lc.includes("7702")) {
    return { label: `Smart Wallet ${shortAddr(addr)}`, bucket: "wallets", role: "wallet", kind: "Smart Wallet" };
  }
  if (full) {
    const cleanName = (impl || name).slice(0, 22);
    return { label: `${cleanName} (${shortAddr(addr)})`, bucket: "wallets", role: "contract", kind: "Contrato" };
  }
  return { label: `Contrato ${shortAddr(addr)}`, bucket: "wallets", role: "contract", kind: "Contrato" };
}
