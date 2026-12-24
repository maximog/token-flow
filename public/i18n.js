// Lightweight zero-dependency i18n module for TokenFlow (English default, Spanish toggle).

export const LANG_STORAGE_KEY = "tokenflow.lang.v1";
export const DEFAULT_LANG = "en";
export const SUPPORTED_LANGS = ["en", "es"];

export function normalizeLang(lang) {
  return lang === "es" ? "es" : "en";
}

function getDefaultStorage() {
  try {
    return typeof localStorage !== "undefined" ? localStorage : null;
  } catch {
    return null;
  }
}

export function loadLang(storage = getDefaultStorage()) {
  if (!storage || typeof storage.getItem !== "function") return DEFAULT_LANG;
  try {
    const raw = storage.getItem(LANG_STORAGE_KEY);
    return raw === "es" || raw === "en" ? raw : DEFAULT_LANG;
  } catch {
    return DEFAULT_LANG;
  }
}

export function saveLang(lang, storage = getDefaultStorage()) {
  const normalized = normalizeLang(lang);
  if (!storage || typeof storage.setItem !== "function") return normalized;
  try {
    storage.setItem(LANG_STORAGE_KEY, normalized);
  } catch {
    // ignore storage errors
  }
  return normalized;
}

const TOKEN_SUBTITLES = {
  apyUSD: {
    en: "ERC-4626 Vault (yield-bearing staked apxUSD)",
    es: "Vault ERC-4626 (staking de apxUSD con yield)",
  },
  apxUSD: {
    en: "Dividend-backed synthetic base stablecoin",
    es: "Stablecoin sintética base respaldada por dividendos",
  },
};

const BUCKET_LABELS = {
  en: {
    mint_burn: { label: "Mint / Burn", shortLabel: "Mint/Burn" },
    apyx_vault: { label: "apyUSD Vault", shortLabel: "apyUSD Vault" },
    redemption_desk: { label: "Redemption Desk (USDC)", shortLabel: "Redemption Desk" },
    unlock: { label: "Unlock / Cooldown", shortLabel: "Unlock" },
    dex_curve: { label: "Curve DEX", shortLabel: "Curve" },
    dex_uni: { label: "Uniswap / V3 DEX", shortLabel: "Uniswap/V3" },
    dex_other: { label: "Other DEX / CoW", shortLabel: "Other DEX" },
    morpho: { label: "Morpho Blue", shortLabel: "Morpho" },
    pendle: { label: "Pendle Yield", shortLabel: "Pendle" },
    tranche: { label: "Royco / Kernel", shortLabel: "Royco/Kernel" },
    bridge: { label: "CCIP Bridge", shortLabel: "CCIP Bridge" },
    wallets: { label: "Wallets & Safes", shortLabel: "Wallets/Safes" },
  },
  es: {
    mint_burn: { label: "Mint / Burn", shortLabel: "Mint/Burn" },
    apyx_vault: { label: "Vault apyUSD", shortLabel: "Vault apyUSD" },
    redemption_desk: { label: "Redemption Desk (USDC)", shortLabel: "Redemption Desk" },
    unlock: { label: "Unlock / Cooldown", shortLabel: "Unlock" },
    dex_curve: { label: "Curve DEX", shortLabel: "Curve" },
    dex_uni: { label: "Uniswap / V3 DEX", shortLabel: "Uniswap/V3" },
    dex_other: { label: "Otros DEX / CoW", shortLabel: "Otros DEX" },
    morpho: { label: "Morpho Blue", shortLabel: "Morpho" },
    pendle: { label: "Pendle Yield", shortLabel: "Pendle" },
    tranche: { label: "Royco / Kernel", shortLabel: "Royco/Kernel" },
    bridge: { label: "CCIP Bridge", shortLabel: "Bridge CCIP" },
    wallets: { label: "Wallets & Safes", shortLabel: "Wallets/Safes" },
  },
};

const ENTITY_KIND_LABELS = {
  en: {
    Protocolo: "Protocol",
    Redención: "Redemption",
    Tesorería: "Treasury",
    Contrato: "Contract",
  },
  es: {},
};

