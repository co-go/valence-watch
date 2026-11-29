import { readFileSync } from "node:fs";

export const loadFixture = (page: string): any =>
  JSON.parse(readFileSync(new URL(`./fixtures/${page}.json`, import.meta.url), "utf8"));

export interface Call {
  url: URL;
  init?: RequestInit;
  body?: any;
}

/**
 * Stands in for global fetch: serves wiki fixtures, records every Discord POST.
 * Nothing here touches the network.
 */
export function fakeFetch(opts: { fixtures?: Record<string, unknown>; discordStatus?: number } = {}) {
  const fixtures: Record<string, unknown> = opts.fixtures ?? {
    Coda_Weapons: loadFixture("Coda_Weapons"),
    Tenet_Weapons: loadFixture("Tenet_Weapons"),
  };
  const wiki: Call[] = [];
  const discord: Call[] = [];
  const f = (async (input: any, init?: RequestInit) => {
    const url = new URL(String(input));
    if (url.hostname === "wiki.warframe.com") {
      wiki.push({ url, init });
      const page = url.searchParams.get("page") ?? "";
      return page in fixtures ? Response.json(fixtures[page]) : new Response("not found", { status: 404 });
    }
    discord.push({ url, init, body: JSON.parse(String(init?.body)) });
    const status = opts.discordStatus ?? 200;
    return status < 400 ? Response.json({ id: "1" }, { status }) : new Response("boom", { status });
  }) as typeof fetch;
  return Object.assign(f, { wiki, discord });
}
