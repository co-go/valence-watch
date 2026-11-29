import { ParseError } from "./errors";
import type { Fetch } from "./types";

export const API_URL = "https://wiki.warframe.com/api.php";
export const USER_AGENT = "valence-watch/1.0 (personal Discord notifier)";

export interface WikiPayload {
  parse?: { title?: string; pageid?: number; wikitext?: string | { "*": string } };
  error?: unknown;
}

export async function fetchPage(page: string, f: Fetch = fetch): Promise<WikiPayload> {
  const url = new URL(API_URL);
  url.search = new URLSearchParams({
    action: "parse",
    page,
    prop: "wikitext",
    format: "json",
    formatversion: "2",
  }).toString();
  const res = await f(url, {
    headers: { "User-Agent": USER_AGENT },
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`wiki ${page}: HTTP ${res.status}`);
  return (await res.json()) as WikiPayload;
}

export function wikitextOf(payload: WikiPayload): string {
  const wt = payload.parse?.wikitext;
  if (wt === undefined) {
    throw new ParseError(`API returned no wikitext: ${JSON.stringify(payload).slice(0, 200)}`);
  }
  return typeof wt === "string" ? wt : wt["*"]; // formatversion 2 vs 1
}
