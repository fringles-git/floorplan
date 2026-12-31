<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/logo-dark.png">
  <img src="docs/images/logo-light.png" alt="Floorplan logo" height="88">
</picture>

# Floorplan

**You planned an app and AI is building it. See what's really there.**

Floorplan draws a map of your app in plain English: every part, screen, file and web request, and how they connect. It shows what your plan still lacks, what your AI just changed, and what a stranger could reach. You don't need to read the code.

[![Version](https://img.shields.io/badge/version-0.11.34-111?style=flat-square)](CHANGELOG.md)
[![License: MIT](https://img.shields.io/badge/license-MIT-111?style=flat-square)](LICENSE)
[![Node 18+](https://img.shields.io/badge/node-%E2%89%A518-111?style=flat-square)](https://nodejs.org)
[![Zero dependencies](https://img.shields.io/badge/dependencies-0-111?style=flat-square)](#how-it-works)

[Install](#install) · [First map](#your-first-map) · [What you can do](#what-you-can-do) · [What's different here](#whats-different-from-the-original) · [Docs](docs/README.md) · [FAQ](#faq)

</div>

<p align="center">
  <img src="docs/images/overview.png" alt="The map of Pawprint, a half-built dog-walking app: the customer website asks the main server, which uses Stripe, Postmark and a database. Each part is marked: two exist, the server is 10 of 13 files with an open endpoint, and Reminders is a dashed card, not built yet" width="100%">
</p>
<p align="center"><sub>Pawprint, a small sample app, used in every picture on this page.</sub></p>

## Sound familiar?

- You wrote a PRD, your AI has been building for a week, and you can't tell **how much of it exists**.
- Someone asks "what happens when a customer pays?" and the honest answer is **no idea**.
- Your AI says "done", and you'd like to see **what it touched** before you believe it.
- It works on your machine, and you wonder **who else can open those endpoints**.

Ask Claude Code or Codex for a floorplan. You get one page, opened in your browser, that helps with all four.

## Install

You need [Node.js 18+](https://nodejs.org) and Claude Code or Codex. It runs on the plan you already have, with no API key.

**Claude Code**

```bash
claude plugin marketplace add fringles-git/floorplan
claude plugin install floorplan@floorplan-fringles
```

**Codex**

```bash
codex plugin marketplace add fringles-git/floorplan
codex plugin add floorplan@floorplan-fringles
```

Then start a new session. In the Codex app you can do the same without a terminal, under **Plugins → Add a marketplace**: see [Floorplan in Codex](docs/codex.md).

If you have the original Floorplan installed, remove it first. Both ship a skill called `floorplan`.

<details>
<summary><b>Cursor, GitHub Copilot, Gemini CLI and OpenCode</b></summary>

These read the same skill from this repository. They were written from each platform's documentation and **haven't been run on the platforms themselves** yet.

| Platform | How |
| --- | --- |
| **Cursor** | Add `https://github.com/fringles-git/floorplan` under **Cursor Settings → Plugins**, or clone this repository and open it. |
| **GitHub Copilot** | Copilot CLI: `copilot plugin install fringles-git/floorplan`. VS Code: clone and open the folder. |
| **Gemini CLI** | `gemini extensions install https://github.com/fringles-git/floorplan` |
| **OpenCode** | Copy `skills/floorplan` into `.opencode/skills/`: [steps](.opencode/INSTALL.md). |

</details>

## Your first map

**You have code.** Open the project (for a frontend and a backend in separate repos, the folder that holds both) and ask:

> Make me a floorplan of this app.

**You only have an idea or a PRD.** Open an empty folder, share the document and ask:

> Here's my PRD. Make me a floorplan of what we'd need to build.

After more work, say **"Update the floorplan."** Only what changed is read again, and an open map reloads itself.

## What you can do

### See how far the build is from the plan

<img src="docs/images/plan-gap.png" alt="The Blueprint side of Pawprint's server, with the Progress list beside it: 17 of 21 planned files and 6 of 11 planned endpoints exist. On the map, the endpoints part is marked Open and 4 of 7, one file is in another place, and one isn't in the plan" width="100%">

A map drawn from your PRD is a **blueprint**: every part, screen, file and endpoint the app would need. Once there's code, **Blueprint** and **Real app** are two sides of the same map. The cards stay where they are, so switching shows the same building filling in.

Every card says where it stands: it exists, it's partly there, it ended up in another place, it isn't built yet, or nobody planned it. **Open** marks an endpoint your plan keeps for some people that looks open to anyone. **Progress** lists it all beside the map, and **Request what's missing** prepares a request for your AI with only what a part still lacks.

It compares names and addresses. It tells you something exists, not that it works.

### Follow one screen, or one request, all the way down

<table>
<tr>
<td width="50%" valign="top">
<img src="docs/images/screens.png" alt="Everything behind the booking page: the request it makes, the server code, card payments, emails, saved bookings, Stripe and Postmark">
<p><b>Start from a screen.</b> Pick a page and see what's behind it, down to the database and outside services.</p>
</td>
<td width="50%" valign="top">
<img src="docs/images/flow.png" alt="A guided flow, step 1 of 5: the booking page asks the booking endpoints">
<p><b>Play a flow.</b> Step through "booking a walk", or ask for a new one in your own words.</p>
</td>
</tr>
</table>

**How does this reach…?** finds the shortest chain between any two things. The **Ask** bar answers questions like "what breaks if I change the users table?" from your real code, with a small map of the pieces involved.

### Catch what AI-built apps get wrong

<img src="docs/images/health.png" alt="The Health panel for Pawprint: one important finding, anyone could change data through the booking endpoints, with the list of what was checked" width="100%">

**Health** looks for keys left in the code or sent to the browser, Supabase tables and Firebase rules open to anyone, Stripe webhooks anyone could fake, and endpoints with no sign-in. It says what it checked and what it couldn't, and each finding comes with a ready request to fix it. Beside it, architecture findings point out parts that depend on each other in circles and breaches of layer rules you set. It's a quick check, not a security audit.

### See what your AI just did

**Recent work** lights up the cards that changed, with a note on why. For a change you haven't committed, or a whole branch, ask what it touches: the map marks the changed files and everything that uses them, hop by hop.

### Hand it to someone else

| Ask for | You get |
|---|---|
| "Export the floorplan" | the interactive map as one HTML file |
| "Make a page that explains this app" | one page that walks through each flow, with excerpts of the code |
| "Explain this branch" | a pull request summary to paste, with diagrams |
| "Draw the architecture", "a sequence diagram" or "the database tables" | a one-page diagram; tables come from SQL, Prisma, Drizzle, TypeORM, SQLAlchemy or Django |

The map's own **Export** button also saves pictures (PNG, JPEG, WebP, SVG). An exported map leaves out your folder path, your plan's progress and your database tables.

<details>
<summary><b>More: views, languages, notes, a plainer map</b></summary>

- **Three levels of detail:** Overview, Learn (terms explained as you go) and Deep Dive.
- **A Domain view** that lays the app out by what it does for people instead of how it's built.
- **Your language:** the viewer's controls in English, French, Spanish, German, Japanese or Chinese (`--language fr`).
- **A plainer map:** names only, fewer lines, no dots, no ask bar, under **Settings → Map**.
- **A folder of notes instead of code:** an Obsidian vault, an LLM wiki or a docs folder becomes a map, with broken links and orphan notes listed (`--knowledge <folder>`).
- **Phones and tablets**, search that finds `getUserById` from `user by id`, and keyboard shortcuts.

Everything is in [Using the map](docs/using-the-map.md).

</details>

## What's different from the original

This project started from [Hayden Smith's Floorplan](https://github.com/haydenschmitty/floorplan) 0.11.0. The map itself, Health, Screens, flows, Recent work and blueprints began there, and they're still the base. Added or changed here since:

| | |
|---|---|
| **Plan and code** | Blueprint and Real app as two sides of one map, a status on every card, and mapping an app that's only half built |
| **Health** | Sign-in checks judged by what they do, not by their name. Go and Spring endpoints covered, each method of a file judged on its own, many false alarms fixed |
| **What it reads** | Endpoints in SvelteKit, Nuxt, Symfony, Vercel functions, chained Express routes and Go route groups; links across Rust workspaces; database tables |
| **A calmer map** | Readable at first sight, five things in the top bar, one View menu, one Settings page, endpoints in columns by method |
| **Understanding a change** | What a branch touches, architecture findings, "How does this reach…?" |
| **Sharing** | Pictures, an explainer page, a pull request walkthrough, three kinds of diagram |
| **Reliability** | A refresh re-reads only changed files, and a map is written whole or not at all |

Every release is in the [changelog](CHANGELOG.md), and what's next is in the [roadmap](docs/roadmap.md).

**Looking for something else?** [Archify](https://github.com/tt-a1i/archify) draws polished diagrams of anything, not only code. [Understand Anything](https://github.com/KnowifyLab/Understand-Anything) maps a large codebase down to its functions, for developers. Several ideas here came from both; the code didn't.

## How it works

```mermaid
flowchart LR
    prd["Your PRD"] --> plan["Plan<br/>parts, files, endpoints"]
    code["Your code<br/>one repo or several"] --> scan["Scan<br/>files, links, endpoints"]
    scan --> agent["Claude or Codex<br/>names and describes"]
    plan --> build["Build<br/>map, health, plan and code"]
    agent --> build
    build --> map["floorplan/index.html"]
```

Plain Node scripts do the mechanical work, with no dependencies: reading the code, matching each web request to the endpoint that answers it, laying out the map. Claude or Codex does what needs a reader: deciding what the parts of your app are and saying so simply. More in [How it works](docs/how-it-works.md).

<details>
<summary><b>Languages and frameworks it reads</b></summary>

**Languages:** TypeScript, JavaScript, Python, Go, Rust, Java, Kotlin, Scala, Swift, C#, PHP, Vue, Svelte, Astro and Shopify themes (Liquid), with lighter support for others.

**Endpoints:** Express, Fastify, Koa, Hono, NestJS, Next.js, SvelteKit, Nuxt, Firebase Cloud Functions, Supabase Edge Functions, Vercel Functions, Flask, FastAPI, Django, Go's net/http, Gin, Echo, Fiber, chi, gorilla/mux, Actix, Axum, Spring, ASP.NET Core, Laravel, Symfony, Serverless Framework, `Bun.serve` and route tables.

**Screens:** Next.js, React Router, Vue, SvelteKit, Remix, Nuxt, Astro, Expo, Angular, TanStack, Shopify themes, Inertia.

</details>

## Your code and your privacy

- Everything runs on your computer. The map's server answers only your own machine, and the map works offline.
- Your AI reads the code through your own account, as it already does. Questions on the map can read your code but not change it.
- Health never stores or shows a secret's value, only where it is.
- It writes a `floorplan/` folder that keeps itself out of git and, in Claude Code if you say yes, a short note in `CLAUDE.local.md`. Your code and `.gitignore` are never touched.
- No analytics. One thing can leave your computer: the map may ask if you'd like an email about **Floorplan Cloud**. That's the original project's waitlist, not ours. Nothing is sent unless you sign up, and then your email and "just me" or "with my team" go to Hayden Smith's service.

[Is it safe to install?](docs/is-it-safe.md) lists every program it runs and how to check your copy. [Privacy and security](docs/privacy-and-security.md) has the rest.

## FAQ

<details>
<summary><b>How long does it take, and what does it cost?</b></summary>

A few minutes for a small app and longer for a big one, because every file and endpoint gets described. It uses your Claude or ChatGPT plan like any other task. Updates read only what changed.
</details>

<details>
<summary><b>The comparison says something is missing, but I built it.</b></summary>

If you built it since the last update, say "update the floorplan". Otherwise it's probably under another name or address: ask your AI to change `floorplan/plan.json` to match.
</details>

<details>
<summary><b>Can I rename things on the map?</b></summary>

Yes. Ask ("rename 'Main server' to 'Shop API' on the floorplan") or edit the files in `floorplan/` yourself. Your edits are kept on every update.
</details>

<details>
<summary><b>Does it work with several repos, or a monorepo?</b></summary>

Yes. Point it at a monorepo, part of one, or a folder that holds several repos. It finds each one and connects them.
</details>

<details>
<summary><b>Do I need the Claude Code CLI?</b></summary>

Not for the map. The Ask bar uses the Claude Code CLI or Codex to read your code; the Codex app already includes what it needs. See [Troubleshooting](docs/troubleshooting.md).
</details>

## Contributing

Pull requests are welcome. Start with [CONTRIBUTING.md](CONTRIBUTING.md) and [Developing Floorplan](docs/development.md).

## License and credit

[MIT](LICENSE). Floorplan was created by [Hayden Smith](https://github.com/haydenschmitty), © 2026. This version is maintained by [Fringles](https://github.com/fringles-git).
