import { ParseError } from "../errors";
import { rows, tables } from "../parse";
import { nextFlip, utc } from "../rotation";
import type { Source } from "../types";

/** Ergo Glast's 4-day loop. */
export const TENET_EPOCH = utc(2015, 12, 3);

/** Store-bought Tenet melee weapons (the table with a "Bonus %" column). */
export const tenet: Source = {
  id: "tenet",
  page: "Tenet_Weapons",
  parse(wikitext, now) {
    const table = tables(wikitext).find((t) => t.includes("Bonus %"));
    const found = table ? rows(table) : [];
    if (!found.length) throw new ParseError("no rows found in Tenet table");
    const resetsAt = nextFlip(now, TENET_EPOCH);
    return found.map((r) => ({ source: "tenet", label: "Tenet melee", ...r, resetsAt }));
  },
};