const ACTION_LABEL_ES_TO_EN = {
  "Compra DEX": "DEX Buy",
  "Venta DEX": "DEX Sell",
  "Arbitraje DEX": "DEX Arbitrage",
  "Mint / Emisión": "Mint / Issuance",
  "Burn / Redención": "Burn / Redemption",
  "Redención → USDC": "Redemption → USDC",
  "Salida Redemption Desk": "Redemption Desk Out",
  "Stake → apyUSD": "Stake → apyUSD",
  "Stake / Mint apyUSD": "Stake / Mint apyUSD",
  "Unstake / Unlock apyUSD": "Unstake / Unlock apyUSD",
  "Inicio Unlock (Vault)": "Start Unlock (Vault)",
  "Salida Vault": "Vault Exit",
  "Unlock (Cooldown)": "Unlock (Cooldown)",
  "Claim Unlock": "Claim Unlock",
  "Depósito Morpho": "Morpho Deposit",
  "Retiro Morpho": "Morpho Withdraw",
  "Depósito Pendle": "Pendle Deposit",
  "Retiro Pendle": "Pendle Withdraw",
  "Depósito Tranche": "Tranche Deposit",
  "Retiro Tranche": "Tranche Withdraw",
  "Bridge Salida": "Bridge Out",
  "Bridge Entrada": "Bridge In",
  Transferencia: "Transfer",
  "Depósito LP": "LP Deposit",
  "Retiro LP": "LP Withdrawal",
};

