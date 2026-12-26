# Current State

> Quick snapshot of where the prototype is. Full spec: [Project-talk-it-through.md](Project-talk-it-through.md).
> Update this file after every milestone (together with the Status tracker in the spec).

**Last updated:** 2026-12-26

---

## 🟨 Now

**M12 (polish and pilot checklist) is in progress.**
- Done (2026-12-19): [PILOT_CHECKLIST.md](PILOT_CHECKLIST.md), first written for the free Gemini tier; updated 2026-12-24 for OpenRouter (no daily quota limit; credits are the limit).
- Done (2026-12-19): 3 pilot couples, **C81–C83**, seeded. Their passwords are in `credentials/couples-2026-12-19.csv`. The study keeps `C01` onward, so pilot data stays separate, and `C90` is the team's demo couple.
- Still to do: error states on every screen, the 3G throttle test, and checking that polling resumes after a network drop.
- Notifications are already Low by default, and the anti-dependency note is already shown (DR10).
- Done (2026-12-23): **Leave now ends the session (T3 changed at the team's request).** Leave, in the session bar and on the Pause screen, ends the session for both, from any active or paused state. An optional **Keep the summary and plan** toggle is off by default and appears only once something shared exists. Without it, the session closes and all content is purged; the partner sees "X left the session". With it, the partner gets wrap-up with that note and the leaver's "save" choice, and it's kept only if they choose it too (§8.3). Wrap-up still closes itself after 10 minutes. Once a partner has left, Pause is hidden and refused, and "Delete for both" is hidden. `leave` event: `{ during, keep }`. Code: `lib/session/machine.ts` (→ closed / → wrap_up via `left`), `leave()` in `lib/session/store.ts`, `LeaveSheet`, `WrapUp`, `PauseScreen`. `machine.test.ts` 17/17, `session.test.ts` 12/12, `npm test` 118/118. Leave sheet, partner wrap-up and partner ended screen checked at 390 and 1280. **Note for the paper:** T3 now differs from the paper's "pause, not a hard end".
- Done (2026-12-26): **Up to 10 questions, in three rounds (team request, spec §7.3).** The facilitator asks each partner 3 questions, then asks the couple if they want more; 3 more, then asks again; the last 4, then the summaries as before. As before, more questions need **both** taps and one "Go to our summaries" moves both on. 10 each at most (was 2 + 3).
  - Partners can be a round apart: a quick "no" waits until the other has answered the round they both asked for.
  - AI calls: 11, or 15 / 19 with one / two extra rounds. Ten questions make a session noticeably longer; watch this in the pilot.
  - Code: `QUESTION_ROUNDS = [3, 3, 4]`, `roundDue()` and `questionsDone()` in `machine.ts`; `moreQuestions()` in `store.ts`; `clarify_more` gets a `count`; `Clarifying.tsx`. Fields `moreYes` / `noMore` / `moreRounds` replace `wantsMore` / `moreCount`. The `more_questions` event also logs `offer` (1 or 2). Deploy when no couple is in the middle of the questions step.
- Done (2026-12-26): **Log in by name, forgotten password, change name (team request, spec §6.1.9–§6.1.11).**
  - **Login:** the given username or the chosen name, with one shared lockout. Names are now unique in the whole study (ignoring case), because with no password rules two people with the same name and password could open each other's sessions.
  - **`/forgot`** (linked from login and from Change name): the given username and given password allow a new password. Setup now keeps the given password's hash (`users.givenPasswordHash`) for this. Whoever holds the given password can therefore reset that account.
  - **Settings → Change name** asks for the current password. Accounts without a name (C81–C83) see "Add a name".
  - **To do on the study database, once, before or right after deploying:** `npm run db:indexes` (unique names) and `npm run seed:couples -- --backfill-given` (lets accounts set up earlier, e.g. `c3b`, `c8a`, `c8b`, C81–C83 and C90, use `/forgot`). Anyone who does the first-login setup on the old deployed version also needs the backfill, so run it after the deploy, or again.
  - Code: `checkPassword()`, `attemptLogin()`, `resetPassword()`, `changeName()` in `lib/auth.ts`; `app/forgot/`, `app/settings/NameForm.tsx`, `components/ui/ShowPassword.tsx`, `POST /api/auth/reset`, `POST /api/auth/name`. Also fixed: in Bangla, both login fields had the same id, so tapping a label could focus the wrong field.
  - Checked: `auth.test.ts` 15 tests (4 new; the shared-name one is skipped once the unique index exists, and passes without it); every other test file in mock mode; `npm run build`; setup → login by name → change name → forgot → login walked through at 390 and 1280.
  - Known flaky test (was so before this change, about 1 run in 4): "the local keyword screen still stops the session" in `safety.test.ts` reads the `safety_stop` event before the server has written it. The app itself is fine.
  - **Design:** none of this has a Figma frame. `/forgot` is laid out like `/setup`; Change name sits in the Settings account card. The new Bangla lines need a native speaker's check.
- Done (2026-12-26): **At most 12 sessions in total per couple (team request, spec §7.1).** Only sessions both partners joined count. The server refuses the 13th (403 `session_limit`, logged), and the start buttons on Home open a pop-up with the team's words; opening `/session/new` directly shows it too. `npm run sessions:limit` lists the counts, raises one couple's limit (`--couple C01 --limit 15`) or resets the count (`--reset`). **All couples were reset to 0 on 2026-12-26**; no session or survey was deleted. The limit works on the live site only after a deploy.
  - Code: `lib/session/limit.ts`, `sessionLimitReached()` in `store.ts`, `components/session/SessionLimit.tsx`, `scripts/session-limit.ts`; new fields `couples.sessionLimit` / `sessionsCountFrom`.
  - Checked: a new test in `waiting.test.ts`, the other test files in mock mode, and the pop-up at 390 and 1280. **Design:** the pop-up has no Figma frame; it uses the shared `Sheet`.
- Done (2026-12-25): **Study accounts and first-login setup (team request).**
  - **8 study couples, C01–C08**, seeded as `c1a`, `c1b` … `c8b`. Passwords are in `credentials/couples-2026-12-24.csv` (the file name uses the UTC date). **They work only on a version that has `/setup`, so deploy before handing them out.**
  - First login: given username and password → `/setup` (name and new password) → signed out → log in with the same username and the new password → consent → Home. Rules in spec §6.1.9; D3 and D4 are decided. Older accounts (C81–C83, C90, C901) are unaffected.
  - Code: `lib/account.ts` (name and password rules), `finishSetup()` and the `mustSetup` gate in `lib/auth.ts`, `app/setup/`, `app/api/auth/setup`. The session header shows the name only; Home and Settings still show the username too, so people remember their login.
  - Fixed: on phones, `MobileDoodles` kept a short page as tall as the long page before it (seen from login to `/setup`).
  - Checked: auth 11, waiting 9, session 13, research 4, settings 3; `npm run build`; both partners walked through at 390 and 1280. **Design:** `/setup` has no Figma frame; it is laid out like Consent (02). The new Bangla lines need a native speaker's check.
- Done (2026-12-25): **Language, options for every topic, and a full saved session (team request).**
  - **Language (DR8 changed):** the facilitator's questions and "Help me put this into words" answer in the language the partner wrote in: English, Bangla script or Banglish. `lib/llm/language.ts` decides, because the model did not mirror reliably. Settings: "Mixed" is now "As I write"; a fixed choice still wins. Summaries, the shared view, options, the suggestion and "where your ideas meet" are always in English. **Note for the paper:** a partner now checks an English summary of what they wrote in Bangla; "Edit myself" still lets them use their own words.
  - **Options:** now offered in plan-together mode too (built from where the ideas meet, never the private lists), and still while planning. Before, one partner tapping "Write our own plan" took the options away from both. Both taps are still needed (T2). New transition `planning → options_shown`, once per session.
  - **Saved session:** shows everything both saw, in numbered parts: how you each saw it, what you found together, the options (and suggestion), what you decided. A joint save now also keeps `optionSets` (§7.4); private words are still deleted. The wrap-up and Leave texts say what is kept. Sessions saved before this have no options to show.
  - Checked: all 14 test files in mock mode, live prompts in the three languages (fictional text), and the screens at 390 and 1280. **Design:** no Figma frames for the saved session parts or the extra "Show options" cards.
- Done (2026-12-25): **A pause ends by itself after 2 minutes (team request).** When the timer runs out, both partners go back to the step they paused on, without tapping "I'm ready". Both tapping it still resumes sooner. This applies to every kind of pause. If a partner is offline when the timer ends, the session resumes as soon as they are back. Code: `pauseOver` and `resumeGuard` in `machine.ts`, `PauseScreen.tsx`. The `resume` event has a new `auto` flag.
- Done (2026-12-25): **More questions from the facilitator (team request).** The first round now aims for 2 questions each. After it, both partners see "Would you like more questions?". If **both** tap **Ask us more questions**, the AI asks each up to 3 more (5 at most each); one **Go to our summaries** moves both on. The offer comes once, and a yes can be taken back until the partner says yes too. Context: the new `clarify_more` step gets that partner's whole side and all their earlier questions and answers (never the partner's), and `summarize_own` uses every answer.
  - Changed: summaries are written only from `reviewing_own` on (before, as soon as one partner had answered), so they can't miss follow-up answers. `telling → reviewing_own` is gone: a session always passes through clarifying, so the offer always appears. AI calls: up to 15 with more questions (11 without).
  - Code: `moreQuestions()` in `store.ts`, `clarify_more` in `ai.ts` / `prompts` / `schemas.ts`, the guard in `machine.ts`, `Clarifying.tsx`. Action `more_questions { yes }`; event `more_questions {yes}`. The partner sees only that you tapped yes.
  - Checked: tests in mock mode, 2 live prompt runs (fictional text, 5 questions each), and the screens at 390 and 1280. **Design:** the offer has no Figma frame; it reuses the both-tap card of screen 13. **Known:** the live model answered a Bangla-script side in Banglish; review this in the fixture batch.
  - `core.test.ts` checks that `llmUsage` is untouched, so it fails if a pilot couple uses the live app (same database) at that moment. Rerun it then.
