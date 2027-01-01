# Changelog

## 0.11.39 (2027-01-01)

- **Cards say what they are:** a file shows the logo of its language (TypeScript, React, Python…), and Stripe, Supabase and PostgreSQL show theirs. Logos take the card's own colour, so the map stays calm in light and dark.
- **A game is no longer a wall of cubes:** parts named for a game, a simulation, drawing, sound, content or a milestone ("Lot 2", "Phase 1") get their own icon, in English or French.

## 0.11.38 (2027-01-01)

- **Outside services are the ones your app really calls:** addresses written in tests, and broken ones in strings, no longer show up as services (upstream #223, reported there). A password written inside an address is never kept in the map.

## 0.11.37 (2027-01-01)

- **Choosing who answers works on an open map:** opening a map again with `--engine codex` (or `claude`) now switches the Ask bar to it, at the same address. It used to keep the one it started with (upstream #147 by @rudycelekli).

## 0.11.36 (2027-01-01)

- **A refresh no longer loses part of your map:** when git can't read one of the repos, the refresh says which one and stops. The map and its descriptions stay as they were. It used to treat that repo's files as deleted (upstream #146 by @rudycelekli).
- **Map status is honest when it can't compare:** if the commit the map was made from is no longer there, it says so instead of "0 files changed" (upstream #139 by @rudycelekli).
- **Recent work finds files with accents, spaces or quotes in their name,** and renamed ones, so they link to their card (upstream #141 by @rudycelekli). Files in past commits are covered for accents too.

## 0.11.35 (2026-12-31)

- **The Floorplan Cloud sign-up card is gone.** After two minutes, the map used to ask for your email for the original project's waitlist. Floorplan now makes no outside requests at all, and a test keeps it that way. Update a map you already have to remove the card from it.

## 0.11.34 (2026-12-31)

- Fixed: on a file card marked both **Open** and **Partly there**, the second mark was cut off.
- Fixed: opening **Progress** drew a focus box around its title.

## 0.11.33 (2026-12-31)

- **A lighter top bar.** Search, the Blueprint / Real app switch, Health, **View** and **More**. Nothing else, and buttons keep their words at every size: on a narrow screen View, then Health, move into More instead.
- **View** is one menu for how the map looks right now: Structural or Domain, View as, cards, connection lines and highlights.
- **One Settings page** with everything you can set: Appearance, Map, Panels and About. View and Settings change the same choices, so they always agree. The page has its own address, so Back closes it. Structural or Domain is now remembered.
- **More** holds what you use now and then: Flows, Screens, Recent work, the lens, tracer and radar, Export, Start here, Settings, shortcuts and What's new. The keys still work. The theme is under Settings, Appearance, or press **T**.
- **A Legend on the map**, bottom left: which connections to show, and what each plan status means.
- The details panel opens and closes from a tab on its own edge. The zoom buttons stay on the map on phones too.
- **What's new is in the map**, and starts at the version you have. It used to leave for GitHub without saying so, and could show an older list. Links that do leave say so.
- Cards always count files. A part with smaller parts inside counted those instead, so two cards couldn't be compared. Lines of code are in Deep Dive.
- With names only, cards keep the icon that says where they stand in the plan.

## 0.11.32 (2026-12-31)

- **Blueprint and Real app are now one map seen two ways.** The switch used to open a full-screen list over the map. Now both sides are the map, and parts stay where they are when you switch, so you see the same building filling in.
  - **Every card says where it stands:** exists, partly there, in another place, not built yet, or not in the plan. What isn't built yet is a dashed card on the real app; what nobody planned is a dotted card on the blueprint. Each can be turned off in Settings.
  - **Open endpoints** the plan keeps for some people are marked on their card, their file and their part, on both sides.
  - **The details panel** starts with the same answer, with the planned and the real path, and **Request what's missing**. It was called "Build what's missing", but it prepares a request to copy; it doesn't build.
- **Progress**, a list beside the map, replaces the full-screen page. Open it from the count at the bottom left. Click a row to go to its card, or pick a kind to dim everything else. Files and endpoints are counted apart, under the same systems as the map, and the outside services left out are named.
- Fixed: clicking an endpoint in the comparison no longer switches sides. The side is in the address, so Back and shared links keep it.
- Fixed: on a blueprint, Review no longer has an Architecture tab saying nothing was found. A plan has no imports, so nothing had been checked.
- Exported copies and pictures still leave the comparison out.

## 0.11.31 (2026-12-31)

- **Blueprint / Real app: see how far the build is from the plan.** A project with a plan (`floorplan/plan.json`, drawn from your PRD) gets a switch in the top bar. It lists every planned part with its files and endpoints: there, partly there, in another place, or not built yet. It also lists what was built without being planned. It works on the blueprint and on the map of the real code.
  - **Build what's missing** on each part copies a request for only the pieces that part still lacks.
  - An endpoint the plan keeps for signed-in people, but that Health finds open to anyone, is called out (on the map of the real code).
  - It compares names and addresses, so it says what exists, not whether it works. Copies you share leave it out.
- Fixed: `refresh.mjs --from-code` stopped with errors on an app that was only half built, because flows still pointed at planned files. Those steps are now left out until the code exists.

## 0.11.30 (2026-12-27)

- **The choices for an exported copy are easier to find.** **Interactive copy** (it was "Single-HTML map") now comes first in the Export menu and says what you can include: flows, recent work, the health check.
- An empty health check is now greyed out with "Nothing found" in that list. It used to be missing, which looked like a lost feature.
- Fixed: the list of choices had lost its layout, so names and descriptions ran together.

## 0.11.29 (2026-12-27)

- **The name and description moved into the breadcrumb.** They were written over the map, and again in the breadcrumb and the details panel. Now click the name of where you are (it has an arrow), or press **H**, and the description opens in a small panel. The map gets the room.
- **Settings for a plainer map**, in the **More** menu: cards with names only, connection lines only for the card you point at, no dotted background, no ask bar. **Plainest map** does all four at once.
- **More** also has the keyboard shortcuts, **What's new** (this changelog) and **About Floorplan**, with the version. Its button is three upright dots.
- **Dialogs work from the keyboard:** Escape closes them, Tab stays inside, and you go back to where you were.
- Fixed: on maps in other languages, Theme, Start here and Export lost their translation when they moved to the More menu (0.11.28).

## 0.11.28 (2026-12-27)

- **A map you can read at first sight.** Cards with no connection used to stack in one tall column, which shrank everything. They're now laid out in rows to suit the screen, and the words on cards grow as you zoom out.
- **The title and description fold away**, with the arrow beside the title or **H**, and the map takes the room. The choice is remembered.
- **A lighter top bar:** Theme, Start here and Export moved to a **More** menu (three dots), and the search box is narrower, so the project name and path are no longer cut off. **E** and **T** still work.
- **The ask bar is a small pill until you use it.**
- **+ and −** zoom by 10% a press instead of 25% (20% on the keyboard).

## 0.11.27 (2026-12-27)

- **How does this reach…?** is now a button in the details panel too, so it works from the keyboard and on phones, not only by right-clicking.
- **Prisma schemas split over several files** are read as one: columns typed with an enum from another file, links to a model in another file, and the join tables between them are all in the table diagram.

## 0.11.26 (2026-12-27)

- **Health could call open Go and Spring endpoints "protected" (0.11.20 to 0.11.25).** Fixed:
  - Go: `app.Use("/admin", auth)` was taken to cover every address; now it covers that one.
  - Go: any package under `gofiber/contrib`, such as monitoring or websockets, counted as a sign-in check. Now only the ones that check a caller do.
  - Go: a refusal that never looks at the request, or that is about forged forms (CSRF) or another site's page, isn't a sign-in check. `Required(false)` is off even when a helper does the refusing.
  - Spring: rules kept in another method or class, and rules in another module, are "can't tell" instead of protected. Spring Boot's default lock doesn't count when `SecurityAutoConfiguration` is excluded.

## 0.11.25 (2026-12-27)

- **How does this reach…?** Right-click anything on the map, search for something else, and the shortest chain between the two plays step by step, wherever they are in the project. If it only goes the other way, that's what you see, and the map says so. (**R** still traces between two cards on the same screen.)
- **The details panel can be resized from the keyboard:** Tab to its edge, then the arrow keys, Home, End, or Enter for the usual width.

## 0.11.24 (2026-12-27)

- **Prisma models in the table diagram:** `schema.prisma` is now read, with mapped names, composite keys, one-to-one links and the join tables Prisma creates for lists on both sides. A table its SQL migrations also create is still one box.

## 0.11.23 (2026-12-27)

- **More Rust links:** a path used without a `use` line now makes a link: `job_file::open(…)`, `super::shell_quote(…)`, `crate::db::Pool`, or another crate of the workspace. So does `use super::…`, and `use crate::Name` when the name is in `lib.rs` or `main.rs`. ripgrep goes from 171 links to 207, bat from 150 to 171.

## 0.11.22 (2026-12-27)

- **Refreshing the map of a C# project no longer crashes.** The first scan worked; the next one stopped with `file.typeRefs?.has is not a function` as soon as a C# file was unchanged since the last.

## 0.11.21 (2026-12-27)

- **Health checks who may call Spring endpoints** (Java and Kotlin). It reads your security rules in order, as Spring does, and the annotations on each method and class (`@PreAuthorize`, `@Secured`, `@RolesAllowed`, or your own that carry one). An address you opened with `permitAll()` is taken as public on purpose; `anyRequest().permitAll()` isn't. Rules Floorplan can't read are reported as "can't tell". Spring projects will see findings for the first time.

## 0.11.20 (2026-12-27)

- **Health checks who may call Go endpoints:** Gin, Echo, Fiber, chi, gorilla/mux and `net/http`. A check counts for what its code does, not for its name, so `AuthMiddleware(false)` or an `OptionalAuth` that lets strangers through doesn't make an endpoint look protected. When Floorplan can't tell, it says so. Go projects will see findings for the first time.
- **Go routers handed to another file keep their address:** `users.Register(v1.Group("/users"))` and chi's `r.Mount("/todos", todos.Routes())` now put their prefix on the routes inside.

## 0.11.19 (2026-12-27)

- **Sign-in hooks that leave early are read the right way round:** `if (path.startsWith('/login')) return` before the check in SvelteKit's `hooks.server.ts` or a Nuxt middleware means every other address is checked. 0.11.15 read it the opposite way, which could show an open endpoint as protected.
- **Each method of a route file is judged on its own:** in Next.js and SvelteKit, a check in `POST` no longer hides an open `DELETE` beside it. Some projects will see new, real findings.

## 0.11.18 (2026-12-27)

- **Search finds names by the words in them:** `user by id`, `userbyid` and `user_by_id` all find `getUserById`. Accents don't matter, `orders` finds `Order`, and a match in the name comes before one in the file name, the path or the description. Screen readers now hear which result is selected.

## 0.11.17 (2026-12-27)

- **Fewer false alarms in Health**, each reported upstream and checked next to the real problem it looks like:
  - a translated "password" (`password: 'Contraseña'`) or a form field's name isn't a password (#248, #249);
  - a Supabase table that visitors and signed-in users were both refused (`revoke all … from anon, authenticated`, default privileges included) is closed without row-level security (#246, #247);
  - a long file written by a tool isn't one to split (#231);
  - a webhook that fetches the event from Stripe, and a sign-in address such as `/pin-login`, aren't open endpoints (#251, #254).

## 0.11.16 (2026-12-27)

- **Rust links across a workspace:** `use job_file::format::Job` now leads to the other crate's file, renamed dependencies included, and every module in `use crate::{a::X, b::Y}` is linked (upstream #194). ripgrep goes from 83 links to 171.
- **SvelteKit's `$lib`:** imports are linked even when only the generated `.svelte-kit/tsconfig.json` spells the alias out (upstream #230).
- **Refresh keeps `--max-file-kb`:** it reuses the size limit the map was scanned with, or takes a new one (upstream #163).

## 0.11.15 (2026-12-27)

- **SvelteKit and Nuxt endpoints are on the map:** `+server.ts` files, one endpoint per exported method, and files under `server/api/` and `server/routes/` (upstream #138). Health reads their sign-in checks too, including `hooks.server.ts` and `server/middleware/`, for the addresses those cover.
- **Express's chained routes:** `router.route('/orders').get(list).post(requireAuth, create)` lists every method, each with its own sign-in check (upstream #136).
- **Spring:** a mapping with no address of its own answers at its controller's (upstream #165). Mappings with several addresses, or with other settings first, are read; `/articles` + `feed` is `/articles/feed`, not `/articlesfeed`; and each controller of a file keeps its own address.

## 0.11.14 (2026-12-27)

- **Go endpoints carry their group's address:** routes on a Gin, Echo, Fiber, chi or gorilla/mux group showed up without it (`/orders` instead of `/api/orders`). Nested groups, chi's `Route` closures and chained routes are followed, and a prefix stays with its own variable, since Go reuses names like `api` and `r` (upstream #134).
- **Go 1.22 patterns:** `mux.HandleFunc("GET /orders/{id}", …)` is now read, with its method.
- **Laravel route files loaded as a list:** `->group([base_path('routes/api.php'), …])` and `$this->loadRoutesFrom(…)` now load each file, under the group's prefix and middleware (upstream #237).
- Go requests such as `http.Post("/orders", …)` are no longer listed as endpoints.

## 0.11.13 (2026-12-27)

- **Repos inside a repo are found:** when the folder you map is itself a git repo, the scan stopped there and missed the repos in folders it doesn't track, such as clones it ignores (upstream #226). They're now mapped with it. Submodules, linked worktrees, `node_modules`, `vendor` and dot folders are still left out.

## 0.11.12 (2026-12-27)

- **Open endpoints no longer hidden by the code below them:** Health read up to 60 lines after a JavaScript route as if they were its handler, so a sign-in check or a helper written underneath made an open endpoint look protected. It now reads the route's own call, and the functions of the file passed to it by name. Some projects will see new, real findings.

## 0.11.11 (2026-12-27)

- **Fewer false "no sign-in" alarms in Express and similar:** Health now recognises a check by what its code does, not only by its name. That covers a middleware written straight into `router.use(...)` (upstream #244), a handler that first awaits a helper that throws for strangers, and a function that gives back a checked handler.
- **FastAPI routers inside routers:** a router included into a guarded one is behind its check (upstream #224), and its address now includes the outer router's prefix.
- **The condition has to be about the caller:** a credential that is only logged or named in an error message proves nothing, and a check some callers can get round doesn't count.
- **Still flagged:** an optional sign-in, a check whose error is swallowed or not awaited, one that covers only some addresses or methods, and one that looks at the origin or a CSRF token.

## 0.11.10 (2026-12-27)

- **Endpoints in columns:** open a file with four or more endpoints and they stand in one column per method (GET, POST, PUT, PATCH, DELETE, then any other), with a coloured heading and a count, sorted by address. A long column goes on beside itself. It used to be one tall strip, too small to read.
- **One line per caller:** something that calls many of a file's endpoints reaches them on one line that splits at the columns, and no line runs behind a card.
- **No endpoint left out:** a file with more than 22 things in it used to hide endpoints that nothing on the map calls. Now only unused exports are hidden.
- **Roadmap:** `docs/roadmap.md` records where Floorplan stands against the original, what's decided and what's next. `node tools/probe-gaps.mjs` re-checks the known gaps.

## 0.11.9 (2026-12-27)

- **ERD:** `build.mjs <root> --diagram erd` writes `floorplan/diagram-erd.html`: a box per database table with its columns, types and keys, a line per foreign key with its cardinality, and lists of relations and tables with the file and line that declare each. A project with no tables gets "No data model found".
- **The scan records tables:** SQL files (migrations are replayed in file order, Supabase's included) and Drizzle, TypeORM, SQLAlchemy and Django models. The result is a new `dataModel` in `graph.json`, checked with the rest of the graph. It holds names, types, keys and lines, never default values. The map looks the same, and the copies made to share (`--artifact` and Export) leave the tables out. A map made by an older version needs a new scan and build before its ERD can be drawn.

## 0.11.8 (2026-12-20)

- **Sequence diagram:** `build.mjs <root> --diagram sequence` writes `floorplan/diagram-sequence.html`: one section per flow, its steps as numbered arrows between one lifeline per part, each lifeline linked to the map and each step showing its file and line or node id. It covers the map's flows and each domain's flows, and it says so when there are none.
- **Architecture diagram:** edges have arrowheads; the style picker offers the map's two styles (Signal by default); findings lists longer than 40 end with "N more".

## 0.11.7 (2026-12-20)

- **Architecture diagram:** `build.mjs <root> --diagram architecture` writes one offline page, `floorplan/diagram-architecture.html`, with the parts in dependency layers, their endpoints, dependency cycles, coupling hubs and layer-rule violations. It reads the validated graph only, refuses a graph that fails the contract check, and writes through the atomic writer, so a failed write keeps the previous diagram.
- **Diagram registry:** an unknown or not-yet-built type prints the available types and their status. `docs/diagrams.md` lists the ten Archify diagram types and what is built.

## 0.11.6 (2026-12-20)

- **Tests no longer depend on a fixed time limit:** every hostile-input timing test (knowledge, Kotlin, Swift, Liquid, PHP, YAML, Symfony, Vercel, glob, sketch, config and scan tests) compares its run with a benign input of the same size, measured in the same run, or with a 10x-larger input for the scaling tests. A fixed limit flaked on a slow Windows runner; a real slowdown is still caught.

## 0.11.5 (2026-12-20)

- **Tests no longer depend on how busy the machine is:** two timing tests (a vault of broken links, and C# files built to make pattern matching slow) compare their work with a benign control measured in the same run, or with a smaller run, instead of a fixed number of milliseconds. Product code is unchanged.

## 0.11.4 (2026-12-20)

- **A refresh re-analyses only what changed:** the scan keeps a fingerprint of every mapped file (SHA-256 of its bytes and its size) in `floorplan/.cache/fingerprints.json`, and the map carries them too (`graph.fingerprints`, each with the node that owns its file). A file whose fingerprint still matches keeps the analysis it had, and only the cross-file parts (imports, calls, screens) are worked out again, so a file that starts importing a new file is still linked to it. Deleted and renamed-away files are dropped. A map from before this version, or one whose scanner code has changed, is analysed in full once. `scan.mjs --full` forces a full analysis. Refresh reports how many files it analysed and how many it skipped, and the fingerprints and the scan are saved together, so an interrupted save keeps the last pair.

## 0.11.3 (2026-12-20)

- **A map is written whole or not at all:** before anything is written, a build checks its own graph: every reference resolves (node, file, route, flow step, tour stop, diff overlay), the required fields are there, and the health counts add up. A graph that fails stops the build with the reasons, and the last good map stays. The files are written together: each goes to a temporary file first, and an interrupted write leaves the previous files in place with no temporary files behind.

## 0.11.2 (2026-12-20)

- **This fork's versions are patches of 0.11:** it starts from upstream's 0.11.0, so every release adds one to the last number. What was called 0.12.0 is now 0.11.1.

- **A refresh notices rewritten files:** when most of the code in a file is new but its exports stayed the same, its description is now flagged for review instead of being kept in silence. Small edits, reformatting and changed imports still aren't, and a rewrite spread over several refreshes is caught in the end. The result has a new `rewritten` count. A map made before this version starts noticing from its second refresh (upstream issue [#193](https://github.com/haydenschmitty/floorplan/issues/193)).
- **Fewer false "anyone could change data" findings:** Health now counts a Fastify plugin's `addHook('preHandler', requireAuth)` for the routes of that plugin (upstream issues [#188](https://github.com/haydenschmitty/floorplan/issues/188), [#189](https://github.com/haydenschmitty/floorplan/issues/189), [#190](https://github.com/haydenschmitty/floorplan/issues/190)), a secret read into a variable before it's compared ([#191](https://github.com/haydenschmitty/floorplan/issues/191)), a Nest `APP_GUARD` judged by its own code when its name doesn't say ([#192](https://github.com/haydenschmitty/floorplan/issues/192)), an ASP.NET Core group whose prefix isn't a literal ([#186](https://github.com/haydenschmitty/floorplan/issues/186)), and ASP.NET Core filters, registered globally or used as attributes, whose code turns callers away ([#195](https://github.com/haydenschmitty/floorplan/issues/195), [#200](https://github.com/haydenschmitty/floorplan/issues/200)). A custom guard Floorplan can see but not confirm is listed once, at low severity, by name, and so is a Fastify hook that looks at the address or the route's config before it checks. A plugin also registered on a server without the hook stays open.
- **Fewer false secrets:** a regular expression that finds tokens (`TOKEN = r"[A-Z0-9](?:…)*"`), a form's validation rules (`newPassword: 'required|min:8'`), a Vue binding (`:password="form.pwd2"`) and a label or selector naming the field itself (`'profile.new-password'`) are no longer reported as passwords or keys, and `__fixtures__`, `cypress` and `test-data` folders count as test files. Stripe's publishable keys (`pk_live_…`, `pk_test_…`) stay public, and the secret key beside one is still found (upstream issues [#207](https://github.com/haydenschmitty/floorplan/issues/207), [#213](https://github.com/haydenschmitty/floorplan/issues/213), [#215](https://github.com/haydenschmitty/floorplan/issues/215)).
- **Vercel functions are on the map:** in a Vercel project that isn't a Next.js one, each file under `api/` is an endpoint at its own address, with the methods its handler tells apart and the extra addresses `vercel.json` rewrites give it. The website's requests reach them, Health's sign-in check runs on them, and a function only reached by its address is no longer called an unused file. Folders starting with `_` stay shared code (upstream issue [#202](https://github.com/haydenschmitty/floorplan/issues/202)).
- **Symfony endpoints are on the map:** they come from `#[Route]` on controller methods and invokable classes (and legacy `@Route` docblocks), and from routes defined in YAML or PHP route config. They're read the way Symfony's router loads them, through the imports in `config/routes.yaml`, `config/routes/` or `Kernel::configureRoutes()`, with each import's prefix, name prefix and exclude; what Symfony wouldn't serve (a controller no import loads, a dev-only import) isn't listed. Each endpoint sits in the controller method that answers it. An import whose path can't be read without running the code is named in the scan summary. Health doesn't judge Symfony sign-in yet, and says so (upstream [#178](https://github.com/haydenschmitty/floorplan/pull/178) by @XannMagus, for [#177](https://github.com/haydenschmitty/floorplan/issues/177)).
- **Typed Fastify routes are on the map:** shorthand declarations with type arguments, such as `app.post<{ Body: Order }>('/orders', { preHandler: requireAuth }, create)`, are now listed, including multiline and nested types. Health reads the route's own `preHandler`, `onRequest` and `preValidation` hooks, and the address no longer looks like a request the server sends (upstream [#240](https://github.com/haydenschmitty/floorplan/pull/240), reported by @lukascomploj in [#212](https://github.com/haydenschmitty/floorplan/issues/212)).
- **Vite's `import.meta.glob` links the files it loads:** a file that loads pages or modules with `import.meta.glob('./pages/*.vue')` is now linked to every file its patterns match. `./` is relative to the file and `/` to the Vite root (the nearest folder with a `vite.config` or `package.json`), an array counts each pattern, `!` leaves files out, and the link is lazy unless the call says `eager: true`. A pattern built at run time, or one starting with an alias (`@/pages/*.vue`), stays unlinked (upstream [#206](https://github.com/haydenschmitty/floorplan/pull/206), for [#204](https://github.com/haydenschmitty/floorplan/issues/204)).
- **Dynamic route files match by name:** a pattern in architecture.json such as `pages/orders/[id].tsx`, `docs/[...slug].tsx` or `docs/[[...slug]].tsx` now matches that file, instead of reading the brackets as "one of these letters" and matching nothing. `[a-z].ts` and `file[12].ts` keep their old meaning (upstream [#187](https://github.com/haydenschmitty/floorplan/pull/187)).
- **Architecture in the details panel:** a collapsible section with a part's entry points and diagram, or a file's outline, imports and endpoints, with links into your editor. Open in Deep Dive, closed in Overview and Learn (upstream [#229](https://github.com/haydenschmitty/floorplan/pull/229)).
- **Save answers:** Save on an answer card keeps it in a list at the left of the map, in this browser, one list per map, up to 30, each with its own delete (upstream [#182](https://github.com/haydenschmitty/floorplan/pull/182)).
- **Minimize an answer:** a button on the Ask answer card folds it to its question line and back, keeping the answer and its board (upstream [#181](https://github.com/haydenschmitty/floorplan/pull/181)).
- **Refreshed descriptions stay put:** a worksheet points at the description file that already holds each file or endpoint, so a refresh no longer writes a second copy elsewhere (upstream [#238](https://github.com/haydenschmitty/floorplan/pull/238)).
- **Recent work says when:** both templates `recent.mjs` prints carry the same `updatedAt`, and the map shows it as a local date and time (upstream [#239](https://github.com/haydenschmitty/floorplan/pull/239)).
- **Outside services say what they are:** a database, file storage, sign-in, payments and scheduled jobs each have their own icon and colour instead of the same globe.
- **Typing is typing:** letters and Backspace typed into any text box, such as a Health dismissal note or a flow request, no longer move the map or switch its style (upstream [#242](https://github.com/haydenschmitty/floorplan/pull/242) and [#233](https://github.com/haydenschmitty/floorplan/pull/233)).
- **Two map styles:** Classic and Signal. Blueprint and Editorial are gone; a map that had one saved opens in Signal, which is now the default.
- **This fork installs as itself:** the README, docs and plugin manifests now point at `fringles-git/floorplan` (marketplace `floorplan-fringles`) instead of the upstream 0.11 install, credit Hayden Smith's original up front, and list what was bridged from Archify and Understand Anything. The upstream demo, video and Cloud waitlist are labelled as upstream.
- **A slow pattern and stricter escaping (CodeQL):** a long run of anchors and tags (`&!&!…`) in a serverless.yml value could make the YAML reader run for ever; it now splits on spaces and checks each part. Names put into patterns are escaped for every regex character, backslash included, in the serverless, route and Health scans.
- **Credit:** the fork's additions in 0.11.1 (diff overlay, architecture findings, exports, map tools, personas and tours, Domain view, `--language`, PR walkthrough, Explainer, the four platform adapters and `--knowledge`) are by Brandon Lazarre ([@fringles-git](https://github.com/fringles-git)), on top of Hayden Smith's Floorplan. The license and its copyright are unchanged.
- **Test fixtures no longer look like Stripe keys:** the placeholder used by the Explainer and notes tests is plainly fake (`EXAMPLE…`) and built at run time. A new test fails if any tracked file holds a live-key-shaped string.

## 0.11.1 (2026-12-18)

- **Outside services that start things now lead the layout:** a webhook sender (Stripe) or a scheduler (pg_cron) sits left of the part it starts, so its flow reads left to right. Before, every outside service was pushed to the right edge and its connections looped back around. Services that only receive (a database) still trail, and one that does both is left to the layout.
- **Health looks the same in every style:** the Health / Architecture toggle had 22px of dead space above its buttons and sat off the panel's margin; it is now one even pill. `Show on map`, `Fix with Claude` and `Not a problem` each have a colour of their own (blue, solid, amber), readable in light and dark in all four map styles.
- **A map of notes says notes:** the side panel of a `--knowledge` map counts notes, headings and links, instead of files, lines and endpoints.
- **Cursor, GitHub Copilot, Gemini CLI and OpenCode:** a small manifest for each (`.cursor-plugin/`, `.copilot-plugin/`, `gemini-extension.json`, `.opencode/INSTALL.md`) points at the one `skills/floorplan` the Claude Code and Codex plugins already use. No hooks, no servers, nothing downloaded; tests hold them to that, and `CHECKSUMS.txt` now covers them.
- **Maps of Markdown notes:** `build.mjs --knowledge <folder>` reads an Obsidian vault, an LLM wiki or a docs folder, with no model: frontmatter tags and categories, headings, `[[wikilinks]]` and relative `.md` links become pages and connections in the same viewer. Notes group into communities by category, folder or links, each with a Domain flow. Health lists links that go nowhere and notes nothing links to.
- **A walkthrough for your pull request:** `build.mjs --pr-walkthrough` compares your branch with where it left main and writes a paste-ready Markdown summary and a light and a dark diagram: parts, connections and endpoints added, changed or removed, and the screens they reach. Everything stays in `floorplan/`, and nothing is posted.
- **An Explainer page:** `build.mjs --explainer` writes one offline HTML file that says what the app does, then walks through each flow with numbered steps, a diagram that follows along, and source excerpts pinned to the current commit. It has the map's four styles, light and dark, and prints to PDF.
- **A Domain view:** add `domains` to architecture.json and the header gets a Structural / Domain switch. Domain lays the app out by what it does for the business, each flow a lane of ordered steps, and each step opens the part, file or endpoint behind it. Maps without `domains` look as they did.
- **Maps in your language:** `--language fr` (or es, de, ja, zh) on build or refresh translates the viewer's main controls, the generated tour and the concept callouts, and tells the agent to write names and summaries in that language. The choice is kept in `floorplan/config.json`, and anything without a translation stays in English.
- **Three views of the same map:** Filters → View as switches between Overview (no endpoints, metrics, architecture badges or diff overlay), Learn (the default) and Deep Dive (developer terms, exports, everything). It replaces "Show technical detail"; if you had that on, the map opens in Deep Dive.
- **A tour in reading order:** when architecture.json has no `tour`, Start here walks the main parts in dependency order, from where the app starts to its data and outside services, and zooms in on each one. A tour or flows you wrote are used as before.
- **Patterns explained where they appear:** in Learn, a part or file that uses middleware, a webhook, a scheduled job, a sign-in check, row-level security, an optimistic update, caching or retries says so, with a short explanation and the file and line. Found while scanning, with no model calls.
- **See what a change touches:** `build.mjs --diff` (or `--diff --base <ref>`) marks the files you changed and everything that imports or calls them, with how many hops away each one is, plus the screens and endpoints affected. Toggle it under Filters. Deleted files and the old side of a rename are listed as not on the map. It is written to the self-ignored `floorplan/diff-overlay.json` and left out of copies you share.
- **Architecture findings in Health:** dependency cycles between files and modules, coupling hubs (5 or more modules in and 5 or more out) and your own `layerRules` (path-glob layers, or rules between nodes), each with file and line references and a prompt to copy.
- **Export the map as a picture:** Export (E) has Route and Reach share cards (1200×630), Copy PNG, 2× PNG, JPEG and WebP, and SVG in auto, light or dark. The single-HTML copy is still there.
- **Explore the map:** Semantic Lens (L), Route and Reach tracer (R), Semantic Radar (M) and four map styles (S): Classic, Blueprint, Editorial and Signal. T cycles the theme.
- **Import line numbers are right:** an import below the first line of a JavaScript or TypeScript file was recorded one line too high.

## 0.11.0 (2026-11-16)

- **Serverless Framework endpoints are on the map:** a backend whose endpoints are declared in `serverless.yml` rather than in code showed none, so the website's requests to it weren't connected and Health skipped its sign-in check. Endpoints now come from each function's `http` and `httpApi` events (`path` and `method`, `any` and `*`, and the short `http: GET /orders` form) in `serverless.yml`, `serverless-*.yml` and `serverless_*.yml`, including function lists split across files included with `${file(./functions.yml)}`. Each endpoint sits in the file its `handler:` names (`src/orders.create` is `create` in `src/orders.ts`), followed through a file that re-exports it, or into another file's function when the handler only passes the request on to it (`(event) => withEvent(event, options, orders.create)`). Health counts an `authorizer`, `private: true` (an API key) or a sign-in check handed to the wrapper as protecting an endpoint, and still reads the handler for a check of its own. CloudFormation tags (`!Ref`, `!GetAtt`, `!Sub`), `${opt:…}` and `${self:…}` variables and anchors are read without trouble, and the scan summary lists schedules, queues, streams and other background functions for a worker node. Sample configs in test folders add no endpoints. Reported and fixed by @ShehanEk in #131 and #132.
- **Supabase Edge Functions are on the map:** an app whose server code lives in Supabase Edge Functions showed no endpoints, so the website's calls to them weren't connected and Health's sign-in check had nothing to look at. Now each folder under `supabase/functions/` is an endpoint at `/functions/v1/<name>` (`Deno.serve`, or `serve()` from Deno's standard library), placed on the line that serves it, and a function with a router of its own (Hono and the like) shows that router's endpoints under `/functions/v1`. Folders starting with `_`, like `_shared`, aren't functions. The website's `supabase.functions.invoke('send-invite')` calls (a POST unless their options give another method) and requests to `${SUPABASE_URL}/functions/v1/send-invite` reach them. Health reads each function's own code for a sign-in check, such as `supabase.auth.getUser()`; Supabase's `verify_jwt` setting doesn't count as one, because the public anon key the website ships passes it. Reported by @jstncrwn in #54.
- **Plain PHP sites get their pages as endpoints:** a PHP site without a framework answers each request with the script at that address, which Floorplan didn't read as an endpoint, so its pages showed none and the website's requests to them (`fetch('/orders/save.php')`) weren't connected. Now each script under the document root (`public/`, `public_html/`, `www/` or `htdocs/`) is an endpoint at its own address, with an `index.php` at its folder's. Scripts that other scripts include, and folders starting with `_` or a dot, aren't pages, and a document root whose `index.php` loads Composer's autoloader (Laravel, Symfony, Slim) is left to that framework. Health doesn't judge their sign-in yet. Asked for by @maccydee in #12, with the document-root rule from their #13.
- **Requests reach the right endpoint again when part of the address is filled in:** since 0.10.0, a request like ``fetch(`/api/users/${user.id}`, { method: "PATCH" })`` could be linked to a fixed endpoint beside the right one, `GET /api/users/stripe`, instead of `PATCH /api/users/[userId]`. Learning a client's base address (new in 0.10.0) let looser matches under that base back in beside the best one. Now the best matches under the base come first, and a looser one only stands in when none of them is under it. The request's method is also read from its options when they start on the lines below the address, as they usually do with `fetch`, where before it counted as a read.
- **Placeholders in other languages are not secrets:** Health knew "your key here" and "change me" only in English, so a value like `SECRET_KEY: troque-esta-chave-2024` or `APP_PASSWORD="sua_senha_aqui"` was reported as a secret written into the code. The same words in Portuguese, Spanish, French and German now mark a placeholder too (`sua`, `aqui`, `troque`, `defina`, `tu`, `cambia`, `votre`, `ici`, `changez`, `dein`, `hier` and others), as whole words only, so a random key that happens to hold those letters is still found. In database set-up scripts, a psql variable written without a space (`PASSWORD:'app_password'`) and a SQL comment line (`-- password = …`) no longer count either. Reported by @auroraferraz in #107 and #108 and @jeanlima17-cmd in #110.
- **The map names the program that really answers questions:** when another program was installed under the `claude` command, opening the map printed `ASK  works: questions run through the Claude Code CLI (devin 3000.11.238)`. When the program's version names something else, the line now says so: `questions run through devin, found as the claude command`. Reported by @fjjjuv in #95, with a first version of the fix by @1oridevs in #97.

## 0.10.0 (2026-11-15)

- **One unusual letter no longer blanks the map:** to list the page's own scripts in its Content-Security-Policy, the build reads a lower-cased copy of the page, and a few letters get longer when lower-cased (the Turkish "İ" becomes two characters). One of them anywhere before the scripts, in a comment the scan picked up, a file name or a description, moved every later script by one character in that copy, so their fingerprints were wrong, the browser blocked them and the map drew nothing. Only A to Z are lower-cased now, the way the browser reads tag names, so the copy always lines up with the page. Fixed by @OfficialCodeVoyage in #118.
- **Fastify routes written as objects are found:** a Fastify server that declares its endpoints as `app.route({ method: 'POST', url: '/api/orders', handler })` had none of them on the map. They now count on any router the file makes (`const api = Fastify()`), with one endpoint per method when `method` is a list, and a `preHandler`, `onRequest` or `preValidation` check on the route protects only that route. A key inside the route's `schema`, and a `method` or `url` that isn't written out, don't make an endpoint. Fixed by @Bl0ck154 in #34.
- **NestJS endpoints are on the map:** a NestJS server used to show no endpoints at all, so its requests from the website weren't connected and Health couldn't say which endpoints anyone can call. Endpoints now come from `@Controller('prefix')` (or `@Controller({ path })`) and the `@Get`, `@Post`, `@Put`, `@Patch`, `@Delete`, `@All`, `@Options` and `@Head` decorators on its methods, each with its handler, in files that import `@nestjs/common`. A file with several controllers, or a controller followed by another class, keeps each endpoint under its own controller and named after its own method. Health reads `@UseGuards(...)` on a method or its class, a sign-in guard for the whole app (`{ provide: APP_GUARD, useClass: AuthGuard }` in a module, or `app.useGlobalGuards(new JwtAuthGuard())` in `main.ts`), and the `@Public()`-style decorators that open a route past it (a public route that checks a token or signature itself still counts as checked). An app-wide guard protects the Nest controllers only, not an Express or Next.js server in the same repo, and rate-limit and quota guards, or one whose name doesn't say what it checks (`MaintenanceGuard`), don't count as sign-in checks. A global prefix set at run time (`app.setGlobalPrefix`) isn't seen yet. Fixed by @stefantalos in #111, with the several-controllers fix and sample from @BestShuffle in #82.
- **Endpoints listed as data are found:** some servers keep their endpoints in a list a dispatcher reads, like `[{ method: "GET", path: "/api/items", handle: listItems }]`, where the path can be a regular expression (`/^\/api\/items\/([^/]+)$/` is `/api/items/:p1`, and `(?:items|products)` gives one endpoint for each word), and Bun servers declare theirs in `Bun.serve({ routes })`. These had no endpoints on the map. Each one is now an endpoint named after its handler, and the website's requests are linked to it. A list of the requests a website makes (`{ method, path, action: 'createOrder' }`, or `resolve` and `fetch` functions) isn't taken for routes: `action`, `resolve` and `fetch` count only in a file that serves or next to entries with a `handle`, and the value must be a function. A pattern that can't be turned into a clear path is dropped rather than made to match everything. As with route tables keyed by method and path, Health doesn't judge their sign-in, which happens in the dispatcher. Fixed by @maxschuetz06 in #29.
- **Angular routing files are no longer endpoints:** under `src/app/`, a file whose name merely ends in `route.ts` (Angular's `orders.route.ts`) was read as a Next.js route handler, so it showed up as a `GET` endpoint and Health reported a whole Angular app's endpoints as open to anyone. Only a file named exactly `route.ts` is a Next.js route handler now. Fixed by @BestShuffle in #84.
- **FastAPI routers with a check that takes arguments:** a router like `APIRouter(dependencies=[Depends(require_workspace("tours"))])`, where a check's factory is called with arguments, was read only up to its first `)`, so its sign-in check was missed and all its routes were reported as open. The whole `APIRouter(...)` is now read, and a check named just `authenticate` or `authorize` counts. A check that only appears in a comment or a string inside it still protects nothing. Fixed by @spacecampkatie in #73.
- **Requests through an app's own helpers are found:** calls like `apiGet('/tasks')`, `` apiSend('PATCH', `/tasks/${id}`, body) `` or `httpPost('/orders')` are now web requests, with the method taken from the helper's name or its first argument. A phone app that made all its calls this way showed almost none. Fixed by @Basel-Alsemsam in #105.
- **A client's base address wins over a closer-looking match:** when a client's other calls all go under one base (its base URL holds `/api/v2`), an address like `/tasks/${id}` now reaches `/api/v2/tasks/:id` rather than a website page at `/tasks/:id`, even when both live in the same server file. A base is only learned from calls that every equally good match agrees on, so one ambiguous call can't teach the wrong one, and a base one app teaches is shared only with that app's own files (the folder with its package.json, or its repo), never with another app beside it. Fixed by @Basel-Alsemsam in #105.
- **Requests built by a service method:** an Angular service (or any class) that builds its addresses in a method, like `this.http.post(this.url(id, '/ship'), {})` with `url()` returning a template string, now has those requests on the map, including methods that build on another one (`itemUrl()` calling `url()`). Before, they were missed or matched to the wrong endpoint from their last piece alone (`/ship`). Fixed by @BestShuffle in #83.
- **Requests whose address is on the next line:** `this.http.patch<Order>(` with the address on the line below now counts, with its method. Before, such a request was only found when its address happened to contain a word like `api` or `base`. Fixed by @BestShuffle in #83.
- **Swift apps get their connections:** Swift files showed no links at all, because a Swift `import` names a module rather than a file, and files of one module use each other's code without importing anything. Floorplan now reads every `Package.swift` to find each target's folder (its `path:`, or `Sources/<name>` and `Tests/<name>`), and links a file to the files declaring the types, type aliases, functions and values it uses, in its own module and in the modules it imports (including `@testable import`). An Xcode app with no package counts as one module, so its folders link to each other too. Nested and private declarations are left out, so common names like `Kind` or `State` don't link unrelated files, a name the file's own module declares wins over the same name in a module it imports, only tests link to test helpers, and a module the file imports but uses nothing visible from (only its extensions, say) gets no link rather than one picked at random. Apple's frameworks are left off the map, other packages (like Sparkle) show up as outside packages, and classes, structs, enums, protocols and actors are listed on each file's card, protocols and actors with the type icon. Contributed by @JohannDesobry in #79.
- **Shopify themes are mapped:** a theme's Liquid files weren't read at all, so its map had almost nothing on it. Now a folder with a `layout/theme.liquid` is read as a theme, and its files are linked the way Shopify loads them, by name: `{% render %}` to snippets, `{% section %}` and `{% sections %}` to sections and section groups, `{% content_for 'block' %}` to theme blocks and `asset_url` to assets. JSON templates and section groups use the sections and theme blocks they list, including Liquid typed into custom-code settings. Apps added as app blocks or embeds show up as outside packages (`shopify-app:<app>`), each template is a page on the **Screens** list (alternate templates opened with `?view=`), snippets and sections show their `{% doc %}` or comment descriptions and their schema's blocks, and Health lists snippets nothing renders or names. A theme's Liquid files and JSON templates count as code, so they're on the map and no longer under NOT MAPPED; `.liquid` files outside a theme (Jekyll, Eleventy) are left as before. Asked for by @turbo-42 in #80 and added by them in #81.
- **ASP.NET Core backends are mapped:** Floorplan found no endpoints in a C# backend, so a website and its ASP.NET Core API showed up as two islands with nothing between them. Now controller actions (`[Route]`, `[HttpGet]` and the other verbs, with `[controller]`, `[action]` and `[area]` filled in), actions a controller inherits from a base controller, controllers reached through `MapControllerRoute`, minimal APIs (`app.MapGet(…)` under their `MapGroup` prefixes, also when they're mapped in a method of their own) and SignalR hubs are endpoints, each named and described from its `<summary>`. The website's requests reach them whatever their upper and lower case, as ASP.NET Core routes do (`/api/orders` finds `OrdersController`); other frameworks still match exactly. Endpoints in a .NET test project (`Orders.Api.Tests/`) stay off the map. Reported by @Joren-vanGoethem in #27 and fixed by them in #28.
- **C# files are connected:** a `using` links a file to the files of that namespace that declare a type it uses, so one `using` doesn't link a whole namespace, and a `global using` counts across its project (the folder of its `.csproj`). `System` and `Microsoft.AspNetCore` count as built in, and other namespaces show as NuGet packages. Fixed by @Joren-vanGoethem in #28.
- **Health checks ASP.NET Core apps:** it reports endpoints anyone can use, reading `[Authorize]` and `[AllowAnonymous]` on the action, its controller or a base controller however many classes up, attributes of your own built on `AuthorizeAttribute`, `.RequireAuthorization()` and `.AllowAnonymous()` on an endpoint or its group, a handler that checks the caller itself (also one in another file), and an app-wide fallback policy, which covers only its own project, so one service's policy can't hide another's open endpoints. `[AllowAnonymous]` means public on purpose and isn't reported. It also finds CORS that lets every website call the server, Stripe webhooks that never check Stripe's signature (with fix steps written for ASP.NET Core), and a database password inside a .NET connection string (`Server=…;Password=…`), leaving alone this computer, variables, placeholders and made-up values, as for other secrets. Fixed by @Joren-vanGoethem in #28.
- **PHP and Laravel apps get a real map:** a Laravel app showed no endpoints, and its PHP files no connections, because Floorplan only followed `require`. Reported by @epistex-dev in #67, fixed by @Basel-Alsemsam in #106. Now:
  - **PHP files link to the classes they use**: `use` statements (grouped and aliased ones too), traits, and classes named without one (`new Order`, `Order::class`, parameter types, `extends`), found by namespace and through `composer.json`'s PSR-4 folders. Outside packages are named by vendor (`composer:Illuminate`). PHP is read, never run.
  - **Laravel endpoints with their full address**: `Route::get/post/…`, `match`, `resource` and `apiResource` (with `only`/`except`), `Route::view` and `Route::inertia`, under prefix, name, middleware and controller groups. A route file loaded inside a group (`require`, `->group(base_path(…))`, files required in a loop over a fixed list, `withRouting` in `bootstrap/app.php`) gets the group's prefix, name and middleware.
  - **Each endpoint sits in the controller method that answers it**, with that method's doc comment, so requests lead to the code that handles them rather than to the routes file.
  - **Laravel Wayfinder calls** (`import { show } from '@/routes/orders'`, `OrderController.update.form(…)`) reach their endpoints by route name or controller method, though Wayfinder's generated files aren't in git. A name defined twice is left unlinked rather than guessed.
  - **Inertia pages are screens**: a controller method that renders a page makes it a screen at the endpoint's address, with the controller and its data behind it.
  - **Health checks who may call each Laravel endpoint**: middleware on the route, its groups and the route files around it (through the app's own aliases and groups), the controller's own middleware, a form request whose `authorize()` looks at the user, and checks inside the method (`$this->authorize`, `Gate::`, `abort_unless(…, 403)`). Sign-in pages (`guest`), closures that only redirect or answer something fixed, and plain pages aren't reported. Each open endpoint's fix names the file it's registered in.
  - **The scan says what it found**: a `LARAVEL` line with the endpoints, the route files they come from, the Wayfinder calls and Inertia pages linked, and any route file nothing loads, and `--json` counts the links as `wayfinderLinks` and `inertiaPages`.
- **Privacy, terms and legal pages are public on purpose:** Health no longer reports reading a site's `/privacy`, `/privacy-policy`, `/terms`, `/terms-of-service`, `/tos`, `/legal` or imprint page as open to anyone. Only reading counts, and only when the whole address is the page (`/legal/imprint` too), so someone's privacy settings (`/account/privacy`), data under a legal address (`/api/legal/cases`), a request like `/api/privacy-requests` and a change to one of those pages are still checked. Fixed by @Basel-Alsemsam in #106.
- **Health notices PHP that answers requests itself:** **What was checked** stood out when JavaScript, Python or Go code looked like it ran a server but no endpoints were found, and said nothing special about PHP. Now PHP that reads the request itself (`$_POST`, `$_GET`, `$_SERVER['REQUEST_METHOD']`) or declares routes Floorplan doesn't read yet (Symfony's `#[Route]`, Slim's `$app->get('/…')`) makes that line stand out too, naming the file. A mention in a comment or a string, a Blade template, a test, or a container's `$app->get('config')` doesn't count.

## 0.9.0 (2026-11-14)

- **Flask login checks are recognised:** routes protected by `@login_required`, `@login_required_json` or `@logged_in_required` were reported as open, because names starting with "log" were taken for logging decorators. Logging decorators such as `@log_call` still do not count as login checks, and a login decorator placed above the route remains a warning. Reported by @SmmSrg in #123, fixed by @daniyyell-dev in #125.
- **FastAPI apps protected by one HTTP middleware:** an `@app.middleware("http")` function that turns callers away (a 401 or 403 response, or `HTTPException`) now counts as the app's login check, so its endpoints are no longer reported as open to anyone. It works the same way Flask's `@app.before_request` already does. A middleware that only adds headers, measures time or reads a 401 from the response still protects nothing, whatever its name, and neither protects a JavaScript server in the same repo. Reported by @ahmedjanwar in #86 and fixed by them in #87.
- **FastAPI checks named `validate_…`:** a dependency like `Depends(validate_jwt)` or `Depends(validate_api_key)` now counts as a login check. One that validates a request's shape, like `@validate` or `Depends(validate_payload)`, still doesn't. Reported by @doramirdor in #112.
- **FastAPI checks judged by what they do, not only their name:** a route was reported as open when its check was the result of a factory (`editor = require_role("editor")`, then `Depends(editor)`, on the route or on the whole `APIRouter`), a dependency with an ordinary name that turns callers away with a 401 or 403 (`Depends(current_vehicle)`, or a class whose `__call__` does), a `Depends()` kept in a variable (`api = Depends(require_key)`, then `dependencies=[api]` or `_: None = api`), or a list kept in a constant (`dependencies=WRITE`). These now count. A dependency that checks nothing about the caller, like a page number or a lookup that answers 404, still protects nothing however it's passed. Reported by @RoelfA in #117 and @SomeRandomChad in #102.
- **Imports stay linked when TypeScript settings come from several files:** local arrays in `tsconfig.json`'s `extends` now preserve inherited path aliases. Later configurations and the project's own settings take precedence, and relative paths keep the correct starting directory. Reported by @daniyyell-dev in #126, fixed by @daniyyell-dev in #127.
- **Imports through package.json "imports" are linked:** projects that import with Node subpath imports, like `import { money } from '#lib/money'` mapped by `"imports": { "#*": "./src/*" }`, had almost no links between their own files, so the map showed parts that seemed unconnected and Health listed most files as unused. Floorplan now follows the `imports` field of the nearest package.json the way Node does: an exact key first, then the most specific `*` key, trying each target and condition in turn (`types` last, since Node never picks it). tsconfig `paths` still apply when package.json has no match. Reported by @joelbeedle in #69, fixed by @joelbeedle in #68.
- **Python imports between Django apps are linked:** in a project with its apps in a package (`apps/orders/`, `apps/core/`), `from apps.orders.models import Order` was linked to the importing app's own `apps.py`, so the map had no links between apps and Health listed much-used files as unused. Floorplan now looks for the whole module in every folder an import can start from before settling for part of it. Reported by @m1fril in #99.
- **Kotlin and Java files are linked to what they use:** an import of a class, function, value or type alias that isn't named after its file (Kotlin files often hold several) was listed as an outside Maven package, often the app's own (`com.example.app`), and code a file uses from its own package, which needs no import, wasn't linked at all, so the map had few links between Kotlin files and descriptions said files were unused. Floorplan now knows every top-level declaration in a file, links a file to the files of its own package (and of a `.*` import) whose names it uses outside comments and strings, and never lists one of the project's own packages as an outside package. Private declarations, and test helpers used from outside the tests, aren't linked. Reported by @RoelfA in #115.
- **Fewer false "secret key" alarms in Health:** a variable handed along (`MYSQL_PWD="$DB_PASSWORD"` in a shell script, `"$password"` in PHP, `%DB_PASSWORD%` on Windows), a path to one of the project's own files under a password-ish key (`'confirm_password' => 'resources/js/pages/auth/confirm-password.tsx'`), and a ULID record id under a plain `…Token` name are no longer reported as secrets written into the code. Access, auth and secret tokens are still checked whatever their value looks like. Fixed by @Basel-Alsemsam in #104, which also fixes #116 (reported by @BechtelCanDoIt).
- **More values that only look like secrets are left alone:**
  - variables in more spellings: `$(dbPassword)` in Azure Pipelines and Makefiles, `#{password}` in Ruby, a few joined together (`"$DB_USER:$DB_PASSWORD"`), and psql variables in database set-up scripts (`-v app_password="$APP_PASSWORD"`, then `PASSWORD :'app_password'`). Prompted by reports from @jeanlima17-cmd in #110 and @auroraferraz in #107 and #108;
  - publishable keys, which services make to be put in web pages: `pk_…` (Stripe, Clerk and others), Supabase's `sb_publishable_…` and PostHog's `phc_…`. A `sk_…` key is still flagged, and so is a password that happens to start with `pk_`. Reported by @notrdd in #119;
  - the two answers of a choice, like `mode === 'signup' ? 'new-password' : 'current-password'`, and the browser's autofill words (`new-password`, `one-time-code`). Reported by @adlewis82 in #93;
  - made-up keys with a run of the alphabet or the digits in them (`ghp_abcdefghij…0123456789…`), even in a well-known format. A random-looking key is still flagged, in test files too. Reported by @lexerio-seth in #101.
- **Fewer files wrongly called unused:** Expo Router finds every file in an app's `app/` folder by its place, so in an app that uses `expo-router` those screens no longer look unused (a leftover file in a Next.js `app/` folder, or anywhere else, still does). And a file with dots in its name, like `users.service.ts`, now counts as used when another file names it (`'./users/users.service'`), as `users.ts` already did; before, the dot hid the name, so NestJS services and controllers reached through an import the map couldn't follow looked unused. Reported by @axelmorand-afk in #88 and #89, with the dotted-name cause found by @xunguangzlj-cloud in #100.
- **Asking a question on the map no longer fails with “Prompt is too long”:** two things could fill Claude Code’s context before it got to the question. On a computer with many MCP servers set up (connectors and plugins), each question loaded every one of their tool descriptions, though answers never use them; now questions run with no MCP servers at all, which also makes each one much cheaper. And Claude Code could open the map’s own generated `floorplan/index.html` (about 2 MB on one line); it’s now told not to read that file or the map’s other generated files. Codex has no switch that turns off only its MCP servers, so it still loads them. Reported by @Kadreev in #66, with the second fix by @psingh-valorx in #120.
- **JSON files saved on Windows work:** Windows PowerShell's `Set-Content` and `Out-File`, and some editors, start a file with an invisible byte order mark, and Floorplan stopped with `architecture.json is not valid JSON: Unexpected token`. Every file you or an agent write for Floorplan (`architecture.json`, `descriptions/`, `recent-work.json`, `plan.json`, saved flows and Health dismissals) now reads the same with one. The guides also say that their commands are written for a POSIX shell, with the PowerShell way where it differs. Reported by @fjjjuv in #95, with a first version of the fix by @1oridevs in #97.
- **The map says what it leaves out:** only code is mapped unless `architecture.json`'s `include` names other kinds, so on a big project the map could look too small, as if the scan had failed. The scan and the build now say what isn't on the map, for example `NOT MAPPED  140 asset · 52 docs · 38 config`, and how to add a kind, and `--json` gives the same counts (`notMapped`). Reported by @fjjjuv in #95.
- **Open in editor opens your editor:** **Open in editor**, **Open handler** and the right-click item always made a VS Code link. Now `"editor"` in `architecture.json`, or `--editor` on the map's server (also passed on by `open.mjs`, or `FLOORPLAN_EDITOR`), picks another: a name (`cursor`, `windsurf`, `zed`, `vscode-insiders`, `vscodium`, `idea`, `phpstorm`) or a link of your own like `zed://file/{path}:{line}`. Only editors' own link schemes are accepted, never a web, `file:`, `javascript:` or `data:` link, and the map checks again before it builds one. VS Code stays the default. File names with `#`, `&` or `?` in them now open correctly too. See [Choosing the editor](docs/using-the-map.md#choosing-the-editor). Asked for by @deniskern in #122.
- **Row-level security switched on in a loop is recognised:** a Supabase migration that switches it on for many tables at once (`foreach t in array array['wallets', …] loop execute format('alter table public.%I enable row level security', t); end loop;`) left every one of those tables reported as "Anyone can read and change". The names in the loop's list now count as switched on, also for a list declared first, `FOR … IN SELECT unnest(…)` and statements glued together with `||`. When a migration switches it on for tables it doesn't name (a loop over `pg_tables`, say), the tables it may cover are reported as "Floorplan can't tell whether … is protected", worth fixing rather than important, and a loop that does something else still leaves its tables reported. Reported by @doramirdor in #113.
- **Health says what it checked:** a clean Health panel could mean "checked and fine" or "nothing to check", for example when the scan found no endpoints in an app that has them. Below its summary, the panel now has **What was checked**, one line per check (endpoints, Supabase tables, Firebase rules files, Stripe webhooks, files read for secrets), saying what it looked at or that it found nothing. The line stands out when code looks like it runs a server (`createServer`, `Deno.serve`, a Supabase Edge Function) but no endpoints were found, or the app uses Supabase but no migrations were found. The build prints the same lines under HEALTH, and `--json` has them as `health.checked`. Suggested by @jstncrwn in #53.
- **Nuxt pages connect to the components and composables they use:** Nuxt auto-imports them, so pages had no import lines to follow and most Screens boards showed only the page itself. The scan now links a file to the components its template uses (`<WorkspaceTeam />`, `<workspace-team>`, `Lazy…`) and the composables and utils it calls, from the name lists Nuxt writes to `.nuxt/components.d.ts` and `.nuxt/imports.d.ts` (only those two files are read, and `.nuxt/` stays off the map), or from Nuxt's folder conventions when the app hasn't been built yet. Names a file imports or defines itself are left alone. Reported by @deniskern in #121.
- **Express and Hono routes on routers with any name:** the scan only read routes on routers called `app`, `router`, `routes` or `…Router`, so a Hono module's `export const frentes = new Hono()` or an Express `profileRoutes = Router()` lost all its endpoints, and Health could then call the app open. Routes on any router a file makes now count, a router mounted inside another one in the same file (`api.route('/frentes', frentes)`) gets both prefixes, and a login check for a path, like `app.use('/api/*', auth)`, protects the endpoints under it. Reported by @gen116sertoes in #98, fixed by @xunguangzlj-cloud in #103.
- **Express endpoints get the right address through factories and index files:** a mounted name that wasn't imported, like `const billingRoutes = createBillingRoutes()`, was taken for the mounting file itself, so everything that file served or mounted got the wrong prefix (`GET /api/billing/health`), sometimes several times over. Mounts now follow a function that returns a router, an index file that passes a router on (`export { default as authRoutes } from './auth.routes.js'`), `export *` and namespace imports, and a name handed to `app.use()` that isn't a router (middleware, a rate limiter) puts no prefix on anything. Reported by @xumbou in #71.
- **Open Express endpoints no longer hidden by look-alike middleware:** an app-wide `app.use(...)` counted as a login check whenever a guard-like word appeared anywhere in it, so Health stopped reporting every open endpoint behind it. A header name inside a string (`cors({ exposedHeaders: ['X-Refreshed-Token'] })`), an option's name, middleware that never turns anyone away (`cors`, `helmet`, `express-session`, `passport.session()` and the like) or only loads someone (`loadUser`, `optionalAuth`), a router (`app.use(authRoutes)`), a line that's commented out and a name that only says "guard" (`createShutdownGuard()`) no longer count. Real checks still do, including one listed after other middleware (`app.use(cors(), requireUser)`), `passport.authenticate('jwt')` and `authenticate`, which were missed before. When an app-wide check is all that protects some endpoints, the Health panel and the build's summary name it and where it is, so a clean result shows what it rests on. The "None of your endpoints check who is calling" title no longer shows `.` in place of a name for a project that is one repo at its root. Reported by @xumbou in #72, fixed by @ahmedjanwar in #85.

## 0.8.0 (2026-11-12)

- **An embedded map can hand "Ask about this" to the page around it:** an exported copy shown inside another page has no Ask bar, so its right-click menu had no Ask items. The page can now opt in by adding `ask=host` to the map's address. **Ask about this** then appears on cards, lines and the background, and sends that page a `floorplan:ask` message with the chosen items' ids and names, so its own Ask can take the question. Nothing changes for maps opened without it. See [Embedding the map](docs/using-the-map.md#handing-ask-about-this-to-the-page-around-the-map).

## 0.7.3 (2026-11-10)

- **A long description no longer covers the map in a short window:** when the map opened in a window that isn’t very tall (a laptop screen, or the map inside a frame), the heading’s description could run over the top row of boxes, because only part of the heading was kept clear when the map was fitted. The whole heading is now kept clear (up to just under half the window), and in a window under 760 pixels tall a long description folds to three lines with a More / Less toggle, as it already did on phones.

## 0.7.2 (2026-11-10)

- **A second build no longer fails when Floorplan is installed read-only:** the build puts two of its own files next to the map (`serve.mjs` and `page-safety.mjs`), and it copied them, permissions included. Where the plugin's files are read-only (some package managers, system-wide installs and locked-down machines install them that way), the copies were read-only too, so the next build stopped with a permission error (`EACCES` or `EPERM`) when it tried to replace them. They're now written fresh, so they can always be replaced, and a read-only copy left by an earlier version is replaced too.
- **`build.mjs --json` always prints its JSON object:** when the build stopped on something it didn't expect, it exited 1 with nothing on stdout, so a program reading the result couldn't tell what had happened. It now prints the usual object with `ok: false` and one error, like `build stopped unexpectedly (EACCES); see stderr`. The details still go to stderr, and never into the object, because they can quote your files.
- **A description file that isn't an object is reported, not a crash:** a file in `floorplan/descriptions/` holding `null` stopped the build, a refresh and `describe.mjs` with a stack trace. Now a file that holds `null`, a list or plain text, or whose `files` or `routes` holds a list, a number or text, is a build error that names it, like `descriptions/api.json must be an object like { "files": { … }, "routes": { … } }, not null`. `describe.mjs` treats such a file as empty and writes a fresh one to fill in, and a refresh leaves it for the build to name.
- **A tsconfig that extends itself no longer crashes the scan:** a `tsconfig.json` or `jsconfig.json` whose `extends` led back to itself, directly or through other configs, sent the scan round in circles until it ran out of stack. The loop now simply ends there.

## 0.7.1 (2026-11-10)

- **The map works when the browser blocks storage, copying or new windows:** embedded in a sandboxed iframe, in a private window, or with strict settings. Settings now hold while the page is open instead of resetting, the "Start here" tour no longer starts on every load (the button still starts it, and `#tour=0` in the address keeps it from starting on its own anywhere), copy buttons say "Copied" only when the text really was copied and otherwise select it for you, and links that would open a new window show their address instead of doing nothing. Links to a place on the map (`#v=…&s=…`) and embedding are now described in [Using the map](docs/using-the-map.md#links-to-a-place-on-the-map). Nothing changes where the browser allows these.
- **Truer descriptions:** maps now say what the code does today, not what its names suggest, so a half-built feature reads as "replies that a note was saved, without keeping it anywhere yet" instead of "saves notes". The writing guide has a new "Say what it does today" section, the description worksheets quote the code of each endpoint and of very short files (secrets masked, `.env` files never quoted, a few lines each), and they list which files import, request or name each file, so nobody has to guess who runs a script. The build also warns, never fails, when a part's name or summary on a map for everyone uses developer words ("API client", "UI kit", a framework's name), and when a part holds many files that sit in folders of their own.
- **Safer maps of code you didn't write, and safer copies to share.** A repository, or a description an AI or a person wrote about it, can no longer break, leak from or stall the map:
  - **One odd string can't blank the map:** text such as `<!--<script>` in an endpoint path, a file name or a description made the browser swallow the rest of the page, so the map drew nothing. The map's data now goes into the page with `<`, `>` and `&` written as escapes (the same data, nothing the browser can mistake for markup), through one helper used by the build, the map's server and its exports.
  - **Secrets written into descriptions are hidden:** if a description, label, summary, note or recent-work entry (or a comment the scan picked up) holds something that looks like a key or password, the map shows «hidden» and the build warns, naming the file and the field but never the value. Your files are left as they are. Ordinary words, file paths, commit hashes and IDs are left alone. Drivers can call the same check (`maskSecrets`) on text before writing it.
  - **Maps carry a Content-Security-Policy:** only the page's own scripts run (each allowed by its hash), and an exported copy can't contact anything at all, so even a script that somehow got in couldn't send the map anywhere. The map in `floorplan/` and the page the map's server serves may talk only to that local server. Everything works as before: Ask, flows, live reload, Export, the waitlist card and a blueprint's Change and Undo.
  - **A bad pattern is an error you can fix, not a crash:** a glob in `architecture.json` that isn't valid (an unclosed `[` or `{`, a backwards range), or is absurdly long or wild, used to stop the build with a stack trace. Now it's a build error that says where it is, like `nodes[3] ("web").paths[0] "[evil" is not a valid pattern`.
  - **No more stalled scans:** a large `tsconfig.json` full of `/*` kept the scan busy for minutes. Comments are now stripped in one pass, config files over 1 MB are skipped with a note, and the patterns that read code (imports, endpoints, requests, comments, Health's checks, screens) no longer slow down sharply on large or unusual files.
  - **Names can't pretend to be something else:** invisible characters and ones that reverse the text around them (which can make one file name read as another) are shown on the map as a visible marker like `[U+202E]`. The files keep their real names underneath.
- **Fewer wrong plain-language warnings:** "hook" is flagged only where it means a React-style hook ("custom hooks", "the useCart hook"), not a template's set-up hooks or git hooks; "component" and "primitives" only on parts that are screens (or when said outright, "UI components"); and "shell" only as "app shell", not a shell script.
- **Rewording never fails the map:** in the workflow file, the step that rewords labels and summaries the build flags is now optional and may change only their wording. If the model gives no valid answer, changes anything else, or the reworded file doesn't build, the earlier architecture.json is put back and the map carries on. The workflow format gains `optional`, `restore`, `onFail`, `minAttempts` and a job's `onlyChange` ([Running without an agent session](docs/unattended.md#the-workflow-file)).

## 0.7.0 (2026-11-09)

- **Run Floorplan without an agent session:** in CI, in a script, or from your own tooling, with any model that can read files and return JSON. See [Running without an agent session](docs/unattended.md).
  - **Unattended mode** (`FLOORPLAN_UNATTENDED=1`, or `--unattended`): nothing is written outside `floorplan/` (no `CLAUDE.local.md`, no `.git/info/exclude`, no moving an old section out of `CLAUDE.md`), the map names no agent, `open.mjs` starts nothing, and a refresh whose build fails, or that finds no map, exits with an error.
  - **Results as JSON:** `--json` on `scan.mjs`, `build.mjs`, `describe.mjs`, `refresh.mjs`, `recent.mjs` and `status.mjs` prints one JSON object instead of the report. A refresh's NEXT list comes with stable codes (`fix_build`, `assign_new_files`, `describe`, `review_structure`, `recent_work`) a program can act on.
  - **The workflow as data:** `skills/floorplan/workflow.json` describes the steps SKILL.md takes, which script to run, which jobs need a model, what each is given, the schema of its answer and when it's done, so a small program can follow it. A new test follows it through a first map and a refresh, so it keeps working.
  - **Maps that name no agent:** `FLOORPLAN_AGENT=none` (which unattended mode implies) makes the map's buttons say "Fix with AI" rather than naming Claude or Codex.
- **A repo git can't read no longer disappears quietly:** if git isn't installed, or refuses a checkout because a different user owns it ("dubious ownership", common in containers), the scan now names the repo and the fix instead of leaving it off the map without a word. In unattended mode, that and finding no files at all are errors.
- Nothing changes for people using Floorplan in Claude Code or Codex.

## 0.6.3 (2026-11-02)

- **Endpoints in route tables** (#54, from @Yahhi): servers without a framework often keep their endpoints in a lookup a dispatcher reads, keyed by method and path, like `{ "GET /api/orders": listOrders }` in JavaScript or a Python dict of handlers behind a cloud function. Floorplan found no endpoints in these apps, so the website's requests weren't linked to the server. Now each key is an endpoint, named after its handler (a function, an inline function that calls one, or a wrapped one like `requireAuth(createOrder)`). Tables of other things keyed the same way, like access levels or notes, are left alone. Health doesn't judge sign-in on these endpoints, because the dispatcher or the handler checks it where Floorplan can't see.
- **Fastify endpoints get their full address** (#30, from @secatech): a plugin mounted with `app.register(plugin, { prefix: '/api/tickets' })` now puts its endpoints under that prefix, including plugins registered inside other plugins and ones loaded with `import()` or `require()`. Before, every plugin's endpoints sat at the root (`GET /`, `GET /:id`), so the website's requests were often matched to the wrong part of the server.
- **Django endpoints get their full address:** an app's `urls.py` included by the project (`path("api/orders/", include("orders.urls"))`) now puts its endpoints under that prefix, as `/api/orders/<int:pk>` rather than `/<int:pk>`, so the website's requests link to them. The include line itself is no longer listed as an endpoint, and the project's `urls.py` links to the app's. Fixed by @rudycelekli (#64).
- **Code after a `/*` inside a string is read again:** a string such as `'/api/*'` (as in Hono's `app.use('/api/*', cors())`) was taken for the start of a comment, so every endpoint, import and web request from there to the next comment's end was missing from the map. Fixed by @rudycelekli (#61).
- **Skill installation:** quote the YAML description so `npx skills add` can read it. Fixed by @Bl0ck154 (#25), and @Mason-Little sent the same fix.
- **Blueprints in Codex:** the build report now says a blueprint is "planned, not built yet" in Codex too. Fixed by @owlahikit.

## 0.6.2 (2026-11-02)

- **Far fewer false alarms in Health** (thanks to @samuelpullen15-droid, who reported 13 of them from one site with the new **Not a problem** button):
  - **Feeds and files meant for everyone:** reading `rss.xml`, `atom.xml`, `llms.txt`, `ads.txt` and similar no longer counts as an open endpoint.
  - **Addresses you publish yourself:** an endpoint listed in your `llms.txt`, or allowed in your `robots.txt`, is public on purpose. A catch-all route counts when something under it is listed, and a blocked or merely nearby address doesn't.
  - **Responses marked for everyone:** a `Cache-Control: public` response is public on purpose, including when a helper it imports sets the header. So is a Next.js route with `force-static` or `revalidate`.
  - **Nothing private to give:** a Next.js `GET` that reads no database, session, cookie or server secret, directly or through what it imports, is no longer reported. A rate limiter's Redis doesn't count, an import Floorplan can't follow does, and so does reading files on a route whose address the caller chooses.
  - **Payload CMS:** the API routes Payload generates apply its own access rules, so they no longer read as "anyone could change data".
  - **A "POST only" reply:** a handler that only answers 405 isn't an open endpoint or a way to send fake events.
  - **Webhooks locked with a shared secret:** comparing against a secret from the environment, `timingSafeEqual`, and helpers like `isAuthorized()` or `verifyWebhookSecret()` now count as checks on Next.js routes.
  - **A browser tracker's site token:** a token handed to a tracker's `<script>` tag is one every visitor already has. Names like `ACCESS_TOKEN` or `AUTH_TOKEN`, and real key formats, are still reported.
  - **Files a tool opens by name:** a file whose comment says a tool reads it, or that it's generated, no longer looks unused.
  - Endpoints that change data are still always checked, and "Not a problem" is still there for anything Health can't work out.
- **FastAPI checks Health missed** (#7), fixed by @Bl0ck154: dependencies named like `metrics_guard`, a token in a `Header` parameter when the handler rejects a bad one, a Twilio-style signature check inside a helper, and `/readyz` and `/livez` as public health checks.
- **Health reads each Express route's own checks:** a sign-in check in front of a handler defined elsewhere (`router.post('/books', requireAuth, createBook)`) was missed, so the endpoint was reported as open to anyone. The other way round, a route could borrow the check of the route below it, and a handler whose name sounds like a check (`updateUser`) was taken for one, so some open endpoints weren't reported. Fixed by @rudycelekli.

## 0.6.1 (2026-11-01)

- **Fewer false alarms in Health** (thanks to the user who reported these):
  - **A password hash isn't the password:** bcrypt, argon2 and similar hashes are no longer reported as passwords, and neither is anything under a name like `ADMIN_PASSWORD_HASH`, including browser variables such as `VITE_ADMIN_PASSWORD_HASH`. The secret that makes a hash (`HASH_SECRET`) is still flagged, and so is a real key format under any name.
  - **An encrypted backup isn't an exposed one:** encrypted values in a `.env` file are left alone (dotenvx, sops, Ansible Vault, AWS KMS, HashiCorp Vault, age, PGP, OpenSSL and Fernet), and so are passphrase-protected private keys. A value left unencrypted next to them is still flagged.
- **Mark an issue "Not a problem":** a new button on each Health issue, with an optional reason. The issue moves to the bottom of the list and out of the count, and stays there when the map is rebuilt. It shows again if the same check finds something new in that file or the issue changes severity, and **Show again** undoes it. Your choices are saved in `floorplan/health-dismissed.json`. Exported copies keep the issue set apart but leave your reason out.
- **Report a false alarm if you like:** a box in the same dialog opens a GitHub issue for you to read, edit and send yourself, with a preview of exactly what it says. It never includes your code or any values, and nothing is sent unless you send it.

## 0.6.0 (2026-10-31)

- **Health catches the classic mistakes in AI-built apps.** Five new checks, each in plain words with a fix to paste:
  - **Secret keys sent to the browser:** an OpenAI, Stripe or Supabase service-role key (and others) in a `NEXT_PUBLIC_`, `VITE_`, `REACT_APP_` or similar variable, which every visitor can read. Keys that are public by design, like Supabase's anon key or Stripe's publishable key, are left alone.
  - **Supabase tables anyone can read and change:** tables whose row-level security is never switched on (or is switched off), worked out by replaying the migrations in order, so a table locked later or dropped doesn't count. Policies that let anyone add, change or delete rows are flagged too, as worth a look.
  - **Firebase rules that let anyone in:** Firestore, Storage and Realtime Database rules open to anyone, including "test mode" rules, with the date they stop working (or stopped).
  - **Stripe webhooks anyone could fake:** code that acts on events like `checkout.session.completed` without checking Stripe's signature, so anyone could send a fake "payment succeeded".
  - **Servers that let any website call them (CORS):** a small note on its own, and worth fixing when login cookies are allowed along with it.
- **No more false alarm on Supabase's `config.toml`:** values like `"env(S3_SECRET_KEY)"` read a setting from the environment, so they're no longer reported as a key written into the code.

## 0.5.0 (2026-10-31)

- **Fits phones and tablets:** the top bar wraps instead of running off the screen, the details open as a sheet at the bottom of a phone (tap a box to see them), the long description under the title folds to a line with More / Less, and every control is at least 44 px to tap. Nothing changes with a mouse at 1000 px and wider. Requested in #18 and built by @menachem-kurkus in #19.
- **Touch gestures on the map:** dragging or pinching on a phone or tablet made the map jump to unexpected places. A drag now follows only the finger that started it and ends when the browser takes over the touch (before, the drag stayed switched on and followed any later movement); a second finger starts a pinch instead of restarting the drag, and a third finger is ignored; two fingers zoom around the point between them and moving both pans; the first tap after a drag is no longer swallowed; and the browser no longer zooms or bounces the page under the map, or re-fits the map when a phone's address bar slides in and out. A mouse, a trackpad and the wheel work exactly as before. Built by @menachem-kurkus in #24.
- **No hover tooltip after a tap:** a tap also sends the browser's hover event, so a card's tooltip popped up over the details sheet. Tooltips now show only for a mouse, and a tooltip stays inside a narrow window.

## 0.4.4 (2026-10-31)

- **The note for future sessions is now your choice:** in Claude Code, Floorplan no longer adds its section to `CLAUDE.local.md` on its own. After your first map, Claude asks whether future sessions in the project should use it, and adds the note only if you say yes. A note you already have is kept up to date; delete it to remove it.
- **Pre-approved commands named one by one:** the skill now lists each of its eight scripts by name, instead of approving anything in its scripts folder.

## 0.4.3 (2026-10-31)

- **Links for the Claude plugin directory:** the Claude Code manifest now points to the documentation, the privacy and security page, and GitHub issues for support, so a directory listing shows the right links. Nothing else changed.

## 0.4.2 (2026-10-30)

- **Is it safe to install?** A new page lists everything Floorplan does on your computer: no hooks, MCP servers, dependencies or downloads, its one outbound request, and every program it runs. A test enforces it on every change, and each release now includes `CHECKSUMS.txt`, so you can confirm your installed copy matches it (`node tools/checksums.mjs --check <folder>`).
- **Checked by GitHub's code scanner:** CodeQL now scans every change. Its first scan found six spots to tighten, all fixed: complete escaping in three places, the "Made with Floorplan" link built without reusing page text as HTML, and plain error messages on the map when Undo or Export fails, with the details in the map server's output.

## 0.4.1 (2026-10-30)

- **Exported copies say where they came from:** a small "Made with Floorplan" link at the bottom of an exported map leads to the project, so whoever receives one can make their own.

## 0.4.0 (2026-10-30)

- **Export a copy to share:** the map's new **Export** button saves one HTML file anyone can open in a browser, with nothing to install. It has the whole map without the Ask bar, your folder path or git remotes. Flows and notes go in by default; recent work and the health check (or a blueprint's design review) only if you tick them. Ask Claude or Codex to "export the floorplan", or run `node floorplan/serve.mjs --export`.

## 0.3.2 (2026-10-30)

- **The map's server answers only to this computer's own addresses:** it refuses requests under any other host name, so a website that points its domain at 127.0.0.1 (DNS rebinding) can't load the map, read its token and ask questions about your code.

## 0.3.1 (2026-10-30)

- **Asking on a map works again on Windows with the current Claude Code install:** the map's server found only the shell shim of an npm install and failed with `spawn ...\claude ENOENT`; it now finds the real `claude.exe` inside the package. Reported and fixed by @menachem-kurkus in #20 and #21.
- **Fewer false Health alarms on FastAPI:** a check added where a router is included, like `app.include_router(admin.router, dependencies=[Depends(require_admin)])`, now protects every endpoint of that router, as `app.use('/admin', requireStaff, adminRouter)` already did on Express. A database session added there still doesn't count as a sign-in check. Fixed by @stevensiht in #15.
- **FastAPI routers found by the name they're imported under:** a router imported under another name (`from app.routes import campaigns as campaign_routes`) gets its prefix and its checks, and a package that shares a router's name (`from app.platform import pricing` beside a `platform` router) is no longer mistaken for it. Fixed by @stevensiht in #15.
- **No more false alarm for analytics and map tokens:** Health no longer calls Cloudflare Web Analytics' beacon token or a Mapbox public token (`pk.…`) a leaked secret. Both are public by design: the page has to send them for analytics or maps to work. Reported by @CplSyx in #23.
- **Big files no longer vanish from the map:** files up to 2 MB are now read in full (up from 512 KB). A file over the limit still appears with its line count, the scan lists it, Health includes it among the very large files, and its card says its connections and secrets weren't checked. Reported by @Rasherb69 in #16.

## 0.3.0 (2026-10-29)

- **Blueprints: plan it before you build it.** Floorplan still maps the code you have; now it can also start from no code at all. Share a PRD, a spec or a description of something you want to build, and Floorplan draws the map of what it would take: every part, file, endpoint and screen, how they connect, and the outside services they rely on. It's marked as planned (dashed cards and a **Blueprint** label), Health becomes a design review of the plan (endpoints anyone could use, decisions the PRD leaves open, loose ends), and each part has **Build this with Claude** (or Codex), a ready request to build it as planned. Switch the Ask bar to **Change** to shape the plan from the map ("also plan out refunds"): the map redraws with the new and changed pieces highlighted, and **Undo** puts it back. Design review items can be settled the same way with **Resolve on the map**: an open question just needs your answer. Once the code exists, the map can switch to the real code.
- **Bracketed folder names** like Next.js' `[id]` and `[...slug]` can be written as they are in `architecture.json` path patterns; they match that folder exactly.

## 0.2.2 (2026-10-28)

- **Light mode:** a new **Theme** button in the top bar cycles **Auto → Light → Dark**. Auto follows your device's light or dark setting and changes with it. Your choice is remembered on this device, and the map shows the right colours from the first moment, with no flash. The button is a 44 px target, works from the keyboard with a visible focus ring, and the change is instant (nothing animates, so Reduce Motion is respected). Dark looks exactly as before. Requested in #9 and built by @menachem-kurkus in #10.

## 0.2.1 (2026-10-28)

- **Firebase Cloud Functions:** callable (`onCall`) and `onRequest` functions now show up as endpoints, named the way your functions entry file exports them, and the website's `httpsCallable` calls and requests reach them, including through a helper of your own that wraps `httpsCallable`. So a React + Firebase app's website and server are connected on the map, Screens shows the server code behind each page, and Ask can follow the links. Callables are shown as `CALL /name`. Reported by @omardlr-aviv in #8.
- **Health on Firebase:** callable and `onRequest` functions with no sign-in check (`request.auth`, `context.auth`, App Check or a verified ID token) are flagged like any other endpoint anyone can call.
- **Background functions:** scheduled functions and Firestore, Storage, Pub/Sub and Auth triggers are listed for the AI, which places them in the map's background-job parts.

## 0.2.0 (2026-10-28)

- **Works in Codex:** Floorplan is now a Codex plugin too, with the same skill, map and Health check, on your ChatGPT sign-in and with no API keys. Install it from the Codex app with no terminal: **Plugins → Add a marketplace →** `haydenschmitty/floorplan`, then install Floorplan. See [Floorplan in Codex](docs/codex.md).
- **Ask through Codex:** in a map made with Codex, the Ask bar runs your own Codex on your computer, in its read-only sandbox, and these runs stay out of your Codex history. Follow-up questions keep the conversation. The map's server uses whichever agent made the map, and falls back to the other one if only that one is installed (`--engine claude|codex` picks one).
- **Says who it's working with:** the Ask bar, the Health panel's "Fix with Claude" or "Fix with Codex" prompts, and request-a-flow all name the agent that made the map. In Codex, Floorplan leaves your project's notes alone (there's no Codex equivalent of the personal `CLAUDE.local.md`).
- **Docs** cover both apps throughout, with a new [Floorplan in Codex](docs/codex.md) guide.

## 0.1.5 (2026-10-28)

- **Fewer false Health alarms on FastAPI:** a dependency shortcut whose own name says it checks the caller, like `AdminAccess = Annotated[dict, Depends(check)]`, now counts as a login check even when its function has a plain name.
- **More accurate Health on FastAPI:** more database session helpers (`get_sql_session`, `SessionLocal`, engine, connection and unit-of-work helpers) are recognised, so an endpoint that only has one of them is flagged instead of passing as protected. Both by @PaulMagos in #6.
- **Map server hardening:** the map's local server no longer serves files from a neighbouring folder whose name starts with "floorplan" (like `floorplan-old/`), and a malformed web address now gets an error instead of stopping the server. Both were found by the new tests.
- **Tests:** a test suite now covers how code is read, Health, a whole map of a sample two-repo app, the privacy promises (offline map, no secret values written anywhere) and the map server's security checks. It runs on every push and pull request on Linux and Windows, and weekly on macOS. Run it with `npm test`.

## 0.1.4 (2026-10-28)

- **Safari fix:** cards now show up in Safari (and every browser on iPhone/iPad). Before, only the connection lines were drawn and card text appeared in the top-left corner. Reported by @fpv001 in #1, fixed by @PaulMagos in #3.
- **Fewer false Health alarms on FastAPI:** endpoints protected through a shared dependency shortcut, like `user: AdminUser` where `AdminUser = Annotated[..., Depends(...)]`, are no longer reported as open to anyone. That includes shortcuts defined in another file, and shortcuts built on other shortcuts. A database session dependency (`SessionDep`, `get_db`) no longer counts as a login check, so endpoints that only have one are flagged as they should be. Reported by @PaulMagos in #4.

## 0.1.3 (2026-10-28)

- **Works offline, no outside requests:** the map's layout engine (elkjs) and fonts are now bundled into it instead of loaded from jsDelivr and Google Fonts. Maps get this on their next update.
- The waitlist service's code is no longer part of the plugin download. It stays readable in the repo's history, linked from [Privacy and security](docs/privacy-and-security.md#floorplan-cloud-waitlist).

## 0.1.2 (2026-10-27)

- **Floorplan Cloud waitlist:** once a map has been open for two minutes, a corner card asks, once, whether you'd like an email when Floorplan Cloud (shared, synced team maps) launches. Nothing is sent unless you click **Notify me**, and then only your email and "just me" or "with my team". **Use my Claude email** fills in your Claude account's address, and you see it before anything is sent. **Don't ask again**, or `FLOORPLAN_NO_PROMPTS=1`, turns it off. See [Privacy and security](docs/privacy-and-security.md#floorplan-cloud-waitlist).
- The waitlist service's code is in `services/waitlist/`: rate-limited per IP address and overall, write-only, and capped.

## 0.1.1 (2026-10-27)

- **More connections found:** requests made through small helpers imported from an API client, like `post("/orders", …)` in a Python job, are now matched to the endpoints they reach.
- **Fewer false Health alarms:**
  - Express routers protected where they're mounted (`app.use('/admin', requireStaff, adminRouter)`), including routers nested inside them, are no longer reported as open to anyone.
  - Newsletter, contact and waitlist sign-ups are treated as public on purpose.
- **Flows:** the page heading fades out while a flow plays, so the flow bar no longer overlaps it.
- **Screens:** a screen's board is labelled "Screen" instead of "Answer".
- **README:** screenshots, from a demo app mapped end to end.

## 0.1.0 (2026-10-27)

First release.

- **The map:** an interactive node graph of a codebase, from the whole app down to single files and endpoints. Every part has a plain-English name and description. It works across several repos side by side.
- **Connections:** imports, and web requests matched to the server endpoints they reach, including URLs built in variables, nested template strings and small request helpers. Flask blueprint and Express router prefixes are resolved, nested mounts included.
- **Screens:** detects an app's pages (Next.js, React Router, Vue, SvelteKit, Remix, Nuxt, Astro, Expo, Angular, TanStack) and shows everything behind each one.
- **Health check:** passwords and keys in code, endpoints anyone can use without signing in, unused files and very large files, each with a ready-made fix prompt. Secret values are never stored.
- **Ask:** questions answered as a mini-map with a walkthrough, through the Claude Code CLI or the Claude app.
- **Flows:** guided walkthroughs, plus "Request a new flow".
- **Start here** tour, plain-language glossary and a "Show technical detail" switch.
- **Recent work:** the cards Claude just changed are highlighted, each with a note tying the change to what was asked.
- **Updates:** refreshes re-read only what changed, and an open map reloads itself.
- **Git:** nothing Floorplan creates is committed. The map folder ignores itself, and Claude's notes go in `CLAUDE.local.md`.
