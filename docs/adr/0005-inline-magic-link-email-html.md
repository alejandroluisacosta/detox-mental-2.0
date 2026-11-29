---
status: accepted
date: 2026-04-04
---

# Magic link email HTML kept inline in the backend

**Decision:**  
Keep the **magic link email** as **HTML with inline styles** implemented in **`email.service.js`** (template strings), without separate template files or an email framework/inliner pipeline.

**Why this option was chosen:**  
Only **one** transactional email exists today, and it is **unlikely to change often**. Extracting templates or adding **MJML / inlining** would introduce **dependencies and build complexity** disproportionate to the need. Inline styles are the **norm for HTML email** because many clients ignore external or embedded stylesheets.

**Why obvious alternatives were deferred:**  
Separate `.html` files improve readability but still require **inlined CSS in the final payload** unless we add tooling. Revisit if the number of templates grows or marketing owns ongoing email design.
