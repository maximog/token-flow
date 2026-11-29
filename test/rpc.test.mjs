import test from "node:test";
import assert from "node:assert/strict";

import {
  LOGS_RPC_PROVIDERS,
  selectLogProviders,
  isLogOverflowError,
  fetchTransferLogsChunked,
  fetchTxReceiptLogsBatch,
} from "../public/rpc.js";

test("selectLogProviders skips pruned non-archive RPCs for 3d and 7d windows", () => {
  const latest = 26_517_550;

  // 24h (~7,200 blocks): publicnode is eligible
  const recent = selectLogProviders(latest - 7_200, latest, LOGS_RPC_PROVIDERS, null);
  assert.equal(recent[0].url, "https://ethereum-rpc.publicnode.com");

  // 3d (~21,600 blocks): publicnode (maxDepthBlocks=9500) must be skipped
  const threeDays = selectLogProviders(latest - 21_600, latest, LOGS_RPC_PROVIDERS, "https://ethereum-rpc.publicnode.com");
  assert.ok(!threeDays.some((p) => p.url.includes("publicnode")));
  assert.equal(threeDays[0].url, "https://rpc.mevblocker.io");
  assert.equal(threeDays[1].url, "https://mainnet.gateway.tenderly.co");
  assert.equal(threeDays[2].url, "https://rpc.flashbots.net");

  // 7d (~50,400 blocks): prefers last known archive provider when eligible
  const sevenDays = selectLogProviders(latest - 50_400, latest, LOGS_RPC_PROVIDERS, "https://mainnet.gateway.tenderly.co");
  assert.equal(sevenDays[0].url, "https://mainnet.gateway.tenderly.co");
  assert.ok(!sevenDays.some((p) => p.url.includes("publicnode")));
});

test("isLogOverflowError distinguishes log-count/size limits from archive, auth, and rate-limit errors", () => {
  assert.equal(isLogOverflowError(new Error("query returned more than 10000 results")), true);
  assert.equal(isLogOverflowError(new Error("Log response size exceeded")), true);
  assert.equal(isLogOverflowError(new Error("range 50400 exceeds limit of 10000")), true);

  assert.equal(
    isLogOverflowError(new Error("HTTP 403 (publicnode): Archive requests require a personal token")),
    false
  );
  assert.equal(isLogOverflowError(new Error("HTTP 429: Too Many Requests")), false);
  assert.equal(isLogOverflowError(new Error("Rate limit exceeded")), false);
  assert.equal(isLogOverflowError(new Error("AbortError: timeout")), false);
});

test("fetchTransferLogsChunked fails over across providers and re-slices to fallback maxRange", async () => {
  const providers = [
    { url: "https://pruned.example", maxRange: 9500, maxDepthBlocks: 9500 },
    { url: "https://primary-archive.example", maxRange: 9500, maxDepthBlocks: Infinity },
    { url: "https://small-range-archive.example", maxRange: 2000, maxDepthBlocks: Infinity },
  ];

  const calls = [];
  const rpcPost = async (url, payload) => {
    const { fromBlock, toBlock } = payload.params[0];
    const from = parseInt(fromBlock, 16);
    const to = parseInt(toBlock, 16);
    calls.push({ url, from, to, span: to - from + 1 });

    if (url === "https://primary-archive.example") {
      throw new Error("HTTP 429: Too Many Requests");
    }
    if (url === "https://small-range-archive.example") {
      assert.ok(to - from + 1 <= 2000, `Expected range <= 2000, got ${to - from + 1}`);
      return [{ blockNumber: fromBlock, logIndex: "0x0", transactionHash: `0xtx_${from}` }];
    }
    throw new Error(`Unexpected provider called: ${url}`);
  };

  // 21,600 blocks ago (3d window): pruned must never be called, primary fails 429, small-range slices into <=2000 chunks
  const logs = await fetchTransferLogsChunked("0xtoken", 100_000, 105_000, {
    latestBlock: 125_000,
    providers,
    rpcPost,
    chunkBlocks: 5001,
    concurrency: 2,
  });

  assert.ok(!calls.some((c) => c.url === "https://pruned.example"));
  assert.equal(logs.length, 3); // 5001 blocks sliced into 2000 + 2000 + 1001
  assert.deepEqual(
    logs.map((l) => parseInt(l.blockNumber, 16)),
    [100_000, 102_000, 104_000]
  );
});

test("fetchTransferLogsChunked subdivides range on log overflow error and returns sorted logs", async () => {
  const providers = [{ url: "https://archive.example", maxRange: 10000, maxDepthBlocks: Infinity }];
  const spans = [];

  const rpcPost = async (_url, payload) => {
    const from = parseInt(payload.params[0].fromBlock, 16);
    const to = parseInt(payload.params[0].toBlock, 16);
    spans.push(to - from + 1);
    if (to - from + 1 > 2500) {
      throw new Error("query returned more than 10000 results");
    }
    return [{ blockNumber: "0x" + to.toString(16), logIndex: "0x1", transactionHash: `0xtx_${to}` }];
  };

  const logs = await fetchTransferLogsChunked("0xtoken", 1_000, 5_000, {
    latestBlock: 50_000,
    providers,
    rpcPost,
    chunkBlocks: 4001,
  });

  assert.equal(spans[0], 4001);
  assert.equal(logs.length, 2);
  assert.ok(parseInt(logs[0].blockNumber, 16) < parseInt(logs[1].blockNumber, 16));
});

test("fetchTxReceiptLogsBatch retries null receipts from pruned RPC on fallback archive RPC", async () => {
  const txA = "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
  const txB = "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
  const calls = [];

  const rpcPost = async (url, payload) => {
    calls.push({ url, count: payload.length });
    if (url === "https://rpc1.example") {
      // Returns receipt for txA, null (pruned) for txB
      return payload.map((item) => ({
        id: item.id,
        result: item.params[0] === txA ? { logs: [{ address: "0xa" }] } : null,
      }));
    }
    if (url === "https://rpc2.example") {
      return payload.map((item) => ({
        id: item.id,
        result: item.params[0] === txB ? { logs: [{ address: "0xb" }] } : null,
      }));
    }
    throw new Error("unexpected url");
  };

  const map = await fetchTxReceiptLogsBatch([txA, txB], {
    endpoints: ["https://rpc1.example", "https://rpc2.example"],
    rpcPost,
  });

  assert.equal(map.get(txA)?.[0]?.address, "0xa");
  assert.equal(map.get(txB)?.[0]?.address, "0xb");
  assert.deepEqual(calls, [
    { url: "https://rpc1.example", count: 2 },
    { url: "https://rpc2.example", count: 1 },
  ]);
});
