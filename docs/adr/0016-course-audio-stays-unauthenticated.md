---
status: accepted
date: 2026-10-11
---

# Course audio files stay unauthenticated for now

**Decision:**  
`frontend/public/session_*.mp3` remain publicly fetchable by direct URL (no auth, no signed URL) even after session-unlock codes were moved server-side ([ADR-0015](./0015-server-side-session-unlock-codes.md)). This is the same class of problem (broken access control) and is **not fixed yet**, intentionally.

**Why this option was chosen:**  
There is currently no real demand for the course, so the cost of someone finding and downloading an unreleased session's audio is low, while fixing it properly (authenticated streaming or signed, expiring URLs instead of static files in `public/`) adds real backend complexity for no current payoff. This is a deliberate, written scope cut, not an oversight.

**Why obvious alternatives were rejected:**  
- **Fix it now alongside the unlock-code change:** Rejected to keep that change scoped to one access-control bug at a time (TDD-friendly, reviewable diff) and because the infra cost isn't justified yet.
- **Leave it undocumented:** Rejected — an unprotected, unauthenticated resource should never be silently "fine," even when the current risk is low. Revisit this before monetizing the course further or once it has real paying users.
