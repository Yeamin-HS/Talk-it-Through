# CLAUDE.md

Joint-session AI prototype for couples in Bangladesh ("Let's Talk It Through Together").

**Before any work, read:**
1. [doc/Project-talk-it-through.md](doc/Project-talk-it-through.md): the full spec (rules, design requirements, stack, privacy, milestones, acceptance checks). It is the source of truth.
2. [doc/CurrentState.md](doc/CurrentState.md): what is being worked on now, what's done and what's next.

**Key rules (details in the spec §0):**
- Work one milestone at a time: plan, build, run its checks (§14), then update **both** the Status tracker in the spec and `doc/CurrentState.md`.
- Use only the stack in §5.2. Ask before adding any other dependency.
- Edit only the relevant parts of existing files. No whole-file rewrites.
- The privacy rules in §8 are hard constraints.
- No hard-coded model names or secrets. Everything comes from `.env`.
- Do all authorization on the server.
- If something is unclear, check §13 Open decisions. If it isn't covered there, ask.
