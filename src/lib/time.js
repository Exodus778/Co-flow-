/** time.js — small, dependency-free time helpers. */

/** Local (not UTC) day key, e.g. "2026-11-29". Used for daily streaks. */
export function todayKey(date = new Date()) {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, '0');
  const day = `${date.getDate()}`.padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** 1_500_000 -> "25:00" (always at least mm:ss, grows to h:mm:ss if needed). */
export function formatDuration(ms) {
  const safe = Math.max(0, Math.ceil(ms / 1000));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  const mm = `${minutes}`.padStart(2, '0');
  const ss = `${seconds}`.padStart(2, '0');
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** 14:32 local time, for the completed-goal log. */
export function formatClockTime(timestamp) {
  try {
    return new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '--:--';
  }
}
