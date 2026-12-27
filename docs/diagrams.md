# Diagrams

`build.mjs <root> --diagram <type>` draws one diagram of the map into `floorplan/diagram-<type>.html`: one offline file, no external requests, light and dark theme, readable when printed.

```bash
node <skill>/scripts/build.mjs <root> --diagram architecture
```

A diagram is drawn only from the map's `graph.json`. Nothing is re-scanned. The graph must pass the same contract check as the map before anything is drawn, and a failed check leaves the previous diagram in place. The same graph always gives the same bytes.

## Types

Archify defines ten diagram types. Floorplan follows the same list and adds each one as it is built:

| Type | Best for | Status |
|---|---|---|
| `architecture` | Parts, layers, endpoints, outside services, cycles, hubs and layer violations | Done |
| `sequence` | API calls, cache fallback, auth, async traces | Done |
| `erd` | Database tables, columns, keys and cardinality | Done |
| Workflow | CI/CD, approvals, tool calls, runbooks | Planned |
| Data Flow | Pipelines, lineage, PII, consumers | Planned |
| Lifecycle | States, retries, waits, terminal outcomes | Planned |
| Class | Classes, interfaces, members, type relationships | Planned |
| Tree | Single-parent hierarchies: modules, capability breakdowns | Planned |
| Timeline | When things happened: incident reviews, release histories | Planned |
| Waterfall | Where the time went in one request or agent run | Planned |

Asking for a type that is not built yet, or a name that is not in the list, prints the list of types and their status and writes nothing.

## Sequence

`--diagram sequence` draws one section per flow: each flow's steps in order as arrows between lifelines, one lifeline per part the flow touches. Flows come from the map's flows (architecture.json and flows saved from the map) and from each domain. Each lifeline links to its part in the map; each step shows its file and line, or its node id when it has no source line. The page lists up to 12 flows and 30 steps per flow; anything past that is counted.

## ERD

`--diagram erd` draws one box per database table, with its columns, types, primary, foreign and unique keys, and one line per foreign key. The line's ends show the cardinality: a fork for many rows, a bar for one, a circle and bar for zero or one. Each box links to the part of the map that declares the table, and the lists below give the file and line of every relation and table.

The tables come from the `dataModel` in `graph.json`, which the scan fills from:

- **SQL files**, schemas and migrations alike, Supabase's included. Migrations are replayed in file order (create, alter, rename, drop). Down migrations, temporary tables, function bodies, and test and example files are left out.
- **Drizzle, TypeORM, SQLAlchemy and Django models.** A table that SQL also declares is one box, drawn from the SQL.

A table that a foreign key names but nothing declares (Supabase's `auth.users`) has a dashed border. Files the map ignores add no tables. Names, types, keys and lines are kept; default values never are.

Not read: `.prisma` schemas (the SQL migrations Prisma generates are), other ORMs, columns a model inherits from a base class, and the join tables TypeORM and Django create by themselves for many-to-many fields. The reading is pattern-based, like the rest of the scan, so schemas built by running code can be missed.

With no tables, the page says "No data model found". The diagram shows up to 60 tables, the most linked first, and 14 columns per table, keys first; anything past that is counted.

## Architecture

The architecture diagram shows:

- **Parts** (the map's top-level parts) in dependency columns, starting from what calls the others. Outside services that start things lead; services that only receive are placed after them, the same order as the map's tour.
- **Dependencies** between parts, with HTTP calls dotted and dependencies that break a layer rule drawn dashed in red.
- **Dependency cycles** and **coupling hubs** from the Health findings the map already computes. Cycles are marked on their edges and boxes; hubs have a purple border.
- **Endpoints** listed under each part, with the file and line that declare them.
- **Layer rule violations** from `layerRules`, each with the source references that break the rule.

Each box links back to its part in the map, and each reference shows `file:line` or the node id.

## Credit

The diagram types come from [Archify](https://github.com/tt-a1i/archify) (Apache-2.0), which draws them for Claude Code and other agents. Floorplan takes the list of types and the idea of a one-page diagram from it; it does not reuse Archify's code or text, so no NOTICE entry is needed for this guide.
