# DESIGN.md: talk it through, UI spec (Figma Redesign v2, frozen)

> Copy this file into the repo as `design/DESIGN.md`, and put the PNG exports in `design/screens/` (names like `M07.png` and `W07.png`).
> **Claude Code:** build the UI from this file plus the PNGs. Behaviour, states and privacy rules still come from `CLAUDE.md`; this file only decides how things look. If the two conflict, CLAUDE.md wins.

---

## 1. Tokens (put in `tailwind.config.ts` → `theme.extend`)

### Colours (Light; Dark is used only on the Pause screen)
| Token | Light | Dark | Use |
|---|---|---|---|
| `bg` | #FAF7F2 | #121A1C | page background |
| `surface` | #FFFFFF | #1A2427 | cards, inputs |
| `surface-2` | #F3EFE8 | #22302F | muted cards, segmented track, chips |
| `border` | #E7E1D7 | #2E3D3D | 1px borders, dividers |
| `ink` | #1E2B2F | #EEF2F0 | main text |
| `ink-2` | #56625F | #B3BDB9 | secondary text |
| `ink-3` | #8B9490 | #7E8A86 | hints, captions |
| `action` | #23343A | #E7EFEC | primary button fill (neutral, never a partner colour) |
| `action-ink` | #FFFFFF | #10191B | text on primary |
| `a` / `a-soft` / `a-ink` | #2F7A73 / #DCEFEB / #1D5852 | #6CC1B6 / #1C3936 / #A6E0D7 | **Partner A** (teal) |
| `b` / `b-soft` / `b-ink` | #D9805F / #FBE5DA / #8E4529 | #F0A487 / #3D2A22 / #F6C7B3 | **Partner B** (peach) |
| `ai` / `ai-soft` / `ai-ink` | #6A66B0 / #ECEAF7 / #46418A | #A9A4E8 / #2A2840 / #CFCBF5 | **AI facilitator** (lilac) |
| `help-soft` / `help-ink` | #FBF0D5 / #7A5512 | #3A3020 / #EBCB8B | help and safety only |
| `ok` / `ok-soft` | #3C8A5A / #E1F1E6 | #7CC79A / #1F3628 | confirmed, done |
| `danger` / `danger-soft` | #B4443A / #F8E3E0 | #EC8A80 / #3D2220 | destructive actions only |
| `scrim` | #1E2B2F at 50% | #000 | behind sheets and modals |

**Rule:** the colour always tells you who something belongs to. Teal = A, peach = B, lilac = AI. The current user is A on A's phone and B on B's phone; the partner's colour stays the same.

### Type (fonts: Inter + Noto Sans Bengali; any Bangla-script string uses Noto Sans Bengali)
| Style | Size / line height | Weight |
|---|---|---|
| Display | 28 / 34, tracking −0.4 | 600 |
| Title | 22 / 28 | 600 |
| Heading | 18 / 24 | 600 |
| Body | 16 / 24 | 400 (Medium 500 for list titles) |
| Small | 14 / 20 | 400 |
| Label | 14 / 20 | 600 (buttons use 16) |
| Caption | 13 / 18 | 500 |
| Overline | 12 / 16, tracking 0.6, UPPERCASE | 600 |
| Bangla | 16 / 26 and 14 / 22 | 400 |

### Spacing and radius
- Spacing scale: 4, 8, 12, 16, 20, 24, 32, 40.
- Radius: sm 8, md 12, lg 16 (cards), xl 20, pill 999. Buttons 14, text areas 14, sheets 24 (top corners only), web hero card 24.

---

