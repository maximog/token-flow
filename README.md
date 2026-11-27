# TokenFlow · DeFi

Dashboard estático y minimalista para visualizar en segundos **hacia dónde se mueve un token en DeFi** y **dónde están concentradas las grandes posiciones hoy** en Ethereum Mainnet.

Arranca configurado para **`apyUSD`** y **`apxUSD`** (ecosistema Apyx), con soporte extensible para agregar cualquier otro token ERC-20 desde la interfaz.

## Qué muestra

1. **¿Dónde están los tokens hoy? (Distribución de Supply + Delta):** barra proporcional en vivo del supply total por protocolo (`apyUSD Vault`, `Morpho Blue`, `Pendle`, `Curve`, `Uniswap v4`, `UnlockReceipt`, `CCIP Bridge`, `Royco/Kernel`, `Wallets & Safes`) junto con el cambio neto en la ventana seleccionada y el ranking de **Top Holders / Posiciones Grandes**.
2. **Diagrama Sankey Semántico (Flujo Neto / Bruto):** colapsa cada transacción calculando el delta neto por dirección dentro de cada `txHash`, eliminando automáticamente saltos intermedios de routers (`CoW`, `ParaSwap`, `1inch`, `Pendle Router`, `Morpho Bundler3/Adapters`) y filtrando flash loans de volumen cero.
3. **Línea Temporal de Presión (UTC-3 / ART):** entradas (compras/depósitos/stake) vs. salidas (ventas/retiros/unlock) por hora.
4. **Movimientos Grandes (Whale Tape):** tabla filtrable por protocolo, cinta del diagrama, tipo de acción, monto mínimo (`$10k` a `$250k+`) o dirección, con links directos a Etherscan.

## Desarrollo y tests

Sin dependencias de runtime ni claves de API (lee directo de RPCs públicos keyless + Blockscout + DexScreener + Pendle).

```bash
npm test      # Tests unitarios offline (node:test)
npm run dev   # Servidor local en http://127.0.0.1:4173
npm run build # Empaqueta en un Cloudflare Worker único (dist/worker.js)
```

## Estructura

- `public/registry.js` — Registro de tokens (`apyUSD`, `apxUSD`) y directorio de contratos DeFi.
- `public/flow-engine.js` — Motor puro de colapso por `txHash`, clasificación semántica, Sankey y distribución de supply.
- `public/rpc.js` — Carga keyless de `eth_getLogs` en lotes paralelos, `balanceOf` en batch, Blockscout, DexScreener y Pendle.
- `public/sankey.js` & `public/timeline.js` — Gráficos SVG vectoriales interactivos.
- `scripts/build-worker.mjs` — Generador del Worker single-module (`dist/worker.js`) con headers CSP de `public/_headers`.
