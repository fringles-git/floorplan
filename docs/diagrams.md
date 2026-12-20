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
| `erd` | Database tables, columns, keys and cardinality | Next |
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
