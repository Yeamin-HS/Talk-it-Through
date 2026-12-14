# CLAUDE.md

Joint-session AI prototype for couples in Bangladesh ("Let's Talk It Through Together").

**Before any work, read:**
1. [doc/Project-talk-it-through.md](doc/Project-talk-it-through.md): the full spec (rules, design requirements, stack, privacy, milestones, acceptance checks). It is the source of truth.
2. [doc/CurrentState.md](doc/CurrentState.md): what is being worked on now, what's done and what's next.
3. **For any UI work:** [design/DESIGN.md](design/DESIGN.md) (tokens, components, layout shells, and the screen table in §4) and the matching PNGs in [design/screens/](design/screens/): `M01–M23.png` (mobile, 390), `W01–W23.png` (web, 1280), `foundations.png`, `rationale.png`. These are frozen exports of the [Figma file](https://www.figma.com/design/ZKY50KQ1pVxn4l4EiXhNvh/Talk-it-through?node-id=4-4); use them rather than the Figma MCP, which has a small call limit.

**Key rules (details in the spec §0):**
- Work one milestone at a time: plan, build, run its checks (§14), then update **both** the Status tracker in the spec and `doc/CurrentState.md`.
- Use only the stack in §5.2. Ask before adding any other dependency.
- Edit only the relevant parts of existing files. No whole-file rewrites.
- The privacy rules in §8 are hard constraints.
- No hard-coded model names or secrets. Everything comes from `.env`.
- Do all authorization on the server.
- If something is unclear, check §13 Open decisions. If it isn't covered there, ask.

**UI rules:**
- It's one responsive web app. Every screen needs both layouts behind the same URL: mobile (the `M` PNG) below 1024px, web (the `W` PNG) from 1024px (`lg:`).
- Build each screen from DESIGN.md §4 and its `M`/`W` PNGs, using `components/ui/` and the tokens. DESIGN.md decides only how things look. Behaviour, states and privacy come from the spec; **if they conflict, the spec wins**. Keep spec features the design doesn't show, and list any differences in `doc/CurrentState.md` ("Design").
- Tokens live in `app/globals.css` (`@theme`). This is Tailwind 4, so there is no `tailwind.config.ts`, despite what DESIGN.md §1 says. Dark tokens are applied with the `theme-dark` class (Pause screen only).
- Icons are the Figma SVG exports in `public/icons/` (`<name>-<size>-<colour>.svg`; the full 24px set is `*-24-ink.svg`). Use them through `Icon`, or through `MaskIcon` when the colour must come from a token. `lucide-react` (DESIGN.md §2) is not installed; ask before adding it.
- Check every screen by rendering it at 390px and 1280px and comparing it with its PNGs.
