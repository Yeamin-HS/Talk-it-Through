# Let's Talk It Through Together

A joint-session AI prototype for couples in Bangladesh (CSE 731, BRAC University, Group Goten). Full spec: [doc/Project-talk-it-through.md](doc/Project-talk-it-through.md). Progress: [doc/CurrentState.md](doc/CurrentState.md).

## Requirements

- Node.js 22.18 or newer
- Access to the team's MongoDB Atlas cluster (add your IP in Atlas → Network Access)

## Setup (once)

```bash
npm install
cp .env.example .env.local     # fill in the values; never commit this file
npm run db:indexes             # create MongoDB indexes
npm run seed:couples -- --count 2   # create test accounts; passwords go to credentials/
```

Keep `LLM_MOCK=true` in `.env.local` while developing. The app then returns canned AI replies and makes no AI calls.

The AI runs through OpenRouter: set `OPENROUTER_API_KEY` and `OPENROUTER_MODEL` (e.g. `openai/gpt-oss-120b`), then `LLM_MOCK=false` for real calls. Voice input is off (typing only).

## Run

```bash
npm run dev                    # http://localhost:3000
```

Open <http://localhost:3000/api/health>. It should show `{"db":"ok"}`. Sign in with an account from `credentials/couples-<date>.csv`.

### On a phone (same Wi-Fi)

```bash
npm run dev -- -H 0.0.0.0
ipconfig getifaddr en0         # your computer's local IP (macOS)
```

On the phone, open `http://<that-ip>:3000`. Use the dev server for this, not `npm run start`: in production mode the login cookie needs HTTPS, so sign-in fails over plain `http://`.

## Production build

```bash
npm run build
npm run start
```

The live app is hosted on Vercel. Every push to `main` deploys it, using the environment variables set in the Vercel project.

## Tests

```bash
npm run typecheck
npm test                       # some tests need the dev server running
```
