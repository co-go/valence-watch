export const ROTATION_SECS = 4 * 86400; // offerings cycle every 4 days at 00:00 UTC

/** Unix seconds for a UTC calendar date (month is 1-based). */
export const utc = (y: number, m: number, d: number): number => Date.UTC(y, m - 1, d) / 1000;

/** Next rotation boundary after `now` for a loop that started at `epoch`. */
export const nextFlip = (now: number, epoch: number): number =>
  epoch + (Math.floor((now - epoch) / ROTATION_SECS) + 1) * ROTATION_SECS;