## 2. Components
| Component | Spec |
|---|---|
| **Button** | 52px tall, radius 14, px 20, 16px semibold, full width on mobile. Variants: **Primary** (`action` fill, `action-ink` text), **Secondary** (`surface` fill, 1px `border`, `ink` text), **Quiet** (`surface-2` fill), **Ghost** (no fill, `ink-2` text), **Danger** (`danger-soft` fill, `danger` text). |
| **Chip** | pill, px 10–12, py 5, 13px medium, an 8px dot before the label (dot can be hidden). Tones: A, B, AI, Neutral (`surface-2`), Private (`surface` + border), OK, Help. |
| **Avatar** | 36px circle. A = `a` fill with a white initial; B = `b` fill; AI = `ai-soft` fill with a lilac sparkle icon. Initials come from the optional nickname (e.g. R, N). |
| **Note** | radius 12, px 14, py 12, 18px icon + 14px text. **AI** (`ai-soft`, sparkle): "Summaries can be wrong. Please check yours." **Private** (`surface-2`, eye-off): "Only you can see this. Your partner can't." **Help** (`help-soft`, shield). **Info** (`surface-2`, alert-circle). |
| **SessionBar (mobile)** | white, 1px bottom border, px 16, py 10. Row 1: "🔒 Only you two" pill (`a-soft`/`a-ink`), spacer, 40px round icon buttons **Help** and **Leave**, and a **Pause** pill (`action`, 40px tall). Row 2: step text "Step 3 of 6 · Your summary" (13px `ink-2`), a 6-segment progress bar (4px, done = `a`, todo = `border`), and partner presence (green dot + "Nusrat online"). |
| **TextField** | label 14 semibold, a 52px field (radius 12, `surface`, 1px `border`), optional helper (14px `ink-3`). |
| **Text area** | radius 14, p 16, min height 96–150, border 1.5px `a` when it's the user's own writing (1px `border` otherwise). |
| **Option (radio card)** | radius 14, px 16, py 14, a 40px icon circle, title (16 medium) + description (14), and a 22px radio on the right. Selected = 2px `a` border with an `a-soft` icon circle. |
| **AI message** | AI avatar + bubble (`ai-soft`, radius 16 with a 4px top-left corner, px 16, py 14) with the overline "FACILITATOR" in `ai-ink`. |
| **Summary card** | white card, radius 16, a 5px left bar in the owner's colour, overline (e.g. "RAFI · CONFIRMED") in the owner's ink colour, body 16. Optional chip "Edited by Rafi" (Private tone, no dot). Own-summary variant adds FEELINGS / NEEDS chip rows. |
| **Insight block** | radius 16, p 16, icon + label, then bullet rows (6px dot). Agree = `ok-soft` / `ok` with a check icon; Differ = `surface-2` / `ink-2` with alert; Misunderstanding = `ai-soft` / `ai-ink` with sparkle. |
| **Partner status row** | partner avatar + 14px `ink-2` text ("Nusrat is checking their own summary") + chip ("Reviewing"). **Show status only, never content.** |
| **Segmented control** | `surface-2` track, radius 12, p 4; the selected segment is `surface` with a 1px border. |
| **Toggle** | 48×28 pill; on = `a`, off = `border`; 22px white knob. |
| **Icons** | Lucide, 2px stroke: lock, pause, circle-help, log-out, mic, arrow-right, chevron-left, check, pencil, sparkles, eye-off, heart, shield, message-circle, calendar, sliders-horizontal, trash-2, x, wind, user, eye, send, clock, plus, circle-alert, globe, bookmark, phone. (`lucide-react` is a new dependency, so ask first, per CLAUDE.md rule 2.) |

---

## 3. Layout shells
- **Mobile (390, mobile-first):** `bg` page; content column with 16px side padding and gaps of 20 between blocks. Session screens get a sticky **SessionBar** on top; pre-session screens get a simple header (40px round back button + Heading 18).
- **Web (≥1024):** a white header bar (px 40, py 16, bottom border) with the logo on the left. In sessions the header's right side holds "Only you two", Help, Leave and the Pause pill. The session body is three columns with px 48, py 32 and gaps of 32:
  - **left rail, 240:** a card titled "THIS SESSION" with the 6-step vertical stepper. Done = teal circle with a check; current = `action` circle with its number; todo = outlined.
  - **main, 600**
  - **right rail, 280:** "WHO'S HERE" card (both avatars + status chips) plus context Notes.
