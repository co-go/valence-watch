import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, it } from "node:test";

import { sendDiscord } from "../src/discord";
import { loadDotenv } from "../src/env";
import { ConfigError, DiscordError, ParseError } from "../src/errors";
import { findHits } from "../src/format";
import { run } from "../src/run";
import type { RunOptions } from "../src/run";
import { nextFlip } from "../src/rotation";
import { SOURCES } from "../src/sources";
import { coda, CODA_EPOCH, codaBatch } from "../src/sources/coda";
import { tenet, TENET_EPOCH } from "../src/sources/tenet";
import { STATE_TTL } from "../src/state";
import type { Source } from "../src/types";
import { wikitextOf } from "../src/wiki";
import { fakeFetch, loadFixture } from "./helpers";

const WEBHOOK = "https://discord.com/api/webhooks/000/fake-test-token";
const ts = (y: number, mo: number, d: number, h = 0, mi = 0, s = 0) => Date.UTC(y, mo - 1, d, h, mi, s) / 1000;
const NOW_B = ts(2026, 11, 28, 19, 34); // when the fixtures were snapshotted: Coda Batch B
const NOW_A = ts(2026, 11, 24, 12, 0); // Batch A is live

const codaText = () => wikitextOf(loadFixture("Coda_Weapons"));
const tenetText = () => wikitextOf(loadFixture("Tenet_Weapons"));
const byName = (ws: { name: string; element: string; bonus: number }[]) =>
  Object.fromEntries(ws.map((w) => [w.name, [w.element, w.bonus]]));

describe("parsing", () => {
  it("coda batch A", () => {
    assert.deepEqual(byName(coda.parse(codaText(), NOW_A)), {
      "Coda Catabolyst": ["Electricity", 25.1],
      "Coda Hema": ["Radiation", 41.2],
      "Coda Mire": ["Electricity", 45.8],
      "Coda Motovore": ["Radiation", 25.6],
      "Coda Pox": ["Radiation", 29.5],
      "Coda Sporothrix": ["Magnetic", 30.9],
      "Dual Coda Torxica": ["Radiation", 47.1],
    });
  });

  it("coda batch B, including the integer percent", () => {
    const b = byName(coda.parse(codaText(), NOW_B));
    assert.equal(Object.keys(b).length, 7);
    assert.deepEqual(b["Coda Synapse"], ["Magnetic", 31]);
    assert.deepEqual(b["Coda Pathocyst"], ["Toxin", 46.8]);
  });

  it("tenet strips the {{Weapon|..}} template", () => {
    assert.deepEqual(byName(tenet.parse(tenetText(), NOW_B)), {
      "Tenet Ferrox": ["Electricity", 31.4],
      "Tenet Grigori": ["Radiation", 41],
      "Tenet Livia": ["Radiation", 28.2],
      "Tenet Exec": ["Electricity", 25],
      "Tenet Agendus": ["Cold", 51.2],
    });
  });

  it("throws ParseError on garbage", () => {
    assert.throws(() => coda.parse("nothing here", NOW_B), ParseError);
    assert.throws(() => tenet.parse("nothing here", NOW_B), ParseError);
  });

  it("accepts both formatversion payload shapes", () => {
    assert.equal(wikitextOf({ parse: { wikitext: { "*": "x" } } }), "x");
    assert.equal(wikitextOf({ parse: { wikitext: "y" } }), "y");
  });

  it("rejects an API error payload", () => {
    assert.throws(() => wikitextOf({ error: { code: "missingtitle" } }), ParseError);
  });
});

describe("rotation", () => {
  it("coda batch boundaries", () => {
    assert.equal(codaBatch(ts(2025, 3, 18)), "A");
    assert.equal(codaBatch(ts(2025, 3, 21, 23, 59, 59)), "A");
    assert.equal(codaBatch(ts(2025, 3, 22)), "B");
    assert.equal(codaBatch(ts(2025, 3, 26)), "A");
    assert.equal(codaBatch(NOW_B), "B");
    assert.equal(codaBatch(NOW_A), "A");
    assert.equal(codaBatch(ts(2025, 3, 17, 23, 59, 59)), "B"); // before the epoch still works
  });

  it("next flip", () => {
    assert.equal(nextFlip(NOW_B, CODA_EPOCH), ts(2026, 12, 2));
    assert.equal(nextFlip(NOW_B, TENET_EPOCH), ts(2026, 12, 1));
  });
});