export const STRINGS = {
  en: {
    pageTitle: "TokenFlow · DeFi Flows & On-Chain Positions",
    defaultSubtitle: "On-chain flows and live supply distribution on Ethereum",
    selectTokenAria: "Select token",
    addTokenTitle: "Add another ERC-20 token",
    windowAria: "Time window",
    windowLabel: "Window",
    minAria: "Minimum amount",
    minLabel: "Min",
    minAll: "All",
    langAria: "Language",
    autoOff: "Auto Off",
    autoBusy: "Auto …",
    autoPaused: "Auto (paused)",
    autoTitleOn: "Auto-refresh every 5 min active (pauses in background). Click to disable.",
    autoTitleOff: "Auto-refresh disabled. Click to enable every 5 min.",
    autoTitleBusy: "Refreshing on-chain data…",
    autoTitlePaused: "Auto-refresh paused while tab is in the background.",
    refreshBtn: "Refresh",
    refreshTitle: "Refresh on-chain data",
    statusLoadingInitial: "Loading on-chain data…",
    resetOrderBtn: "↺ Reset order",
    resetOrderTitle: "Restore default section order",
    blockLabel: "Block",
    statusQuerying: "Querying {symbol} ({window})…",
    statusTransfersAnalyzed: "{count} transfers analyzed",
    statusHopsCollapsed: "{count} router hops collapsed",
    statusFlashLoans: "{count} flash loans filtered",
    statusCache: " (cache)",
    statusRpcError: "Error querying Ethereum RPC",
    errorLoadOnchain: "Could not load on-chain data: {err}. Try refreshing in a few seconds.",

    kpiSummaryAria: "Quick summary",
    kpiTotalSupply: "Total Supply",
    kpiRef: "Ref.",
    kpiDexNet: "Net DEX Pressure",
    kpiBuys: "Buys",
    kpiSells: "Sells",
    kpiInDefi: "In DeFi Protocols",
    kpiOfSupply: "{pct} of supply",
    kpiNetProtocolFlow: "Net protocol flow ({window}):",
    kpiLargeMoves: "Large Moves",
    kpiTxsFlows: "{txs} txs · {events} flows",

    dragReorderTitle: "Drag to reorder section (or use ↑ / ↓)",
    reorderPriceAria: "Reorder DEX Price section",
    reorderSupplyAria: "Reorder Where are the tokens today section",
    reorderFlowAria: "Reorder DeFi Flow section",
    reorderRedemptionsAria: "Reorder Primary Redemptions section",
    reorderDetailAria: "Reorder Movements & Positions section",
    expand: "Expand",
    collapse: "Collapse",

    priceTitle: "DEX Price",
    priceSubtitle: "DEX history (interval independent of the top window)",
    priceQuoteAria: "apyUSD quote currency",
    priceQuoteLabel: "Quote",
    priceIntervalAria: "Price chart interval",
    priceIntervalLabel: "Interval",
    priceAutoResetTitle: "Reset automatic vertical scale (or double-click Y-axis)",
    priceAutoResetBtn: "↺ Auto",
    priceLow: "Low",
    priceHigh: "High",
    priceLoading: "Loading DEX price ({symbol} / {quote} · {range})…",
    priceLoadError: "Could not load DEX price: {err}",
    priceNotEnough: "Not enough DEX history for this interval ({range}).",
    priceAxisAria: "DEX price chart {symbol} vs {quote} ({range})",
    priceYDragTitle: "Drag vertically to adjust scale (double-click for Auto)",
    priceTipLabel: "DEX Price",
    priceTipChange: "Change ({range})",
    priceTipCandle: "Candle High / Low",

    supplyTitle: "Where are the tokens today?",
    supplySubtitle: "Live total supply distribution + net change in the selected window.",
    supplyToolbarHint: "Click a protocol to filter flows and table",
    supplyJumpHolders: "View Top Positions ↓",
    supplyBarAria: "Proportional supply distribution",
    supplyInDefiBadge: "{pct} in DeFi",
    supplyNoChange: "no change",
    supplyTipCurrent: "Current position",
    supplyTipTokens: "Tokens",
    supplyTipShare: "% of supply",
    supplyTipChange: "Change ({window})",

    flowTitle: "DeFi Flow",
    flowSubtitle:
      "Routers and flash loans automatically collapsed into clean actions (DEX Buys/Sells, Morpho, Pendle, Stake/Unlock, Bridge).",
    flowFilterActive: "Filter active",
    flowModeNet: "Net Flow",
    flowModeNetTitle: "Cancels opposing flows to show net direction",
    flowModeGross: "Gross Flow",
    flowModeGrossTitle: "Shows gross inflow and outflow volume",
    flowDefiOnly: "DeFi Only",
    flowDefiOnlyTitle: "Hide simple wallet-to-wallet transfers to focus on DeFi protocols",
    flowClearFilter: "Clear filter (Esc)",
    flowFilteringLink: "Filtering by flow: {src} ↔ {dst}",
    flowFilteringBucket: "Filtering by protocol: {bucket}",
    flowSummaryNet: "Net",
    flowSummaryGross: "Gross",

    sankeyEmptyTitle: "No visible flows with these filters",
    sankeyEmptySub: "Try lowering the minimum amount, widening the time window, or turning off “DeFi Only”.",
    sankeyAria: "DeFi flow diagram",
    sankeyColOrigin: "ORIGIN (OUTFLOW)",
    sankeyColDest: "DESTINATION (INFLOW)",
    sankeySubNet: "Directional net flow · click a ribbon or node to filter",
    sankeySubGross: "Gross flow (inflows and outflows) · click a ribbon or node to filter",
    sankeyTo: "to",
    sankeyTipNet: "Net flow",
    sankeyTipVol: "Volume",
    sankeyTipTokens: "Tokens",
    sankeyTipTxs: "Transactions",
    sankeyTipGrossNote: "Gross: {gross} vs reverse {reverse}",
    sankeyTipHint: "Click to filter the table by this flow",

    timelineTitle: "Hourly activity (ART · UTC-3)",
    timelineLegendBull: "Buys / Deposits / Stake",
    timelineLegendBear: "Sells / Withdrawals / Unlock",
    timelineAria: "Inflow and outflow activity timeline",
    timelineTipIn: "Inflows / Buys",
    timelineTipOut: "Outflows / Sells",
    timelineTipNet: "Net balance",
    timelineTipMoves: "Movements",

    redemptionsTitle: "Primary Redemptions",
    redemptionsSubtitlePrefix: "On-chain matching of <code>apxUSD</code> deposits to the operational Safe",
    redemptionsSubtitleSuffix: "with the <code>USDC</code> payouts returned to the same redeemer.",
    redemptionsMinOfficial: "Official primary redemption minimum",
    redemptionsMinAll: "Include smaller desk tranches",
    redemptionsAllBtn: "All (≥ 50k)",
    redKpi7d: "Redeemed (7d)",
    redKpiRate: "Latest effective rate",
    redKpiNoSettled: "No settled payouts matched",
    redKpiDiscount: "Discount:",
    redKpiDeskApx: "In Redemption Desk today",
    redKpiDeskUsdc: "Available USDC: {val}",
    redKpiBurn: "Latest Burn",
    redKpiNoBurns: "No recent burns",
    redColTime: "Time (ART)",
    redColRedeemer: "Redeemer",
    redColApx: "apxUSD sent",
    redColUsdc: "USDC received",
    redColRate: "Effective rate",
    redColDiscount: "Discount",
    redColLag: "Delay",
    redLoadError: "Could not load primary redemptions. Try refreshing.",
    redEmpty: "No redemptions ≥ {min} found in recent history.",
    redPending: "Pending payout",
    redUnmatched: "No USDC pair",
    redUnmatchedTitle: "No matching USDC payout on the desk (possible off-chain or separate-tx settlement)",
    redBurnsLabel: "Periodic burns (Treasury Safe):",

    detailTitle: "Movements & Positions",
    detailSubtitle: "Filterable large movements and top positions ranking (top holders).",
    tabMoves: "Large Movements",
    tabHolders: "Large Positions (Top Holders)",
    movesBadgeOne: "{count} move",
    movesBadgeMany: "{count} moves",
    holdersBadgeOne: "{count} holder",
    holdersBadgeMany: "{count} holders",
    chipAll: "All",
    chipTransfers: "Transfers",
    searchPlaceholder: "Filter address, protocol or tx…",
    sortAria: "Sort movements",
    sortTime: "Newest first",
    sortAmount: "Largest amount",
    colTime: "Time (ART)",
    colAction: "Action",
    colFrom: "From",
    colTo: "To",
    colAmount: "Amount",
    colExecPrice: "Effective price",
    colExecPriceTitle: "Effective DEX execution price (read from on-chain receipt)",
    colTx: "Tx",
    colEntity: "Entity / Address",
    colType: "Type",
    colBalance: "Current balance",
    colUsdVal: "USD Value",
    colSupplyPct: "% Supply",
    colChange: "Change ({window})",
    execPricePending: "Reading on-chain receipt…",
    execPriceLpTitle: "Liquidity move ({quote})",
    execPriceFairTag: " vs fair",
    hopsCollapsedTitle: "{count} router/contract hops collapsed",
    movesEmpty: "No movements match the current filter.",
    holdersEmpty: "No large positions found for this filter.",
    movesShowingOf: "Showing {shown} of {total} movements",
    movesShowMore: "Show more (+100)",
    movesShowingOne: "Showing {total} movement",
    movesShowingMany: "Showing {total} movements",

    footerSource:
      "Live data from Ethereum Mainnet (keyless public RPC + Blockscout + DexScreener + Curve Prices + Pendle). Read-only, no wallets or keys.",
    footerStats: "{symbol} · {supply} supply · ref. price {price}",

    modalTitle: "Add ERC-20 token (Ethereum)",
    modalCloseAria: "Close",
    modalSub: "Paste the ERC-20 contract address on Ethereum Mainnet to analyze its DeFi flows and top holders instantly.",
    modalCancel: "Cancel",
    modalSubmit: "Load token",
    modalVerifying: "Verifying…",
    modalErrorDefault: "Could not read the ERC-20 token",
    customTokenPrefix: "Custom ERC-20",

    relSec: "{n}s ago",
    relMin: "{n}m ago",
    relHour: "{n}h ago",
    relDay: "{n}d ago",
  },
  es: {
    pageTitle: "TokenFlow · Flujos DeFi y Posiciones On-Chain",
    defaultSubtitle: "Flujos on-chain y distribución actual del supply en Ethereum",
    selectTokenAria: "Seleccionar token",
    addTokenTitle: "Agregar otro token ERC-20",
    windowAria: "Ventana de tiempo",
    windowLabel: "Ventana",
    minAria: "Monto mínimo",
    minLabel: "Mínimo",
    minAll: "Todo",
    langAria: "Idioma",
    autoOff: "Auto Off",
    autoBusy: "Auto …",
    autoPaused: "Auto (pausa)",
    autoTitleOn: "Auto-actualización cada 5 min activa (se pausa en segundo plano). Clic para desactivar.",
    autoTitleOff: "Auto-actualización desactivada. Clic para activar cada 5 min.",
    autoTitleBusy: "Actualizando datos on-chain…",
    autoTitlePaused: "Auto-actualización pausada mientras la pestaña está en segundo plano.",
    refreshBtn: "Actualizar",
    refreshTitle: "Actualizar datos on-chain",
    statusLoadingInitial: "Cargando datos on-chain…",
    resetOrderBtn: "↺ Restablecer orden",
    resetOrderTitle: "Volver al orden predeterminado de secciones",
    blockLabel: "Bloque",
    statusQuerying: "Consultando {symbol} ({window})…",
    statusTransfersAnalyzed: "{count} transfers analizados",
    statusHopsCollapsed: "{count} saltos de router colapsados",
    statusFlashLoans: "{count} flash loans filtrados",
    statusCache: " (cache)",
    statusRpcError: "Error al consultar Ethereum RPC",
    errorLoadOnchain: "No se pudieron cargar los datos on-chain: {err}. Probá actualizar en unos segundos.",

    kpiSummaryAria: "Resumen rápido",
    kpiTotalSupply: "Supply Total",
    kpiRef: "Ref.",
    kpiDexNet: "Presión DEX Neta",
    kpiBuys: "Compras",
    kpiSells: "Ventas",
    kpiInDefi: "En Protocolos DeFi",
    kpiOfSupply: "{pct} del supply",
    kpiNetProtocolFlow: "Flujo neto protocolos ({window}):",
    kpiLargeMoves: "Movimientos Grandes",
    kpiTxsFlows: "{txs} txs · {events} flujos",

    dragReorderTitle: "Arrastrar para reordenar sección (o usar ↑ / ↓)",
    reorderPriceAria: "Reordenar sección Precio DEX",
    reorderSupplyAria: "Reordenar sección ¿Dónde están los tokens hoy?",
    reorderFlowAria: "Reordenar sección Flujo DeFi",
    reorderRedemptionsAria: "Reordenar sección Redenciones Primarias",
    reorderDetailAria: "Reordenar sección Movimientos y Posiciones",
    expand: "Expandir",
    collapse: "Minimizar",

    priceTitle: "Precio DEX",
    priceSubtitle: "Historial en DEX (intervalo independiente de la ventana superior)",
    priceQuoteAria: "Cotización de apyUSD",
    priceQuoteLabel: "Cotización",
    priceIntervalAria: "Intervalo del gráfico de precio",
    priceIntervalLabel: "Intervalo",
    priceAutoResetTitle: "Restablecer escala vertical automática (o doble clic en el eje Y)",
    priceAutoResetBtn: "↺ Auto",
    priceLow: "Mín",
    priceHigh: "Máx",
    priceLoading: "Cargando precio DEX ({symbol} / {quote} · {range})…",
    priceLoadError: "No se pudo cargar el precio DEX: {err}",
    priceNotEnough: "Sin historial DEX suficiente para este intervalo ({range}).",
    priceAxisAria: "Gráfico de precio DEX {symbol} vs {quote} ({range})",
    priceYDragTitle: "Arrastrá verticalmente para ajustar la escala (doble clic para Auto)",
    priceTipLabel: "Precio DEX",
    priceTipChange: "Cambio ({range})",
    priceTipCandle: "Máx / Mín vela",

    supplyTitle: "¿Dónde están los tokens hoy?",
    supplySubtitle: "Distribución en vivo del supply total + cambio neto en la ventana seleccionada.",
    supplyToolbarHint: "Clic en un protocolo para filtrar flujos y tabla",
    supplyJumpHolders: "Ver Top Posiciones ↓",
    supplyBarAria: "Distribución proporcional del supply",
    supplyInDefiBadge: "{pct} en DeFi",
    supplyNoChange: "sin cambio",
    supplyTipCurrent: "Posición actual",
    supplyTipTokens: "Tokens",
    supplyTipShare: "% del supply",
    supplyTipChange: "Cambio ({window})",

    flowTitle: "Flujo DeFi",
    flowSubtitle:
      "Routers y flash loans colapsados automáticamente en acciones limpias (Compras/Ventas DEX, Morpho, Pendle, Stake/Unlock, Bridge).",
    flowFilterActive: "Filtro activo",
    flowModeNet: "Flujo Neto",
    flowModeNetTitle: "Cancela flujos opuestos para ver la dirección neta",
    flowModeGross: "Flujo Bruto",
    flowModeGrossTitle: "Muestra volumen bruto de entradas y salidas",
    flowDefiOnly: "Solo DeFi",
    flowDefiOnlyTitle: "Ocultar transferencias simples entre wallets para enfocarse solo en protocolos DeFi",
    flowClearFilter: "Limpiar filtro (Esc)",
    flowFilteringLink: "Filtrando por flujo: {src} ↔ {dst}",
    flowFilteringBucket: "Filtrando por protocolo: {bucket}",
    flowSummaryNet: "Neto",
    flowSummaryGross: "Bruto",

    sankeyEmptyTitle: "Sin flujos visibles con estos filtros",
    sankeyEmptySub: "Probá bajar el monto mínimo, ampliar la ventana de tiempo o desactivar “Solo DeFi”.",
    sankeyAria: "Diagrama de flujo DeFi",
    sankeyColOrigin: "ORIGEN (SALIDA)",
    sankeyColDest: "DESTINO (ENTRADA)",
    sankeySubNet: "Flujo neto direccional · clic en una cinta o nodo para filtrar",
    sankeySubGross: "Flujo bruto (entradas y salidas) · clic en una cinta o nodo para filtrar",
    sankeyTo: "hacia",
    sankeyTipNet: "Flujo neto",
    sankeyTipVol: "Volumen",
    sankeyTipTokens: "Tokens",
    sankeyTipTxs: "Transacciones",
    sankeyTipGrossNote: "Bruto: {gross} vs inverso {reverse}",
    sankeyTipHint: "Clic para filtrar la tabla por este flujo",

    timelineTitle: "Actividad por hora (ART · UTC-3)",
    timelineLegendBull: "Compras / Depósitos / Stake",
    timelineLegendBear: "Ventas / Retiros / Unlock",
    timelineAria: "Línea temporal de entradas y salidas",
    timelineTipIn: "Entradas / Compras",
    timelineTipOut: "Salidas / Ventas",
    timelineTipNet: "Balance neto",
    timelineTipMoves: "Movimientos",

    redemptionsTitle: "Redenciones Primarias",
    redemptionsSubtitlePrefix: "Emparejamiento on-chain de envíos de <code>apxUSD</code> al Safe operativo",
    redemptionsSubtitleSuffix: "con los pagos de <code>USDC</code> devueltos al mismo redentor.",
    redemptionsMinOfficial: "Mínimo oficial de redención primaria",
    redemptionsMinAll: "Incluir tramos menores operados por el desk",
    redemptionsAllBtn: "Todas (≥ 50k)",
    redKpi7d: "Redimido (7d)",
    redKpiRate: "Última tasa efectiva",
    redKpiNoSettled: "Sin liquidaciones emparejadas",
    redKpiDiscount: "Descuento:",
    redKpiDeskApx: "En Redemption Desk hoy",
    redKpiDeskUsdc: "USDC disponible: {val}",
    redKpiBurn: "Última quema (Burn)",
    redKpiNoBurns: "Sin quemas recientes",
    redColTime: "Hora (ART)",
    redColRedeemer: "Redentor",
    redColApx: "apxUSD enviados",
    redColUsdc: "USDC recibidos",
    redColRate: "Tasa efectiva",
    redColDiscount: "Descuento",
    redColLag: "Demora",
    redLoadError: "No se pudieron cargar las redenciones primarias. Probá actualizar.",
    redEmpty: "No se encontraron redenciones ≥ {min} en el historial reciente.",
    redPending: "Pendiente pago",
    redUnmatched: "Sin par USDC",
    redUnmatchedTitle: "Sin pago USDC emparejado en el desk (posible liquidación off-chain o en otra tx)",
    redBurnsLabel: "Quemas periódicas (Treasury Safe):",

    detailTitle: "Movimientos y Posiciones",
    detailSubtitle: "Movimientos grandes filtrables y ranking de grandes posiciones (top holders).",
    tabMoves: "Movimientos Grandes",
    tabHolders: "Grandes Posiciones (Top Holders)",
    movesBadgeOne: "{count} mov",
    movesBadgeMany: "{count} movs",
    holdersBadgeOne: "{count} holder",
    holdersBadgeMany: "{count} holders",
    chipAll: "Todos",
    chipTransfers: "Transfers",
    searchPlaceholder: "Filtrar dirección, protocolo o tx…",
    sortAria: "Ordenar movimientos",
    sortTime: "Más recientes",
    sortAmount: "Mayor monto",
    colTime: "Hora (ART)",
    colAction: "Acción",
    colFrom: "Origen",
    colTo: "Destino",
    colAmount: "Monto",
    colExecPrice: "Precio efectivo",
    colExecPriceTitle: "Precio efectivo ejecutado en el DEX (leído del receipt on-chain)",
    colTx: "Tx",
    colEntity: "Entidad / Dirección",
    colType: "Tipo",
    colBalance: "Balance actual",
    colUsdVal: "Valor USD",
    colSupplyPct: "% Supply",
    colChange: "Cambio ({window})",
    execPricePending: "Leyendo receipt on-chain…",
    execPriceLpTitle: "Movimiento de liquidez ({quote})",
    execPriceFairTag: " vs fair",
    hopsCollapsedTitle: "{count} saltos de router/contrato colapsados",
    movesEmpty: "No hay movimientos que coincidan con el filtro actual.",
    holdersEmpty: "No hay posiciones grandes registradas para este filtro.",
    movesShowingOf: "Mostrando {shown} de {total} movimientos",
    movesShowMore: "Mostrar más (+100)",
    movesShowingOne: "Mostrando {total} movimiento",
    movesShowingMany: "Mostrando {total} movimientos",

    footerSource:
      "Datos en vivo desde Ethereum Mainnet (RPC público keyless + Blockscout + DexScreener + Curve Prices + Pendle). Solo lectura, sin wallets ni claves.",
    footerStats: "{symbol} · {supply} supply · precio ref. {price}",

    modalTitle: "Agregar token ERC-20 (Ethereum)",
    modalCloseAria: "Cerrar",
    modalSub: "Pegá la dirección del contrato ERC-20 en Ethereum Mainnet para analizar sus flujos DeFi y top holders al instante.",
    modalCancel: "Cancelar",
    modalSubmit: "Cargar token",
    modalVerifying: "Verificando…",
    modalErrorDefault: "No se pudo leer el token ERC-20",
    customTokenPrefix: "ERC-20 personalizado",

    relSec: "hace {n}s",
    relMin: "hace {n}m",
    relHour: "hace {n}h",
    relDay: "hace {n}d",
  },
};

