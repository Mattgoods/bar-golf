# Product

<!-- impeccable:product-schema 1 -->

> Draft from the repo and earlier conversations. Waiting on Matt to confirm or correct before treating it as settled.

## Platform

web

## Users
Matt and a small group of friends (about 5 players) playing bar golf on a night out. They use it on their own phones, standing in loud, dim bars, often a few drinks in. Matt is the commissioner: he sets up the course ahead of time and keeps the round honest during the night.

## Product Purpose
A phone-first live scorecard for a night of bar golf. Each player logs their own sips per hole, everyone sees the live leaderboard, and penalties are settled by group vote instead of arguments. Success means nobody has to keep score on paper, and the night's results and photos are there afterward.

## Positioning
Built for one specific friend group's house rules, not a generic party-game app: penalties need every other player's yes, the commissioner can override anything, and there is no account or sign-up, just a round code.

## Operating Context
- Course is set before the night: 6 bars, each with a drink, a par and an optional hazard (water or bunker), plus a penalty list.
- Players join with the round code and pick their name.
- A sip counts from the glass touching lips until it leaves.
- Scores refresh every few seconds; phones may die, so the commissioner can vote or enter scores for anyone.
- Photos per hole and a shared gallery.

## Capabilities and Constraints
- Next.js app on Vercel's free tier, with Upstash Redis for game state and Vercel Blob for photos; falls back to in-memory storage locally.
- Left out on purpose: partner checks, timers, a caddie, forfeits or awards, dress code.

## Evidence on Hand
No testimonials, stats or branding assets beyond the app icon (`app/icon.svg`). Don't invent any.

## Product Principles
1. One-handed and glanceable: readable in a dark bar by someone who's had a few.
2. Fair by consensus: the group decides penalties; the commissioner is the safety net.
3. Zero setup for players: a code and a name, nothing else.
4. Fun over features: anything that slows the night down stays out.
