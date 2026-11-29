const TABLE = /<table[\s\S]*?<\/table>/g;
const ROW =
  /<tr>\s*<td>([\s\S]*?)<\/td>\s*<td>\{\{D\|([^}|]+)\}\}<\/td>\s*<td>\{\{ValenceBonusPercentageColor\|\s*([\d.]+)\s*\}\}<\/td>\s*<\/tr>/g;
const WEAPON_TPL = /\{\{Weapon\|([^}|]+)(?:\|[^}]*)?\}\}/;

export interface Row {
  name: string;
  element: string;
  bonus: number;
}

export const tables = (wikitext: string): string[] => wikitext.match(TABLE) ?? [];

/** Parse `| name | element | bonus % |` rows; names may be plain text or {{Weapon|Name}}. */
export function rows(table: string): Row[] {
  return [...table.matchAll(ROW)].map(([, cell, element, pct]) => ({
    name: (WEAPON_TPL.exec(cell!)?.[1] ?? cell!).trim(),
    element: element!.trim(),
    bonus: parseFloat(pct!),
  }));
}
