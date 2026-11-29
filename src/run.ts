import { ConfigError } from "./errors";
import { DEFAULT_THRESHOLD, findHits, formatAlert } from "./format";
import { sendDiscord } from "./discord";
import { SOURCES } from "./sources";
import { loadState, saveState } from "./state";
import { weaponKey } from "./types";
import type { Fetch, RunResult, Source, Weapon } from "./types";
import { fetchPage, wikitextOf } from "./wiki";
import type { WikiPayload } from "./wiki";

export interface RunOptions {
  now?: number; // unix seconds; defaults to the current time
  threshold?: number;
  webhook?: string;
  statePath?: string; // dedup file; omit to disable
  sources?: Source[];
  fetch?: Fetch;
}

const describe = (e: unknown) => (e instanceof Error ? `${e.name}: ${e.message}` : String(e));

/** Fetch + parse every source independently so one broken page doesn't hide the others. */
export async function collect(sources: Source[], now: number, f: Fetch) {
  const weapons: Weapon[] = [];
  const raw: Record<string, WikiPayload> = {};
  const errors: string[] = [];
  for (const s of sources) {
    try {
      const payload = await fetchPage(s.page, f);
      raw[s.id] = payload;
      weapons.push(...s.parse(wikitextOf(payload), now));
    } catch (e) {
      errors.push(`${s.id}: ${describe(e)}`);
    }
  }
  return { weapons, raw, errors };
}

export async function run(o: RunOptions = {}): Promise<RunResult> {
  const now = o.now ?? Date.now() / 1000;
  const threshold = o.threshold ?? DEFAULT_THRESHOLD;
  const f = o.fetch ?? fetch;

  const { weapons, errors } = await collect(o.sources ?? SOURCES, now, f);
  const hits = findHits(weapons, threshold);
  const state = loadState(o.statePath, now);
  const fresh = hits.filter((w) => !(weaponKey(w) in state));

  let sent = false;
  if (fresh.length) {
    if (!o.webhook) throw new ConfigError("DISCORD_WEBHOOK is not set but there are weapons to alert on");
    await sendDiscord(o.webhook, formatAlert(fresh, threshold), f);
    for (const w of fresh) state[weaponKey(w)] = now;
    saveState(o.statePath, state); // only after a successful send, so failures retry next run
    sent = true;
  }
  return { weapons, hits, alerted: sent ? fresh : [], errors, sent };
}
