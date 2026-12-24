// Bundles public/* static files and security headers from public/_headers
// into a single self-contained Cloudflare Worker module (dist/worker.js).

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const PUBLIC_DIR = path.join(ROOT, "public");
const DIST_DIR = path.join(ROOT, "dist");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
};

const ASSET_FILES = [
  "index.html",
  "styles.css",
  "app.js",
  "i18n.js",
  "auto-refresh.js",
  "sections.js",
  "rpc.js",
  "registry.js",
  "flow-engine.js",
  "sankey.js",
  "timeline.js",
  "price-chart.js",
  "format.js",
];

const files = {};
for (const name of ASSET_FILES) {
  const full = path.join(PUBLIC_DIR, name);
  if (!fs.existsSync(full)) throw new Error(`Missing public asset: ${name}`);
  const ext = path.extname(name);
  files["/" + name] = [fs.readFileSync(full, "utf8"), MIME[ext] || "application/octet-stream"];
}

// Parse /* headers block from public/_headers
const hdrs = {};
const headersPath = path.join(PUBLIC_DIR, "_headers");
if (fs.existsSync(headersPath)) {
  for (const line of fs.readFileSync(headersPath, "utf8").split(/\r?\n/)) {
    if (line.startsWith("  ") && line.includes(":")) {
      const idx = line.indexOf(":");
      hdrs[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
    }
  }
}

const workerSource = `// Auto-generated single-module Cloudflare Worker bundle (TokenFlow).
const FILES = ${JSON.stringify(files)};
const HDRS = ${JSON.stringify(hdrs)};

export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response("Method not allowed", { status: 405, headers: HDRS });
    }
    let pathname = url.pathname;
    if (pathname === "/" || pathname === "/index") pathname = "/index.html";
    const entry = FILES[pathname];
    if (!entry) {
      return new Response("Not found", {
        status: 404,
        headers: { ...HDRS, "Content-Type": "text/plain; charset=utf-8" },
      });
    }
    const headers = {
      ...HDRS,
      "Content-Type": entry[1],
      "Cache-Control": pathname === "/index.html" ? "no-cache" : "public, max-age=0, must-revalidate",
    };
    return new Response(request.method === "HEAD" ? null : entry[0], { headers });
  },
};
`;

fs.mkdirSync(DIST_DIR, { recursive: true });
const outPath = path.join(DIST_DIR, "worker.js");
fs.writeFileSync(outPath, workerSource, "utf8");
console.log(`Built ${outPath} (${(Buffer.byteLength(workerSource, "utf8") / 1024).toFixed(1)} KB, ${ASSET_FILES.length} assets)`);
