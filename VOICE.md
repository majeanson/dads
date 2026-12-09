# Voice and copy rules

How the dads app's text is checked so it doesn't read as AI-written. Most of
it is drafted with Claude; readers notice the tells (em dashes, "X, never Y",
"seamless", "au cœur de") within a sentence. The house voice itself (casual
Québécois French, plain English, what a dad typed is never translated) is in
CLAUDE.md; this file is the lint.

## What the lint reads

`npm run lint:copy` runs [Vale](https://vale.sh) over every string in
`src/shared/dictionary.ts` (`EN` and `FR`) and reports file, line and key. CI
runs it in `ci.yml` and fails on any error or warning.

Text outside the dictionary (a separator in a component, a screen-reader
join, the link preview title) isn't read: keep it to the same rules by hand.

## Setup

- **Vale 3.28.1** (same as CI): `winget install --id errata-ai.Vale --version
3.28.1 --exact`, then `winget pin add --id errata-ai.Vale --version 3.28.1`.
  Or point `VALE_BIN` at a Vale binary.
- The script uses the repo's own `typescript` for parsing.
- `node scripts/copy-lint.mjs --only EN.sys,FR.sys` checks some keys; `--json`
  for tooling. Suggestions print but never fail.
- `scripts/copy-lint.mjs` and `.vale/styles` come from marc-portal and are
  shared by Marc's apps: change only `DIRS`, `SKIP` and `VERBATIM` at the top
  of the script.

## The rules in one table

| Rule               | Level           | Example                                           | Instead                                                                   |
| ------------------ | --------------- | ------------------------------------------------- | ------------------------------------------------------------------------- |
| `Portal.Dash`      | error           | `Ce mot est trop court — quatre lettres ou plus.` | `Ce mot est trop court : quatre lettres ou plus.` Ranges like `1–5` pass. |
| `AiTells.NeverTag` | warning         | `a nudge, never a nag`                            | `a nudge, not a nag`                                                      |
| `PortalEN.*`       | error / warning | `seamless`, `when it comes to`                    | Say the plain thing                                                       |
| `PortalFR.Tics`    | warning         | `au cœur de`, `sans effort`                       | Dis la chose simplement                                                   |
| `PortalFR.OQLF`    | warning         | `checklist`, `bug`, `meeting`                     | `liste`, `bogue`, `réunion`                                               |

## Conventions

- **No em dashes** in anything a dad reads or hears. A label and its value
  take a colon (`Marc’s turn: 20s`); a dad's note after a rating takes `·`; a
  screen-reader join takes a comma (`Leave, 2 on the call`).
- **Every English revision gets a French one** that follows the same rules.

## Status

- 2026-12-06: every dictionary string passes with 0 errors and 0 warnings;
  the CI gate is on.
