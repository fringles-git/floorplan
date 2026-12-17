# Floorplan for OpenCode

OpenCode finds skills in a `skills/` folder, so there is nothing to configure: put this repository's `skills/floorplan` folder where OpenCode looks.

For one project, from your project's root (`<floorplan>` is where you cloned this repository):

```sh
mkdir -p .opencode/skills
cp -r <floorplan>/skills/floorplan .opencode/skills/floorplan
```

For every project, copy it to `~/.config/opencode/skills/floorplan` instead. Restart OpenCode, then ask it to "draw a floorplan of this codebase".

This is the same skill the Claude Code and Codex plugins use. It adds no hooks, no MCP servers and downloads nothing. To check a copy against a release, run `node tools/checksums.mjs --check <folder>`.
