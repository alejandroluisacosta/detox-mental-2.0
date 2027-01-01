---
status: accepted
date: 2027-01-01
---

# One backend entry point: the Express app on Vercel

**Decision:**  
The backend has **one entry point**, the Express app in `backend/src/index.js`, deployed as a Vercel function. Every endpoint, including the onboarding chat (`POST /chat`), goes through it, and endpoints stay **stateless**.

**Why this option was chosen:**  
An Express app is itself a `(req, res)` handler. What cannot run on Vercel is `app.listen()`, and `src/index.js` skips it there. All other production routes already run this way. With a single entry point, local development runs the same code as production, and validation, CORS and errors are defined once.

**Why this supersedes [ADR-0001](./0001-serverless-handler-for-vercel.md):**  
That decision assumed Express could not run on Vercel, so the chat got its own handler, `backend/api/chat.js`. The two paths had to be kept in sync by hand, and they drifted. What ADR-0001 got right still holds: function instances keep no memory between requests, so the client sends `sessionState` and receives the new state.

**Why obvious alternatives were rejected:**  
- **Keep both entry points and share more code:** CORS and method handling would still exist twice, and local development would still not run the production path.  
- **Move every route to its own Vercel function:** Rewrites working routes and middleware for no benefit at this size.

**Downsides (accepted):**
- The chat shares the Express function's `maxDuration` and cold start with the rest of the API.
- `backend/api/chat.js` must remain until production's `VITE_CHAT_API_URL` points at `/chat`. Deleting it earlier breaks the onboarding chat.
