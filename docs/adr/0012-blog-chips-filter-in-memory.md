---
status: deprecated
date: 2026-09-16
---

# Blog category chips filter in memory, not via the API

**Decision:**  
Fetch the personal-blog article list **once** when `/alejandroluis/blog` is ready, keep it in the Blog page’s local React state, and apply category chips (`?category=`) as an in-memory filter. Do not send `GET /blog/posts?category=` (or refetch the admin list) when the reader changes a chip.

**Why this option was chosen:**  
The first blog implementation treated each chip as a new backend query. Smoke-testing that flow made it obvious those calls were too much for a small, already-loaded catalog: categorization is a client concern once the list is in the SPA. Local state on the index is enough because no other screen needs that list. Opening an article still loads by slug.

**Why obvious alternatives were rejected:**  
- **Keep per-chip API filters:** Extra latency and load for no product gain at this catalog size. The public `?category=` query can stay on the API unused by the index.  
- **Redux or a new `BlogPostsContext`:** Heavier than one page’s `useState`. Revisit only if the same list must survive Blog → article → Blog without a second fetch, or be shared with the composer.  
- **Reuse `AuthContext` / `LocaleContext`:** Those providers own session and copy, not blog posts.

**Later update (2026-10-23): the blog moved out of Detox Mental.**  
Following feedback from a trusted tech recruiter, the blog now lives on its own domain: its articles are valuable, but their scope goes beyond Detox Mental. It moved to [alejandroluis.com](https://www.alejandroluis.com) (repo `alejandroluisacosta/blog`), where all published posts are available, and the new site links back to Detox Mental (for example, from a section on its home page). Since the blog had no audience yet, it starts fresh on the new domain: the `/alejandroluis` routes were removed without redirects, the blog code was deleted from this repo, and `020_drop_blog_posts.sql` drops the table. This decision no longer applies to the app.
