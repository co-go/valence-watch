import { existsSync, readFileSync, writeFileSync } from "node:fs";

export const STATE_TTL = 30 * 86400;

/** key -> unix seconds it was alerted. Entries older than STATE_TTL are dropped. */
export type State = Record<string, number>;

export function loadState(path: string | undefined, now: number): State {
  if (!path || !existsSync(path)) return {};
  try {
    const sent = (JSON.parse(readFileSync(path, "utf8")) as { sent?: State }).sent ?? {};
    return Object.fromEntries(Object.entries(sent).filter(([, t]) => now - t < STATE_TTL));
  } catch {
    return {};
  }
}

export function saveState(path: string | undefined, state: State): void {
  if (path) writeFileSync(path, JSON.stringify({ sent: state }, null, 2) + "\n");
}
