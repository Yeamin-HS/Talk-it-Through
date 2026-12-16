# Current State

> Quick snapshot of where the prototype is. Full spec: [Project-talk-it-through.md](Project-talk-it-through.md).
> Update this file after every milestone (together with the Status tracker in the spec).

**Last updated:** 2026-12-14

---

## 🟨 Now

Nothing in progress. **M4 is done; M5 is next.** UI follows `design/DESIGN.md` + `design/screens/` (see "Design" below).

## ✅ Done

| # | Milestone | Finished | Notes |
|---|---|---|---|
| Setup | `doc/`, `.gitignore`, root `CLAUDE.md`, `README.md` | 2026-12-12 | |
| M1 | Skeleton, config, MongoDB connection | 2026-12-12 | See below |
| M2 | Credential auth, couple accounts, seed script | 2026-12-14 | See below |
| M3 | Waiting room and presence | 2026-12-14 | See below |
| M4 | State machine, sync, pause and leave | 2026-12-14 | See below |

**M1 details**
- Next.js 16 (App Router, TypeScript) + Tailwind 4, set up by hand (no create-next-app)
- Fonts: Inter + Noto Sans Bengali (`next/font`); mobile-first layout shell (max 480px)
- Theme colours from spec §10 in `app/globals.css` (`partner-a` teal, `partner-b` peach, `help` amber, `error` red)
- `.env.example` lists all variables from spec §5.2
- `lib/db.ts`: one cached `MongoClient` on `globalThis`, `getDb()`, `getCollection()`, `pingDb()`
- `GET /api/health`: `{ db: "ok" }` (200) or `{ db: "error" }` (503), with no error details
- `scripts/create-indexes.ts` (`npm run db:indexes`): auth indexes (§6.4), sessions, and a `purgeAfter` TTL on content collections (§8.3)

**M1 checks**
- ✅ `tsc --noEmit` and `next build` pass
- ✅ `/api/health` returns `{"db":"ok"}` against Atlas (MongoDB 8.0, db `talkitthrough`)
- ✅ `npm run db:indexes` created all indexes on Atlas
- ✅ With no DB, `/api/health` returns 503 and shows no error details
- ✅ Gemini API key works; all 4 model IDs exist (`gemini-3.8-flash`, `gemini-3.6-flash`, `gemini-transcribe-1`). This was checked with model lookup and countTokens only, so no generation quota was used.

**M2 details**
- New dependency: `bcryptjs` 3 (listed in spec §5.2; ships its own types)
- `lib/password.ts`: bcrypt (cost 12) hash/verify and readable passwords (`tulip-4827-river`). Has no `@/` imports, so scripts and tests can load it with plain Node.
- `lib/auth.ts`: `attemptLogin()` (lockout + single device), `getAuth()`, `requireUser()` for API routes (returns the user or a JSON error response), `requirePageUser()` for pages (redirects to `/login` or `/consent`), `toMe()`, and `findSessionForUser()` + `notFound()` for couple isolation (§6.1.3)
- Session token: 32 random bytes in the `tit_session` cookie (httpOnly, sameSite=lax, 14 days; `secure` when `NODE_ENV=production`). Only its HMAC-SHA256 (keyed by `SESSION_COOKIE_SECRET`) is stored.
- Single device: a new login marks the account's other `authSessions` `revokedAt` (kept until TTL), so the old phone sees "You were signed in on another device". Logging in as B in A's browser deletes A's session there.
- Lockout: 5 failures → `lockedUntil` +10 min. Unknown usernames are tracked the same way, and bcrypt always runs, so responses don't reveal which accounts exist. While locked, the user sees "Too many tries. Please wait 10 minutes" (not the "incorrect" message, so a correct password isn't reported as wrong).
- Routes: `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`, `POST /api/auth/consent`
- Pages: `/login` (show/hide, EN + BN), `/consent` (privacy promise §8.9/§8.10, 18+ and agree boxes, once per account), `/home` (placeholder: who you are + Sign out), `/` redirects
- API routes other than me/logout/consent will require consent (`requireUser()` returns 403 `consent_required`)
- `scripts/seed-couples.ts` (`npm run seed:couples -- --count 7 [--start 1]`, `--reset c03-b`): idempotent; appends to `credentials/couples-<date>.csv` (mode 600, git-ignored); never prints passwords. `--reset` also signs the user out everywhere and clears the lockout.
- `tsconfig.json`: added `allowImportingTsExtensions` so scripts/tests can import `../lib/password.ts`
- `SESSION_COOKIE_SECRET` generated in `.env.local` (62 chars)