- Done (2026-12-24): **Micro-survey (screen 17) has no Skip button.** All five ratings are needed to submit. The ratings and the optional comment were already stored in `surveys` (no TTL) and exported by `GET /api/admin/export?table=surveys`, so no storage change was needed. The server still accepts `survey_skip` (older clients, tests). Note: a session ended by Leave without keeping anything gives no survey, because the survey follows Finish.
- Done (2026-12-24): **Gemini removed; OpenRouter is the only AI provider.** `lib/llm/provider.ts` has one transport (OpenRouter over plain `fetch`); the `LLM_PROVIDER` switch, all `GEMINI_*` settings, `LLM_DAILY_BUDGET` / `LLM_RPM` / `LLM_TRANSCRIBE_*` and the `@google/genai` package are gone. Settings: `OPENROUTER_API_KEY`, `OPENROUTER_MODEL` (now `openai/gpt-oss-120b`), optional `OPENROUTER_FALLBACK_MODEL` / `OPENROUTER_CHECK_MODEL` / `OPENROUTER_REASONING_EFFORT`, `LLM_OPENROUTER_DAILY_BUDGET`, `LLM_OPENROUTER_RPM`, `LLM_QUOTA_RESET_UTC`. **Voice is off** (DR4 limitation): the model is text-only, so the transcribe step, `/api/session/[id]/transcribe`, `VoiceButton` and `voice.test.ts` were removed, and screen 08 has typing only. The consent screen and first-run notice now name OpenRouter (EN + BN; **the Bangla should be checked by a native speaker**). Live check on the real key: valid; `entry_check` and `clarify` in Banglish returned schema-valid JSON in about 3 s. Tests (mock mode): `npm test` 112/113, and the one failure (a waiting-room timing flake in `safety.test.ts`) passed on rerun, 7/7. **Run tests only with `LLM_MOCK=true`**: with `false` they make real, paid calls and fail. Older notes below that mention Gemini or voice are history.
- Done (2026-12-23): **LLM plan B (§9.4).** The Gemini free-tier limit was reached, so `LLM_PROVIDER=openrouter` now sends every text step to an OpenRouter model (`OPENROUTER_MODEL`, e.g. `openai/gpt-oss-20b`, paid). It uses plain `fetch` (no new dependency), JSON-schema output and `data_collection: "deny"`, and has its own cap (`LLM_OPENROUTER_DAILY_BUDGET`, default 500; `LLM_OPENROUTER_RPM`, default 20). Voice transcription stays on Gemini because gpt-oss-20b is text-only. `llm.test.ts` 14/14. **Still to do:** rerun the language fixtures with `npm run fixtures -- --real` (Banglish quality may drop), and decide the wording of the consent and first-run notice (§8.9). It still says "Google Gemini", but text now goes to OpenRouter.

M11 is done: every §11 event is logged (no content), and the research team can download events and surveys as CSV. UI follows `design/DESIGN.md` + `design/screens/` (see "Design" below).

## ✅ Done

| # | Milestone | Finished | Notes |
|---|---|---|---|
| Setup | `doc/`, `.gitignore`, root `CLAUDE.md`, `README.md` | 2026-12-12 | |
| M1 | Skeleton, config, MongoDB connection | 2026-12-12 | See below |
| M2 | Credential auth, couple accounts, seed script | 2026-12-14 | See below |
| M3 | Waiting room and presence | 2026-12-14 | See below |
| M4 | State machine, sync, pause and leave | 2026-12-14 | See below |
| M5 | LLM layer and language fixtures | 2026-12-17 | See below |
| M6 | Core loop: tell, clarify, own summary, shared view | 2026-12-17 | See below |
| M7 | Options, recommendation, couple plan | 2026-12-17 | See below |
| M8 | Calm and safety: heat check, safety stop, help | 2026-12-17 | See below |
| M9 | Wrap-up: save, forget, delete, purge | 2026-12-17 | See below (survey and memory: 2026-12-18) |
| M10 | Voice, plan-together mode, About-me notes, settings | 2026-12-18 | See below |
| M11 | Research logging, CSV export | 2026-12-18 | See below (plus the shared-plan typing fix) |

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
- `scripts/seed-couples.ts` (`npm run seed:couples -- --count 7 [--start 1]`, `--reset c3b`): idempotent; appends to `credentials/couples-<date>.csv` (mode 600, git-ignored); never prints passwords. `--reset` also signs the user out everywhere and clears the lockout.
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

**Background doodles (2026-12-18, requested by the team): differences from the design**
- Every screen except login has a decorative background: faint paper grain, soft doodles (speech bubbles, a mended heart, a pinky promise, teacups, a vine that draws in once, puzzle pieces, birds, a letter, a sunrise, two people walking, the moon, a padlock) and dashed kantha-stitch lines. It comes from the team's HTML reference; the Figma frames don't have it.
- `components/ui/DoodleBackground.tsx` is mounted once in `app/layout.tsx`. It is fixed behind everything (z -1), takes no clicks, is hidden from screen readers, and uses the tokens (a-soft / b-soft / ai-soft fills, ink-3 strokes). The CSS is in `globals.css`.
- **Web:** the reference's placements, in the gutters and the open area at the bottom. The speech bubbles are smaller below 2xl, so they stay clear of headings that start 80 px in. Gentle float, plus a 2–6 px pointer parallax.
- **Mobile:** a smaller set at the edges and the bottom, peeking out between cards. No parallax. (Replaced on 2026-12-19 by doodles placed only in the empty space between and under cards, see below.)
- **Reduced motion:** everything is still.
- **Not shown on:** the bottom of `/login` (since 2026-12-19 the front page shows the web gutter doodles but draws its own illustration row, so the bottom set is hidden there; no mobile doodles), the dark Pause screen (its own background covers them), and **the safety stop screens (19, 23)**. Those carry `data-hide-doodles`, because playful hearts and a couple holding hands would be out of place next to "you might not be safe". To add them back, remove that attribute in `SessionRoom.tsx`.

