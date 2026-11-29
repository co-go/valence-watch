# valence-watch

Pings a Discord webhook when a rotating weapon's **Valence bonus is over 52.8%**. Currently watches
**Coda** (Eleanor, current A/B batch) and **Tenet melee** (Ergo Glast); data comes from the Warframe
wiki's MediaWiki API and is player-reported.

## Setup
```sh
npm install
cp .env.example .env     # paste your webhook into DISCORD_WEBHOOK
```
Needs Node 20+.

## Commands
```sh
npm run debug                       # live wiki -> dump raw JSON -> parse -> send a Discord test message
npm run debug -- --no-send          # same, no Discord
npm run debug -- --offline          # use test/fixtures instead of the wiki
npm run debug -- --threshold 46 --now 2026-11-24T12:00:00Z   # simulate other conditions
npm start                           # the real check (what the scheduler runs); dedups via state.json
npm test                            # mocked-Discord test suite
npm run typecheck
```
Raw API responses are also saved to `debug_output/` (gitignored). `.env` is gitignored.

## Deploy (GitHub Actions)
Push the repo, add a repo secret `DISCORD_WEBHOOK`. `.github/workflows/check.yml` runs typecheck + tests +
the check once a day at 00:15 UTC (and on demand). `state.json` lives in the Actions cache so each
weapon/value only alerts once.

## Adding another family (e.g. Kuva)
Implement `Source` (`src/types.ts`) in `src/sources/`, add it to `SOURCES` in `src/sources/index.ts`.
A source says which wiki page to read and how to turn its wikitext into the weapons currently on offer.

## How it decides
- Coda: both batch tables are in the wikitext; the current batch is computed from the wiki's own epoch
  (2025-03-18, 8-day A/B loop, flips every 4 days at 00:00 UTC).
- Tenet: one table of 5 melee weapons, cycling every 4 days at 00:00 UTC.
- "Over" is strictly greater than `THRESHOLD` (default 52.8).
- One broken page doesn't hide the other: the run alerts what it can, prints the error, exits non-zero.

## Caveats
Values are only as fresh as the last wiki edit.