**M2 checks** (`npm run test:auth` with the dev server running; uses a temporary couple C999 and removes it)
- ✅ `tsc --noEmit` and `next build` pass
- ✅ 10/10 auth tests pass against Atlas: no sign-up route; unknown user gets neutral 401; cookie flags; `/me` has no hash; token not stored in plain; login → consent → home gating; second device revokes first (`replaced`); B in A's browser replaces A; logout deletes the session; 5 failures lock for 10 min and unlock after; unknown usernames lock too; bcrypt-only hashes; `credentials/` git-ignored
- ✅ Seed script tested on a throwaway couple C990: create, re-run skips, `--reset`, seeded password logs in (case and spaces ignored). Test data and CSV removed; the DB currently has **no** couples.
- ✅ `c02-a` gets 404 on C01 session URLs: verified in M3 (`tests/waiting.test.ts`).

## 🎨 Design

**Source:** `design/DESIGN.md` (UI spec: tokens, components, layout shells, screen table §4) and `design/screens/` (`M01–M23.png` mobile, `W01–W23.png` web, `foundations.png`, `rationale.png`). These are frozen exports of the [Figma file](https://www.figma.com/design/ZKY50KQ1pVxn4l4EiXhNvh/Talk-it-through?node-id=4-4); use them instead of the Figma MCP (Starter-plan call limit). DESIGN.md decides looks only; the spec wins on any conflict. See the "UI rules" in `CLAUDE.md`.

**Aligned with DESIGN.md (2026-12-14)**
- `design/DESIGN.md` copied in unchanged; the 46 screen PNGs were cropped per frame (2×) from the section exports.
- Tokens (`app/globals.css`): added the **dark set** as a `.theme-dark` class (Pause screen only), `scrim`, and `text-bangla-lg` (16/26). Tailwind 4 keeps tokens in `@theme`, not `tailwind.config.ts`.
- Logo: the second circle is now **peach at 85%**, as DESIGN.md §3 says. The Figma export (and the PNGs) show it near-black; that looks like an unresolved colour in the export. **Confirm with the team.**
- Icons: the full Figma set at 24px is in `public/icons/*-24-ink.svg` (28 Lucide glyphs). `MaskIcon` colours any of them with a token. `lucide-react` (DESIGN.md §2) is **not** added; ask first.
- New shared components in `components/ui/` (all from DESIGN.md §2/§3): `TextArea` (teal 1.5px border for own writing), `OptionCard` (radio card), `AiMessage`, `SummaryCard` (FEELINGS/NEEDS, "Edited by"), `InsightBlock` (agree/differ/misunderstanding), `PartnerStatusRow`, `SegmentedControl`, `Toggle`, `PillButton`, `Sheet` (bottom sheet / 520 modal), `SessionControls`, `SessionBar` (mobile), `SessionSteps` (`StepProgress`, `SessionStepper` web rail), `WhoIsHere`, and **`SessionShell`** (mobile SessionBar + web header + 3 columns 240/600/280, px 48). `Note` now has the DESIGN.md default AI/Private wording.
- `/session/new` now uses `OptionCard` and `TextArea` (radius 14; the note box is teal as in M04).
- **`/dev/components`**: a development-only gallery of every component (404 in production). Checked at 390 and 1280 against `foundations.png`, M08, M10, M11, M13, M21 and W08 (web columns match W08 to the pixel).

**Done (2026-12-14)**
- Tokens: Figma colour variables and text styles in `app/globals.css` (`bg-surface`, `text-ink-2`, `bg-a-soft`, `text-display`, `text-caption`…). The M1 placeholder palette was replaced.
- `components/ui/`: `Button` (primary/secondary/quiet/ghost/danger), `Chip` (A/B/AI/Neutral/Private/OK/Help), `Note` (AI/Private/Help/Info), `Avatar`, `TextField`, `Card`, `Icon` + `IconWell`, `IconLink`, `Logo`, `WebHeader`
- SVGs exported from Figma in `public/icons/` (`<name>-<size>-<colour>.svg`, Figma size and colour baked in) and `public/brand/` (logo mark at 30 and 26 px). Download other icons and colours from the Figma "Icons" frame as later screens need them.
- Layout: mobile (390) by default, the web layout (1280) from `lg`. The 480 px wrapper in `app/layout.tsx` is gone; each page sets its width.
- Screens: `/login` (M01/W01), `/consent` (M02/W02), `/home` (M03/W03), and `/settings` (M21; header + account card with Log out only)
- Checked by rendering in headless Chrome at 390 and 1280 and comparing with the frames; `test:auth` still 10/10.

**Kept from the spec where Figma differs or is silent**
- Login: show/hide password button (§6.2); bilingual error messages; "signed in on another device" notice.
- Consent: one checkbox sends both `adult` and `agree`. "Read the full consent form" opens a panel with the Bangla version and the §8 points the summary leaves out (pause/leave, research export). The actual consent form is on paper/email from the team.
- Home: "Start a session" is disabled with "coming soon" until M3; partner presence ("Online now") comes in M3; Plan together / Quick check-in cards are not links yet (M10); "Saved by both of you" shows an empty state until M9 saves exist.
- Sign out moved from Home to Settings, as in the Figma flow (sliders button → Settings → Log out).

**M3 screens (2026-12-14):** M04/W04 New session, M05/W05 Waiting room, M06/W06 invite (on Home and on the session page). The Figma MCP hit the Starter plan's call limit after M05, so M04, M06 and W04–W06 were built from the saved node metadata plus the PNG exports in `~/Downloads/figma-Talk-it-through` (cropped per frame and compared). Differences:
- M04: "Help me word this gently" (AI note draft) is left out until M5. Topic icons are Figma glyphs drawn as CSS masks (`MaskIcon`) so they turn teal when selected and grey otherwise; Figma exported them in one colour only.
- The two-circle "pair" (M05) is drawn in code with the export's geometry, so it works whichever partner starts.
- M06's "Nusrat's phone" label is a prototype annotation; Home shows the greeting there. Cancelled notes ("can't join right now", "invite has closed") and the "You're both here" placeholder have no Figma frame yet.

**For later screens:** M04–M07 / W04–W07 → M3–M4; M08–M14 → M6–M7; M15–M17 → M7, M9, M11; M18–M20, M23 → M8; M21 → M10; M22 → M10. The `SessionBar/Mobile` component (6:75) is the in-room bar (Only you two, Help, Leave, Pause, step + presence).

**M3 details**
- `lib/presence.ts`: present = heartbeat in the last 20 s. Two heartbeats: app-wide (`presence` collection, from Home every 5 s) → "online"; in-session (`participants[].lastSeenAt`, session page every 10 s) → "here". Start needs both partners joined **and** here.
- `lib/session/machine.ts`: state list, `isOpen()`, topics, cancel reasons. Only `waiting → check_in | cancelled` so far; **M4 completes the table and guards**.
- `lib/session/store.ts`: `startSession`, `join`, `heartbeat`, `cancel`, `findOpenSession`, `refresh()`. Every change is a conditional update on the current state and bumps `version`. The 30-min timeout and auto-start are applied lazily by `refresh()` on every read (no background job needed on Vercel).
- One open session per couple: sessions carry `open: true` until cancelled/closed, with a **unique partial index** `{ coupleId }` where `open: true` (`npm run db:indexes`, already applied on Atlas). Racing starts return 409 with the existing id.
- Cancel / Not now / timeout: `state: cancelled`, `cancelReason`, and the note is `$unset` (no content kept).
- `lib/session/views.ts`: per-user `SessionView`, fields picked one by one. The partner's presence is only `offline | online | here`; no ids or timestamps are sent.
- `lib/session/route.ts`: `loadSession()` guard for every `/api/session/[id]/*` route (sign-in + consent + same couple, else 404).
- Routes: `POST /api/session/start`, `GET /api/session/[id]/state`, `POST …/heartbeat`, `POST …/join`, `POST …/action` (`cancel` | `not_now`), `POST /api/presence` (Home heartbeat + open session + partner online). `/state` always returns the full view; `?since=` is M4.
- Pages: `/session/new` (M04/W04), `/session/[id]` (waiting room M05/W05, invite for the partner who hasn't joined, cancelled notes, and a "You're both here" placeholder for `check_in` until M4). Home shows the invite (M06/W06) when the partner is waiting, "Online now" on the partner card, "Start a session" / "Back to the waiting room" / "Join the open session", and Plan together / Quick check-in start a session with that topic.
- Joining partner: login → **Join now** on Home = 2 taps to start (DR4 ≤ 4).

**M3 checks**
- ✅ `tsc --noEmit` and `next build` pass
- ✅ `npm test` (dev server running): 19/19 — 10 auth + 9 waiting room: presence states (offline → online), invite + note on B's Home, both at check_in < 3 s, no start when B joined then went offline before A was present (and it starts once both are back), Not now / Cancel / timeout → cancelled with the note removed, wrong-role cancel refused, one open session (incl. 3 racing starts), **another couple gets 404 on every session URL and API** (M2 check), input validation, sign-in required
- ✅ Two isolated headless Chrome profiles through the real UI (390 and 1280): A starts → waiting room "Not online yet" → B opens Home, A sees "Online · not joined yet" in < 1 s → B taps Join now → both show "You're both here" (A 1.7 s, B 0.8 s at 390; 1.4 s at 1280). Not now: A sees "Nusrat can't join right now" within 1 s. Screenshots compared with the Figma frames.
- Test data removed; the DB has no couples. Run `npm run seed:couples -- --count 2` for C01/C02 before trying it by hand.

**M4 details**
- `lib/session/machine.ts` (pure, no DB): all 14 states, the full transition table from §7.3, and a **guard** per gated move (both checked in / submitted / answered / confirmed / found it fair / asked for options / asked for a suggestion / agreed or skipped the plan / finished or 10-min timeout). `paused` resumes **only to `prevState`**, with both ready **and** present. Pause and safety stop are allowed from every active state (T3, §8.7). Also: timing constants (20 s present, 45 s notice, 2 min auto-pause, 30 min wait, 10 min wrap-up), `AUTO_ADVANCE` (check_in → telling for now; M6 adds more), `stepOf()` for the 6 steps. `isPresent` moved here (re-exported by `lib/presence.ts`).
- `lib/session/store.ts`: `refresh()` now applies every rule in a loop: waiting timeout/auto-start, **offline auto-pause after 2 min**, auto-advance, and **resume** when both are ready and here. Actions: `checkIn(rating, cooldown)`, `pause`, `leave` (active or paused → paused, kind `leave`), `ready`. Entering a pause records `prevState` and `pause {by, kind, at}` and clears everyone's "ready"; resuming clears them again.
- New stored fields: `participants[].checkIn {rating, at}`, `clarifiedAt`, `doneAt`; session `pause`, `planSkipped`, `wrapUpAt` (spec §7.4 updated).
- `/api/session/[id]/action`: `check_in` | `pause` | `leave` | `ready` (plus M3's `cancel` | `not_now`), validated with zod, refused with 409 in the wrong state. `/state?since=<version>` returns `{ unchanged, version, presence, away }` when nothing changed.
- View (`lib/session/views.ts`): `step`, `pause {byMe, kind, at, resumeTo}`, `me.checkIn` (own rating only), `me.ready`, `partner.checkedIn / ready / away`. **The partner's check-in rating is never sent** (only "checked in").
- UI: active states use `SessionShell` (mobile SessionBar; web header + stepper + WHO'S HERE rail). **Check-in (07)**: 1–5 tiles; the cool-down card shows only to whoever picked 4–5 ("Nusrat will pause with you"); partner row is status only; after Continue, "Waiting for Nusrat to check in". **Pause (18)**: dark tokens, breathing circle (in 4 s / out 6 s, off with reduced motion), 2:00 timer, ready states, I'm ready / Leave for now; labels "Paused by…", "Cool-down started by…", "…left for now", "…seems to be offline". Help sheet (support contacts, **numbers unverified: D5**) and Leave confirmation sheet. 45 s offline notice in the session. Steps after check-in show a "coming soon" placeholder until M6.

**M4 checks**
- ✅ `npm run test:machine`: 13/13 — every allowed transition passes with its gate met, every gated one fails without it, one partner alone never opens a gate, **all 149 other state pairs are rejected**, resume only to the previous state with both ready and present, pause/safety stop from every active state, wrap-up timeout, step mapping
- ✅ `tests/session.test.ts` (live server): 10/10 — check-in privacy (no rating in the partner's view) and auto-advance, validation and once-only, cool-down pause and resume, **either partner can pause and leave in all 9 active states and it resumes to the same state**, leave keeps the session open from Home, offline notice at 45 s and auto-pause at 2 min, resume blocked if a ready partner went away, wrong-state actions refused, `?since=`, another couple gets 404 on every action
- ✅ `npm test` 42/42 (machine 13 + auth 10 + waiting 9 + session 10); `tsc` and `next build` pass
- ✅ Two isolated browsers through the real UI at 390 and 1280: join → check-in (cool-down card only for the tense partner) → cool-down pause for both → both "I'm ready" → resumed → Pause → Leave (leaver goes Home, partner sees "Rafi left for now"). Compared with M07/W07 and M18.

## ⏭️ Next

**M5: LLM layer and language fixtures**
- `lib/llm/provider.ts` with **mock mode first** (`LLM_MOCK=true`, `lib/llm/mocks.ts`), model routing, daily budget (`llmUsage`), per-minute pacing, retry/fallback, logging without content (§9.2)
- Schemas + prompts: clarify, summarize_own, rewrite_own, shared_view, entry_check; local safety keyword screen (§9.3)
- Fixtures with `LLM_MOCK=false` in small batches (≤ 15 calls/day on the free tier)
- Done: with mock on, a whole flow makes zero Gemini calls; a simulated 429 shows the break message and recovers

## 📋 All milestones

| # | Milestone | Status |
|---|---|---|
| M1 | Skeleton, config, MongoDB connection | ✅ done |
| M2 | Credential auth, couple accounts, seed script | ✅ done |
| M3 | Waiting room and presence | ✅ done |
| M4 | Session state machine, sync, pause and leave | ✅ done |
| M5 | LLM layer and language fixtures | ⬜ todo (next) |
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
- Real secrets live only in `.env.local` (git-ignored). `.env.example` must keep placeholders only. (On 2026-12-14 `.env.example` was found to be a copy of `.env.local` with real secrets; it was restored to placeholders before any commit.)
- On Vercel, set `SESSION_COOKIE_SECRET` in the project's environment variables too.

## ⚠️ Blockers / open items

- `ADMIN_EXPORT_TOKEN` (needed for M11) is empty in `.env.local`.
- Consent and privacy wording (EN + BN) on `/consent` and `/login` should be reviewed by the team and matched to the paper consent form.
- Open decisions D1–D6 (spec §13) are still with the team. D1 (enable Gemini billing) and D5 (verify help numbers) must be settled before the pilot.
