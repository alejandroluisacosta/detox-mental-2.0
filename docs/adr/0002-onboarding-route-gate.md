---
status: superseded by ADR-0018
date: 2026-01-28
---

# Onboarding route gate as first-touch enforcement

**Decision:**  
Introduce a **global onboarding route gate** (`OnboardingGate`) that conditionally redirects users to the onboarding flow based on a persistent client-side flag (`localStorage`), instead of handling onboarding logic inside individual routes or components.

**Why this option was chosen:**  
Onboarding is a **cross-cutting concern** [affects many parts at once] that applies to the entire application, not to specific pages. Centralizing the logic in a route-level gate ensures:

- A **single source of truth** for onboarding state
- Consistent behavior across all current and future routes
- No duplication of conditional checks inside individual components
- Clear architectural intent: onboarding is a **precondition** for accessing the app

**Updated 2026-10-19 — reversed:**  
Based on the latest developments of the product, onboarding no longer wraps any route; it is optional for interested users. `OnboardingGate` was removed: the educational module is reachable directly, with `/course` as its entry point, and the guided chat with Tales at `/onboarding` is offered at the end of the course's short slideshow. See [ADR-0018](./0018-slideshow-onboarding-optional-chat.md).
