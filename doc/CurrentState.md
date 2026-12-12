# Current State

> Quick snapshot of where the prototype is. Full spec: [Project-talk-it-through.md](Project-talk-it-through.md).
> Update this file after every milestone (together with the Status tracker in the spec).

**Last updated:** 2026-12-12

---

## 🟨 Now

**M1: Skeleton, config, MongoDB connection (code done; waiting on Atlas check)**

Built:
- Next.js 16 (App Router, TypeScript) + Tailwind 4, set up by hand (no create-next-app)
- Fonts: Inter + Noto Sans Bengali (`next/font`); mobile-first layout shell (max 480px)
- Theme colours from spec §10 in `app/globals.css` (`partner-a` teal, `partner-b` peach, `help` amber, `error` red)
- `.env.example` with all variables from spec §5.2
- `lib/db.ts`: one cached `MongoClient` on `globalThis`, `getDb()`, `getCollection()`, `pingDb()`
- `GET /api/health`: `{ db: "ok" }` (200) or `{ db: "error" }` (503), with no error details
- `scripts/create-indexes.ts` (`npm run db:indexes`): auth indexes (§6.4), sessions, and a `purgeAfter` TTL on content collections (§8.3)

Checked:
- ✅ `tsc --noEmit` and `next build` pass
- ✅ `npm run dev` serves `/`; `/api/health` returns 503 `{ db: "error" }` when there's no DB
- ✅ `.env` inline comments parse correctly; the index script fails clearly without a URI
- ⬜ `/api/health` returns `{ db: "ok" }` against Atlas **(needs the real `MONGODB_URI`)**

To finish M1:
1. `cp .env.example .env.local` and set `MONGODB_URI` (Atlas M0). In Atlas Network Access, allow your IP.
2. `npm run dev`, then open `http://localhost:3000/api/health` and expect `{"db":"ok"}`.
3. `npm run db:indexes`

## ✅ Done

| # | Milestone | Finished | Notes |
|---|---|---|---|
| Setup | `doc/`, `.gitignore`, root `CLAUDE.md`, `README.md` | 2026-12-12 | |

## ⏭️ Next

**M2: Credential auth, couple accounts, seed script**
- `couples`, `users`, `authSessions`, `loginAttempts`; `lib/auth.ts` with `requireUser()`
- Login, logout and me routes; login page; first-login consent screen
- `scripts/seed-couples.ts` writing a git-ignored `credentials/` CSV
- Single-device login; 5-failure lockout for 10 minutes
- New dependency: `bcryptjs` (already listed in spec §5.2)

## 📋 All milestones

| # | Milestone | Status |
|---|---|---|
| M1 | Skeleton, config, MongoDB connection | 🟨 in progress (Atlas check left) |
| M2 | Credential auth, couple accounts, seed script | ⬜ todo (next) |
| M3 | Waiting room and presence | ⬜ todo |
| M4 | Session state machine, sync, pause and leave | ⬜ todo |
| M5 | LLM layer and language fixtures | ⬜ todo |
| M6 | Core loop: tell, clarify, own summary, shared view | ⬜ todo |
| M7 | Options, recommendation, couple plan | ⬜ todo |
| M8 | Calm and safety: heat check, safety stop, help | ⬜ todo |
| M9 | Wrap-up: save, forget, delete, purge | ⬜ todo |
| M10 | Voice, plan-together mode, About-me notes | ⬜ todo |
| M11 | Research logging, micro-survey, CSV export | ⬜ todo |
| M12 | Polish and pilot checklist | ⬜ todo |

Legend: ⬜ todo · 🟨 in progress · ✅ done · ⛔ blocked

## 📝 Notes

- Node ≥ 22.18 is required (`.ts` scripts run directly with Node, no extra tool). Developed on Node 25.
- `package.json` has `"type": "module"`.
- `AGENTS.md` is created automatically by `next dev` (Next.js's notes for coding agents). Leave it; it comes back if deleted.

## ⚠️ Blockers / open items

- M1 can't be marked ✅ until the Atlas connection is checked (see "To finish M1").
- Open decisions D1–D6 (spec §13) are still with the team. D1 (enable Gemini billing) and D5 (verify help numbers) must be settled before the pilot.
