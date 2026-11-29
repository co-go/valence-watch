import { DiscordError } from "./errors";
import type { Fetch } from "./types";

export const DISCORD_LIMIT = 2000;

export async function sendDiscord(
  webhook: string,
  content: string,
  f: Fetch = fetch,
): Promise<{ status: number; id?: string }> {
  const url = new URL(webhook);
  url.searchParams.set("wait", "true"); // makes Discord return the created message
  const res = await f(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    // allowed_mentions.parse = [] so a weapon name can never ping anyone
    body: JSON.stringify({ content: content.slice(0, DISCORD_LIMIT), allowed_mentions: { parse: [] } }),
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new DiscordError(res.status, (await res.text()).slice(0, 300));
  const body = (await res.json().catch(() => ({}))) as { id?: string };
  return { status: res.status, id: body.id };
}
