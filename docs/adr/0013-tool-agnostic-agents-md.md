---
status: accepted
date: 2026-09-24
---

# Tool-agnostic agent instructions in AGENTS.md

**Decision:**  
Move agent documentation and conventions out of `.cursor/` into three plain `AGENTS.md` files: one at the repo root, one in `frontend/`, and one in `backend/`. Delete the duplicated Cursor rule files that previously injected the same text.

**Why this option was chosen:**  
The goal of this update was to make the development of the project **tool-agnostic**, allowing me to use either Cursor, Claude Code, Codex, and similar tools—all of which load `AGENTS.md` automatically. Collapsing the scattered `.cursor/rules` and workflow docs into three files gives a single source of predefined instructions that works across tools without Cursor-specific duplication.

**Why obvious alternatives were rejected:**  
- **Keep conventions only in `.cursor/rules`:** Ties instructions to Cursor; other agents would miss them or need a separate copy.  
- **Symlinks or per-tool files (`CLAUDE.md`, etc.):** More surface area to keep in sync; one canonical file per scope is enough.
