// Auto-refresh controller for periodic dashboard updates without hammering free APIs.
// Default: 5 minutes, automatically paused when the browser tab is hidden.

export const AUTO_REFRESH_INTERVAL_MS = 5 * 60 * 1000;

/**
 * Format remaining milliseconds as M:SS (e.g. 300_000 -> "5:00", 65_000 -> "1:05").
 */
export function formatCountdown(ms) {
  const clamped = Math.max(0, Number(ms) || 0);
  const totalSec = Math.ceil(clamped / 1000);
  const minutes = Math.floor(totalSec / 60);
  const seconds = totalSec % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

/**
 * Create a dependency-injected auto-refresh timer controller.
 */
export function createAutoRefreshController({
  intervalMs = AUTO_REFRESH_INTERVAL_MS,
  enabled = true,
  nowFn = () => Date.now(),
  setIntervalFn = (fn, ms) => setInterval(fn, ms),
  clearIntervalFn = (id) => clearInterval(id),
  isHiddenFn = () => typeof document !== "undefined" && document.hidden,
  isBusyFn = () => false,
  onRefresh = () => {},
  onTick = () => {},
} = {}) {
  let isEnabled = Boolean(enabled);
  let lastActivityAt = nowFn();
  let timerId = null;

  function computeState() {
    const hidden = Boolean(isHiddenFn());
    const busy = Boolean(isBusyFn());
    const elapsed = Math.max(0, nowFn() - lastActivityAt);
    const remainingMs = Math.max(0, intervalMs - elapsed);
    return {
      enabled: isEnabled,
      paused: isEnabled && hidden,
      busy,
      remainingMs,
      intervalMs,
    };
  }

  function emitTick() {
    onTick(computeState());
  }

  function tick() {
    if (!isEnabled) return;
    const hidden = Boolean(isHiddenFn());
    const busy = Boolean(isBusyFn());
    if (!hidden && !busy && nowFn() - lastActivityAt >= intervalMs) {
      lastActivityAt = nowFn();
      onRefresh();
    }
    emitTick();
  }

  function startTimer() {
    if (timerId !== null || !isEnabled) return;
    timerId = setIntervalFn(tick, 1000);
  }

  function stopTimer() {
    if (timerId === null) return;
    clearIntervalFn(timerId);
    timerId = null;
  }

  function start() {
    if (isEnabled) startTimer();
    emitTick();
  }

  function setEnabled(next) {
    isEnabled = Boolean(next);
    if (isEnabled) {
      lastActivityAt = nowFn();
      startTimer();
    } else {
      stopTimer();
    }
    emitTick();
  }

  function toggle() {
    setEnabled(!isEnabled);
    return isEnabled;
  }

  function markRefreshed(ts = nowFn()) {
    lastActivityAt = ts;
    emitTick();
  }

  function handleVisibilityChange() {
    if (isEnabled && !isHiddenFn() && !isBusyFn() && nowFn() - lastActivityAt >= intervalMs) {
      lastActivityAt = nowFn();
      onRefresh();
    }
    emitTick();
  }

  function destroy() {
    stopTimer();
  }

  return {
    start,
    setEnabled,
    toggle,
    markRefreshed,
    handleVisibilityChange,
    getState: computeState,
    destroy,
  };
}
