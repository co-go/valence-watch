import { ParseError } from "../errors";
import { rows, tables } from "../parse";
import { nextFlip, ROTATION_SECS, utc } from "../rotation";
import type { Source } from "../types";

/** Same epoch the wiki's countdown uses: an 8-day A/B loop, flipping every 4 days. */
export const CODA_EPOCH = utc(2025, 3, 18);

export function codaBatch(now: number): "A" | "B" {
  const loop = 2 * ROTATION_SECS;
  const phase = (((now - CODA_EPOCH) % loop) + loop) % loop;
  return phase < ROTATION_SECS ? "A" : "B";
}

/** Coda weapons sold by Eleanor. Both batch tables are in the wikitext; only the current one is used. */
export const coda: Source = {
  id: "coda",
  page: "Coda_Weapons",
  parse(wikitext, now) {
    const batch = codaBatch(now);
    const table = tables(wikitext).find((t) => t.includes(`Weapon (Batch ${batch})`));
    const found = table ? rows(table) : [];
    if (!found.length) throw new ParseError(`no rows found for Coda Batch ${batch}`);
    const resetsAt = nextFlip(now, CODA_EPOCH);
    return found.map((r) => ({ source: "coda", label: `Coda, Batch ${batch}`, ...r, resetsAt }));
  },
};
