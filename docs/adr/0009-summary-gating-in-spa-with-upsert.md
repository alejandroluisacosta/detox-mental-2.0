---
status: accepted
date: 2026-08-09
---

# Summary create gating moved to the SPA; POST upserts

**Decision:**  
`GET /auth/me/journal-summaries/current` returns raw `summary` + `window` + `entryCount`. The SPA derives create availability (including hiding summaries with `createdAt < window.opensAt` while the window is open). `POST /current` no longer returns `403`/`409`; it generates from the week’s entries and **upserts** (refreshing `created_at`). A temporary **Regenerar** button on the summary page calls the same POST for testing.

**Why this option was chosen:**  
- Mid-week test regenerations must not block the next Sunday create CTA.
- One POST path for create and regenerate keeps the backend a pure generator.
- Removing the Regenerar button later restores one-create-per-window UX without backend changes.

**Why this revisits [ADR-0008](./0008-on-demand-weekly-summary.md):**  
That decision required server-side window enforcement and rejected free regenerate. Product/testing needs temporarily override that; the SPA still presents the Sunday ritual. Re-add server `403`/`409` if abuse or cost becomes a problem.

**Operational implications (accepted):**  
An authenticated client can call POST outside the window (cost/abuse surface). Acceptable while Regenerar exists for testing.

**Updated 2026-09-02 — reversed:**  
Daily use made the Sunday window a pain: summaries were wanted before the weekend, and stretching or moving the window was technically complex. The window is gone, so there is nothing for the SPA to derive from a clock. `GET /current` now returns a `quota` block instead of `window`, and `POST /current` enforces a hard limit of 2 generations per ISO week server-side (`429` on the third), restoring the server-side enforcement this entry had waived. The temporary Regenerar button became the product’s second generation, so the create/regenerate limit is now a real product rule; a quota that costs LLM spend cannot be enforced by the client; and the staleness heuristic (`createdAt < window.opensAt`) has no meaning without a window.
