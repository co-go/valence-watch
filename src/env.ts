import { existsSync, readFileSync } from "node:fs";
import { DEFAULT_THRESHOLD } from "./format";

/** Tiny .env loader (KEY=VALUE lines); never overrides real environment variables. */
export function loadDotenv(path: string): void {
  if (!existsSync(path)) return;
  for (const raw of readFileSync(path, "utf8").split("\n")) {
    const line = raw.trim();
    const eq = line.indexOf("=");
    if (!line || line.startsWith("#") || eq < 1) continue;
    const key = line.slice(0, eq).trim();
    const value = line.slice(eq + 1).trim().replace(/^['"]|['"]$/g, "");
    if (!(key in process.env)) process.env[key] = value;
  }
}

/** THRESHOLD env var, falling back to the default when unset/empty/invalid. */
export function thresholdFromEnv(): number {
  const t = parseFloat(process.env.THRESHOLD ?? "");
  return Number.isFinite(t) ? t : DEFAULT_THRESHOLD;
}
