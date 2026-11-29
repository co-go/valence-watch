export type Fetch = typeof fetch;

/** One weapon currently on offer with its Valence bonus. */
export interface Weapon {
  source: string; // id of the Source it came from, e.g. "coda"
  label: string; // human label, e.g. "Coda, Batch B"
  name: string;
  element: string;
  bonus: number; // percent
  resetsAt: number; // unix seconds when this offering rotates
}

/**
 * A family of rotating weapons listed on a wiki page. To watch another family
 * (Kuva, ...), implement this and add it to SOURCES in src/sources/index.ts.
 */
export interface Source {
  id: string;
  page: string; // wiki page title, e.g. "Coda_Weapons"
  /** Return the weapons on offer at `now`. Throw ParseError if the page no longer parses. */
  parse(wikitext: string, now: number): Weapon[];
}

export interface RunResult {
  weapons: Weapon[];
  hits: Weapon[]; // over the threshold
  alerted: Weapon[]; // hits that were new this run
  errors: string[]; // per-source failures
  sent: boolean;
}

export const weaponKey = (w: Weapon): string =>
  `${w.source}:${w.label}:${w.name}:${w.element}:${w.bonus}`;
