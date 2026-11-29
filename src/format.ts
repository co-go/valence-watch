import type { Weapon } from "./types";

export const DEFAULT_THRESHOLD = 52.8;

/** Strictly over the threshold. */
export const findHits = (weapons: Weapon[], threshold: number): Weapon[] =>
  weapons.filter((w) => w.bonus > threshold);

export function formatAlert(weapons: Weapon[], threshold: number): string {
  const lines = [`\u{1F525} **Valence bonus over ${threshold}%**`];
  for (const w of [...weapons].sort((a, b) => b.bonus - a.bonus)) {
    lines.push(
      `**${w.name}** — ${w.element} ${w.bonus}% · ${w.label} · resets <t:${w.resetsAt}:R>`,
    );
  }
  return lines.join("\n");
}