**Front page / login (2026-12-19, from the team's mockup): differences from the design**
- `/login` follows the team's new front-page mockup instead of M01/W01. It has:
  - a header with the logo and the tagline "a calm space for two", How it works / Privacy / Help, a "Private study" chip, an **EN / বাংলা** switch and the theme button;
  - on web, a teal intro card with a banner, the intro and the three promises on the left, and the login card on the right;
  - "How a session works": four steps, tap one to open it;
  - an illustration row in the doodle style, and a footer.
- On mobile (no mockup), the order is header, banner, **login card**, intro card, the steps (one column, opening like an accordion), the illustrations, then the footer. Logging in comes first. Privacy and Help move to the footer.
- **EN / বাংলা** switches this page only (team decision). The choice is a cookie (`tit-lang`, device only, not study data) that the server reads, so the page arrives in the right language with no flash. All the page's words are in `app/login/copy.ts`. **The Bangla needs a native speaker's review.** Error messages and the "signed in on another device" note still show both languages, the page's language first. The login card always keeps a line in the other language (spec §6.2).
- **Privacy** opens a sheet with the consent screen's five promises (copied into `copy.ts`; keep the two in step). **Help** opens the help directory sheet.
- **Banner:** the team's picture was added 2026-12-25 as `public/brand/hero.jpg`. The card has the picture's shape (about 4.3 : 1), so it fills the card uncropped on every screen size. If it fails to load, a dark-green card with the same words shows. The words are part of the picture, so they stay in English in বাংলা mode, and the subtitle is very small on phones.
- **Couple doodle (2026-12-25, team request):** a pencil-style couple talking over a laptop, under "Options, never verdicts" in the teal card, on web and mobile (`app/login/CoupleDoodle.tsx`, inline SVG in token colours, decorative).
- "Welcome" is Title (22) on mobile and Heading (18) on web, as in the mockup. DESIGN.md says Display. The text fields and the disabled Log in button keep the design system's look (white fields; the mockup shows beige).
- Checked at 390, 1024 and 1280, light and dark, EN and বাংলা, with and without a banner picture. `tsc` and `next build` pass.

**AI loading spinner (2026-12-19, requested by the team): differences from the design**
- The design has no loading indicator. Every "the AI is working" card (`Working` in `components/session/CoreBits.tsx`) now has a ring turning around the sparkle, in the AI colour. The words stay, as spec §10 asks ("never just a spinner").
- After 15 s the card adds "This can take up to a minute. Your words are saved.", because free-tier pacing can make a call wait.
- The AI pill buttons ("Rewording…", "Tidying…") and the voice pill ("Writing it down…") show the same ring in place of their icon while they wait, and aren't dimmed. New `components/ui/Spinner.tsx` and a `loading` prop on `PillButton`.
- With reduced motion the ring turns slowly instead of stopping. Checked in `/dev/components` at 390 and 1280, light and dark; `tsc` and `next build` pass.
- A timer (`0:07`) runs beside the ring: at the right of the card's title, and after the pill's label. It counts from when that card or pill appears on **this** device, so it restarts on a page reload, and the two partners' timers can differ by a couple of seconds (polling). It shows the wait people feel. The exact time of each AI call is in the logged `latency` (spec §9.2). New `components/ui/Elapsed.tsx`. The timer is hidden from screen readers, so the live status region isn't read out every second.

**Theme, header, voice and mobile doodles (2026-12-19, requested by the team): differences from the design**
- **Dark theme for the whole app.** A sun/moon button switches light and dark. It's in the web header (`WebHeader`, and the session header in `SessionShell`) and in the mobile top bars of Home, Settings and New session. DESIGN.md uses the dark tokens only on Pause; now `.theme-dark` can sit on `<html>`. Light is the default. The choice is kept on the device (`localStorage` `tit-theme`, not the account, and not study data), and `lib/theme.ts` applies it before the first paint, so dark pages don't flash light. The mobile SessionBar has no room for the button (390 px), so the theme is set from Home or Settings.
- To make dark mode work, `Icon` now draws each Figma SVG as a mask in its token colour (from the file name, e.g. `-ink2` → `text-ink-2`) instead of an `<img>`. Light mode looks the same. `PresencePair` and the `Logo` mark use token classes instead of hex.
- **Header:** sticky with a slightly see-through blurred background, and a soft shadow once the page scrolls. The logo circles lean together on hover. On Home, Settings and New session (web), **Home · Settings** links follow the logo, with the current page underlined. They replace the Settings icon button in the Home web header. Round header buttons and Pause now have hover, press and focus-ring feedback.
- **Voice is "Tap to speak"** (screen 08 says "Hold to speak", which was hard to keep pressed on a phone). One tap turns the mic on, the next tap turns it off. While it's on, the pill turns teal with a pulsing dot and a timer ("Listening… 0:12 · tap to stop"). §8.6 still holds: the mic is on only between the two taps, and it also stops after 60 s, when the page is hidden (stops and keeps what was said) and when the step changes (discards). A tap while the mic is starting cancels it.
- **Mobile doodles only in empty space** (`components/ui/MobileDoodles.tsx`). The fixed doodle set now shows on web only; on mobile only its paper grain stays. Instead, the page's `<main>` is measured (everything that paints: backgrounds, borders, text, inputs), and doodles go only where nothing is. A short kantha stitch sits in each gap between two full-width blocks, with a small heart or teacups when the gap is roomy. Under the last card are the sunrise, the couple walking and a long stitch line. A 96 px space at the end of each mobile page keeps room for them. They scroll with the page, are re-measured when the layout changes, sit at 50% opacity, and never overlap a card, text box or text. Not shown where there's no `<main>` (Pause) or on `data-hide-doodles` screens. Web is unchanged.
- Fixed: in dark mode the body's background covered every doodle. With `.theme-dark` on `<html>`, the body is now transparent.
- Checked in headless Chrome at 390 and 1280, light and dark: Home, Settings and the telling screen (08), including recording with a fake microphone. `test:voice` 4/4, `tsc` and `next build` pass.

**M10 screens (2026-12-18): differences from the design**
- 08: "Hold to speak" works as in the design. (Changed to "Tap to speak" on 2026-12-19, see above.)
  - While held, it reads "Listening… 0:03 · let go to stop" (teal); while the note is written down, "Writing it down…".
  - Problems (microphone blocked, too short, short break) show as an Info note.
  - In plan-together mode the same screen asks for "Your ideas" (one per line), and "Help me put this into words" is hidden.
- 21:
  - Saved per control (About me 0.8 s after typing stops), with a small "Saved." line.
  - The tone preview changes with both tone and language (6 fixed samples).
  - The web page has the X close button as in W21; mobile has the back button.
- 22:
  - It stays in the session layout (session bar and rails), because Pause, Leave and Help are always visible (spec §7.3). The design shows a plain page with a back button.
  - An AI note says the lists are "in the AI's own words".
  - The stepper and session bar show 4 steps in plan-together mode: Check-in, Your ideas, Where ideas meet, Your plan.
- Wrap-up (16): "Remember for next time" is greyed out until both partners turn on "Remember past sessions" in Settings. It then says so.

**M8 and M9 screens (2026-12-17): differences from the design**
- 19 (safety stop, the writer only):
  - Each help row also has a Bangla line (spec §8.8: the directory is bilingual).
  - The Private note adds "What you wrote in this session has been deleted."
  - "See contact" opens kaanpeteroi.org. **Verify it, with the numbers (D5).**
  - The in-session Help sheet now uses the same directory.
- 23 (the partner):
  - The design's "Nothing has been shared, and nothing is lost" is not true: a safety stop deletes the content. It now reads "Nothing more will be shared, and what you both wrote has been deleted. You can start again another time."
  - A ghost "Help contacts" button opens the Help sheet, because this screen has no menu.
- Heat suggestion: no Figma frame. It is an AI-toned card like the check-in cool-down (07), above the step, for the writer only.
- 16 (wrap-up):
  - It keeps the session bar (mobile) and the rails (web), because spec §7.3 says Pause, Leave and Help are always visible. W16 shows a plain page.
  - The step label reads "Wrap-up".
  - The agreed plan, or who chose to stop, is shown at the top.
  - Below the choices, a note says what the partner chose ("Nusrat chose to save… It's kept only if you choose it too").
  - Both delete buttons ask for confirmation in a sheet. "Delete for both" shows "(1 of 2)".
  - Finish leads to the survey (17), then Home. Coming back to the wrap-up before the partner finishes shows a "You're done" state that names who we're waiting for.
- 17 (micro-survey):
  - Rendered as a plain page ("Session ended" chip on web, "Quick check" title on mobile), as in M17/W17.
  - Submit stays disabled until all 5 statements are answered.
  - A hint under the comment box says "Only the research team reads this."
  - It works in wrap-up and after the close.
- Memory note (no Figma frame): an AI-toned note ("The AI can also use your session from 17 Dec, which you both chose to remember. See or forget it") in the web right rail and at the bottom on mobile, from the summaries step to the suggestion.
- Saved session (no Figma frame): the confirmed summaries and the plan, with Forget this, Delete for me and Delete for both (n of 2), plus notices of the partner's changes.
- Home lists saved sessions under "Saved by both of you".
- Home "resting": an Info note in the main card. Start, Plan together and Quick check-in are disabled.

**M7 screens (2026-12-17): differences from the design**
- 13: after both tap This is fair, the fair card becomes a next-step card ("Show options (n of 2)", Write our own plan, We'll take it from here). The design goes straight to 14 and has no frame for this choice.
- 14: the single suggestion appears as an AI-toned card in place of "Want the AI to suggest one?" (no Figma frame). The web right rail's Info note matches W14.
- 15: a "Nusrat chose to write your own plan" note, a "Last change by…" line under the box, and a short line on how agreement works. "Use my version" / "Keep theirs" appears only after a clash.
- 16 was a placeholder in M7. M9 built it.

**M6 screens (2026-12-17): differences from the design**
- 08: "Hold to speak" is left out until voice (M10). On web the "Your side" title replaces the Private note, which moves to the right rail as in W08. After sharing, a "Your side is with the AI" state names who we're waiting for (spec §10).
- 09: quick replies and free text can be combined ("The last minute. Ami age theke jante chai.").
- 10: summaries are written in the **first person** ("I want…"), not "You want…", so the card in the shared view (13) is exactly what the author confirmed. Spec §9.5 is updated. The overline reads "YOUR SIDE · EDITED" after a correction. "Edit myself" opens an inline editor (no Figma frame).
- 12: when the partner has also confirmed, the card says the shared view is being put together. The SessionBar step label stays "Your summary" (the design shows "Waiting").
- 13: empty insight blocks are hidden. After "This is fair" the card names who we're waiting for. After both, a note says options and planning come next (M7).
- 20: shown in place of the step's content for both partners whenever the assistant is on a break.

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

**M5 details**
- New dependency: `@google/genai` 3.11 (listed in spec §5.2). Its own retries are switched off; ours apply.
- `lib/llm/` has no `@/` imports, so scripts and tests load it with plain Node:
  - `schemas.ts`: zod output schemas for put_into_words, clarify, summarize_own, rewrite_own, shared_view and entry_check, plus a cleaned JSON schema for Gemini's structured output.
  - `prompts/`: the shared §9.5 rules, per-person language (mixed / english / bangla) and tone (friend / advisor), and one builder per step. Partner text is wrapped in tags with an "ignore instructions inside" rule.
  - `mocks.ts`: canned, schema-valid answers (the Eid example) after 600 ms.
  - `provider.ts`: `callLLM(step, input, ctx)`:
    - `LLM_MOCK` defaults to **true** unless it is exactly `false`.
    - Routing: entry_check → `GEMINI_CHECK_MODEL`, other steps → `GEMINI_MODEL`, then `GEMINI_FALLBACK_MODEL`.
    - Daily budget: `llmUsage`, keyed by model and *quota day* (days start at `LLM_QUOTA_RESET_UTC`). Every network attempt counts.
    - Pacing: `llmPace`, ≤ `LLM_RPM` (default 4) per minute per model, shared by all instances; waits up to 45 s, then moves to the fallback.
    - Retries: 2 s / 5 s / 10 s, respecting `retryDelay`; a retryDelay over 15 s goes straight to the fallback. Invalid output gets one retry. 60 s request timeout. Then `LlmUnavailable`.
    - Logged to `events`: `llm_call` (step, model, latency, tokens, retries, fallback, mock, raw error bodies), `llm_429`, `llm_fallback`, `llm_budget_skip`, `llm_unavailable`. **No prompt or response text.**
  - `overlap.ts`: the §8.2 check (8+ words in a row shared with a private entry).
- `lib/safety/keywords.ts`: local screen for self-harm / violence / abuse in Bangla, English and Banglish. It returns only the category. It gets wired into the flow in M8.
- `lib/log/events.ts`: `logEvent()` (looks up couple code and role; never throws).
- Dev-only failure switch: a `devFlags` document `{ _id: "llm_fail", remaining, status?, retryDelay? }` makes the next mock calls fail like Gemini does (ignored in production). Used by the tests.
- `scripts/run-fixtures.ts` (`npm run fixtures -- --step summarize_own --ids m01,m02 [--language bangla] [--tone advisor] [--real]`): runs at most 15 items, mock unless `--real`, and appends to `tests/fixtures/results-<date>.md`. Fixtures: `tests/fixtures/mixed_language.json` (18 messages, 3 pairs).
- `lib/db.ts`: `closeDb()` for scripts and tests. New indexes applied on Atlas: `events`, `privateEntries` (session + author + kind), `privateSummaries` (unique session + author), `sharedViews` (one per session).

**M5 checks**
- ✅ `npm run test:llm` 10/10 (no network: a fake transport stands in for Gemini): every mock is schema-valid and uses no quota; 429 is retried with retryDelay; main → fallback → `LlmUnavailable`; a long retryDelay skips to the fallback; invalid output is retried once; the budget skips to the fallback; pacing waits for a free slot; logs hold no prompt or response text; overlap check; keyword screen (12 cases in 3 scripts).
- ✅ With `LLM_MOCK=true` the whole flow so far (through shared_review) makes zero Gemini calls: `llmUsage` is unchanged and every `llm_call` is `mock: true` (`core.test.ts`).
- ✅ A simulated 429 (all 8 attempts fail) shows **both** partners the break, keeps the state and the input, logs `llm_429` and `llm_fallback`, and recovers on the next try (`core.test.ts`).
- 🟨 Fixtures, real batch 1 (2026-12-17): 9 messages + 1 pair on `gemini-3.6-flash`. Results and a first-pass review are in `tests/fixtures/results-2026-12-17.md`.
  - Script mirroring and the per-person language work, and there is no side-taking.
  - Some summaries added things the person didn't say (m02, m03), and the shared view used formal "Apnara" under the Friend tone. Prompts were tightened for both, so re-check m02, m03 and p01 next batch.
  - **The team still needs to review each item by hand** (DR8).
- Real quota used on 2026-12-17 (quota day 2026-12-16): 3.8 Flash 3 attempts (all timed out or 503 "high demand") + 1 probe; 3.6 Flash 14 + 1 probe. That is a little over the ≤ 15-a-day guideline once the hung attempts are counted. No more real calls that day.

**M6 details**
- `lib/session/content.ts`: the only module that touches content collections. Private reads always take the author's id (§8.1). Every document gets `purgeAfter` = now + 24 h. New `privateEntries` kinds: `clarify_questions` (the AI's questions, shown only to that author) and `explain` (the correction). `sharedViews` adds `forB` for B's language and tone.
- `lib/session/ai.ts`: the AI worker.
  - `nextAiJob(session)` is pure: clarify ×2 once both have shared (DR1) → summarize each partner once clarified → rewrite on "Explain to the AI" → shared_view once both confirmed.
  - Routes call `kickAi()`, and the work runs after the response (`after()` from next/server). A lock on the session (5 min) stops double runs.
  - On `LlmUnavailable`: `ai.brk { since, attempt, nextAt = +60 s }` is shown to both (screen 20); the next poll after `nextAt` tries again. After 10 minutes the session pauses with kind `assistant`, logs `llm_unavailable`, and resumes to the same step.
  - §8.2: shared_view is regenerated up to 2 times if it repeats a private entry word for word; items that still do are dropped. summarize_own / rewrite_own regenerate once.
- `lib/session/store.ts`: actions `submitSide`, `answerQuestion` (in order; null = skip), `acceptSummary`, `editSummary`, `explainSummary`, `reopenSummary` ("Change my summary"), `markFair` and `somethingMissing`.
  - Something's missing reopens only that partner, clears both "fair" taps and removes the shared view.
  - `refresh()` moves telling → clarifying (or straight to reviewing_own if nobody got a question) once questions exist, and reviewing_own → shared_review once the shared view exists.
  - Participant fields `questionCount`, `answeredCount`, `summaryAt`, `rewriting`, and session fields `sharedAt` and `ai`. Spec §7.4 is updated.
- `machine.ts`: `AUTO_ADVANCE` adds clarifying → reviewing_own; pause kind `assistant`; text limits (side 4000, answer / correction 1000, summary 1500).
- `/action`: `submit_side`, `answer`, `accept`, `edit`, `explain` (reasons: too_strong / missed_something / wrong_feeling), `reopen`, `fair`, `missing`, and `put_into_words` (returns `{ rewritten }`, own draft only, not stored, 503 on a break). `/state?since=` skips content reads when unchanged, and kicks the worker.
- View: `assistant { status, nextAt, attempt }`; `me.submitted / questions / answered / clarified / summary / rewriting / confirmed / fair` (own content only); `partner.submitted / clarified / confirmed / fair` (yes/no only); `shared` (both confirmed summaries + edited markers + insights in my language) from shared_review on.
- UI (`components/session/`): `Telling` (08), `Clarifying` (09), `ReviewOwn` (10, 11 Explain sheet, 12 confirm gate), `SharedReview` (13), `CoreBits` (`AssistantBreak` 20, `Working`, `StatusCard`). The right rail shows a status chip per step and a privacy note. The draft is kept in this tab's `sessionStorage` only.
- Fixed along the way:
  - `SessionBar` overflowed at 390 px on long step names, because the progress segments couldn't shrink. They now shrink.
  - `PillButton` text is now Label 14 (it measured 16; the design is 14).

**M6 checks**
- ✅ `npm run test:core` 6/6:
  - the whole loop with every gate (DR1: no AI call until both share; questions in order; no confirm while rewriting; no edits after confirming; reopen; DR2: the shared view only after both confirm, with "edited" markers; Something's missing sends only that partner back and the shared view is rebuilt; This is fair ×2)
  - 7 AI calls, one per job (≤ 11 per session)
  - §8.2 regeneration
  - input validation
  - put_into_words
  - the 429 break, and the 10-minute pause and resume
- ✅ `npm run test:privacy` 2/2: unique markers are planted in each partner's side, AI questions, answers, draft summary and correction. At every step the other partner calls every API route and page (state, since, me, presence, heartbeat, join, start, the session page, Home, Settings, refused actions), and no marker reaches them. Each partner sees their own markers. A's edited summary stays hidden until both confirm. Every content document has `purgeAfter` ≈ 24 h, and no marker is in `events` or the session document. A deliberately planted leak in `views.ts` made the test fail.
- ✅ `npm test` 60/60 (machine 13, llm 10, auth 10, waiting 9, session 10, core 6, privacy 2); `tsc` and `next build` pass.
- ✅ Screens 08, 09, 10, 11, 12, 13 and 20 rendered from a real session in headless Chrome at 390 and 1280 and compared with M08–M13 / W08, W12, W13 / M20.

**M7 details**
- Who decides what (spec T2, T3, and DESIGN.md §4: only "Suggest one" shows a "1 of 2" counter):
  - **Both must tap:** "Show options" (after both tapped This is fair) and "Suggest one". `AUTO_ADVANCE` then moves shared_review → options_shown and options_shown → recommendation_shown by itself.
  - **Either partner, one tap:** "Write our own plan", "We'll take it from here" and "Skip the plan". Session `choice { by, kind }` records it, and the other partner sees "Nusrat chose to…" (`ChoiceNote`). This follows T3: either partner may step away from the AI.
  - Something's missing now also clears both "Show options" taps.
- LLM: `options` (2–3 unranked, each with `why`, `asksOfA`, `asksOfB`), `recommend` (`suggestion`, `reasoning`, `caveats`) and `plan_tidy`: schemas, prompts (no verdict, no blame, no ranking of needs) and mocks. Options and recommend use `forA` / `forB` like the shared view (DR8). Their input is the shared view only (both confirmed summaries + insights, spec §9.5).
- AI worker jobs `options` and `recommend`, with the §8.2 check: regenerate, then drop any option that still repeats a private entry.
- The plan is shared, in `plans { text, rev, updatedBy, tidied }`:
  - Every edit names the revision it was based on; a stale one is refused (409), so one partner never silently overwrites the other.
  - Any edit clears both "We agree" taps. "We agree" names the revision you saw, so you always agree to the same words.
  - "Tidy the wording" calls the AI synchronously (503 = short break, shown locally) and saves the result as an edit by whoever asked.
  - Both agreed → wrap_up.
- Entering wrap_up sets `wrapUpAt` (the 10-minute clock M9 uses).
- New indexes: one `optionSets` and one `plans` document per session (applied on Atlas).
- UI:
  - Next-step card on 13 (`BothTap` "Show options (n of 2)", Write our own plan, We'll take it from here).
  - `Options` (14), with an AI-toned suggestion card once both ask. That card has no Figma frame.
  - `Planning` (15): saves 0.8 s after typing stops. If the partner changed the plan meanwhile, you see their version, with "Use my version" / "Keep theirs".
  - `WrapUpSoon`: shows the agreed plan or who chose to stop, and says nothing is kept beyond 24 h, until M9.
  - `TextArea` gets a `shared` style (1.5 px `action` border). The SessionBar can show a step label override ("Your plan", as in M15). `act()` can report the HTTP status.
- Fixture runner: `--step options` on the pairs (DR3 check). Mock runs now write to `results-<date>-mock.md` (git-ignored), so they never mix with real results.

**M7 checks**
- ✅ `npm run test:options` 6/6:
  - T2: one tap never makes an AI call, both taps do (one call each)
  - gates (options only after both found it fair; nothing moves on early; Something's missing clears the taps)
  - T3: either partner chooses, and the other sees who
  - the plan: revisions, a stale edit refused, agreeing to an old revision refused, an edit clears agreement, tidy, both agree → wrap_up
  - skip the plan
  - validation, and another couple gets 404
- ✅ `privacy.test.ts` now continues through options, the suggestion and planning, and checks `optionSets` and `plans` for `purgeAfter`.
- ✅ `npm test` 66/66 (machine 13, llm 10, auth 10, waiting 9, session 10, core 6, options 6, privacy 2); `tsc` and `next build` pass.
- ✅ Screens 13 (next step), 14, 14 + suggestion, 15 and the wrap-up placeholder rendered from a real session at 390 and 1280, and compared with M14, M15, W14 and W15.

**M8 details**
- **When the safety check runs** (`lib/session/ai.ts`): a new `check` job runs before every other AI job, and also while paused.
  - It covers each side as soon as it is shared, each partner's clarify answers together (once the last is in), and each "Explain to the AI" correction.
  - Nothing moves past telling until both sides are checked (§9.3.3).
  - Per partner: `checkDueAt` (waiting for a check) and `checkedUpTo`. A newer entry is never marked checked by mistake.
  - The safety check runs as soon as a side is shared, before the partner shares. DR1 is about **output**, and the check shows nothing to anyone, so `core.test.ts` now expects only `entry_check` calls at that point.
- **When the AI can't run the check:** the local keyword screen decides (`onFailure`). A cue means `safety_stop`. Otherwise the usual break, retry and 10-minute pause apply.
- **Own edits and plan edits** ("Edit myself", the plan) get the keyword screen at once, with no AI call (to stay within 11 calls a session).
- **`safetyStop()`** (`lib/session/store.ts`), from any active or paused state:
  - The state becomes `safety_stop`, and `safety { by, at }` records whose entry it was.
  - The session is no longer `open`, so the couple can start again another time (`isOpen` now excludes `safety_stop`).
  - The note and **all content are deleted at once**.
  - Logged as `safety_stop` with `{ source: "ai" | "keywords" }` and the writer's role. **The reason is never stored.**
  - Machine: `paused → safety_stop` was added.
- **What each partner's view shows:**
  - Both get the state **`"stopped"`**; only the writer gets `showHelp: true`. No field name or value mentions safety.
  - `me.heatSuggested` is the writer's own; the partner's view has no heat field.
- **Heat:** `heat: "high"` from `entry_check` sets `heatAt` on that partner and logs `heat_suggested`.
  - `heat_pause` starts the usual cool-down pause (the partner sees "Cool-down started by…", never why) and logs `heat_accepted`.
  - `heat_dismiss` logs `heat_dismissed`.
  - The mock reports high heat for "!!!" or three words in capitals.
- **§9.3.5 "resting":** `assistantResting()` in `lib/llm/provider.ts` says when the main and fallback models have both used today's budget, and returns the next reset (`LLM_QUOTA_RESET_UTC`).
  - `POST /api/session/start` answers 503 `{ error: "resting", until }`.
  - Home shows "The assistant is resting. Please try again after 2:00 pm (Bangladesh time)", in English and Bangla, and disables Start. An open session stays reachable.
  - In mock mode it is never resting, except with a development flag (`devFlags` `{ _id: "resting" }`), used by the tests.
- **UI:**
  - `HelpDirectory` (shared by 19 and the Help sheet)
  - `SafetyScreens` (`SafetyHelp` 19, `SessionStopped` 23, `HeatSuggestion`)
  - While the assistant is on a break, a partner who hasn't shared yet keeps their editor.
  - The new-session form shows the resting note on a 503.

**M8 checks**
- ✅ `npm run test:safety` 7/7:
  - a cue in a side stops the session for both. The writer's view and page show help (19), and the partner's show 23. The partner's state, presence and page contain none of "safety", "violence", "abuse", "self_harm" or "not be safe". Content is deleted, the note is gone, and further actions are refused. The event holds no reason, and a new session can start.
  - with the AI failing, a Bangla cue stops the session through the keyword screen.
  - with the AI failing and no cue, the session stays in telling with no clarify call (the partner can still write), then moves on once the check runs.
  - a cue in a clarify answer, and in "Edit myself", stops the session too.
  - heat: a pause is suggested to the writer only; taking it gives a cool-down, and resume works; dismissing it works too.
  - Home shows "resting" and start returns 503; once the assistant is back, start works.
  - another couple gets 404.
- ✅ `npm run test:llm` 11/11: the resting rule (only when **both** budgets are spent; it resets at `LLM_QUOTA_RESET_UTC`).
- ✅ `npm run test:machine` 15/15: `paused → safety_stop`, and `safety_stop` is not open.
- ✅ Screens 19, 23, the heat card and Home "resting" were rendered from real sessions at 390 and 1280, and compared with M19/W19 and M23/W23.

**M9 details**
- **The rules** (`lib/session/store.ts`):
  - Each partner sets `saveChoice` (`none` by default, `save`, `remember`). Finish sets `doneAt`, and choices are locked after Finish.
  - `closeSession()` keeps the content only if **both** chose save or remember (and neither deleted). It is remembered only if both chose remember.
  - It runs when both finish, both tap Delete for both, or after the 10-minute wrap-up timeout (applied lazily by `refresh()`).
  - Wrap-up never auto-pauses an absent partner: leaving after Finish is expected.
  - A paused wrap-up also ends after its 10 minutes. A paused session older than 24 h (the content TTL) is closed with nothing kept.
- **What is kept or deleted** (`content.ts` `purgeSession`):
  - Private entries, private summaries and options are always deleted at close.
  - With a joint save, `sharedViews` (both confirmed summaries) and `plans` stay, with `purgeAfter` removed. Without one, they are deleted too.
  - The session document loses its note. Logged as `session_closed { saved }`.
- **Delete for me:**
  - In wrap-up, it deletes my private entries and summary now, and sets my choice to `none`.
  - On a saved session, it removes the session from my list (`deletedAt`). When both have done this, the content is deleted.
- **Delete for both** needs both taps, in wrap-up (it then closes with nothing kept) and on a saved session (then deleted: session `deletedAt`).
- **Forget this:** either partner, on a remembered session. It turns memory off and keeps the save (`saved.forgotBy`).
- **Every change is told to the partner** (§8.4, G18): the view has `partner.saveChoice / deletedForMe / deleteBoth / done` and `saved.forgotBy`. Logged: `save_choice`, `delete_me`, `delete_both`, `forget`.
- **Routes:** `/action` adds `save_choice`, `finish`, `delete_me`, `delete_both` and `forget`.
- **Home:** "Saved by both of you" lists the couple's saved sessions that I haven't deleted. Each opens the saved view, and the list notes if the partner asked to delete. While in wrap-up, Home shows "Back to the wrap-up".
- **UI:** `WrapUp` (16, replacing `WrapUpSoon`), `SavedSession`, and closed states ("Deleted for both of you", "Removed from your list", "Nothing from it was kept"). The session page keeps polling a saved session, so the partner's changes appear.
- **Micro-survey (2026-12-18, screen 17, spec §11):**
  - After Finish, each partner answers 5 statements (1–5) plus an optional comment, or skips. This works in wrap-up and after the close.
  - It's stored in `surveys` `{ sessionId, coupleCode, role, skipped, answers?, comment?, at }`: no userId, no TTL, one per partner (a unique index, applied on Atlas).
  - The participant gets `surveyAt`; the view has only `me.surveyDone`, nothing about the partner's survey.
  - Actions `survey { answers[5], comment? }` and `survey_skip`. Logged as `survey_submitted` / `survey_skipped`. Submit or Skip goes to Home.
  - M11 still adds the CSV export.
- **Memory (2026-12-18, T5, G12):**
  - `rememberedSession()` finds the couple's latest session that both chose to remember and that nobody has forgotten, deleted or asked to delete.
  - `rememberedText()` turns its two confirmed summaries and plan into background text (at most 1,500 characters). Only shared content is used, never private entries.
  - It's passed to `shared_view`, `options` and `recommend` in a `<remembered>` tag, with a "background only, today comes first, don't quote it" rule. It is not used for own summaries.
  - Each use is logged as `memory_used { step }`.
  - The view's `memory { id, closedAt }` shows both partners the note with a link to the saved session, where Forget this works.
  - The Settings "Remember past sessions" toggle (global control, G17) is still M10.

**M9 checks**
- ✅ `npm run test:wrapup` 10/10:
  - DR6: without a joint save every content document is deleted, the note is gone, and Home lists nothing. A full session with options and a suggestion makes **11** AI calls.
  - one partner's choice alone keeps nothing, and the other is told.
  - both save: only the shared view and plan stay, without TTL, and both see them on Home. Delete for me ×2 removes it.
  - remember needs both, and Forget this tells the other.
  - Delete for both needs two taps, in wrap-up and on a saved session.
  - Delete for me in wrap-up deletes only my own words and blocks saving.
  - the time rules: 10-minute close, no auto-pause in wrap-up, 24 h stale pause.
  - the survey: only after Finish, and once per partner (also after the close). Five 1–5 answers are required. It's stored with couple code and role, no userId, and nothing of it is in the partner's view. Both events are logged.
  - memory: a session both chose to remember is used by exactly `shared_view`, `options` and `recommend` in the next session, and both views show it. After Forget this it is no longer used. The log holds no content.
  - validation, wrong states, and another couple gets 404.
- ✅ `privacy.test.ts` 3/3: it now runs through wrap-up, a joint save and A's survey. No private marker, and neither A's survey comment nor answers, reaches B. Nothing private is kept in the saved content.
- ✅ `llm.test.ts` 12/12: the memory reaches the shared prompts only when given.
- ✅ `waiting.test.ts`: the partner's view now also has the wrap-up choices (yes/no flags plus `saveChoice`, one of 3 values).
- ✅ `npm test` 88/88 (with the survey and memory, 2026-12-18); `tsc` and `next build` pass.
- ✅ Screen 16 (with a partner notice), the "You're done" state, the saved session and Home's saved list were rendered at 390 and 1280, and compared with M16/W16. Screen 17 was compared with M17/W17, and the memory note was checked on screen 13.

**M10 details**
- **Plan-together mode** (topic "plan", spec §7.3), the same skeleton, lighter:
  - check_in → telling (each partner lists ideas privately, kind `ideas`, safety-checked like a side) → **one** `plan_overlap` call → shared_review shows screen 22 → planning (15) → wrap-up.
  - No clarifying, own summaries or "This is fair". Machine: `telling → shared_review` is allowed only in plan mode, and `shared_review → planning / wrap_up` needs no fair gate there.
  - Either partner taps "Use this as our plan" (the plan starts from the suggestion, choice `suggested`) or "Write our own instead" (T3). The other sees who.
  - `plan_overlap` returns a title, what both listed, what only one listed (with who), and a starting plan, per person (DR8). The §8.2 check regenerates it, then drops any item that still repeats a list word for word.
  - Stored in `ideaOverlaps` (shared, 24 h TTL, kept on a joint save, used as memory).
  - A plan-together session costs 3 AI calls (2 checks + 1).
- **Voice** (DR4, DR8, §8.6):
  - `VoiceButton` records only while held (pointer capture, Space/Enter too), at most 60 s, and turns the microphone off on release or unmount.
  - `POST /api/session/[id]/transcribe` takes the raw `audio/*` body (≤ 2 MB), only for my own draft while I'm still writing. It calls `transcribe` with the audio inline and returns `{ text }`, which is appended to my draft. **The audio is never stored or logged**, and the buffer is zeroed after.
  - Logged as `voice_transcribed { bytes, empty }`. `submit_side` takes `inputMode` (`voice` if any of it was spoken), stored on the entry and logged as `side_submitted { inputMode, kind }`.
  - Provider: `transcribe` → `GEMINI_TRANSCRIBE_MODEL`, then the fallback, with its own budget and pacing (`LLM_TRANSCRIBE_DAILY_BUDGET` 280, `LLM_TRANSCRIBE_RPM` 20; in `.env.example`).
- **Settings** (screen 21): `PATCH /api/settings` (zod, strict) for `outputLanguage`, `tone`, `notifications`, `rememberPast` and `aboutMe`.
  - About-me notes go in `aboutMe` (one per user, unique index applied on Atlas). Empty deletes them. They are read only for that user's own summary (T4).
  - Logged as `settings_changed { field, value }`. For About-me only "set" / "cleared" is logged, never the text.
- **"Remember past sessions"** (T5, G17): off by default, and memory is used only when **both** have it on.
  - "Remember for next time" at wrap-up is refused (409) and greyed out until then (`view.canRemember`).
  - Turning it off stops the use of remembered sessions, but keeps the saves.
- **Notifications:** the setting defaults to Low and is stored. The app sends no push notifications at all, so there is nothing to switch off yet.

**M10 checks**
- ✅ `npm run test:plan` 6/6:
  - ideas → screen 22 with no summary steps (calls: 2 × entry_check + 1 × plan_overlap), and each raw list never reaches the other partner.
  - "Use this as our plan" by either partner (the plan starts from it, and the other is told), then planning, wrap-up and a joint save (ideaOverlaps and plan kept, lists deleted).
  - "Write our own instead", and nothing kept without a save.
  - gates (no options in plan mode, and the suggestion only in plan mode).
  - a cue in an idea list stops the session.
  - another couple gets 404.
- ✅ `npm run test:voice` 4/4:
  - transcription returns text, and nothing is stored. The audio and its base64 are in no collection, and the partner sees nothing.
  - voice vs typed input is stored and logged.
  - 415 / 400 / 413 / 409 (after sharing) / 404 (another couple) / 401.
  - a 503 short break, then it recovers.
- ✅ `npm run test:settings` 3/3:
  - each setting is saved for that user only, and invalid input is refused.
  - About-me notes: only the writer sees them, they are not in events, and clearing deletes them.
  - "Remember past sessions" needs both: remember is refused with one, then a remembered session is used by the next `plan_overlap`; one turning it off stops it and the save stays.
- ✅ `llm.test.ts` 13/13 (transcribe routing and its own budget); `machine.test.ts` 16/16 (plan-together transitions and 4 steps); `privacy.test.ts` now also checks that A's About-me note never reaches B.
- ✅ Hold to speak in headless Chrome with a fake microphone: "Listening… 0:01" while held; on release the server got the recording (14.6 KB) and the text landed in the draft.
- ✅ Screens 08, 08 (ideas), 21 and 22 were rendered at 390 and 1280, and compared with M08, M21/W21 and M22/W22.
- ✅ `npm test`: 102/103 in the full run. The one failure was stale test data: settings events from an earlier run, which have no `sessionId`, so cleanup missed them. `tests/helpers.ts` now also removes events by couple code, and `test:settings` then passed 3/3 twice in a row. `tsc` and `next build` pass.

**Fix (2026-12-18): typing in the shared plan at the same time (screen 15)**
- **The problem:** each save sent the whole text with a revision. If the partner had saved in between, the save was refused, and the box was replaced by the partner's version behind "Use my version / Keep theirs". With both typing, that happened all the time, so the two screens never showed one plan. Updates also took about 3 s.
- **Now:**
  - `lib/merge.ts` is a small three-way merge (each side's change = the region between the common prefix and suffix).
  - A save sends `{ text, rev, base }`. If the partner saved meanwhile, the server merges edits to different parts (up to 3 tries) and refuses only a real clash, when both changed the same words (409, logged as `plan_clash`).
  - In the browser, the partner's saved changes are merged into the open editor while I type, and my caret stays where it was (`shiftCaret`).
  - It saves 0.5 s after typing stops, and polls every 1 s during planning.
  - An older poll answer never replaces a newer view. "Use my version / Keep theirs" remains for real clashes only.
- **Checks:**
  - `merge.test.ts` 6/6, with Bangla and Banglish.
  - `options.test.ts` 7/7: a new test where both partners save from the same revision, different parts are merged, the same words get 409, and a stale save without its base is still refused.
  - **Two Chrome browsers typing at the same time** (one at the start, one at the end, with pauses so saves happen mid-typing, about 9 saves per run): both boxes and the server ended with the identical, complete plan in **6 of 6 runs**, with no clash message.
  - The first try found a caret bug: when I had no unsaved typing, a partner update moved my caret to the end. It was fixed before those 6 runs.

**M11 details**
- **Events everywhere (spec §11)**, with no content. The full list is in spec §11 "Event names". Added in M11:
  - **Account:** login, failed login (reason only; never the username or password), consent, logout.
  - **Waiting room:** session started, joined with **time-to-join**, cancelled / Not now / timeout with time waited.
  - **Transitions:** **every state change** (`transition {from, to}`, logged once in `move()`, cancel and safety stop).
  - **Steps:** check-in (never the rating), clarify answered or skipped, accept / edit / explain / reopen, Something's missing, This is fair, Show options and Suggest one (with the tap count), choices, plan edits (merged? tidied?), clashes and agreement, finish, Help me put this into words.
  - **Pauses:** pause (kind and step), leave while paused, ready, resume (to where, after what, and how long).
  - Earlier milestones already log the LLM, safety, heat, wrap-up, survey, settings, voice and memory events.
- **Export:** `GET /api/admin/export?token=…&table=events|surveys[&couple=C01][&since=YYYY-MM-DD]`, or `Authorization: Bearer <token>`.
  - CSV by couple code and role, with a UTF-8 BOM (Excel shows Bangla).
  - A cell starting with = + - @ gets a leading ' (formula-injection guard; the survey comment is free text).
  - 404 without the right token (constant-time compare, at least 16 characters). Each download is logged as `admin_export`.
  - `lib/research/export.ts` reads only `events` and `surveys` (§8.5).

**M11 checks**
- ✅ `npm run test:research` 4/4:
  - **a full session** (pause and resume, voice, a skipped and an answered question, explain, edit, reopen, Something's missing, options, suggestion, plan, save, survey) logs all 26 expected event kinds and all 13 expected transitions, in order.
  - time-to-join is logged, and the check-in rating never is.
  - no private marker (note, side, answer, edit, plan) is in any event, and the survey comment is only in `surveys`.
  - login and failed login are logged without the username or password; Not now and Cancel are logged with who and why.
  - **the export:** 404 without the right token, 400 for a bad table or couple, Bearer works, the couple filter works, the CSV headers are right, no private marker appears, and a formula-looking comment is defused.
  - **a source check:** `export.ts` reads only `events` and `surveys`.
- ✅ `npm test` **114/114** (machine 16, merge 6, llm 13, auth 10, waiting 9, session 10, core 6, options 7, safety 7, wrapup 10, plan 6, voice 4, settings 3, research 4, privacy 3); `tsc` passes.

## ⏭️ Next

**M12: Polish and pilot checklist**
- Error states, notifications low by default (done: there are none), the anti-dependency note (done: wrap-up), a **slow 3G throttle test** with polling resuming after a network drop, and `PILOT_CHECKLIST.md`.
- Still open:
  - fixture batch 2 (options for DR3, and `entry_check`, `plan_overlap` and `transcribe` on real calls) and the team's review of batch 1
  - voice on a real Android phone (DR4)
  - a full real session's call count (≤ 11)

## 📋 All milestones

| # | Milestone | Status |
|---|---|---|
| M1 | Skeleton, config, MongoDB connection | ✅ done |
| M2 | Credential auth, couple accounts, seed script | ✅ done |
| M3 | Waiting room and presence | ✅ done |
| M4 | Session state machine, sync, pause and leave | ✅ done |
| M5 | LLM layer and language fixtures | ✅ done |
| M6 | Core loop: tell, clarify, own summary, shared view | ✅ done |
| M7 | Options, recommendation, couple plan | ✅ done |
| M8 | Calm and safety: heat check, safety stop, help | ✅ done |
| M9 | Wrap-up: save, forget, delete, purge | ✅ done |
| M10 | Voice, plan-together mode, About-me notes | ✅ done |
| M11 | Research logging, CSV export (the micro-survey was done in M9) | ✅ done |
| M12 | Polish and pilot checklist | ⬜ todo (next) |

Legend: ⬜ todo · 🟨 in progress · ✅ done · ⛔ blocked

## 📝 Notes

- Node ≥ 22.18 is required (`.ts` scripts run directly with Node, no extra tool). Developed on Node 25.
- `package.json` has `"type": "module"`.
- Tests that talk to the dev server need `LLM_MOCK=true` in `.env.local` (the default). `npm test` takes about 4 minutes.
- `AGENTS.md` is created automatically by `next dev` (Next.js's notes for coding agents). Leave it; it comes back if deleted.
- Real secrets live only in `.env.local` (git-ignored). `.env.example` must keep placeholders only. (On 2026-12-14 `.env.example` was found to be a copy of `.env.local` with real secrets; it was restored to placeholders before any commit.)
- On Vercel, set `SESSION_COOKIE_SECRET` in the project's environment variables too.

## ⚠️ Blockers / open items

- **Gemini latency and availability (2026-12-17):**
  - `gemini-3.8-flash` (main) returned 503 "high demand" and timed out.
  - `gemini-3.6-flash` answered, but took 28–43 s per call, and up to 230 s with retries.
  - A disagreement session makes 5–7 calls in a row (clarify, summary, shared view), so on the free tier each step can mean a wait of more than 30 s.
  - Re-test on another day and on the paid tier (D1) before the pilot. If it stays slow, consider `thinkingConfig` (lower thinking) or a faster model. That's a team decision, since it affects quality.
- **Fixture review (DR8):** batch 1 results need the team's hand review (`tests/fixtures/results-2026-12-17.md`), and batch 2 is still to run.
- **Safety decisions to confirm with the team (M8):**
  - The keyword screen is used only when the AI check can't run, and on own edits and plan edits. Its terms are broad, so it may stop a session on a false positive.
  - A safety stop deletes the session's content at once.
  - **Verify the help directory (D5)**: 999, 109, and the Kaan Pete Roi link (kaanpeteroi.org).
- Memory is used only in the shared steps (shared view, options, suggestion, where ideas meet), and only the latest remembered session. It also needs "Remember past sessions" on for both. The team may want it elsewhere too.
- **Plan-together mode shows both partners a paraphrase of each one's ideas**, including "only one of you listed X (Rafi)", as screen 22 intends. The idea screen says so before sharing. Confirm with the team that this fits §8.1.
- **Voice must be tried on a real Android phone** (DR4). The microphone needs HTTPS (fine on Vercel; on a LAN IP over http, Chrome blocks it).

- **`ADMIN_EXPORT_TOKEN` in `.env.local` is short and word-like.** Replace it with a long random value before the pilot (`openssl rand -base64 32`), and set the same value in Vercel.
- Consent and privacy wording (EN + BN) on `/consent` and `/login` should be reviewed by the team and matched to the paper consent form.
- Open decisions D1–D6 (spec §13) are still with the team. D1 (enable Gemini billing) and D5 (verify help numbers) must be settled before the pilot.
