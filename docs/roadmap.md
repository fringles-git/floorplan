# Roadmap

What we decided, what's done and what's next, compared with the original, [haydenschmitty/floorplan](https://github.com/haydenschmitty/floorplan). Update this file in every pull request, and start here instead of redoing the comparison.

## Last checked

Next time, only read what is newer than this.

| Source | Checked up to | Date |
|---|---|---|
| Floorplan (the original, our baseline) | 0.11.0, commit `94f81b4`, issues and PRs up to #257 | 2027-01-01 |
| Archify (ideas only) | v3.4.0 | 2026-12-27 |
| Understand Anything (ideas only) | v2.10.6 | 2026-12-27 |

**Standing:** 0 commits behind the original. No file of its 0.11.0 is gone. 484 of its 488 tests pass on our 0.11.9; the other 4 expect a page or list without something we added (Copy PNG, the Architecture section's editor link, layer rules and domains, diff impact).

## How to use it

- **Decision:** KEEP, CHANGE, REMOVE, ADD or DEFER. **Priority:** P1 first.
- **Type:** `feat`, `fix`, `chore`, `refactor`, `docs`, `test`, `style`, `perf`. Branches and commits use the same words.
- **Evidence:** *reproduced* (`node tools/probe-gaps.mjs` shows it, or it was seen on a real project), *read* (seen in the code), *unchecked* (only the report was read).
- **One row, one pull request:** tests, changelog, checksums, patch version, then merge when CI is green.
- `#n` is an issue or pull request of the original unless it says otherwise.

## Next

| # | Decision | Priority | Type | Item | Source | Evidence | Status |
|---|---|---|---|---|---|---|---|
| 1 | ADD | P1 | feat | ERD diagram, tables recorded by the scan | our roadmap | tested | merged, our PR #38 |
| 2 | CHANGE | P1 | feat | Endpoints in one column per method | our request | tested | merged, our PR #39 |
| 3 | CHANGE | P1 | fix | Sign-in checks missed: a function that returns a guarded handler, or a check awaited inside the handler | real Express app | tested | merged, our PR #40 |
| 4 | CHANGE | P1 | fix | Sign-in checks missed: inline `router.use` guard | #244, PR #255 | tested | merged, our PR #40 |
| 5 | CHANGE | P1 | fix | Sign-in checks missed: FastAPI guard on the parent router | #224 | tested | merged, our PR #40 |
| 23 | CHANGE | P1 | fix | An open endpoint can look protected: the route right above a `router.use(...)` check is read as if the check were in its handler | found while fixing #244 | tested | merged, our PR #41 |
| 6 | CHANGE | P1 | fix | Layout fails when a flow runs through an outside service | #236 | tested | already handled: 0 of 300 random layouts rejected, 188 with the original's rule |
| 7 | CHANGE | P1 | fix | Repos inside a root repo are not found | #226, PR #235 | tested | merged, our PR #42 |
| 24 | ADD | P2 | feat | A setting to leave a repo or folder out of the map | follows from #226 | read | already there: `ignore` in architecture.json |
| 8 | CHANGE | P2 | fix | Wrong address: Go router groups lose their prefix | PR #134 | tested on gotify, chi | merged, our PR #43 |
| 25 | CHANGE | P3 | fix | Go groups handed to a function in another file (`orders.Register(api)`), and chi's `Mount`, still lose their prefix | found while fixing #134 | tested | merged, our PR #49 |
| 9 | CHANGE | P2 | fix | Wrong address: Laravel `->group([files])` loses its prefix | #237 | tested | merged, our PR #43 |
| 10 | ADD | P2 | feat | Endpoints: Express `.route().get().post()` | PR #136 | tested | merged, our PR #44 |
| 11 | ADD | P2 | feat | Endpoints: Go 1.22 `"POST /path"` patterns | PR #134 | tested | merged, our PR #43 |
| 12 | ADD | P2 | feat | Endpoints: SvelteKit and Nuxt | PR #138 | tested on svelte.dev | merged, our PR #44 |
| 13 | CHANGE | P2 | fix | Endpoints: Spring mapping without a path of its own | PR #165 | tested on two Spring apps | merged, our PR #44 |
| 26 | ADD | P3 | feat | Health didn't check who may call Go endpoints (our PR #49) and Spring endpoints | found while testing #134 and #165 | tested | merged, our PRs #49 and #50 |
| 29 | CHANGE | P1 | fix | Scanning a C# project a second time crashed | found while testing #194 | tested | merged, our PR #51 |
| 14 | CHANGE | P2 | fix | Imports not linked: SvelteKit `$lib` | PR #230 | tested on two apps | merged, our PR #45 |
| 15 | CHANGE | P2 | fix | Imports not linked: Rust workspace crates | #194 | tested on ripgrep, bat | merged, our PR #45 |
| 27 | CHANGE | P3 | fix | Rust paths written without a `use` line (`job_file::open(…)`) make no link | #194 | tested | merged, our PR #52 |
| 16 | CHANGE | P2 | fix | Refresh ignores `--max-file-kb` | PR #163 | tested | merged, our PR #45 |
| 17 | CHANGE | P2 | fix | Health false alarms: secrets, Stripe webhooks, database rules, large files | #207, #213 to #215, #219, #231, #245 to #254 | tested | merged, our PR #46. Already handled: #207, #213, #215, #219, #253. Left as they are: a real password in a test script (#214, #252), a demo file (#245), and #250, which gives no code to reproduce |
| 18 | ADD | P2 | feat | Search that splits `camelCase`, `snake_case` and paths, ranked | Understand Anything 2.10.6 | tested | merged, our PR #47 |
| 28 | CHANGE | P1 | fix | Hooks that leave early were read backwards; a check in one method hid the open one beside it | found in review of #138 | tested | merged, our PR #48 |
| 19 | ADD | P3 | feat | GitHub Action: what a pull request changes in the architecture | Archify 3.4.0 | idea | ask first |
| 20 | ADD | P3 | feat | "How does A reach B?" across the whole project (between visible cards, **R** already did it) | Understand Anything #900 | tested | merged, our PR #54 |
| 21 | ADD | P3 | feat | Resizable details panel: dragging was already there, the keyboard wasn't | Understand Anything #892 | tested | merged, our PR #54 |
| 30 | CHANGE | P1 | fix | Health could call open Go and Spring endpoints protected | second review of #49 and #50 | tested | merged, our PR #55 |
| 31 | CHANGE | P3 | fix | A Prisma schema split over several files loses enum columns and join tables that cross files | second review of #53 | tested | merged, our PR #56 |
| 32 | CHANGE | P3 | fix | "How does this reach…?" is only in the right-click menu: add it to the details panel for keyboards and phones | second review of #54 | tested | merged, our PR #56 |
| 33 | CHANGE | P1 | feat | Readable first view: loose cards in rows, bigger words when zoomed out, a heading that folds, a lighter top bar and ask bar, smaller zoom steps | asked while using it on Cocoon | tested | merged, our PR #57 |
| 34 | CHANGE | P1 | feat | Name and description in the breadcrumb instead of over the map; More menu with settings for a plainer map, shortcuts, what's new and about | asked while using it on Cocoon | tested | merged, our PR #58 |
| 35 | CHANGE | P2 | feat | Export menu: the interactive copy first, naming what can go in it; an empty health check greyed out instead of missing | the choices couldn't be found on Cocoon | tested | merged, our PR #59 |
| 36 | ADD | P1 | feat | Blueprint / Real app switch: what the plan has that the code doesn't, and the reverse | our request | tested | merged, our PR #60 |
| 37 | CHANGE | P1 | fix | Mapping a half-built app with `--from-code` stopped on flows that point at planned files | found while building #36 | tested | merged, our PR #60 |
| 38 | CHANGE | P1 | feat | Blueprint / Real app as two lenses on one map, status on every card, a Progress list beside it | our request | tested | merged, our PR #62 |
| 39 | CHANGE | P1 | feat | A lighter header, one View menu, one Settings page, a legend on the map | our request | tested | merged, our PR #63 |
| 40 | CHANGE | P1 | docs | README rewritten around what this version does, with our own screenshots | our request | tested | merged, our PR #61 |
| 41 | REMOVE | P1 | chore | The Floorplan Cloud sign-up card and its requests (launch step L2) | launch plan | tested | merged, our PR #65 |
| 42 | CHANGE | P1 | fix | When git can't read a repo: a refresh keeps the map, status says it couldn't compare | PR #146, PR #139 | reproduced | merged, our PR #66 |
| 43 | CHANGE | P2 | fix | Recent work misses files with accents or quotes in their name | PR #141 | reproduced | merged, our PR #66 |
| 44 | CHANGE | P2 | fix | Opening a map again with another `--engine` kept the first one | PR #147 | reproduced | merged, our PR #67 |
| 45 | CHANGE | P2 | fix | Addresses in tests and broken strings listed as outside services. Its other half, imports that stop at an index file, stays deferred | #223 | reproduced on one of our apps | merged, our PR #68 |
| 46 | CHANGE | P2 | feat | Cards too alike: language logos on files, and icons for the parts of a game. A calmer take on our PR #11 | asked while using it on a game | tested | built |
| 22 | ADD | P3 | feat | Prisma models in the ERD | our roadmap | tested | merged, our PR #53 |

**CI:** GitHub paused workflows on this fork after 2026-12-20: its Actions page says they aren't being run "due to the scale of GitHub Actions usage" and that a maintainer can re-enable them there. It isn't a fault in the workflow files. Since #38, PRs are merged on local Windows tests alone, with the owner's OK until it's back. When it's back, run the suite on `main` first.

## Launching on our own

Going from a fork to our own project. Only L2 is done so far. **The rest starts with the name**: the repository, the install commands, the skill, the logo and the demo all carry it.

| # | Step | Who | Done when |
|---|---|---|---|
| L1 | **Choose a name.** The MIT licence covers the code; it says nothing about the name or the logo, so don't assume "Floorplan" can come along. It also clashes today: both plugins install a skill called `floorplan`. Short, easy to say, free on GitHub and npm, and no similar developer tool in a web and trademark search | owner | a name is written here |
| L2 | **Take the Floorplan Cloud waitlist out.** `ui/50-cloud.js` and `serve.mjs` send sign-ups to Hayden Smith's service. Our users shouldn't be asked to join someone else's list. Needs no name, so it can go first | us | **done in 0.11.35.** The only outside request is gone, and `is-it-safe.md`, the privacy page, the README and the tests say so |
| L3 | **Own look:** logo, icons (three `icon.png`, `favicon.png`, `logo.png`) and accent colour | owner picks, us | no upstream artwork left |
| L4 | **Rename** the plugin, skill, marketplace, manifests, docs and page titles. Keep reading existing `floorplan/` folders, so nobody loses a map | us, after L1 | an old map opens and refreshes under the new name |
| L5 | **New repository, full history.** Create an empty one and push `main` and the tags to it | owner creates, us | it isn't marked as a fork, and `git log` still shows every author |
| L6 | **Licence and credit:** keep "Copyright (c) 2026 Hayden Smith" and the MIT text, add our own line under it, keep the credit in the README | us | both lines are in `LICENSE` |
| L7 | **Working basics:** CI that really runs, Issues switched on (they're off today, so every "open an issue" link is dead), private security reports, our own homepage (today it's the original's demo) | owner for settings, us | a green run on the new `main`, and a test issue |
| L8 | **Our own demo and a one-minute video:** the Pawprint sample as a page to click through. Story: a PRD, a half-built app, the gap, one click to build what's missing | us, owner records | the README links both |
| L9 | **Five people try it** on their own app, at least two of whom don't read code. Fix what stops them | owner | five first maps without help |
| L10 | **Release and tell people:** plugin directories first, then Show HN, Reddit and X, leading with the plan against the real app. The fork's README points to the new home | owner posts, us | the announcement is out |

**Why a new repository instead of GitHub's "leave the fork network"?** Both keep the commits. [Leaving the network](https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/working-with-forks/detaching-a-fork) drops issues, pull requests and stars, and changes the repository people installed from. With a new one, the fork stays up with its pull requests, and existing installs keep working until people move.

**Version:** 0.11.x says "built on the original's 0.11". Under a new name that stops meaning anything, so the proposal is to launch as 1.0.0. The owner decides; until then, patches only.

**After the split** we no longer promise to match the original. Its fixes are still worth reading and taking, with credit.

## Deferred

| Decision | Type | Item | Source | Why |
|---|---|---|---|---|
| DEFER | feat | One page of every endpoint in the project, in the same columns | our idea | See how the columns do in a file first |
| DEFER | feat | Excalidraw and PowerPoint export, editing on the map | Archify 3.4.0 | Large; exports cover sharing for now |
| DEFER | feat | More agents (OpenCode, Antigravity, Pi, Kiro, omp, Kilo) | #145, #150, #151, #159, #173, #209 | Nobody has asked for them here |
| DEFER | feat | Portuguese, right to left | #171, #232 | Same |
| DEFER | fix | Backspace in the "Not a problem" note, refresh conflicts on `recent-work.json`, TS barrel imports, FastAPI `obj.authenticate`, JSON-RPC, SNS/SQS, AJAX helpers, Bun route maps, FastAPI prefix, Next.js Axios proxies, Razor views, Android screens | #216, #220, #223, #225, #203, #201, #196, #135, #161, #157, #197, #180 | Unchecked: reproduce, then rank |

A private security report was announced in #218 with no details, so whether it affects us is unknown. Look again at each check.

## Keep

Ours, not in the original's 0.11.0. Don't lose these when taking its changes: architecture, sequence and ERD diagrams, explainer, layer rules, domains, diff impact, Copy PNG, Symfony endpoints, Vercel functions, typed Fastify routes, `import.meta.glob` links.

**Checked and already handled:** actix-web (PR #185), C# classes of the same namespace (#222).

## Remove

The Floorplan Cloud waitlist, out in 0.11.35. Don't bring it back when taking the original's changes.
