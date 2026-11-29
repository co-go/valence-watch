/**
 * Manual debug run: dump the raw wiki JSON, show the parse, and send a Discord test message.
 *
 *   npm run debug                      live wiki + real Discord send (webhook from .env)
 *   npm run debug -- --no-send         live wiki, no Discord
 *   npm run debug -- --offline         use test/fixtures instead of the wiki
 *   npm run debug -- --now 2026-11-24T12:00:00Z --threshold 46
 *
 * The Discord message is a test ping listing every current weapon (over-threshold ones flagged),
 * so it always sends regardless of threshold. It never touches state.json.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

import { sendDiscord } from "../src/discord";
import { DiscordError } from "../src/errors";
import { loadDotenv, thresholdFromEnv } from "../src/env";
import { findHits } from "../src/format";
import { collect } from "../src/run";
import { SOURCES } from "../src/sources";
import { codaBatch } from "../src/sources/coda";

const root = fileURLToPath(new URL("..", import.meta.url));
const { values: a } = parseArgs({
  options: {
    threshold: { type: "string" },
    now: { type: "string" },
    webhook: { type: "string" },
    "no-send": { type: "boolean" },
    "no-dump": { type: "boolean" },
    offline: { type: "boolean" },
  },
});

/** GET wiki -> test/fixtures; everything else (Discord) goes to the real network. */
const offlineFetch: typeof fetch = async (input, init) => {
  const url = new URL(String(input));
  if (url.hostname === "wiki.warframe.com") {
    const page = url.searchParams.get("page");
    return Response.json(JSON.parse(readFileSync(join(root, "test/fixtures", `${page}.json`), "utf8")));
  }
  return fetch(input, init);
};

const redact = (u: string) => {
  const parts = new URL(u).pathname.split("/").filter(Boolean);
  return `${new URL(u).origin}/api/webhooks/${parts[2] ?? "?"}/${(parts[3] ?? "").slice(0, 6)}\u2026`;
};

async function main(): Promise<number> {
  loadDotenv(join(root, ".env"));
  const threshold = a.threshold !== undefined ? parseFloat(a.threshold) : thresholdFromEnv();
  const now = a.now ? Date.parse(a.now) / 1000 : Date.now() / 1000;
  if (!Number.isFinite(now) || !Number.isFinite(threshold)) throw new Error("bad --now or --threshold");
  const when = new Date(now * 1000).toISOString().slice(0, 16).replace("T", " ") + " UTC";

  console.log(`== valence-watch debug | ${when} | threshold >${threshold}% | ${a.offline ? "OFFLINE fixtures" : "live wiki"}`);
  console.log(`== Coda batch now: ${codaBatch(now)}`);

  const { weapons, raw, errors } = await collect(SOURCES, now, a.offline ? offlineFetch : fetch);

  const outDir = join(root, "debug_output");
  mkdirSync(outDir, { recursive: true });
  for (const s of SOURCES) {
    const payload = raw[s.id];
    if (!payload) continue;
    const path = join(outDir, `${s.page}.json`);
    const text = JSON.stringify(payload, null, 2);
    writeFileSync(path, text + "\n");
    console.log(`\n== raw JSON: ${s.id} -> debug_output/${s.page}.json (${text.length} bytes)`);
    if (!a["no-dump"]) console.log(text);
  }

  console.log("\n== parsed (current rotation)");
  for (const w of [...weapons].sort((x, y) => y.bonus - x.bonus)) {
    const flag = w.bonus > threshold ? "  <-- OVER" : "";
    console.log(`  ${String(w.bonus).padStart(5)}%  ${w.name.padEnd(20)} ${w.element.padEnd(12)} ${w.label}${flag}`);
  }
  for (const e of errors) console.log(`  !! ${e}`);
  console.log(`\n== ${findHits(weapons, threshold).length} weapon(s) over ${threshold}%`);

  const rc = errors.length ? 1 : 0;
  if (a["no-send"]) {
    console.log("== --no-send: skipping Discord");
    return rc;
  }
  const webhook = a.webhook ?? process.env.DISCORD_WEBHOOK;
  if (!webhook) {
    console.log("== no webhook: set DISCORD_WEBHOOK in .env or pass --webhook");
    return 2;
  }

  const lines = [`\u{1F9EA} **valence-watch debug** \u2014 ${when} \u2014 threshold >${threshold}%`];
  for (const w of [...weapons].sort((x, y) => y.bonus - x.bonus)) {
    lines.push(`${w.bonus > threshold ? "\u{1F525} " : ""}${w.name}: ${w.element} ${w.bonus}% (${w.label})`);
  }
  if (errors.length) lines.push(`errors: ${errors.join("; ")}`);

  console.log(`== sending to ${redact(webhook)}`);
  try {
    const r = await sendDiscord(webhook, lines.join("\n"));
    console.log(`== Discord OK: HTTP ${r.status}, message id ${r.id ?? "-"}`);
  } catch (e) {
    console.log(`== Discord send FAILED: ${e instanceof DiscordError ? `HTTP ${e.status} ${e.body}` : (e as Error).message}`);
    return 3;
  }
  return rc;
}

main().then(
  (code) => process.exit(code),
  (e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  },
);