export function t(key, vars = null, lang = DEFAULT_LANG) {
  const l = normalizeLang(lang);
  const dict = STRINGS[l] || STRINGS.en;
  let str = dict[key] ?? STRINGS.en[key] ?? key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) {
      str = str.replaceAll(`{${k}}`, String(v));
    }
  }
  return str;
}

export function isCustomToken(token) {
  if (!token) return false;
  if (token.isCustom) return true;
  const sub = String(token.subtitle || "");
  return sub.startsWith("ERC-20 personalizado") || sub.startsWith("Custom ERC-20");
}

export function getTokenSubtitle(token, lang = DEFAULT_LANG) {
  const l = normalizeLang(lang);
  const known = token?.id ? TOKEN_SUBTITLES[token.id] : null;
  if (known) return known[l] || known.en;
  if (isCustomToken(token) && token?.address) {
    return `${t("customTokenPrefix", null, l)} (${String(token.address).toLowerCase()})`;
  }
  return token?.subtitle || t("defaultSubtitle", null, l);
}

export function getBucketLabels(bucketId, fallback = null, lang = DEFAULT_LANG) {
  const l = normalizeLang(lang);
  const entry = BUCKET_LABELS[l]?.[bucketId] || BUCKET_LABELS.en?.[bucketId];
  if (entry) return entry;
  return {
    label: fallback?.label || bucketId,
    shortLabel: fallback?.shortLabel || bucketId,
  };
}

export function translateEntityKind(kind, lang = DEFAULT_LANG) {
  const l = normalizeLang(lang);
  if (!kind || l === "es") return kind;
  return ENTITY_KIND_LABELS.en[kind] || kind;
}

export function translateActionLabel(label, lang = DEFAULT_LANG) {
  const l = normalizeLang(lang);
  if (!label || l === "es") return label;
  if (ACTION_LABEL_ES_TO_EN[label]) return ACTION_LABEL_ES_TO_EN[label];
  if (label.startsWith("Venta en ")) {
    const rest = label.slice("Venta en ".length);
    return `Sell on ${rest === "Otros DEX" ? "Other DEX" : rest === "Bridge CCIP" ? "CCIP Bridge" : rest}`;
  }
  if (label.startsWith("Compra en ")) {
    const rest = label.slice("Compra en ".length);
    return `Buy on ${rest === "Otros DEX" ? "Other DEX" : rest === "Bridge CCIP" ? "CCIP Bridge" : rest}`;
  }
  if (label.startsWith("Swap vía ")) {
    return `Swap via ${label.slice("Swap vía ".length)}`;
  }
  return label;
}
