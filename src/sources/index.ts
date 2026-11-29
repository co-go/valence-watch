import type { Source } from "../types";
import { coda } from "./coda";
import { tenet } from "./tenet";

/** Everything the watcher checks. Add new weapon families here. */
export const SOURCES: Source[] = [coda, tenet];
