import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadDotenv, thresholdFromEnv } from "./env";
import { run } from "./run";

const root = fileURLToPath(new URL("..", import.meta.url));

async function main(): Promise<number> {
  loadDotenv(join(root, ".env"));
  const threshold = thresholdFromEnv();
  const res = await run({
    threshold,
    webhook: process.env.DISCORD_WEBHOOK,
    statePath: process.env.STATE_FILE ?? "state.json",
  });
  for (const w of [...res.weapons].sort((a, b) => b.bonus - a.bonus)) {
    console.log(`${String(w.bonus).padStart(5)}%  ${w.name.padEnd(20)} ${w.element.padEnd(12)} ${w.label}`);
  }
  console.log(`\nthreshold >${threshold}%: ${res.hits.length} over, ${res.alerted.length} newly alerted`);
  for (const e of res.errors) console.error(`!! ${e}`);
  return res.errors.length ? 1 : 0;
}

main().then(
  (code) => process.exit(code),
  (e) => {
    console.error(e instanceof Error ? `${e.name}: ${e.message}` : e);
    process.exit(1);
  },
);
