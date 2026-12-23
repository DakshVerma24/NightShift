# Nightshift (reference core)

An overnight crew that cleans up repos messy from AI-heavy collaboration, and only keeps changes it can prove safe.
Zero dependencies. Node 18+ and git. It never edits the original repo: it works on a copy and hands back a PR report and a `.patch`.

    node bin/nightshift.mjs <repo> [--out dir] [--hint images,roommate] [--resume] [--kill-after N] [--trust-repo-commands]
    npm test        # 9 regression tests, each pins a behavior or a bug we hit

## The crew (one module per agent, each phase is a plain function so it can become an agent tool)

| Phase | Module | Function | Job |
|---|---|---|---|
| Detective | `src/detective.mjs` | `identify(ctx, model)` | Identify the repo, run the canary, decide the **mode** |
| Scout | `src/scout.mjs` | `scout(ctx)` | Inventory + graph of what uses what, reachability from entry points |
| Skeptic | `src/skeptic.mjs` | `investigate(ctx, model, profile)` | Evidence and confidence tier for every candidate; dead-feature slices |
| Surgeon | `src/surgeon.mjs` | `operate(ctx, sk)` | ONE change at a time on a copy: apply, re-check, keep or revert, checkpoint |
| Reporter | `src/reporter.mjs` | `handover(...)` | REPORT.md, cleanup.patch (verified to apply to the untouched original), profile.json |

`src/checks.mjs` is the safety net shared by all phases. `src/pipeline.mjs` wires the phases for the plain CLI;
an Omega crew would call the same functions as tools. `ctx` (from `createContext`) is plain data: repo, out, hints, flags.

## Modes (set by the Detective, enforced in code, not in prompts)
- **FULL** - analyzer applies, entry points found, canary passed: may apply changes it has verified.
- **CONSERVATIVE** - unsupported code present (Python, Go, TypeScript...) or the safety net is unproven: proposes only, everything held back with the reason.
- **REPORT-ONLY** - no analyzer for this repo type: identifies it, changes nothing.

## Canary
Before trusting the safety net, break a throwaway copy on purpose (corrupt a live file; delete a referenced one) and
confirm the checks fail. A net that stays green is blind. (It already caught a real hole: plain `node --check` waves
through broken ESM in packages with no "type" field.)

## Safety net, after every single change
npm ci dry run, syntax check of every JS file, every import/page reference resolves, every dependency declared,
every route the pages call still exists. Only problems NEW since the baseline count against a change.

## Never auto-deleted
Migrations (history), lockfiles edited by hand, README/docs, dotfiles and anything in dot-directories (.github...), config and
tool configs, test files, static assets, files referenced by CI/config, visible UI, routes outside clients may call.

## Flag: --trust-repo-commands
Also runs the repo's own `npm run test/build/lint` and `make test`. Those execute repo code: only inside a sandbox with no secrets and no network. Off by default.

## Not included (you build these for the contest)
Omega agent wiring, building it with Tirion, the SonarQube gate, the 6h unattended run, the demo, report delivery (Slack/email).
`examples/` holds the real output for the NestFind repo (4 verified changes, 26 items left for the human).
