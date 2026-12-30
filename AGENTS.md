# Agent Instructions

## Git

Work on a feature branch. You may commit, push the feature branch, and create
or update its GitHub PR without asking.

You may merge branches into feature or integration branches. Ask first before
merging into `main`, pushing to `main`, rebasing, resetting, force-pushing, or
otherwise rewriting Git history.

## Testing

### 1. Test behavior a user or an attacker could observe
A test earns its place by failing when the product breaks. Before writing one,
name the bug it would catch. If you cannot, do not write it.

### 2. Never assert a constant against its own literal
`assert.equal(MAX_ATTEMPTS, 3)` cannot fail for any reason that matters.
Assert what the constant *causes*: the 4th attempt is rejected.

### 3. A fake must enforce every rule the real dependency enforces
If a fake DB ignores the `created_at >= $3` filter, the test proves nothing
about the time window. Make the fake fail the way production fails.

### 4. Prefer the controller boundary to the mocked component
Drive controllers with a fake `req`/`res` and an injected `db`, as in
`journalEntries.controller.test.js`. Services take `db = pool` so tests can pass a
fake. New services must keep that seam.

### 5. Assert outcomes, not mock calls
`expect(navigate).toHaveBeenCalled()` passes when the request went to the wrong
endpoint. Assert the rendered result or the request that was actually sent.

### 6. Every user-owned resource needs a cross-user test
For each protected route: user A must not read, update, or delete user B's row.

### 7. Do not test prompt wording or static data contents
Asserting a template literal contains its own substrings, or that an array has
11 items, is maintenance cost with no risk reduction. Test the branch that
selects the prompt, not the prose.

### 8. Coverage percentage is not a goal
An untested `requireAuth` matters more than a hundred covered format helpers.

## TDD is mandatory

Every change follows **failing test first → implement → verify**:
1. Write the test(s) that capture the desired behavior and watch them **fail** (red).
2. Implement the minimum to make them pass.
3. Run the relevant lint and test commands and confirm they pass.

Don't write implementation before a failing test exists. When fixing a bug, reproduce it with a
failing test first.

## Verify before claiming "done"

Never report something as working without running it. "Done" means the relevant commands in the Commands section passed, and user-facing flows were smoke-tested in the running app. If a command failed or a step was skipped, say so plainly with the output.

## Commands

There is no root script runner. Run package scripts inside each package:

- In `frontend/` and `backend/`: `npm run lint`, `npm run test`
- In `frontend/` only: `npm run build`
- At the root, for `.github/scripts/`: `node --test ".github/scripts/*.test.js"`

## Workflow

Before implementing, read the files you will change and their nearest tests.
Restate the plan's acceptance criteria as observable behavior: the success path,
plus whichever of error, empty, loading, auth, or persistence states actually
apply.

Extend existing modules. Reuse existing providers, transport, and components.
Keep the diff to the requested scope. Add tests for new business rules and
real regression risk. Explain any architecture deviation before writing it.

After implementing, run the commands above. Review your own diff for scope
creep, debug leftovers, committed `.env` or generated files, and secrets.
Smoke-test each acceptance criterion in the running app.

Report what changed, what you verified, what you did NOT verify, and any
migration or env step.

Commit verified changes with a descriptive message. Ask before deploying.
When a ticket's implementation passes review, write the PR body with the `pr` skill.

## Owner review

Before a PR is ready, a fresh session or subagent that did not write the code
reviews the diff against its issue. Flag a change for the owner when any of
these is true:

- A query reads or writes user-owned rows without filtering by `req.user.id`,
  or a protected route has no cross-user test.
- User content is sent somewhere new: a model provider, a log, an email, a
  public page.
- A new endpoint is public, or a new model call has no rate limit.
- Existing behavior changes in a way the issue did not ask for.
- The change cannot be undone by reverting the PR.
- The reviewer is unsure whether one of these applies.

Do not flag style, naming, or anything fixed during review.

The PR body has an `## Owner attention` section. Write `None` or, for each
flag: the file, what could go wrong in plain language, how to undo it, and the
decision needed. Never remove a flag because the author disagrees with it.

The `Owner review` check lists the files the owner must read, and `Owner read` waits
for the owner's approval. Agents never approve, reject or bypass it, and never change
the `owner-read` environment.

## Preferences

- Write code, comments, prompts, docs, and new developer-facing strings in
  English. User-facing product copy may remain in Spanish when that is an
  intentional product choice; keep those strings in UI/copy layers, not in
  prompts, comments, or backend logic.
- Write a comment only when the code cannot say it: a non-obvious reason, a
  constraint, or a trap. Do not restate what the code does, describe
  parameters a name already explains, or narrate changes.
- Do not introduce a dependency unless its long-term value clearly outweighs
  its maintenance cost.
- Do not add or edit ADRs in `docs/adr/` unless the user asks.
- My questions are literal: answer them; don't treat them as indirect requests to change course.

## Issue pipeline

Every issue moves through Matt Pocock's skills, one per stage:

1. **Grill**: `grilling` + `domain-modeling`, with the owner present.
2. **Spec**: `/to-spec`, then **tickets**: `/to-tickets`. The tickets come out
   `ready-for-agent`.
3. **Build**: `/implement-spec` for a spec with tickets (one integration branch,
   one PR); `/implement` for a standalone issue. Both build with `tdd` and close
   with `code-review`.
4. **PR**: `pr` writes the body. The PR body includes the `code-review` findings
   and what was fixed.

**Fast lane.** An issue skips stages 1–2 when it is already a spec: observable
acceptance criteria, scope, and no product decision left open (#181 is the
model). Technical issues often qualify. Label it `ready-for-agent` and build it
with `/implement`. If any open question is a product decision, it goes to grilling.

`to-spec`, `to-tickets`, `implement` and `implement-spec` run only when a person
types the command; the Skill tool refuses them. In an attended session, ask the
owner to type the command. In an unattended run, read the skill's `SKILL.md`
under `~/.claude/plugins/cache/*/mattpocock-skills/*/skills/engineering/` and
follow it step by step. `grilling`, `domain-modeling`, `tdd`, `code-review` and
`pr` load through the Skill tool.

## Agent skills

### Issue tracker

Issues and specs live in GitHub Issues for this repo. See `docs/agents/issue-tracker.md`.

### Triage labels

Default five-role vocabulary (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