describe("sources", () => {
  it("registry holds coda and tenet", () => {
    assert.deepEqual(SOURCES.map((s) => s.id), ["coda", "tenet"]);
  });
});

describe("run", () => {
  let state: string;
  beforeEach(() => {
    state = join(mkdtempSync(join(tmpdir(), "vw-")), "state.json");
  });

  async function go(o: Partial<RunOptions> = {}) {
    const f = o.fetch ? (o.fetch as ReturnType<typeof fakeFetch>) : fakeFetch();
    const res = await run({ now: NOW_B, threshold: 52.8, webhook: WEBHOOK, statePath: state, ...o, fetch: f });
    return { res, f };
  }

  it("snapshot has nothing over the default threshold", async () => {
    const { res, f } = await go();
    assert.equal(res.weapons.length, 12); // 7 Coda (Batch B) + 5 Tenet
    assert.deepEqual(res.hits, []);
    assert.equal(f.discord.length, 0);
    assert.equal(existsSync(state), false);
  });

  it("queries both pages with a user agent", async () => {
    const { f } = await go();
    assert.deepEqual(f.wiki.map((c) => c.url.searchParams.get("page")), ["Coda_Weapons", "Tenet_Weapons"]);
    for (const c of f.wiki) {
      assert.match((c.init!.headers as Record<string, string>)["User-Agent"]!, /valence-watch/);
      assert.equal(c.url.searchParams.get("prop"), "wikitext");
      assert.equal(c.url.searchParams.get("formatversion"), "2");
    }
  });

  it("threshold is strictly greater-than", () => {
    const ws = tenet.parse(tenetText(), NOW_B);
    assert.deepEqual(findHits(ws, 51.2), []);
    assert.deepEqual(findHits(ws, 51.1).map((w) => w.name), ["Tenet Agendus"]);
  });

  it("alerts for coda and tenet, posts to the webhook, never pings", async () => {
    const { res, f } = await go({ threshold: 46 });
    assert.deepEqual(new Set(res.alerted.map((w) => w.name)), new Set(["Coda Caustacyst", "Coda Pathocyst", "Tenet Agendus"]));
    assert.equal(f.discord.length, 1);
    const call = f.discord[0]!;
    assert.equal(call.url.origin + call.url.pathname, WEBHOOK);
    assert.equal(call.url.searchParams.get("wait"), "true");
    assert.equal(call.init!.method, "POST");
    const content: string = call.body.content;
    assert.ok(content.includes("**Coda Pathocyst** \u2014 Toxin 46.8%"));
    assert.ok(content.includes("**Tenet Agendus** \u2014 Cold 51.2%"));
    assert.ok(content.includes("Batch B"));
    assert.match(content, /<t:\d+:R>/);
    assert.ok(content.indexOf("Tenet Agendus") < content.indexOf("Coda Pathocyst")); // highest first
    assert.deepEqual(call.body.allowed_mentions, { parse: [] });
  });

  it("only the current Coda batch counts", async () => {
    const b = await go({ threshold: 46, statePath: undefined, now: NOW_B });
    assert.ok(!b.res.weapons.some((w) => w.name === "Dual Coda Torxica"));
    const a = await go({ threshold: 46, statePath: undefined, now: NOW_A });
    assert.ok(a.res.alerted.some((w) => w.name === "Dual Coda Torxica"));
    assert.ok(!a.res.weapons.some((w) => w.name === "Coda Pathocyst"));
  });

  it("dedups across runs", async () => {
    const one = await go({ threshold: 46 });
    const two = await go({ threshold: 46 });
    assert.equal(one.f.discord.length, 1);
    assert.equal(two.f.discord.length, 0);
    assert.equal(two.res.sent, false);
  });

  it("a changed value alerts again", async () => {
    await go({ threshold: 46 });
    const fixtures = { Coda_Weapons: loadFixture("Coda_Weapons"), Tenet_Weapons: loadFixture("Tenet_Weapons") };
    fixtures.Tenet_Weapons.parse.wikitext = fixtures.Tenet_Weapons.parse.wikitext.replace(
      "{{ValenceBonusPercentageColor|51.2}}",
      "{{ValenceBonusPercentageColor|55.0}}",
    );
    const { res, f } = await go({ threshold: 46, fetch: fakeFetch({ fixtures }) });
    assert.deepEqual(res.alerted.map((w) => w.name), ["Tenet Agendus"]);
    assert.ok(f.discord[0]!.body.content.includes("55%"));
  });

  it("old state entries expire", async () => {
    await go({ threshold: 46 });
    const { f } = await go({ threshold: 46, now: NOW_B + STATE_TTL + 1 });
    assert.equal(f.discord.length, 1);
  });

  it("a failed Discord send is not recorded, so the next run retries", async () => {
    await assert.rejects(go({ threshold: 46, fetch: fakeFetch({ discordStatus: 500 }) }), DiscordError);
    assert.equal(existsSync(state), false);
    const { res } = await go({ threshold: 46 });
    assert.equal(res.sent, true);
  });

  it("missing webhook with hits is loud", async () => {
    await assert.rejects(go({ threshold: 46, webhook: undefined }), ConfigError);
  });

  it("missing webhook without hits is fine", async () => {
    const { res } = await go({ webhook: undefined });
    assert.equal(res.sent, false);
  });

  it("one source down still alerts the other and reports the error", async () => {
    const fixtures = { Coda_Weapons: loadFixture("Coda_Weapons") }; // Tenet -> 404
    const { res, f } = await go({ threshold: 46, fetch: fakeFetch({ fixtures }) });
    assert.equal(res.errors.length, 1);
    assert.match(res.errors[0]!, /^tenet:/);
    assert.equal(f.discord.length, 1);
    assert.ok(f.discord[0]!.body.content.includes("Coda Pathocyst"));
    assert.ok(!f.discord[0]!.body.content.includes("Tenet Agendus"));
  });

  it("a page format change surfaces as an error, not a silent no-op", async () => {
    const fixtures = { Coda_Weapons: loadFixture("Coda_Weapons"), Tenet_Weapons: loadFixture("Tenet_Weapons") };
    fixtures.Coda_Weapons.parse.wikitext = "the wiki changed everything";
    const { res } = await go({ fetch: fakeFetch({ fixtures }) });
    assert.match(res.errors[0]!, /^coda: ParseError/);
    assert.equal(res.weapons.length, 5); // tenet still parsed
  });

  it("supports pluggable sources", async () => {
    const kuva: Source = {
      id: "kuva",
      page: "Kuva_Weapons",
      parse: () => [{ source: "kuva", label: "Kuva", name: "Kuva Test", element: "Heat", bonus: 60, resetsAt: NOW_B + 1 }],
    };
    const fixtures = { Kuva_Weapons: { parse: { wikitext: "irrelevant" } } };
    const { res, f } = await go({ sources: [kuva], fetch: fakeFetch({ fixtures }) });
    assert.deepEqual(res.alerted.map((w) => w.name), ["Kuva Test"]);
    assert.ok(f.discord[0]!.body.content.includes("Kuva Test"));
  });
});

describe("discord + env", () => {
  it("truncates to Discord's 2000 character limit", async () => {
    const f = fakeFetch();
    await sendDiscord(WEBHOOK, "x".repeat(5000), f);
    assert.equal(f.discord[0]!.body.content.length, 2000);
  });

  it("dotenv loads without overriding the real environment", () => {
    const p = join(mkdtempSync(join(tmpdir(), "vw-")), ".env");
    writeFileSync(p, "# c\nVW_TEST_A=1\nVW_TEST_B='two'\nVW_TEST_C=from_file\n");
    process.env.VW_TEST_C = "from_env";
    loadDotenv(p);
    assert.equal(process.env.VW_TEST_A, "1");
    assert.equal(process.env.VW_TEST_B, "two");
    assert.equal(process.env.VW_TEST_C, "from_env");
    for (const k of ["VW_TEST_A", "VW_TEST_B", "VW_TEST_C"]) delete process.env[k];
    assert.ok(readFileSync(p, "utf8").length > 0);
  });
});
