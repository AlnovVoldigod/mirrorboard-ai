# MirrorBoard AI — Man vs. Himself Chess Studio

> Built for **SLAY HACKS 2026** — *Replacing engine perfectionism and burnout with creative joy and mental clarity.*

---

## Inspiration: Three Eras of Chess Psychology

1. **Bobby Fischer (1996):** Frustrated that computer-backed opening memorization was killing creativity (*"I hate chess"*), Fischer created **Chess960 (Fischer Random)** to force players to think freely from move one.
2. **Magnus Carlsen:** Highlighted modern *engine burnout*—stepping away from the Classical World Championship cycle and championing **Freestyle Chess (Chess960)** to preserve human intuition.
3. **Hikaru Nakamura:** Spoke candidly about the *"psychological damage"* of competing under the shadow of a rival and perfection pressure—reminding players that the real opponent is **Man vs. Himself**.

**MirrorBoard AI** flips chess AI from a harsh decimal judge (`+1.4` / `Blunder`) into a human-centric reflective mirror.

---

## Core Features

* **No-Eval-Bar Joy-First Play Studio:**
  * Full **FIDE Chess960** engine (all 960 Scharnagl SP-IDs `0–959`, accurate Chess960 castling rules, shuffle & direct SP-ID selector) alongside **Classical Chess (SP-ID 518)**.
  * 3 human-centric AI Sparring Personas (*Freestyle Partner*, *Steady Mentor*, *Sharp Challenger*) using a lightweight behind-the-scenes alpha-beta evaluator—**never** displaying a stressful evaluation bar.
  * **Creative Spark Hints (`/api/creative-spark`):** Proposes 3 conceptual strategic directions and highlights candidate focus squares without dictating a single "best engine move."
* **Behavioral Tempo Telemetry Engine:**
  * Tracks per-move think times (adapted to `TimeControl` pace profiles), position complexity (including endgame criticality), post-mistake rushing (`rush-tilt`), overthinking on routine positions (`Fatigue / Overthink Signal`), defensive `passive-drift`, and bold `creative-spark` moves.
  * Displays an interactive **Mental Flow & Tempo Curve** where clicking any move node jumps the board directly to that ply.
  * Triggers gentle **Mindful Check-Ins** when tilt or fatigue/overthink signals rise (with sample-size confidence damping on early moves).
* **Self-vs-Self Mirror Coach (`/api/mirror-coach`):**
  * Compares progress **strictly against your own prior sessions** stored privately in browser `localStorage`—never against Grandmasters or Stockfish.
  * Powered by **Google Gemini (`@google/genai`)** with structured JSON validation and a transparent deterministic **Local Heuristic** fallback when no API key is active.
* **3-Era Interactive Demos, PGN & Lichess Importer:**
  * 1-click demos illustrating *The Fischer Memorization Trap*, *Under the Magnus Shadow*, and *Freestyle Chess960 Flow*.
  * Supports pasting any standard or Chess960 PGN (including `[%clk]` / `[%emt]` timestamps) and importing recent public games from **Lichess** (`/api/lichess`).
* **Responsible AI & Transparency:**
  * Built-in transparency drawer explaining local telemetry signals, why eval bars are hidden, non-clinical wellness boundaries, and optional session-only Gemini key storage (`sessionStorage`).

---

## Tech Stack

* **Framework:** Next.js 15 (App Router), React 19, TypeScript
* **Styling:** Tailwind CSS v4 (Warm Editorial Humanist Palette)
* **Chess & Telemetry:** `chess.js`, custom FIDE Chess960 wrapper, deterministic background evaluator & behavioral telemetry engine
* **AI Integration:** Google Gemini API (`@google/genai`) + `zod` schema validation + transparent local heuristic fallback
* **Testing:** Vitest (`src/lib/*.test.ts`)

---

## Local Setup

### 1. Prerequisites
* Node.js 20+ (tested on Node v24.11.1) and npm

### 2. Install & Run
```bash
npm install
cp .env.example .env.local
# Optional: set GEMINI_API_KEY in .env.local (or enter a session-only key inside the app's Responsible AI drawer)
npm run dev
```
Open [http://localhost:3000](http://localhost:3000).

### 3. Verify Tests, Typecheck & Build
```bash
npm test
npm run typecheck
npm run build
```

---

## Environment Variables

See `.env.example`:
* `GEMINI_API_KEY` *(optional)* — Server-side Google Gemini API key. If omitted, MirrorBoard runs cleanly in `local-heuristic` mode (or accepts an optional session-only key in the UI drawer).
* `GEMINI_MODEL` *(optional)* — Defaults to `gemini-2.5-flash`.

---

## Responsible AI, Fair-Play & Limitations

* **Non-Clinical Disclaimer:** MirrorBoard AI is a reflective chess training companion, not a medical or psychological diagnostic tool. Visible meters such as `Behavioral Tempo Telemetry` and `Fatigue / Overthink Signal` are non-clinical heuristic pacing proxies.
* **Strict Fair-Play Boundary:** Strictly offline/post-game — zero live-match assistance. Play Studio runs solely against local sparring personas, and PGN/Lichess imports analyze completed games only.
* **Timestamp Limits:** Imported PGNs without `[%clk]` or `[%emt]` tags fall back to a neutral move-time baseline (explicitly noted in the UI).
* **No Secrets in Client Storage:** Server environment keys never leave the server; optional UI keys are kept in `sessionStorage` for the active browser tab only.

---

## Future Work

* **Human-Aligned Neural Evaluation & Value-of-Computation Modeling:** Integrate models inspired by Maia-2 and cognitive value-of-computation research to estimate human move probabilities and expected thinking-time budgets per position.
* **Cross-Session Rage-Queueing Detection:** Identify rapid consecutive session restarts after tough losses across longer multi-game timelines.
* **Empirical Psychometric Validation:** Correlate MirrorBoard's behavioral tempo proxies against standardized cognitive load instruments (e.g., NASA-TLX) with student chess communities.
