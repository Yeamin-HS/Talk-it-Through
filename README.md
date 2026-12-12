# Let's Talk It Through Together

A joint-session AI prototype for couples in Bangladesh. Each partner logs in on their own phone, and they meet in a waiting room. The session starts only when both have joined. Each partner tells their side privately, then checks and corrects their own AI summary. Both confirm a shared picture. Only then, and only if both ask, does the AI suggest options. **It never decides who is right.**

This is the system part of an HCI research paper (CSE 731, BRAC University, Fall 2026, Group Goten). Every feature traces to a design requirement in the spec.

> **Status:** early prototype. M1 (skeleton and database connection) is in progress. See [doc/CurrentState.md](doc/CurrentState.md).

---

## Documentation

| File | What it's for |
|---|---|
| [doc/Project-talk-it-through.md](doc/Project-talk-it-through.md) | The full spec and the source of truth: design requirements, decisions, data model, privacy rules, milestones and acceptance checks. |
| [doc/CurrentState.md](doc/CurrentState.md) | What's being worked on now, what's done and what's next. |
| [CLAUDE.md](CLAUDE.md) | Short instructions that Claude Code loads automatically. |

## Tech stack

- **App:** Next.js (App Router, TypeScript) + Tailwind CSS
- **Database:** MongoDB Atlas, using the official `mongodb` driver and `zod`
- **Auth:** custom credential login (bcrypt + an httpOnly session cookie), with no self-registration
- **Live sync:** polling with a version counter, plus a presence heartbeat
- **LLM:** Google Gemini, called only from the server, with a mock mode for development
- **Hosting:** Vercel + MongoDB Atlas

Ask the team before adding any dependency that isn't listed in spec §5.2.

## Getting started

**You need:** Node.js 22.18 or newer, and access to the team's MongoDB Atlas cluster.

```bash
npm install
cp .env.example .env.local     # then fill in the values (see below)
npm run db:indexes             # create MongoDB indexes (run once, safe to repeat)
npm run dev                    # http://localhost:3000
```

Check that it works: open <http://localhost:3000/api/health>. You should see `{"db":"ok"}`.

### Environment variables

All configuration comes from `.env.local`. **Never commit it.** [.env.example](.env.example) lists every variable. To get started you need:

- `MONGODB_URI`: your Atlas connection string. Also add your IP address in Atlas → Network Access.
- `LLM_MOCK=true`: keep this on during development. It returns canned AI responses and makes no Gemini calls. The free Gemini tier allows only about 40 calls a day.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | Start the development server |
| `npm run build` | Production build |
| `npm run start` | Run the production build |
| `npm run typecheck` | TypeScript check |
| `npm run db:indexes` | Create or update MongoDB indexes |

More scripts (seeding study accounts, tests) arrive in later milestones.

## Project structure

```
app/              # pages and API routes (Next.js App Router)
  api/health/     # GET /api/health → database check
lib/
  db.ts           # one cached MongoDB client, reused across requests
scripts/
  create-indexes.ts
doc/              # spec and current state
```

The full planned structure is in spec §5.3.

## How we work

- Build **one milestone at a time** (spec §12). Plan, build, run that milestone's checks (§14), then update both the spec's status tracker and `doc/CurrentState.md`.
- If something isn't clear, check the open decisions in spec §13. If it isn't there, ask the team rather than guessing.

## Privacy rules (non-negotiable)

These come from spec §8. Breaking one is a bug, even if the UI works.

- One partner's raw words **never** reach the other partner's device.
- Nothing is saved by default. Session content is deleted unless both partners choose to save it.
- No developer access to content. The researcher export contains only events and survey answers.
- **Never commit** `.env.local` or the `credentials/` folder. Both are in `.gitignore`.
- Study participants are identified only by codes (`c01-a`, `c01-b`), never by real names.
