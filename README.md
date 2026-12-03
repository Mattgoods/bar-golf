# Bar Golf

A phone-first live scorecard for a night of bar golf (pub golf).

- The commissioner sets up the course: each bar's name, drink, par and hazard (water or bunker), plus the penalty list.
- Friends join with the round code and pick their name. Each phone enters its own sips per hole.
- Live leaderboard and scorecard, refreshed every few seconds.
- Penalties: anyone proposes one, and it only counts once every other player (not the one penalized) votes yes. One no throws it out. The commissioner can vote for anyone, force a result, fix scores, and manage players and the course.
- Photos per hole and a shared gallery.

## Running locally

```
npm install
npm run dev
```

Without database settings the app keeps everything in memory, which is fine for trying it out.

## Hosting on Vercel

1. Import this repo as a Vercel project.
2. Storage: add **Upstash for Redis** (free) from the Vercel Marketplace and connect it to the project. It sets `KV_REST_API_URL` and `KV_REST_API_TOKEN`.
3. Storage: add a **Blob** store and connect it to the project. It sets `BLOB_READ_WRITE_TOKEN`.
4. Redeploy.

## Tests

```
npm test
```
