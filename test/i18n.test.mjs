import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  DEFAULT_LANG,
  LANG_STORAGE_KEY,
  STRINGS,
  loadLang,
  saveLang,
  normalizeLang,
  t,
  getTokenSubtitle,
  getBucketLabels,
  translateEntityKind,
  translateActionLabel,
} from "../public/i18n.js";
import { formatRelativeTime } from "../public/format.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const INDEX_HTML_PATH = path.resolve(__dirname, "..", "public", "index.html");

function createMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem(k) {
      return map.has(k) ? map.get(k) : null;
    },
    setItem(k, v) {
      map.set(k, String(v));
    },
  };
}

test("i18n defaults to English and persists/restores language safely", () => {
  assert.equal(DEFAULT_LANG, "en");
  assert.equal(normalizeLang("es"), "es");
  assert.equal(normalizeLang("en"), "en");
  assert.equal(normalizeLang("fr"), "en");
  assert.equal(normalizeLang(null), "en");

  const empty = createMemoryStorage();
  assert.equal(loadLang(empty), "en");
  assert.equal(loadLang(null), "en");

  saveLang("es", empty);
  assert.equal(empty.getItem(LANG_STORAGE_KEY), "es");
  assert.equal(loadLang(empty), "es");

  saveLang("invalid", empty);
  assert.equal(loadLang(empty), "en");

  const throwing = {
    getItem() {
      throw new Error("denied");
    },
    setItem() {
      throw new Error("denied");
    },
  };
  assert.equal(loadLang(throwing), "en");
  assert.equal(saveLang("es", throwing), "es");
});

test("STRINGS has exact key parity between en and es dictionaries", () => {
  const enKeys = Object.keys(STRINGS.en).sort();
  const esKeys = Object.keys(STRINGS.es).sort();
  assert.deepEqual(esKeys, enKeys);
});

test("t interpolates variables and falls back to English for unknown language", () => {
  assert.equal(t("blockLabel", null, "en"), "Block");
  assert.equal(t("blockLabel", null, "es"), "Bloque");
  assert.equal(t("statusQuerying", { symbol: "apyUSD", window: "24h" }, "en"), "Querying apyUSD (24h)…");
  assert.equal(t("statusQuerying", { symbol: "apyUSD", window: "24h" }, "es"), "Consultando apyUSD (24h)…");
  assert.equal(t("missing.key", null, "en"), "missing.key");
});

test("dynamic helpers translate token subtitles, bucket labels, entity kinds, actions, and relative times", () => {
  assert.match(getTokenSubtitle({ id: "apyUSD" }, "en"), /ERC-4626 Vault/);
  assert.match(getTokenSubtitle({ id: "apyUSD" }, "es"), /Vault ERC-4626/);

  const legacyCustom = {
    id: "0x056b000000000000000000000000000000005ecc",
    address: "0x056b000000000000000000000000000000005ecc",
    subtitle: "ERC-20 personalizado (0x056b…5ecc)",
    isCustom: true,
  };
  assert.equal(
    getTokenSubtitle(legacyCustom, "en"),
    "Custom ERC-20 (0x056b000000000000000000000000000000005ecc)"
  );
  assert.equal(
    getTokenSubtitle(legacyCustom, "es"),
    "ERC-20 personalizado (0x056b000000000000000000000000000000005ecc)"
  );

  assert.equal(getBucketLabels("dex_other", null, "en").label, "Other DEX / CoW");
  assert.equal(getBucketLabels("dex_other", null, "es").label, "Otros DEX / CoW");

  assert.equal(translateEntityKind("Protocolo", "en"), "Protocol");
  assert.equal(translateEntityKind("Protocolo", "es"), "Protocolo");
  assert.equal(translateEntityKind("Tesorería", "en"), "Treasury");

  assert.equal(translateActionLabel("Compra DEX", "en"), "DEX Buy");
  assert.equal(translateActionLabel("Depósito LP", "en"), "LP Deposit");
  assert.equal(translateActionLabel("Venta en Otros DEX", "en"), "Sell on Other DEX");
  assert.equal(translateActionLabel("Swap vía CoW Protocol", "en"), "Swap via CoW Protocol");
  assert.equal(translateActionLabel("Compra DEX", "es"), "Compra DEX");

  assert.equal(formatRelativeTime(1000, 1045, "en"), "45s ago");
  assert.equal(formatRelativeTime(1000, 1180, "en"), "3m ago");
  assert.equal(formatRelativeTime(1000, 1045, "es"), "hace 45s");
  assert.equal(formatRelativeTime(1000, 1180, "es"), "hace 3m");
});

test("index.html defaults to lang=en, exposes EN/ES toggle, and references valid i18n keys", () => {
  const html = fs.readFileSync(INDEX_HTML_PATH, "utf8");
  assert.match(html, /<html lang="en">/);
  assert.match(html, /id="langGroup"/);
  assert.match(html, /data-lang="en"/);
  assert.match(html, /data-lang="es"/);

  for (const attr of ["data-i18n", "data-i18n-html", "data-i18n-title", "data-i18n-aria", "data-i18n-placeholder"]) {
    const matches = [...html.matchAll(new RegExp(`${attr}="([^"]+)"`, "g"))].map((m) => m[1]);
    for (const key of matches) {
      assert.ok(key in STRINGS.en, `Missing EN key for ${attr}="${key}"`);
      assert.ok(key in STRINGS.es, `Missing ES key for ${attr}="${key}"`);
    }
  }
});