- Non-session web pages: a centred column of 520–640. Login is two columns: an `a-soft` intro card (560) and the login card (480).
- **Logo:** two overlapping circles (teal, then peach at 85% opacity, offset by 55%) + "talk it through" (Heading 18).
- Sheets (mobile): bottom sheet with radius 24 on top, a 40×4 grab handle, and a 50% scrim behind it. On web this becomes a centred 520px modal.

---

## 4. Screens (ID → route/state; M = mobile PNG, W = web PNG)
| ID | Screen | Key content (exact copy where it matters) | Buttons → next |
|---|---|---|---|
| 01 | Login `/login` | Logo; Display "Welcome"; "Log in with the username and password your research team gave you. Please use your own phone." + Bangla line "রিসার্চ টিমের দেওয়া লগইন ব্যবহার করুন। নিজের ফোন ব্যবহার করুন।"; Username or name, Password; "Forgot password?" link (2026-12-26, not in the PNG); Private note "There's no sign-up…" | Log in → 02 (first time) or 03 |
| – | First-login setup `/setup` (no Figma frame; laid out like 02) | Overline "FIRST LOGIN · ONE TIME"; Display "Make this account yours"; Your name, New password, New password again; Info note "Your username stays c1a…" | Save and log in again → 01 with a "Saved" note |
| – | Forgotten password `/forgot` (no Figma frame; laid out like `/setup`) | Overline "FORGOT PASSWORD"; Display "Choose a new password"; Username, Password from your research team, New password, New password again; Ghost "Back to log in"; Info note | Save new password → 01 with a "Saved" note |
| 02 | Consent (first login) | Overline "BEFORE YOU START · ONE TIME"; Display "Our promise to you both"; a 5-row list: understand each other / stays private / nothing saved by default / third-party AI (OpenRouter) notice / help if unsafe; 18+ consent checkbox | I agree, continue → 03; Ghost "Read the full consent form" |
| 03 | Home `/home` | "Hi, Rafi"; partner card (avatar, "Online now", chip "Couple C01"); main card "Talk something through" → Start a session; two small cards "Plan together", "Quick check-in"; "Saved by both of you" list; Info note about low notifications | Start a session → 04; Plan together → 22; settings icon → 21 |
| 04 | Start + note | Title "What would you like to talk about?"; 4 option cards (disagree / decision / plan / check in); "A short note to Nusrat" text area; Quiet "Help me word this gently"; hint text | Invite Nusrat → 05 |
| 05 | Waiting room (`waiting`) | Two avatars linked by a dotted line (partner's avatar dashed); Title "Nusrat hasn't joined yet"; status card (You: Joined · Nusrat: Online · not joined yet); "YOUR NOTE TO NUSRAT"; "The invite stays open for 30 minutes." | Cancel invite → 03; auto → 07 when both are present |
| 06 | Partner invite (B's Home) | `a-soft` banner "Rafi is waiting for you" + topic chip + quoted note; Private note | Join now → 07; Not now → 03 + caption |
| 07 | Check-in | Title "Before you start, how are you feeling right now?"; a 1–5 scale of 56px tiles (Calm…Very tense); `ai-soft` cool-down card; partner row "Nusrat has checked in · Done" | Continue → 08; Start a 2-minute cool-down → 18 |
| 08 | Telling | Private note; AI message "Tell me what's on your mind…"; "Your side" text area; pill "Help me put this into words" ("Hold to speak" is in the PNG but voice is off since 2026-12-24); partner row "still writing" | Share my side with the AI → 09 |
| 09 | Clarifying | AI message with the question; chip "Question 1 of 1"; quick-reply pills; answer text area; AI note "I ask before summarising…" | Send answer → 10; Ghost "Skip this question" → 10. *(Added 2026-12-25, not in the PNG: after the last answer, a both-tap card "Would you like more questions?" with "Ask us more questions", and Ghost "Go to our summaries" → 10. Since 2026-12-26 it comes after question 3 and again after question 6; 10 questions at most)* |
| 10 | Reviewing own | Title "Here's how I understood you"; own summary card (FEELINGS / NEEDS); AI note | Yes, this is me → 12; Edit myself; Explain to the AI → 11 |
| 11 | Explain to the AI | Sheet: "What did I get wrong?", reason chips, text area, Private note "…Nusrat will only see that your summary was edited." | Rewrite my summary → 10; Cancel |
| 12 | Confirm gate | 64px check circle (`ok-soft`); "Your summary is confirmed"; "Waiting for Nusrat to confirm their summary…"; status card; "While you wait" card | Ghost "Change my summary" → 10; auto → 13 when both confirm |
| 13 | Shared review | Title "How you each see it"; A summary card (+ "Edited by Rafi"); B summary card; three insight blocks; card "Does this feel fair to both of you?" | This is fair → 14; Something's missing → 10 (only that partner) |
| 14 | Options | Chips "You both asked for options", "In no particular order"; 3 option cards (title, "WHY IT MIGHT HELP", "Asks of Rafi" in `a-soft`, "Asks of Nusrat" in `b-soft`); AI note "…ideas, not verdicts."; "Want the AI to suggest one?" card → "Suggest one (1 of 2)" | Write our own plan → 15; We'll take it from here → 16 |
| 15 | Planning | "Write your plan together"; shared text area (border `action`) + chip "Shared"; pill "Tidy the wording"; "Show options" card until the options exist (2026-12-25, not in the PNG); both-agree status card | We agree → 16; Skip the plan → 16 |
| 16 | Wrap-up | "Before you go"; radio cards Don't save (default) / Save what you worked out (was "Save summary and plan" in the PNG) / Remember for next time; Info note; Delete for me (Secondary) + Delete for both (Danger) side by side; peach "A gentle reminder" anti-dependency card | Finish → 17 |
| 17 | Micro-survey | Overline "UNDER 30 SECONDS"; 5 cards, each a statement + 1–5 pill scale (Disagree … Agree); optional comment | Submit → 03 (Skip removed 2026-12-24) |
| 18 | Pause (`paused`) | **Dark tokens.** Chip "Paused by Rafi"; breathing circle (rings of `a` at 14% / 28% / 100%) with "Breathe in"; timer "1:42"; status card (ready states); caption about leaving | Timer ends → previous state by itself (2026-12-25); I'm ready → sooner (needs both); Leave for now → 03 |
| 19 | Safety stop (writer only) | 64px shield circle (`help-soft`); "Let's pause here"; Bangla "আপনি একা নন। সাহায্য পাওয়া যায়।"; help directory card: 999, 109 (with `action` call pills), Kaan Pete Roi, someone you trust; Private note | Back to home → 03 |
| 20 | Assistant break (§9.3) | 64px clock circle (`ai-soft`); "The assistant needs a short break" + Bangla line; progress bar + "Trying again in 0:42" | Pause and come back later → 03 |
| 21 | Settings `/settings` | Segmented controls: language (As I write / English / বাংলা), tone (Friend / Advisor) + preview, notifications (Low / Off); About me text area + Private chip; "Remember past sessions" toggle (off); account card with "Change name" (2026-12-26, not in the PNG) | Log out → 01 |
| 22 | Plan together | Chips; title "…where your ideas meet"; insight blocks "You both listed" / "Only one of you listed"; AI "A starting point you can change"; "Show options" card (2026-12-25, not in the PNG) | Use this as our plan → 15 |
| 23 | Partner view of safety stop | Pause circle; "This session has been paused"; Help note. **No reason shown.** | Back to home → 03 |

---

## 5. Prompts for Claude Code
- **First build:** `Read design/DESIGN.md and look at design/screens/. First set up the tokens in tailwind.config and build the shared components in components/ui. Don't build any screens yet.`
- **Per screen:** `Build screen 10 (Reviewing own) to match design/screens/M10.png and W10.png and section 4 of DESIGN.md, using the components in components/ui. Change only the relevant files.`
- **Check:** `Compare the running /session page at 390px and 1280px with M13.png and W13.png and list the visual differences.`
