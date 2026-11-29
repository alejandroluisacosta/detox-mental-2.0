---
status: accepted
date: 2026-08-01
---

# Weekly journal summary: on-demand generation, not cron

**Decision:**  
Generate the weekly journal reflection **on user click** during a limited Sunday window, persist **one row per user per ISO week**, and produce **summary + best quote + Socratic prompt in a single LLM call**. Summaries must not use clinical language, mood scores, or diagnosis-like framing.

**Why this option was chosen:**  
- The product goal is a **ritual** (user is present), not a batch report emailed into the void.
- The repo has **no job runner / Vercel cron** today; on-demand fits the current Express-on-Vercel model.
- One HF `chatCompletion` keeps us closer to the **20s `maxDuration`** budget than three sequential calls.
- Persisting the result makes re-opening the page cheap and prevents repeat spend / prompt drift for the same week.

**Why obvious alternatives were rejected:**  
- **Cron / precompute for every user:** Requires new infra and pays for users who never open the summary.
- **Three separate model calls (one per section):** Simpler prompts, but higher latency and timeout risk on Vercel.
- **Client-only window gate (like promo):** Fine for UX copy, insufficient for creation authorization; server must enforce.
- **Regenerate freely:** Undermines the “once a week” scarcity and increases cost/abuse surface.

**What would trigger revisiting:**  
Persistent timeouts, desire for push/email reminders, or a multi-week archive/compare product surface.

**Updated 2026-09-02:** The Sunday window and “regenerate freely is rejected” parts of this decision are superseded by the 2026-09-02 update in [ADR-0009](./0009-summary-gating-in-spa-with-upsert.md). On-demand generation, one row per ISO week, and a single LLM call still stand.
