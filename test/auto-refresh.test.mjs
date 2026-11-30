import test from "node:test";
import assert from "node:assert/strict";

import {
  AUTO_REFRESH_INTERVAL_MS,
  formatCountdown,
  createAutoRefreshController,
} from "../public/auto-refresh.js";

function createFakeTimers() {
  let now = 1_000_000;
  let nextId = 1;
  const intervals = new Map();

  return {
    get now() {
      return now;
    },
    advance(ms) {
      const target = now + ms;
      while (now < target) {
        now = Math.min(target, now + 1000);
        for (const fn of [...intervals.values()]) {
          fn();
        }
      }
    },
    setNow(ts) {
      now = ts;
    },
    nowFn: () => now,
    setIntervalFn: (fn, _ms) => {
      const id = nextId++;
      intervals.set(id, fn);
      return id;
    },
    clearIntervalFn: (id) => {
      intervals.delete(id);
    },
    activeCount: () => intervals.size,
  };
}

test("formatCountdown formats milliseconds as M:SS and clamps negatives", () => {
  assert.equal(formatCountdown(300_000), "5:00");
  assert.equal(formatCountdown(299_100), "5:00");
  assert.equal(formatCountdown(61_000), "1:01");
  assert.equal(formatCountdown(500), "0:01");
  assert.equal(formatCountdown(0), "0:00");
  assert.equal(formatCountdown(-2500), "0:00");
});

test("controller triggers onRefresh after 5 full minutes when visible and idle without double-firing", () => {
  const timers = createFakeTimers();
  let refreshes = 0;
  let lastTick = null;

  const ctrl = createAutoRefreshController({
    nowFn: timers.nowFn,
    setIntervalFn: timers.setIntervalFn,
    clearIntervalFn: timers.clearIntervalFn,
    isHiddenFn: () => false,
    isBusyFn: () => false,
    onRefresh: () => {
      refreshes++;
    },
    onTick: (state) => {
      lastTick = state;
    },
  });

  ctrl.start();
  assert.equal(timers.activeCount(), 1);
  assert.equal(lastTick.remainingMs, AUTO_REFRESH_INTERVAL_MS);

  timers.advance(AUTO_REFRESH_INTERVAL_MS - 1000);
  assert.equal(refreshes, 0);

  timers.advance(1000);
  assert.equal(refreshes, 1);

  // Subsequent ticks must not double-fire immediately
  timers.advance(10_000);
  assert.equal(refreshes, 1);

  // Fires again after another full 5 minutes
  timers.advance(AUTO_REFRESH_INTERVAL_MS - 10_000);
  assert.equal(refreshes, 2);

  ctrl.destroy();
  assert.equal(timers.activeCount(), 0);
});

test("controller pauses while tab is hidden and refreshes immediately on return if elapsed >= 5m", () => {
  const timers = createFakeTimers();
  let hidden = true;
  let refreshes = 0;
  let lastTick = null;

  const ctrl = createAutoRefreshController({
    nowFn: timers.nowFn,
    setIntervalFn: timers.setIntervalFn,
    clearIntervalFn: timers.clearIntervalFn,
    isHiddenFn: () => hidden,
    isBusyFn: () => false,
    onRefresh: () => {
      refreshes++;
    },
    onTick: (state) => {
      lastTick = state;
    },
  });

  ctrl.start();
  assert.equal(lastTick.paused, true);

  // Even past 5 minutes, hidden tab must NOT trigger refresh
  timers.advance(AUTO_REFRESH_INTERVAL_MS + 60_000);
  assert.equal(refreshes, 0);
  assert.equal(lastTick.paused, true);

  // Tab becomes visible again -> immediate catch-up refresh
  hidden = false;
  ctrl.handleVisibilityChange();
  assert.equal(refreshes, 1);
  assert.equal(lastTick.paused, false);
  assert.equal(lastTick.remainingMs, AUTO_REFRESH_INTERVAL_MS);

  ctrl.destroy();
});

test("controller does NOT refresh on visibility return if less than 5 minutes have elapsed", () => {
  const timers = createFakeTimers();
  let hidden = true;
  let refreshes = 0;

  const ctrl = createAutoRefreshController({
    nowFn: timers.nowFn,
    setIntervalFn: timers.setIntervalFn,
    clearIntervalFn: timers.clearIntervalFn,
    isHiddenFn: () => hidden,
    isBusyFn: () => false,
    onRefresh: () => {
      refreshes++;
    },
  });

  ctrl.start();
  timers.advance(120_000);
  hidden = false;
  ctrl.handleVisibilityChange();
  assert.equal(refreshes, 0);

  ctrl.destroy();
});

test("controller skips refresh while busy and resets countdown on markRefreshed", () => {
  const timers = createFakeTimers();
  let busy = true;
  let refreshes = 0;

  const ctrl = createAutoRefreshController({
    nowFn: timers.nowFn,
    setIntervalFn: timers.setIntervalFn,
    clearIntervalFn: timers.clearIntervalFn,
    isHiddenFn: () => false,
    isBusyFn: () => busy,
    onRefresh: () => {
      refreshes++;
    },
  });

  ctrl.start();
  timers.advance(AUTO_REFRESH_INTERVAL_MS);
  assert.equal(refreshes, 0);

  // Manual load completes -> resets countdown back to 5:00
  busy = false;
  ctrl.markRefreshed();
  assert.equal(ctrl.getState().remainingMs, AUTO_REFRESH_INTERVAL_MS);

  timers.advance(AUTO_REFRESH_INTERVAL_MS - 1000);
  assert.equal(refreshes, 0);
  timers.advance(1000);
  assert.equal(refreshes, 1);

  ctrl.destroy();
});

test("disabling stops timer and suppresses refreshes; re-enabling restarts with fresh 5m countdown", () => {
  const timers = createFakeTimers();
  let refreshes = 0;

  const ctrl = createAutoRefreshController({
    nowFn: timers.nowFn,
    setIntervalFn: timers.setIntervalFn,
    clearIntervalFn: timers.clearIntervalFn,
    isHiddenFn: () => false,
    isBusyFn: () => false,
    onRefresh: () => {
      refreshes++;
    },
  });

  ctrl.start();
  assert.equal(timers.activeCount(), 1);

  timers.advance(200_000);
  ctrl.setEnabled(false);
  assert.equal(timers.activeCount(), 0);
  assert.equal(ctrl.getState().enabled, false);

  timers.advance(AUTO_REFRESH_INTERVAL_MS * 2);
  ctrl.handleVisibilityChange();
  assert.equal(refreshes, 0);

  const enabledNow = ctrl.toggle();
  assert.equal(enabledNow, true);
  assert.equal(timers.activeCount(), 1);
  assert.equal(ctrl.getState().remainingMs, AUTO_REFRESH_INTERVAL_MS);

  timers.advance(AUTO_REFRESH_INTERVAL_MS - 1000);
  assert.equal(refreshes, 0);
  timers.advance(1000);
  assert.equal(refreshes, 1);

  ctrl.destroy();
});
