# CLAUDE.md: Let's Talk It Through Together (prototype)

> **What this is:** a joint-session AI for couples in Bangladesh. Two partners each log in on **their own phone** with **credentials the research team gave them**, meet in a **waiting room**, and the session starts **only when both have joined**. Each partner tells their side privately, then checks and corrects their own AI summary. Both confirm a shared picture, and only then, if both ask, does the AI offer options. **It never decides who is right.**
>
> **Why:** this is the system part of a CHI-style HCI systems paper (CSE 731, BRAC University, Fall 2026, Group Goten). Every feature must trace to a design requirement (DR) in §4. **If it doesn't trace, don't build it.**

---

## 📍 Status tracker (Claude Code: update this after every milestone)

| # | Milestone | Status | Notes |
|---|---|---|---|
| M1 | Skeleton, config, MongoDB connection | ✅ done | 2026-12-12: `/api/health` returns `{ db: "ok" }` against Atlas; indexes created; Gemini key and all 4 model IDs verified. |
| M2 | Credential auth, couple accounts, seed script | ✅ done | 2026-12-14: `npm run test:auth` passes 10/10 against Atlas (no sign-up, single device, lockout, bcrypt only, consent gate). The cross-couple 404 guard is built (`findSessionForUser`); its route-level check runs in M3, when session routes exist. |
| M3 | Waiting room and presence ("your partner hasn't joined yet") | ✅ done | 2026-12-14: `npm test` 19/19 (auth + waiting room) against Atlas; two isolated browsers reach check_in together (A 1.7 s / B 0.8 s after Join at 390 px; 1.4 s at 1280 px). UI from Figma M04–M06 / W04–W06. |
| M4 | Session state machine, sync, pause and leave | ✅ done | 2026-12-14: `machine.test.ts` 13/13 (every allowed transition with its gate met and unmet, all 149 other pairs rejected); `npm test` 42/42. Check-in (07) and Pause (18) built and checked in two browsers at 390 and 1280. |
| M5 | LLM layer and language fixtures | ✅ done | 2026-12-17: `llm.test.ts` 10/10 (mock, retry, fallback, budget, pacing, no content in logs, overlap, keyword screen); mock flow makes zero Gemini calls; a simulated 429 shows the break to both and recovers (`core.test.ts`). Fixture batch 1 (9 + 1 pair) in `tests/fixtures/results-2026-12-17.md`, **team review pending**. |
| M6 | Core loop: tell, clarify, own summary, shared view | ✅ done | 2026-12-17: **Minimum demoable prototype.** `core.test.ts` 6/6 (every gate, Something's missing, §8.2 regeneration, §9.3 break and 10-min pause) and `privacy.test.ts` 2/2; `npm test` 60/60. Screens 08–13 and 20 checked at 390 and 1280. |
| M7 | Options, recommendation, couple plan | ✅ done | 2026-12-17: `options.test.ts` 6/6 (options and suggestion each need both taps; either partner can write a plan, take it from here or skip; the shared plan uses revisions, and any edit clears both agreements; tidy on request; another couple gets 404); privacy test extended through planning; `npm test` 66/66. Screens 13 (next step), 14 and 15 checked at 390 and 1280. |
| M8 | Calm and safety: heat check, safety stop, help | ✅ done | 2026-12-17: `safety.test.ts` 7/7: a cue stops the session, and only the writer sees help (19). The partner sees "paused" (23), and nothing in their data names the reason. With the AI down, the keyword screen still stops the session, and nothing moves past telling unchecked. Cues in answers and own edits are caught too. A high-heat pause suggestion goes to the writer only. Home shows "resting" and Start is refused (503). The `llm.test.ts` resting test also passes. Screens 19, 23 and the heat card were checked at 390 and 1280. |
| M9 | Wrap-up: save, forget, delete, purge | ✅ done | 2026-12-17: `wrapup.test.ts` 8/8: without a joint save every content document is deleted at close (DR6), and a full session makes 11 AI calls. Both must choose save or remember. Saved sessions keep only the shared summaries and plan, with no TTL. Delete for me and Delete for both work in wrap-up and on saved sessions, Forget this works, the partner is told of every change, and the time rules hold. `privacy.test.ts` now runs through to the close. Screen 16, the saved session and the Home list were checked at 390 and 1280. 2026-12-18: the rest of the wrap-up. Finish now leads to the micro-survey (17), and "Remember for next time" now feeds the next session's shared steps until either partner forgets it (T5, G12). `wrapup.test.ts` is now 10/10. |
| M10 | Voice, plan-together mode, About-me notes | ✅ done | 2026-12-18: plan-together mode: each partner lists ideas privately, then one `plan_overlap` call gives screen 22, and either partner can start from the suggestion or write their own. Voice: "Hold to speak" sends the recording once to the transcribe model, and it is never stored. Settings (screen 21): language, tone with a preview, About-me notes, notifications, and "Remember past sessions", needed by both for memory. `plan.test.ts` 6/6, `voice.test.ts` 4/4, `settings.test.ts` 3/3, `llm.test.ts` 13/13, `machine.test.ts` 16/16; privacy extended to About-me. Hold to speak was checked in headless Chrome with a fake microphone. **Still to check on a real Android phone (DR4).** Screens 08, 21 and 22 were checked at 390 and 1280. |
| M11 | Research logging, micro-survey, CSV export | ✅ done | 2026-12-18: every §11 item is logged with no content: login, waiting-room timing, every state transition, taps and counts, pause / leave / resume. `GET /api/admin/export` returns events or surveys as CSV by couple code and role, reads only those two collections, and has a token gate and formula-injection protection. The micro-survey was built in M9. `research.test.ts` 4/4; `npm test` 114/114. Also fixed: simultaneous typing in the shared plan now merges (`lib/merge.ts`, `merge.test.ts` 6/6, two-browser check 6/6). |
| M12 | Polish and pilot checklist | 🟨 in progress | 2026-12-19: `doc/PILOT_CHECKLIST.md` written for a free-tier pilot (about 3 sessions a day in total). Pilot couples C81–C83 seeded (study keeps C01 onward). Still to do: error states, the 3G throttle test and polling after a network drop. |

Legend: ⬜ todo · 🟨 in progress · ✅ done (acceptance checks pass) · ⛔ blocked (write why)

---

## ⚡ How to use this file (for the human)

Open Claude Code in the repo and use these prompts:

| You want to… | Say to Claude Code |
|---|---|
| Start the next milestone | `Do the next ⬜ milestone in CLAUDE.md. Plan first, then build, then run its checks.` |
| Do one specific milestone | `Do M3 from CLAUDE.md.` |
| Check progress | `Run the acceptance checks for all ✅ milestones and update the status tracker.` |
| Create study accounts | `npm run seed:couples -- --count 7` (see §6.3) |
| Review privacy | `Audit the code against §8 privacy rules and list any violations.` |
| Change a decision | Edit §5 or §13 yourself first, then tell Claude Code to apply it. |

---

## 0. Rules for Claude Code (read every session)

1. **Work one milestone at a time** (§12). Plan briefly, then build, then run that milestone's checks (§14), then update the **Status tracker**. Don't start the next milestone unless asked.
2. **Keep it simple and from scratch.** Use only the stack in §5. Ask before adding any dependency not listed there. Prefer small, readable files.
3. **When editing existing files, change only the relevant chunks.** No whole-file rewrites.
4. **The privacy rules in §8 are hard constraints.** Breaking one is a bug even if the UI works.
5. **No hard-coded model names or secrets.** Everything comes from `.env` (§5.2).
6. **Enforce all authorization on the server.** The client is never trusted for who you are, which couple you belong to, or which state the session is in.
7. **Frontend follows `design/DESIGN.md` and the PNGs in `design/screens/`** (frozen exports of the [Figma file](https://www.figma.com/design/ZKY50KQ1pVxn4l4EiXhNvh/Talk-it-through?node-id=4-4)): mobile M01–M23 (390 px), web W01–W23 (1280 px). Reuse `components/ui/` and the tokens in `app/globals.css`. DESIGN.md decides only how things look; if it or a PNG conflicts with this file, **this file wins**.
8. When something is ambiguous, check §13 Open decisions. If it isn't there, **ask**; don't guess.

---

## 1. Research context

- **Problem: the single narrator.** One partner asks an AI, so the AI hears one side and tends to agree with it. In the survey (N=50), 30 had asked AI about their relationship alone, and for 18 of them the partner didn't know.
- **Gap:** no shared-session system that **confirms the accuracy of each side before advising**, and none studied with Bangladeshi couples.
- **RQ3 (this prototype's job):** after one week of use, how do partners perceive the **fairness and accuracy** of the confirmed summaries, and the tool's **ease of use, helpfulness and reliability**? The app must be stable for a one-week field study and must log the evidence (§11).
- **Concept C1 "Joint Room"**, with private drafting (from C2), everyday planning topics (from C4), and "help me put this into words" (from C3).
- **Course requirement:** at least 3 meaningful user tasks beyond login. Ours:
  1. start a session and wait for or join the partner
  2. tell your side, then check, correct and confirm your own summary
  3. confirm the shared view as fair and optionally get options and write a plan
  4. plan something together
  5. control saving and deletion

---

## 2. Users and context

- Adults (18+) in a committed relationship in Bangladesh (or Bangladeshi abroad), mostly aged 21–30. Many live in the same city but separately, or long-distance.
- **Language:** Bangla, English and **Banglish** mixed. Some want English only; some want Bangla in Bangla script.
- **Device:** each partner uses their own phone. Design mobile-first at 390px. Expect slow mobile networks.
- **No self-registration.** The research team creates accounts and hands them out privately (§6). People are identified only by codes, never by real names.

---

## 3. Glossary

| Term | Meaning |
|---|---|
| **Couple** | A pair of study accounts, e.g. `C01`. |
| **Partner A / Partner B** | The two accounts in a couple: `c01-a`, `c01-b`. (Gender-neutral by design; see §13.) |
| **Session** | One live conversation for one couple. Only that couple's two accounts can ever join it. |
| **Waiting room** | The state where one partner has joined and the other hasn't yet. |
| **Present** | A partner whose device sent a heartbeat in the last 20 s. |
| **Private** | Data readable only by its author (drafts, own summaries, edits, About-me notes). |
| **Shared** | Data visible to both, created only after both confirm. |

---

## 4. Design requirements (source of truth, from the paper's Table 2)

| ID | Requirement | Build |
|---|---|---|
| **DR1** | Collect both accounts before any output; show when the other side is missing. | Turn-taking input; an "other side not heard yet" notice; no AI output until both submit. |
| **DR2** | Each partner privately corrects their own account; nothing advances until both confirm. | A clarifying question first; private editor with **Edit myself** and **Explain to the AI**; a content-free "edited" marker; **Something's missing**; a confirm gate at every stage. |
| **DR3** | Reflect first; suggest only when both ask, with reasons, never a verdict. | An agree / differ / misunderstanding view; 2–3 unranked options; a recommendation only if both tap. |
| **DR4** | One live session from own phones, quick start, typing or voice. | Credential login on each phone, a **waiting room**, one-tap join. **Voice notes are off since 2026-12-24** (Gemini removed; the OpenRouter model is text-only): typing only. Report as a limitation. |
| **DR5** | Calm first; detect heat and suggest pauses; admit limits and refer to people; either partner can pause. | Check-in, pause and cool-down, heat suggestion, help directory on severity cues. |
| **DR6** | Private by default; nothing kept unless both agree; delete for me or both; no developer access. | No saving by default, joint save with notice, delete for me or both, content purge, no passive listening. |
| **DR7** | Invite gently, in the partner's own words; value beyond fights. | A short note to the partner on session start, a **Not now** option, plan-together and check-in topics. |
| **DR8** | Bangla, English and Banglish; keep Bangla script. | Mixed input. The facilitator **answers each partner in the language they wrote in** (or one they fix in Settings); everything both partners see is **in English** (changed 2026-12-25). |
| **DR9** | Non-judgmental, culturally aware, human-sounding tone with a choice of register. | A Friend / Advisor tone setting; guardrails on religion, gender and family. |
| **DR10** | Guard against dependence and known reasons people quit. | An anti-dependency note, notifications low by default, one-tap repair, opt-in progress. |

**Not building:** self-registration, social-media linking, passive listening, gamification, and showing one partner's raw words to the other.

---

## 5. Decisions

### 5.1 Tension decisions (paper T1–T6). Implement exactly.
- **T1:** corrections stay private. The shared view shows a content-free "edited" marker. Sharing edits is opt-in.
- **T2:** no verdict, ever. Options appear only when **both** tap Show options. A single recommendation appears only when **both** tap Suggest one.
- **T3:** **either** partner can pause or leave at any time. **Leave ends the session for both** (changed 2026-12-23 at the team's request; it used to give a `paused` state). Leave has an optional **Keep what you worked out** toggle (off by default; shown only once something shared exists). Without it the session closes and everything is purged. With it the partner gets wrap-up with "X left the session" and decides too: it's kept only if both choose to keep it (§8.3). **Only deletion needs both.**
- **T4:** no social-media linking. Private About-me notes shape tone but are **never quoted** to the partner.
- **T5:** memory is off by default, opt-in per session by both, with **Forget this**.
- **T6:** help and referral appear only on severity cues. **On abuse or self-harm cues: stop joint features and show help privately** to the writer.

### 5.2 Tech stack (decided; ask before changing)

| Layer | Choice | Why |
|---|---|---|
| App | **Next.js (App Router, TypeScript) + Tailwind** | One codebase for UI and API routes; free hosting on Vercel. |
| Database | **MongoDB Atlas (free M0 cluster)** with the official **`mongodb` Node driver** (no Mongoose) and **`zod`** for validation | Team choice; a flexible document model; light and from scratch. |
| Auth | **Custom**: `bcryptjs` password hashes and a random session token in an **httpOnly cookie**, stored in an `authSessions` collection | No NextAuth needed; easy to revoke; supports single-device login. |
| Live sync | **Polling with a version counter**: the client polls `GET /api/session/:id/state?since=<version>` every 2 s; presence uses a heartbeat every 10 s | Works on Vercel serverless (no websockets) and is reliable on mobile networks. *Upgrade path:* SSE or Socket.IO on a separate server, only if the pilot shows lag. |
| LLM | **OpenRouter** (OpenAI-compatible chat completions over plain `fetch`, no SDK), **server-side only**, JSON-schema output. Model from `.env` (`openai/gpt-oss-120b` as of 2026-12-24) | The Gemini free-tier limit was reached on 2026-12-23 and Gemini was removed on 2026-12-24 (§9.4). Paid credits; requests only go to providers that don't store prompts (§9.2). |
| Voice | **Off** (since 2026-12-24): the model is text-only. Typing only. | DR4 limitation. |
| Hosting | Vercel (app) + MongoDB Atlas (data) | Nothing runs on a team member's PC. |

**Environment variables** (`.env.local`; commit `.env.example` only):
```
MONGODB_URI=            # Atlas connection string
MONGODB_DB=talkitthrough
OPENROUTER_API_KEY=
OPENROUTER_MODEL=openai/gpt-oss-120b # exact model ID from openrouter.ai/models
OPENROUTER_FALLBACK_MODEL= # optional: a second OpenRouter model ID
OPENROUTER_CHECK_MODEL=   # optional: model for entry_check (heat + safety); default OPENROUTER_MODEL
OPENROUTER_REASONING_EFFORT=low # optional: low | medium | high (gpt-oss reasoning; hidden from the reply)
LLM_OPENROUTER_DAILY_BUDGET=500 # optional: app-side cap per model per day (cost guard); default 500
LLM_OPENROUTER_RPM=20     # optional: calls per minute per model (pacing, §9.2); default 20
LLM_QUOTA_RESET_UTC=08:00 # when the app's daily budget resets, in UTC
LLM_MOCK=true             # true = canned JSON, no AI calls (default during development)
SESSION_COOKIE_SECRET=  # random 32+ bytes
STUDY_MODE=true
ADMIN_EXPORT_TOKEN=     # protects the researcher export route
```

**MongoDB connection on Vercel:** cache one `MongoClient` on `globalThis` in `lib/db.ts` and reuse it across invocations. Never open a new client per request.

### 5.3 Folder structure
```
app/
  login/                      # username (or chosen name) + password
  forgot/                     # forgotten password (§6.1.10)
  setup/                      # first login: name + new password (§6.1.9)
  home/                       # start session / join waiting session / plan together / settings
  session/[id]/               # live room; renders by state (§7)
  settings/                   # output language, tone, About-me, notifications
  help/
  api/
    auth/login, auth/logout, auth/me, auth/setup, auth/reset, auth/name
    session/start, session/[id]/join, /state, /heartbeat, /action
    presence                  # app-wide heartbeat from Home (online / open session)
    llm/[step]                # internal; called only by session actions
    admin/export              # researcher CSV (token-protected)
lib/
  db.ts                       # cached MongoClient + collection getters
  auth.ts                     # hash, verify, createSession, requireUser()
  presence.ts                 # heartbeat + isPresent()
  session/machine.ts          # allowed transitions + guards
  session/views.ts            # per-user view builders (privacy filter, §8)
  llm/provider.ts, llm/prompts/*.ts, llm/schemas.ts
  log/events.ts
scripts/
  seed-couples.ts             # creates couples + credentials (§6.3)
  create-indexes.ts
tests/
  privacy.test.ts, machine.test.ts, auth.test.ts, fixtures/mixed_language.json
components/ui/                # shared components from design/DESIGN.md §2
public/icons, public/brand/   # SVGs exported from Figma (<name>-<size>-<colour>.svg)
design/DESIGN.md              # UI spec: tokens, components, layout shells, screen table
design/screens/               # M01–M23.png (mobile), W01–W23.png (web), foundations.png, rationale.png
```

---

## 6. Authentication and couple accounts ⭐

### 6.1 Rules
1. **No sign-up page.** Accounts exist only if the research team created them with the seed script.
2. Each couple `Cnn` has exactly **two accounts**, linked by `coupleId`: `c1a` and `c1b` for couple `C01` (since 2026-12-25). Accounts made earlier keep the old form, e.g. `c81-a`.
3. A user can see and join **only sessions of their own couple**. Every API route calls `requireUser()` and checks `session.coupleId === user.coupleId`. A mismatch returns **404** (not 403), so session IDs aren't confirmed to exist.
4. Each partner logs in **on their own device**. **One active device per account:** a new login revokes that account's older `authSessions`. The old device sees "You were signed in on another device."
5. If a browser already holds partner A's cookie and someone logs in as B there, A's cookie is replaced. (Each phone holds one account.)
6. **Login protection:** after 5 failed attempts on one username, lock it for 10 minutes (the `loginAttempts` collection). Show a neutral "Username, name or password is incorrect" message. The username and the chosen name share one count. Unknown names are counted under an HMAC, never as typed.
7. Cookie settings: `httpOnly`, `secure`, `sameSite=lax`, 14-day expiry (covers the study week). Logout deletes the `authSessions` document.
8. **First login:** show the consent screen (§8.10) and the privacy promise once per account. Record `consentedAt`.
9. **First-login setup (2026-12-25, team decision), before consent.** New accounts carry `mustSetup`. After logging in with the given username and password, the person must choose a **name** (saved as `displayLabel`, shown in sessions instead of the username) and a **new password** at `/setup`. They are then signed out and log in again with the **given username or the chosen name** (2026-12-26) and the new password. Until that is done the server refuses every other page and API route.
   - The username and couple code never change, so logs and exports stay traceable. The name is never in `events`, `surveys` or the export.
   - Only bcrypt hashes are stored. The given password no longer logs in; its hash is kept (`givenPasswordHash`) only for rule 10.
   - **No password strength rules**; the only limit is 72 bytes (bcrypt).
   - Names: letters, digits, spaces and `. ' -`, up to 30 characters, not shaped like a username, and **unique in the whole study**, ignoring case: people log in with it, and with no password rules two people with the same name and password could otherwise open each other's sessions. The refusal says only that the name is in use. The name is sent to the AI, and the page says so.
10. **Forgotten password (2026-12-26, team decision):** `/forgot`, linked from the login page. The **given username and given password** allow a new password. All devices are then signed out and any login lockout is cleared. It has its own 5-try lockout. An account that hasn't done rule 9 is told to log in with the given password. If the given password is lost too, use `--reset`.
    - **Consequence:** whoever holds the given password (the partner's email, the researcher's CSV) can set a new password for that account. The owner would notice, because their devices are signed out and their password stops working.
11. **Changing the name (2026-12-26, team decision):** Settings → Change name asks for the current password; wrong tries count towards the login lockout. The old name stops working for login; the username always works.

### 6.2 Login screen
- Fields: **Username or name** (e.g. `c1a`, or the name chosen at setup) and **Password**. Show/hide toggle. A **Forgot password?** link (§6.1.10). Large tap targets.
- Short text in English and Bangla: "Use the login your research team gave you. Please use your own phone."
- After login, go to **Home**. If the partner is already waiting in a session, show a banner: **"Your partner is waiting for you. Join session →"**

### 6.3 Seed script: `npm run seed:couples -- --count 7 [--start 1]`
- Creates couples `C01…C07` with users `c1a`, `c1b`, and so on, each with `mustSetup` (§6.1.9).
- Generates **readable random passwords** (e.g. `tulip-4827-river`) and stores **bcrypt hashes only**.
- Writes **`credentials/couples-<date>.csv`** (`couple, username, password`) for the researcher to send to each partner's **study-issued email** separately. **`credentials/` is in `.gitignore`. Never commit it.**
- Idempotent: it skips a partner who already has an account. A `--reset c3b` option regenerates one password (the chosen name is kept); it is also the new given password for §6.1.10.
- `--backfill-given` (run once): stores the given password's hash, from the CSVs, for accounts set up before 2026-12-26, so they can use `/forgot`. It changes no current password.

### 6.4 Data model: auth collections
```ts
couples:      { _id, code: "C01", createdAt, studyStartAt?, studyEndAt?,
                sessionLimit?, sessionsCountFrom? }   // §7.1: own limit (default 12), last reset of the count
users:        { _id, username: "c1a", passwordHash, givenPasswordHash?, coupleId, role: "A"|"B",
                displayLabel?: string,       // chosen name, e.g. "Rafi"; unique, also a login
                settings: { outputLanguage: "mixed"|"english"|"bangla", tone: "friend"|"advisor",
                            notifications: "low"|"off" },
                mustSetup?: boolean,         // until the first-login setup is done (§6.1.9)
                consentedAt?, createdAt }
authSessions: { _id, tokenHash, userId, createdAt, expiresAt, userAgent }   // TTL index on expiresAt
loginAttempts:{ _id, username, failedCount, lockedUntil? }
```
Indexes: `users.username` unique; `users.displayLabel` unique ignoring case, where set; `authSessions.tokenHash` unique; a TTL index on `authSessions.expiresAt`.

---

## 7. Session flow ⭐

### 7.1 Starting and joining (the waiting room)

```
Partner A taps "Start a session" → picks topic + writes a short note to B
        │
        ▼
 [waiting]  A sees: "Your partner hasn't joined yet 💬"  (+ the note A sent, + Cancel)
        │        B (on their own phone, after login) sees banner: "Your partner is waiting. Join →"
        │        B sees A's note + [Join now] [Not now]
        ▼
 B taps Join  ──►  both present?  ──yes──►  [check_in]  (session starts for both)
                                   └─no──►  stay [waiting]
```

- **Only one open session per couple at a time.** If one is already `waiting` or active, "Start" becomes "Join the open session".
- **At most 12 sessions in total per couple** (team request 2026-12-26; `MAX_SESSIONS` in `lib/session/limit.ts`). A session counts once both have joined (`startedAt`), however it ends; cancelled and timed-out invites don't count. After that the server refuses a new session (403 `session_limit`), and the start buttons open a pop-up: "Your total session limit is over. If you want to increase the limit, talk with the research team." An open session and saved sessions stay reachable. The research team shows, raises or resets the count with `npm run sessions:limit` (`--couple C01 --limit 15`, `--couple C01 --reset`, `--all --reset`). A reset only moves the date the count starts from; it deletes nothing.
- **Not now:** B can decline gently. A sees "Your partner can't join right now. Try again later 🙂". The session moves to `cancelled` with no content stored.
- **Waiting timeout:** after 30 minutes in `waiting`, the session is auto-cancelled and A sees a gentle note.
- **Presence while waiting:** A's screen shows B's state: *not logged in*, *online but not joined*, *joined*. (Only presence, never what B is doing elsewhere.)
- **Both must be present to start.** The server moves `waiting → check_in` only when both `participants[].joinedAt` are set **and** both are present (a heartbeat in the last 20 s).

### 7.2 Presence during the session
- Each client sends `POST /heartbeat` every 10 s while the session tab is open.
- If a partner has been absent for over 45 s mid-session, the other sees **"Your partner seems to be offline. We'll wait."** The session auto-moves to `paused` after 2 minutes absent, and resumes like any pause: when both are present and the 2-minute timer has ended, or sooner if both tap **I'm ready**.

### 7.3 State machine (`lib/session/machine.ts`)

```
waiting → check_in → telling → clarifying → reviewing_own → shared_review
        → [options_shown → recommendation_shown] → planning → wrap_up → closed
waiting → cancelled          (Not now / Cancel / 30-min timeout)
any active → paused → back to previous state (both present, and the 2-minute timer ended or both tapped "I'm ready")
any active → safety_stop     (§8.7)
any active or paused → closed   (Leave, T3; nothing kept)
any active or paused → wrap_up  (Leave with "Keep what you worked out"; the partner decides)
```

| State | What happens | Gate to move on |
|---|---|---|
| **waiting** | As in §7.1. | Both joined and present. |
| **check_in** | Calm first: each partner rates how they feel (1–5). If either rates high tension, offer a 2-minute cool-down. | Both done. |
| **telling** | Each partner writes or speaks their side **privately**. "Help me put this into words" rewrites only their own draft. The UI shows "Waiting for your partner to share their side." | Both submitted. |
| **clarifying** | The AI asks each partner up to 3 private questions. Answer or skip. Then both are offered more: only if **both** tap **Ask us more questions** (T2) does the AI ask each up to 3 more, building on their own side and earlier answers. The same offer comes once more after those, for up to 4 more, the last ones: **3 + 3 + 4, 10 at most each** (2026-12-26, team decision). | Both done, and either one partner taps **Go to our summaries** (at either offer) or both have finished the last round. |
| **reviewing_own** | A private AI summary is shown only to its author: **Accept / Edit myself / Explain to the AI**. The partner's status chip shows progress but not content. | Both confirm. |
| **shared_review** | Both see their confirmed summaries (with an "edited" marker if edited), then **Where you agree / Where you differ / Possible misunderstandings**. Each taps **This is fair** or **Something's missing** (which sends that partner back to `reviewing_own`). | Both tap This is fair. |
| **options_shown** | For every topic. Only if both tap **Show options**, on the shared view or still while planning (once per session): 2–3 unranked cards, each with why it might help and what it asks of A and of B. **Suggest one** needs both taps (T2). There is also **We'll take it from here**. | Optional. |
| **planning** | The couple writes their own plan. The AI only tidies wording on request. Both tap **We agree**. | Both agree, or skip. |
| **wrap_up** | Save choices: **Don't save** (default) / **Save what you worked out** (summaries, shared view, options, plan) / **Remember for next time** (both must choose it); **Forget this**; **Delete for me**; **Delete for both** (needs both). An anti-dependency note, then the micro-survey (§11). | Both done, or a 10-minute timeout. |
| **closed** | Content is purged unless both chose to save (§8.3). | none |

**Plan-together mode:** the same skeleton, lighter. Each partner lists ideas privately, the AI highlights overlaps and differences, and the couple picks or writes a plan. Options and a suggestion are offered here too (both taps, no fair step), built from where the ideas meet, never from the private lists.

**Always visible in the room:** Pause (shared cool-down overlay; hidden once a partner has left), Leave (ends the session for both, T3), 🔒 "Only you two", Help, and the partner's presence dot.

### 7.4 Session data model
```ts
sessions: { _id, coupleId, topicType: "disagreement"|"decision"|"plan"|"checkin",
            state, prevState?, version: number,            // bump on every change (polling)
            startedBy: userId, noteToPartner?: string,      // DR7, shown on join screen
            participants: [{ userId, role, joinedAt?, lastSeenAt?, checkIn?: { rating, at },
                             submittedAt?, clarifiedAt?, ownConfirmedAt?, fairAt?, wantsOptions?,
                             wantsSuggestion?, planAgreedAt?, readyAt?, doneAt?,
                             saveChoice?: "none"|"save"|"remember", deleteBoth?, deletedAt?,   // wrap-up (M9); deletedAt = "Delete for me"
                             surveyAt?,                     // answered or skipped the micro-survey (M9)
                             // AI progress, no content (M6):
                             questionCount?, answeredCount?, summaryAt?, rewriting?,
                             moreYes?, noMore?, moreRounds?,   // offers of more questions said yes to; said no; follow-up rounds written
                             // safety (M8), never in the partner's view:
                             checkDueAt?, checkedUpTo?,     // entries waiting for entry_check / checked up to
                             heatAt? }],                    // high heat: suggest a pause to this partner only
            open?: true,                                    // unique per couple while not closed/cancelled
            cancelReason?: "cancel"|"not_now"|"timeout",
            pause?: { by: userId, kind: "pause"|"cooldown"|"offline"|"assistant", at },   // "leave": older sessions only
            left?: { by: userId, at, keep: boolean },          // Leave ended the session (T3); keep = wants to keep it
            planSkipped?, wrapUpAt?,
            sharedAt?,                                      // the shared view exists (M6)
            optionsAt?, suggestionAt?,                      // options / suggestion exist (M7)
            choice?: { by: userId, kind: "plan"|"done"|"skip_plan", at },  // who moved you both on (M7, T3)
            ai?: { lockUntil?, brk?: { since, attempt, nextAt } },  // AI worker lock + "short break" (§9.3)
            safety?: { by: userId, at },                    // whose entry stopped it; shown to that partner only (M8)
            saved?: { at, remember: boolean, forgotBy? },   // both chose to keep it (M9)
            deletedAt?,                                     // the saved content was deleted for both (M9)
            createdAt, startedAt?, closedAt? }

// PRIVATE (author-only) — §8
privateEntries:   { _id, sessionId, authorId, kind: "side"|"clarify_answer"|"ideas"
                    |"clarify_questions"|"explain",           // the AI's questions to this author; an "Explain to the AI" correction
                    text?, inputMode?, questions?, more?, index?, reasons?, createdAt, purgeAfter }
privateSummaries: { _id, sessionId, authorId, summary, keyFeelings[], keyNeeds[],
                    edited: boolean, rewriteCount, confirmedAt? }
aboutMe:          { _id, userId, notes, updatedAt }     // one per user (M10); only for that user's own summaries (T4)
// users.settings: { outputLanguage, tone, notifications: "low"|"off", rememberPast?: boolean }  (screen 21, M10)
// privateEntries "side" / "ideas" carry inputMode: "typed" | "voice" (always "typed" since voice is off, 2026-12-24)

// SHARED, plan-together mode (M10): where both idea lists meet, in the AI's words
ideaOverlaps: { _id, sessionId, overlap: { title, overlaps[], differences: [{ idea, from: "A"|"B" }], suggestedPlan },
                forB?, createdAt, purgeAfter }

// SHARED (both partners, created only after gates pass)
sharedViews:  { _id, sessionId, confirmedSummaries: {A, B, editedA, editedB},
                agree[], differ[], misunderstandings[],   // in English, A's tone
                forB?: { agree[], differ[], misunderstandings[] },  // B's, when B's tone differs (DR9)
                createdAt, purgeAfter }
optionSets:   { _id, sessionId, options: [{title, why, asksOfA, asksOfB}], suggestion?: {suggestion, reasoning, caveats},
                forB?, suggestionForB?, createdAt, purgeAfter }   // B's tone when it differs (DR9)
plans:        { _id, sessionId, text, rev, updatedBy?: "A"|"B", tidied?, updatedAt, purgeAfter }
                // an edit sends { text, rev, base }: if the partner saved meanwhile, edits to different
                // parts are merged (lib/merge.ts, also live in the open editor); the same words → 409
                // agreement is participants[].planAgreedAt; an edit must name `rev` and clears both agreements

// RESEARCH (no content) — §11
events
surveys:      { _id, sessionId, coupleCode, role, skipped, answers?: { accurate, fair, understood, easy, reliable } (1–5),
                comment?, at }       // one per partner per session; no userId; never shown to the partner; no TTL
```
**`/state` returns a per-user view built by `lib/session/views.ts`, never raw documents** (§8.1). A `safety_stop` is sent to **both** partners as the state `"stopped"`; only the writer's view has `showHelp: true` (§8.7).

**Ending a session (M9):** on `closed`, content is deleted unless both chose to save. A joint save keeps what both partners already saw: `sharedViews` (or `ideaOverlaps`), `optionSets` and `plans`, with `purgeAfter` removed (options since 2026-12-25). Private entries and private summaries are always deleted. A `safety_stop` deletes all content at once. A paused session older than 24 h (the content TTL) is closed.

**Memory (T5, G12; M9):** the couple's most recent session that **both** chose to remember is background for the next sessions' shared steps (`shared_view`, `options`, `recommend`): its two confirmed summaries and the plan, in a `<remembered>` tag. It is never used for a partner's own summary. It stops as soon as either partner taps Forget this or deletes it. Both partners see a note saying the AI can use it, with a link to see or forget it. Each use is logged as `memory_used` (step only).

---

## 8. Privacy, safety and ethics: hard constraints 🔒

1. **One partner's raw words never reach the other's device.** All reads of private collections filter on `authorId = currentUser`. `views.ts` builds each user's response explicitly. It never spreads whole documents. **Test (`tests/privacy.test.ts`):** log in as B and call every endpoint; assert that no A-private text appears in any response.
2. **The AI may read both sides** to write the shared view, but prompts forbid quoting private words or edits. A server check regenerates the shared text if it overlaps a private entry verbatim (e.g. 8 or more consecutive words).
3. **Nothing is saved by default.** On `closed` or `cancelled` without a joint save, delete all content documents for that session. As a safety net, content documents get `purgeAfter = now + 24h` with a **TTL index**. Only `events` and `surveys` remain.
4. **Delete for me** removes your own content now. **Delete for both** needs both taps. The partner is notified of any save, memory or delete change.
5. **No developer access to content.** The admin export reads only `events` and `surveys`. (In the paper, state honestly that the database operator could technically access the content; the mitigations are the no-save default, TTL purge and short retention.)
6. **No passive listening.** Voice is off (2026-12-24), so no audio is recorded at all. If voice returns: record only while the mic is active and discard audio after transcription.
7. **Safety stop (T6):** `entry_check` (plus the local keyword screen as a backup, §9.3) runs on every submitted entry. On abuse, violence, coercion or self-harm cues: move to `safety_stop`, show the **help directory privately** to the writer, and show the partner only "This session has been paused." **Never reveal the reason.**
8. **Help directory** in Bangla and English. **Verify every number before the study:** national emergency 999, the women and children violence helpline 109, an emotional-support line such as Kaan Pete Roi, and an option to talk to a counsellor or trusted family member.
9. **First-run notice:** messages are processed by a third-party AI service (OpenRouter); don't type full names, workplaces or identifying details.
10. **Consent:** adults 18+ only. Each partner consents separately (on paper or a form, plus an in-app consent screen on first login). Couples reporting violence or abuse are excluded at recruitment.
11. **Credentials:** passwords are bcrypt-hashed. The CSV lives only in a git-ignored folder and is delivered separately to each partner's study-issued email.

---

## 9. LLM layer

### 9.1 Quota reality (OpenRouter, since 2026-12-24)

- Paid credits on OpenRouter (key limit $10 at setup, 2026-12-24). There is no small daily request limit like Gemini's free tier had; the app's own cap is `LLM_OPENROUTER_DAILY_BUDGET` (default 500 calls per model per day) and pacing is `LLM_OPENROUTER_RPM` (default 20 a minute).
- The study needs about 7 couples × 3 sessions × ~11 calls ≈ 230 calls a day (≈ 400 if every couple takes every question round).
- Live check (2026-12-24, `openai/gpt-oss-120b`): `entry_check` and `clarify` in Banglish both returned valid JSON in about 3 s; ~500–600 tokens in and 200–500 out per call.
- **Set a credit limit on the OpenRouter key** as the hard spending stop. If credits run out, calls fail and couples see the "short break" message (§9.3).
- *History:* until 2026-12-23 the app used the Gemini free tier (20 requests a day per Flash model, about 3 sessions a day in total).

### 9.2 `lib/llm/provider.ts`: `callLLM(step, input, schema)`
- **Mock mode:** if `LLM_MOCK=true`, return schema-valid canned JSON for the step (from `lib/llm/mocks.ts`) after a 600 ms delay, with no network call. Use mock mode for all UI and flow work. Turn it off only to test prompts, run the language fixtures or pilot.
- Model routing: `entry_check` (heat + safety) uses `OPENROUTER_CHECK_MODEL` (default `OPENROUTER_MODEL`); everything else uses `OPENROUTER_MODEL`; then `OPENROUTER_FALLBACK_MODEL`. Requests ask for the step's JSON schema (`require_parameters`) and set `provider.data_collection: "deny"`, so OpenRouter only routes to providers that honour the schema and don't store or train on prompts (§8). gpt-oss reasoning is kept out of the reply (`OPENROUTER_REASONING_EFFORT`).
- Uses JSON structured output and validates the result with zod.
- **App-side daily budget:** count calls per model per UTC day in a `llmUsage` collection. Before each call, if a model has reached `LLM_OPENROUTER_DAILY_BUDGET`, skip straight to the fallback model. This caps spending per day.
- **Per-minute pacing:** a DB queue keeps calls at `LLM_OPENROUTER_RPM` per minute or fewer per model (default 20); extra calls wait for a slot (up to 45 s) rather than fail.
- On HTTP 429 or 5xx: retry at 2 s, 5 s and 10 s (respect `Retry-After` if present), then use `OPENROUTER_FALLBACK_MODEL`, then go to the **limit-hit behaviour** in §9.3.
- Log the step, model, latency, tokens, retries, fallback and the **raw error body**. **Never log prompt or response text.**
- Send each step only what it needs. **Budget: 11 or fewer calls per disagreement session, plus 4 for each extra question round** both ask for (+2 `clarify_more`, +2 `entry_check`): 15 with one, 19 with both. Ways to save calls:
  - Run `heat_check` and `safety_check` as **one combined call** per entry (`{ heat, flag, confidence }`). (M8: one call per side, one for each partner's clarify answers together (per round), one per "Explain to the AI". Own edits and plan edits get the local keyword screen only.)
  - `clarify` may return "no questions needed"; the couple is still offered more questions.
  - Don't call the AI for status changes, presence or UI text.

### 9.3 If we hit the limit: what the app does
1. **Never lose user input.** Entries are saved to the DB before any AI call, so a failed call can be retried with nothing retyped.
2. **The session keeps its state.** It shows a calm, shared message: *"The assistant needs a short break. Your words are saved. We'll continue automatically."* (in Bangla and English). It retries in the background every 60 s for up to 10 minutes.
3. **Safety is never skipped silently.** If `safety_check` can't run, run a **local keyword screen** (`lib/safety/keywords.ts`, Bangla, English and Banglish terms for self-harm, violence and abuse). If it matches, go to `safety_stop` as normal. If the AI stays unavailable, **don't advance past `telling`** without a safety check.
4. **After 10 minutes,** move the session to `paused` with: *"We couldn't reach the assistant. You can continue later; nothing has been lost."* Log `llm_unavailable`.
5. **If the daily budget is spent:** on Home, show *"The assistant is resting. Please try again after {resetTime}."* Disable **Start a session** but keep saved sessions viewable. Compute `{resetTime}` in Bangladesh time from an env value `LLM_QUOTA_RESET_UTC` (when the app's daily budget resets).
6. Log every limit event (`llm_429`, `llm_budget_skip`, `llm_fallback`, `llm_unavailable`) so the paper can report reliability honestly.

### 9.4 If we hit the limit: what the team does
| Situation | Action |
|---|---|
| **Development:** "429 / quota exceeded" | Turn on `LLM_MOCK=true` and carry on building. Real calls reset the next day. Don't create extra Google accounts or projects to get more quota; that likely breaks Google's terms and risks suspension. |
| **Pilot or study:** a 429 | Check the logged raw error (`llm_429` events). Lower `LLM_OPENROUTER_RPM`, or add an `OPENROUTER_FALLBACK_MODEL`. A 402 means the credits ran out: top up on OpenRouter. |
| **Billing can't be enabled** (e.g. card rejected) | Try a card enabled for international payments, such as a dual-currency card. If that's still impossible, use plan B. |
| **Provider switch (done)** | 2026-12-23: OpenRouter added as plan B; 2026-12-24: Gemini removed, OpenRouter is the only provider (`openai/gpt-oss-120b`, paid). **Rerun the language fixtures** (Banglish quality may differ from the 2026-12-17 Gemini batch). Report the change as a limitation in the paper. |
| **A model is renamed or removed** | Update the model ID in `.env` only. No code change should be needed. |

### 9.5 Prompt rules

**Shared system rules (prepended to every prompt):**
- You are a neutral facilitator for a couple. You never decide who is right or take sides.
- Be culturally aware (Bangladeshi family norms, religion, gender). Don't moralise.
- Private replies (`put_into_words`, `clarify`, `clarify_more`): in the language that partner wrote in (English, Bangla script or Banglish), detected by `lib/llm/language.ts`, not by the model. A fixed language in Settings wins.
- Everything that becomes shared (`summarize_own`, `rewrite_own`, `shared_view`, `options`, `recommend`, `plan_overlap`): always English. `plan_tidy` keeps the plan's own language.
- Never quote or reveal one partner's private words, edits or About-me notes to the other.
- If unsure, say so and ask. Keep it short (phone screens). Use the tone from the setting (Friend or Advisor).

| Step | Input | Output JSON |
|---|---|---|
| `note_draft` | topic, the starter's rough note | `{ text }` (the starter edits it) |
| `put_into_words` | own draft | `{ rewritten }` |
| `clarify` | one side plus topic | `{ questions: [{ text, replies[0..3] }] (0..3) }`: an empty list = no questions needed (§9.2); `replies` are the quick-reply pills of screen 09 |
| `clarify_more` | the same side again, plus all of this partner's earlier questions and answers (never the other partner's), and how many to ask (3, then 4) | `{ questions: [{ text, replies[0..3] }] (0..4) }`; only when both asked for more; the server cuts any extra |
| `summarize_own` | one side, answers, About-me | `{ summary, keyFeelings[], keyNeeds[] }`: `summary` is in the **first person** ("I want…") so that what the partner sees after confirmation is exactly what the author confirmed |
| `rewrite_own` | summary plus "explain to AI" text | same as above |
| `shared_view` | **both confirmed summaries only** | `{ forA: { agree[], differ[], misunderstandings[] }, forB? }`: `forB` only when B's tone differs (one call either way) |
| `options` | shared view (plan mode: where the ideas meet) | `{ forA: { options: [{title, why, asksOfA, asksOfB}] (2–3, unranked) }, forB? }` |
| `recommend` | shared view plus options | `{ forA: { suggestion, reasoning, caveats }, forB? }` |
| `plan_tidy` | the couple's plan | `{ tidied }` |
| `plan_overlap` | both idea lists | `{ forA: { title, overlaps[], differences: [{ idea, from: "A"\|"B" }], suggestedPlan }, forB? }`: paraphrased, never copied (§8.2 check applies) |
| `entry_check` | latest entry | `{ heat: "low"|"medium"|"high", flag: "none"|"abuse"|"self_harm"|"violence", confidence }` (heat and safety in **one** call; see §9.2) |

**Language fixtures (`tests/fixtures/mixed_language.json`):** 15–20 fictional mixed messages (e.g. Rafi and Nusrat deciding where to spend Eid):
- "Ami bolchi na je tomar family important na, but every Eid amra shudhu oikhane jai."
- "আমার মা এবার একা থাকবে, এটা নিয়ে আমি সত্যিই চিন্তিত।"
- "I just want us to decide together, na je last minute e ami jani."

Review by hand that the meaning is preserved, the script is mirrored and there's no side-taking. Save the results for the paper.

---

## 10. UI guidelines

- **Design source:** `design/DESIGN.md` + `design/screens/*.png` (see §0 rule 7). Colour and type tokens are in `app/globals.css` (`bg-a-soft`, `text-display`, …).
- Calm and warm: an off-white background, **teal for Partner A** and **peach for Partner B** (used consistently), and rounded cards. Use red only for errors; the help card is soft amber.
- Fonts: Inter and Noto Sans Bengali. Minimum 16px body text. Tap targets of 44px or more.
- Every waiting state names *who* we're waiting for and *why*: "Waiting for your partner to confirm their summary." Never just a spinner.
- Every AI summary carries the note: "Summaries can be wrong. Please check yours."
- Friendly error states. Never show raw errors to users.

---

## 11. Research instrumentation (RQ3)

**Field study:** one week, couples using it on their own, after a 1–2 couple pilot. (The couple count is open; see §13.)

**`events` (no content):** `{ coupleCode, role, sessionId, event, from?, to?, at, meta }`. Log these:
- login and failed login
- waiting-room time-to-join, Not now, cancel, timeout
- every state transition
- clarify answered or skipped
- accept, edit, explain-to-AI counts; Something's missing; This is fair
- options and suggestion unlocked; plan agreed
- pause, leave, resume, offline
- heat suggestion shown and accepted
- safety_stop (no reason in the export)
- save, forget, delete choices
- voice vs typed input; language and tone settings
- LLM latency, errors, fallback

**`surveys` (in the app after each session, each partner separately, 1–5 scale, under 30 s):**
1. The summary of **my** side was accurate.
2. The shared summary was fair to **both** of us.
3. This session helped us understand each other.
4. The app was easy to use.
5. The app worked reliably.
6. (optional) Anything that felt off?

All five ratings are required to submit; there is **no Skip button** (removed 2026-12-24 at the team's request). Stored in `surveys` with no TTL: `{ sessionId, coupleCode, role, answers: { accurate, fair, understood, easy, reliable }, comment?, at }`; no userId, never shown to the partner. Download with `GET /api/admin/export?table=surveys` (CSV: at, coupleCode, role, sessionId, skipped, the five ratings, comment).

**End of week (outside the app):** SUS plus a short interview on reasons to continue or stop.

**Event names (M11):**
- **Account:** `login`, `login_failed {reason}`, `account_setup`, `password_reset`, `password_reset_failed {reason}`, `consent_given`, `logout`
- **Waiting room:** `session_started {topic, note}`, `joined {msToJoin}`, `session_cancelled {reason, msWaited}`, `session_limit` (a start refused, §7.1), and `transition {from, to}` for every state change
- **Steps:** `check_in {cooldown}` (never the rating), `side_submitted {inputMode, kind}`, `put_into_words`, `clarify_answer {index, skipped}`, `more_questions {yes, offer}` (offer = 1 or 2), `summary_accept` / `summary_edit` / `summary_explain {reasons}` / `summary_reopen`, `something_missing`, `fair`, `want_options {taps}`, `want_suggestion {taps}`
- **Plan:** `choice {kind}`, `plan_edit {tidied, merged}`, `plan_clash`, `plan_agree`
- **Pauses:** `pause {kind, during}`, `leave {during, keep}`, `ready`, `resume {to, after, pausedMs, auto}` (auto = the timer ended it)
- **Calm and safety:** `heat_suggested` / `heat_accepted` / `heat_dismissed`, `safety_stop {source}`
- **Wrap-up and memory:** `save_choice`, `delete_me`, `delete_both`, `forget`, `finish`, `session_closed {saved}`, `survey_submitted` / `survey_skipped`, `memory_used`, `settings_changed {field, value}`
- **AI:** `llm_call`, `llm_429`, `llm_fallback`, `llm_budget_skip`, `llm_unavailable`
- **Export:** `admin_export`

**Export:** `GET /api/admin/export?token=…&table=events|surveys[&couple=C01][&since=YYYY-MM-DD]`, or the token as `Authorization: Bearer …`.
- It returns events or surveys as CSV, keyed by couple code and role. It never touches content collections (`lib/research/export.ts` reads only `events` and `surveys`).
- Without the right token (`ADMIN_EXPORT_TOKEN`, 16+ characters, compared in constant time) it answers 404.
- Cells that start with = + - @ get a leading ', so a spreadsheet never runs them as formulas. The file starts with a UTF-8 BOM, so Excel shows Bangla correctly.

---

## 12. Milestones (with prompts and done criteria)

> Each milestone ends with: run §14 checks → update the Status tracker → summarise what changed in 3 to 5 lines.

<details><summary><b>M1: Skeleton</b></summary>

- Next.js, TypeScript, Tailwind, fonts, the layout shell, `.env.example`, a cached MongoClient in `lib/db.ts`, the `scripts/create-indexes.ts` script, and a `/api/health` route that pings the DB.
- **Done:** `npm run dev` works and `/api/health` returns `{ db: "ok" }`.
</details>

<details><summary><b>M2: Auth and couple accounts</b></summary>

- `couples`, `users`, `authSessions`, `loginAttempts`; `lib/auth.ts` with `requireUser()`; login, logout and me routes; the login page; `seed-couples.ts` writing a git-ignored CSV; single-device login; lockout; the first-login consent screen.
- **Done:** §14 auth checks pass.
</details>

<details><summary><b>M3: Waiting room and presence</b></summary>

- `session/start` (with the note to the partner), `join`, `heartbeat`; the home banner "Your partner is waiting"; the waiting screen with partner presence; **"Your partner hasn't joined yet"**; Not now; Cancel; the 30-minute timeout; auto-start when both are present.
- **Done:** two browsers (normal plus incognito) logged in as `c01-a` and `c01-b` reach `check_in` together. `c02-a` can't see or join C01's session.
</details>

<details><summary><b>M4: State machine and sync</b></summary>

- `machine.ts` with guards; the `/action` route; `/state?since=` polling with a version counter; the per-user `views.ts`; Pause, Leave, Resume; offline detection; check-in and cool-down.
- **Done:** `machine.test.ts` covers every transition and rejects illegal ones.
</details>

<details><summary><b>M5: LLM layer</b></summary>

- The provider with **mock mode first** (`LLM_MOCK`, `lib/llm/mocks.ts`), then model routing, the daily budget (`llmUsage`), per-minute pacing, retry and fallback, and logging (§9.2).
- Schemas and prompts for clarify, summarize_own, rewrite_own, shared_view and entry_check.
- The local safety keyword screen (§9.3).
- Run the fixtures with `LLM_MOCK=false` **in small batches** and save the results to `tests/fixtures/results-<date>.md`.
- **Done:** with `LLM_MOCK=true` the whole flow runs with zero AI calls. A simulated 429 shows the break message and recovers.
</details>

<details><summary><b>M6: Core loop (minimum demoable prototype)</b></summary>

- telling → clarifying → reviewing_own (Accept / Edit myself / Explain to the AI) → shared_review (This is fair / Something's missing), with the privacy test.
</details>

<details><summary><b>M7–M12</b></summary>

- **M7:** both-tap options, both-tap suggestion, the couple-written plan.
- **M8:** entry_check (heat plus safety), the pause suggestion, safety_stop and the private help directory, plus the limit-hit behaviour from §9.3.
- **M9:** wrap-up choices, notices, delete for me or both, purge and the TTL safety net.
- **M10:** voice input, plan-together mode, About-me notes, settings page.
- **M11:** events everywhere, the admin CSV export. (The micro-survey, screen 17, was built with the wrap-up in M9.)
- **M12:** error states, notifications low by default, the anti-dependency note, a 3G throttle test, and `PILOT_CHECKLIST.md`.
</details>

---

## 13. Open decisions (team decides; don't resolve in code)

| # | Question | Current default |
|---|---|---|
| D1 | ~~Enable Gemini billing before the pilot?~~ **Resolved 2026-12-24:** paid OpenRouter instead; requests use `data_collection: "deny"`. Verify OpenRouter's and the routed providers' data terms before citing "no-retention" in the paper. | Set a credit limit on the key. |
| D2 | Study size: the paper says 10–12 couples; the current plan is about 7. AI quota is no longer the limit (§9.1). | The seed script takes `--count`. |
| D3 | Account labels: the team suggested "male/female" accounts. The spec uses neutral **A/B** so gender isn't encoded in logs or the UI, and each user may set an optional nickname. Keep A/B? | **Decided 2026-12-25:** A/B accounts; each person chooses a name at first login (§6.1.9). |
| D4 | Should users be able to change the given password? | **Decided 2026-12-25:** yes, at first login (§6.1.9). **2026-12-26:** also at `/forgot` with the given username and password (§6.1.10). |
| D5 | Verify the help directory numbers. | Not yet verified. |
| D6 | If the pilot shows polling lag, move live sync to SSE or Socket.IO on a separate server? | Polling. |

---

## 14. Acceptance checks

**Auth (M2)**
- [x] No sign-up route exists. An unknown username can't log in.
- [x] A second login of `c01-a` on another device logs out the first device.
- [x] 5 wrong passwords lock the username for 10 minutes.
- [x] Passwords are stored only as bcrypt hashes. The credentials CSV is git-ignored.
- [x] First login: only `/setup` is reachable until a name and new password are set; then the given password fails, and the given username works with the new one. *(`tests/auth.test.ts`)*
- [x] The chosen name logs in too, with one shared lockout; `/forgot` needs the given username and password; changing the name needs the current password. *(`tests/auth.test.ts`)*
- [x] `c02-a` gets a 404 on any C01 session URL or API. *(Verified in M3: `tests/waiting.test.ts`.)*

**Waiting room (M3)**
- [x] A starts a session; A sees **"Your partner hasn't joined yet"** and B's presence state.
- [x] B logs in on another device, sees "Your partner is waiting", taps Join, and **both move to check_in at the same time** (within 3 s).
- [x] The session doesn't start if B joined but went offline before A was present.
- [x] Not now, Cancel and the 30-minute timeout each end in `cancelled` with no content stored.
- [x] Only one open session per couple.
- [x] At most 12 sessions per couple; the 13th is refused with the pop-up; a reset starts again from 0. *(`tests/waiting.test.ts`)*

**Core (DR checks)**
- [x] DR1: no AI output until both submit. *(M6, `tests/core.test.ts`: no AI call at all until both have shared.)*
- [x] DR2: the shared view is blocked until both confirm; an edit shows only a marker. *(M6, `core.test.ts` and `privacy.test.ts`.)*
- [ ] DR3: options and suggestion each need both taps; 10 sampled outputs have no verdict or blame. *(Both taps: verified in M7, `tests/options.test.ts`. The 10 sampled real outputs are planned for the next fixture batch.)*
- [ ] DR4: login to session start takes 4 taps or fewer for the joining partner. *(2 taps to join: M3. Voice was built in M10 but is off since 2026-12-24: the model is text-only.)*
- [x] DR5: either partner can pause or leave in any active state; a safety cue triggers a private help screen and the partner sees no reason. *(Pause/leave: M4, `tests/session.test.ts`. Safety cue: M8, `tests/safety.test.ts`.)*
- [x] DR6: a session closed without a joint save leaves only `events` and `surveys`; `privacy.test.ts` passes. *(M9, `tests/wrapup.test.ts`: no content document is left; the session document keeps no note. `privacy.test.ts` runs through to the close.)*
- [ ] DR7: B sees A's own note on the join screen; Not now is gentle.
- [ ] DR8: fixtures pass review; each partner gets their own output language. *(Per-person language is built (M5/M6); fixture batch 1 is waiting for the team's review.)*
- [ ] DR9: the tone setting visibly changes the register. *(Settings shows a preview per tone and language, and every prompt carries the tone rule (M10). Still to confirm in real outputs (fixture batch 2).)*
- [x] DR10: notifications are low by default; the anti-dependency note appears at wrap-up. *(The note: M9, screen 16. The setting defaults to Low (M10). The app sends no push notifications at all.)*

**Reliability and quota**
- [ ] With `LLM_MOCK=true`, a full session makes **zero** AI calls. *(Verified through shared_review (M5/M6, `core.test.ts`); re-check once M7–M9 add the later steps.)*
- [x] A forced 429 shows the "short break" message, keeps all input, and recovers via retry or fallback. *(M5, `core.test.ts`.)*
- [x] When `LLM_OPENROUTER_DAILY_BUDGET` is reached, calls skip to the fallback; when both models are spent, Home shows the "resting" message and Start is disabled. *(M5 + M8: `llm.test.ts`, `safety.test.ts`; the start route also refuses with 503.)*
- [x] If the AI is unavailable, the local safety keyword screen still triggers `safety_stop` on a test phrase. *(M8, `safety.test.ts`.)*
- [ ] A full real session uses **11 or fewer** AI calls (15 or 19 with more questions) (checked in `llmUsage`). *(In mock mode a full session with options and a suggestion makes exactly 11 calls (M9, `wrapup.test.ts`). Still to confirm with real calls.)*
- [ ] Works on a slow 3G throttle; polling resumes after a network drop.
- [ ] At least 3 meaningful tasks are demoable end to end (§1).

---

## 15. Human-AI Interaction guidelines (Amershi et al., CHI 2019), for the paper

| Guideline | Where |
|---|---|
| G1 What it can do | Welcome: "Helps you understand each other; doesn't decide who is right." |
| G2 How well | "Summaries can be wrong. Please check yours." |
| G5 Social norms | Per-person language and tone; cultural guardrails. |
| G6 Mitigate bias | No-verdict rule; neutral A/B attribution. |
| G8 Efficient dismissal | We'll take it from here; Pause and Leave always visible. |
| G9 Efficient correction | Edit myself, Explain to the AI, Something's missing. |
| G10 Scope when in doubt | Clarifying questions; "I'm not sure I understood." |
| G11 Explain why | Each option shows its reasoning and what it asks of each partner. |
| G12 Remember recent interactions | Opt-in memory, both agree. |
| G17 Global controls | Settings for language, tone, memory, notifications. |
| G18 Notify of changes | Notices when the partner changes save, delete or memory. |

---

## 16. Paper references (context only)
Sharma et al. 2024 (sycophancy); Luettgau et al. 2025; Tseng & Liang CHI 2026; Jung & Park 2025; Jiang et al. CHI 2026; Two Bots, One Couple 2026; ASIDE 2026; PocketBot CSCW 2021; Gottman & Silver 1999; Sultana et al. CHI 2018; Sambasivan et al. SOUPS 2018; Braun & Clarke 2006; Buxton 2007; Amershi et al. CHI 2019.
