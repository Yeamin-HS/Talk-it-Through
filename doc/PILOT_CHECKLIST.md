# Pilot checklist

> For the research team running the pilot. Tick each box as you go.
> **The AI runs on OpenRouter** (paid credits, model `openai/gpt-oss-120b`; updated 2026-12-24, Gemini removed). Voice input is off: typing only.
> Spec: [Project-talk-it-through.md](Project-talk-it-through.md). Current state: [CurrentState.md](CurrentState.md).

**Pilot couples:** C81, C82, C83 (created 2026-12-19). Their passwords are in `credentials/couples-2026-12-19.csv`.
The study uses `C01` onwards, so pilot data stays separate: **C01–C08** (`c1a` … `c8b`) were created 2026-12-25, with passwords in `credentials/couples-2026-12-24.csv`. `C90` is the team's own demo couple.

---

## What the AI setup means for the pilot

- **No small daily quota any more.** The app's own cap is `LLM_OPENROUTER_DAILY_BUDGET` calls per model per day (default 500; one full session uses about 11). If it is ever reached, Home says *"The assistant is resting"* until the next budget day.
- **The budget day resets at 2:00 pm Bangladesh time** (`LLM_QUOTA_RESET_UTC=08:00`).
- **Credits are the real limit.** If the OpenRouter credits run out, calls fail and couples see "The assistant needs a short break". Check the balance before each pilot day (step 1.3).
- **Calls are paced** to `LLM_OPENROUTER_RPM` a minute (default 20), far above what a few couples need.
- **Typing only.** Voice notes are off (the model can't hear audio).

---

## 1. One-time setup (before the first pilot session)

### 1.1 Team decisions and facts
- [ ] **Verify the help directory** (D5): call or check 999, 109 and Kaan Pete Roi (kaanpeteroi.org), and confirm the hours and numbers are current. Fix any change in `components/session/HelpDirectory.tsx` before the pilot.
- [ ] Agree on who is the **safety contact** in the team, and what that person does if a pilot couple's session reaches a safety stop (see section 5).
- [ ] Confirm the logo colour question in `CurrentState.md` ("Design") if you want it settled before people see the app. *(Optional.)*

### 1.2 Vercel settings (Project → Settings → Environment Variables, Production)
- [ ] `LLM_MOCK=false` (real AI). **With `true`, every answer is canned and the pilot means nothing.**
- [ ] `OPENROUTER_API_KEY` and `OPENROUTER_MODEL` are set (`OPENROUTER_FALLBACK_MODEL` and `OPENROUTER_CHECK_MODEL` are optional).
- [ ] `LLM_OPENROUTER_DAILY_BUDGET`, `LLM_OPENROUTER_RPM` (optional) and `LLM_QUOTA_RESET_UTC=08:00`. Old `GEMINI_*`, `LLM_DAILY_BUDGET` and `LLM_RPM` variables are no longer read and can be deleted.
- [ ] `ADMIN_EXPORT_TOKEN` is a long random value (at least 16 characters, e.g. from `openssl rand -base64 32`). Keep it in the team password manager, not in chat.
- [ ] `SESSION_COOKIE_SECRET` is set, and `STUDY_MODE=true`.
- [ ] After changing any variable, **redeploy** (Vercel only reads them at deploy time).
- [ ] Open `<app-url>/api/health`. It should show `"db": "ok"`.

### 1.3 OpenRouter credits
- [ ] On openrouter.ai, check the credit balance and set a **credit limit on the API key** (the hard spending stop).
- [ ] Check that the model in `OPENROUTER_MODEL` is still listed and has providers that support structured outputs.

### 1.4 Tests (on a developer laptop)
- [ ] Start the dev server with `LLM_MOCK=true` in `.env.local`, then run `npm test`. Everything should pass. 
  **Never run the tests with `LLM_MOCK=false`:** they would make real, paid AI calls.
- [ ] `npm run typecheck` and `npm run build` pass.

### 1.5 Team dry run (real AI, before any pilot couple)
Two team members, using **C90**, each on their own phone:
- [ ] Log in, accept consent, start a session, and the other joins from Home.
- [ ] Go through a whole session: check-in → telling → questions → own summary → shared view → options → plan → wrap-up → survey.
- [ ] Try Pause, Leave and coming back.
- [ ] Type a clearly fake safety phrase in one entry and check that the writer sees the help screen and the partner only sees "paused". *(Do this last: it ends the session.)*
- [ ] Afterwards, count the AI calls for the day in the `llmUsage` collection in Atlas. A full session should use **11 or fewer**, plus 4 for each extra question round (open §14 check).
- [ ] Note anything confusing or broken and fix it before inviting pilot couples.

---

## 2. Accounts

- [ ] Each partner gets **only their own** username and password, sent separately to their own study email (spec §8.11). Never send both in one message, and never paste the CSV into chat.
- [ ] Study accounts (`c1a` …): tell each partner that the first login asks for a name and a new password, and that they then log in again with their **username or chosen name** and their new password. They should keep the given password: the "Forgot password?" page asks for it. Deploy the version with this page before handing them out.
- [ ] Each partner signs the consent form (paper or online) before the first session. The app also asks for consent on first login.
- [ ] Forgotten password: the partner taps **Forgot password?** on the login page and uses the username and password you gave them. If those are lost too, or the account is locked (5 wrong tries, 10 minutes), run
  `npm run seed:couples -- --reset c81-a` (with the right username). The new password is added to today's CSV in `credentials/`, and the old one stops working on every device.
- [ ] Never commit anything in `credentials/` (it is git-ignored; keep it that way).

---

## 3. Briefing each pilot couple (in person or by call, before their first session)

Tell them, in Bangla or English as they prefer:
- [ ] Each of you uses **your own phone** and your own login. You'll write (or speak) your side privately; your partner never sees your exact words, only the summary you approve.
- [ ] Your messages are processed by Google's AI. During this test, **Google may use what you type**, so don't use full names, workplaces or other details that identify you. A small, real everyday disagreement is ideal (chores, plans, money, family visits).
- [ ] Nothing is saved unless you **both** choose to save at the end.
- [ ] Either of you can **Pause** or **Leave** at any time, without giving a reason.
- [ ] The app is not therapy and not for emergencies. The help contacts are always under Help.
- [ ] The AI has a daily limit. If it says *"The assistant is resting"*, try again after 2 pm.
- [ ] Agree on a time for their session (see section 4) and how to reach the team if something breaks.

Recruitment rule (spec §8.10): adults 18+ only, and couples reporting violence or abuse are not included.

---

## 4. Scheduling

- [ ] Quota no longer limits how many sessions run a day. Couples can run sessions at the same time.
- [ ] Plan **one session per couple per day**, so each session gets full attention from the team.
- [ ] Testing on the live app on a pilot day is fine, but it spends real credits.
- [ ] Suggested length: 3 days, so each couple has 2–3 sessions, with at least one "Plan together" session among them.

| Day | C81 | C82 | C83 |
|---|---|---|---|
| 1 | | | |
| 2 | | | |
| 3 | | | |

---

## 5. During and after each session

### What to note (no content: only what happened and when)
- [ ] Couple code, date, start and end time, mobile or laptop, Android or iPhone.
- [ ] How long until both were in the session after the first one started.
- [ ] Any wait that felt long ("short break" message, slow AI, partner's screen lagging behind).
- [ ] Anything confusing, any error message, any screen that looked broken (a screenshot helps, but only if it shows no one's words).
- [ ] Whether they used Pause, Leave, Help.
- [ ] What they said afterwards about how it felt (a short chat or call, with their consent).

### If something goes wrong
| What happens | What to do |
|---|---|
| *"The assistant is resting"* on Home | The daily quota is used up. Move the session to after 2 pm. |
| *"The assistant needs a short break"* | Nothing is lost. The app retries every minute for up to 10 minutes, then pauses the session; they can continue later from Home. Note the time. |
| A session reaches the **safety stop** | The team's safety contact follows up with the couple as agreed in 1.1, gently and without asking what was written. The app doesn't tell the team (or the partner) why it stopped. |
| "Your total session limit is over" (12 per couple) | `npm run sessions:limit -- --couple C01 --limit 15` raises it. Without options, the script lists every couple's count. |
| Locked out or forgot password | `npm run seed:couples -- --reset <username>` (section 2). |
| Logged out on one phone | Only one device per account is allowed: logging in on a second device signs out the first. Ask them to use one phone. |
| Partner's screen keeps lagging | Note it. If it happens often, raise D6 (move from polling to SSE). |
| The site doesn't load | Check `<app-url>/api/health` and the Vercel deployment. If the database is down, reschedule. |
| A bug | Note the couple code, time and screen, and report it to the developer. Don't send anyone's words. |

### After each day
- [ ] Download the events and surveys for the pilot couples (keep the token out of chat and screenshots):
  `<app-url>/api/admin/export?token=<TOKEN>&table=events&couple=C81` (then C82, C83, and `table=surveys`).
- [ ] Check the AI calls for the day in `llmUsage` (Atlas). Each full session should be 11 or fewer, plus 4 for each extra question round.
- [ ] For a session closed **without** a joint save: only `events` and `surveys` should remain for it. In Atlas, check this by counting documents for that session, **without opening their text** (spec §8.5).

---

## 6. After the pilot

- [ ] Summarise what you noted (section 5) and the survey answers: what to fix, what confused people, where it lagged.
- [ ] Tick what the pilot confirmed in spec §14: 11 or fewer real calls, the join screen note and a gentle "Not now" (DR7), 3 tasks done end to end.
- [ ] Check the OpenRouter credits are enough for the study (about 230 calls a day at most for 7 couples), and top up if needed.
- [ ] Decide **D2** (how many couples) and seed the study couples from C01: `npm run seed:couples -- --count 7`.
- [ ] Re-check the help numbers and the AI Studio limits again on day 1 of the study.
- [ ] Keep pilot data (C81–C83) out of the study analysis: filter the export by couple code.

**Note:** the team never reads what couples wrote (spec §8.5). Checks of what the AI says (no blame or verdicts, DR3; tone and language, DR8/DR9) are done with the made-up fixtures (`npm run fixtures`), not with pilot sessions.
