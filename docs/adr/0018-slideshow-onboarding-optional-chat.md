---
status: accepted
date: 2026-10-19
---

# Quick slideshow onboarding for both modules; the guided chat becomes optional

**Decision:**  
Each module now opens with a short first-visit slideshow (`OnboardingSlideshow`). Tales welcomes the user, then a few slides show the module's main features with short clips recorded from the real app and one-line descriptions, so the whole tour takes under a minute. The journaling tour covers writing, History, Summary and Meditations. The education tour covers the article, the audio course, the exercises, the thoughts tests, unlocking sessions and the secret characters, and ends by offering the long guided chat with Tales at `/onboarding`. That chat is now optional and opens with a short "Detox Mental" title instead of the previous 14-second intro. Each tour is shown once per browser (`journalOnboardingSeen`, `courseOnboardingSeen`), and a "?" button on the module page replays it.

**Why this option was chosen:**  
After receiving feedback from several users, it was clear that the previous onboarding was too long for a first-time visitor. People found it interesting, but it had too much text, and they were not willing to spend a few minutes going through it before getting into the course. The slideshows let a new visitor quickly see what each module is about, and those who want more can still take the guided chat.

**Why this revisits [ADR-0002](./0002-onboarding-route-gate.md) and [ADR-0010](./0010-split-educational-and-journaling-modules.md):**  
Those entries made onboarding a precondition for the educational module. A mandatory multi-minute chat was what made first visits stall, so the gate is removed and the long onboarding becomes an option.

**Downsides (accepted):**  
- The recorded clips (about 1 MB per device set in each module) must be re-recorded when the screens they show change.
- "Seen" is stored per browser, not per account, so a user on a new device sees the tour again.
