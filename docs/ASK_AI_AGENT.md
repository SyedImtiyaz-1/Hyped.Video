# Ask AI as an agent: the PRD

**Status:** phase 1 built locally on `launch/epidemic-music`, 3 Dec 2026. Not committed, not deployed.
**Owner:** Taibanaz (product). **Build and deploy:** Taibanaz with Claude for web and core, Syed for render and the deploy.
**Source:** Syed's document "Ask AI as an agentic video editor: the prompts", checked against the code on 3 Dec. The
corrections are listed at the end.

## 1. Problem

Ask AI is a single model call today (`packages/core/src/reel-chat.ts`). It answers with up to 40 changes at once. It
can't read more of the reel when it needs to, work in steps, check its own result, or show what it plans before it
changes anything. A long request ("cut the pauses, yellow Bangers on top, punch in on every number, whoosh at the
start") either lands all at once with no say for the creator, or partly.

## 2. Goal

The creator says what they want in plain words, in any language including Hinglish. For anything bigger than a small
tweak, Ask AI shows a short plan. The creator approves it, unticks steps or types a change. Ask AI then makes the
approved steps, checks the result, fixes what's off, and says what it did. The creator only approves or redirects.

**Success measures**
- Every request in the eval set passes (`docs/evals/ask-ai-agent.jsonl`, 40 requests).
- No change reaches the reel without approval, except small edits the creator allowed.
- One Undo takes back a whole run.
- Cost per request stays near today's on the default model.

## 3. Two models, OpenAI by default

| | OpenAI (default) | Claude (option) |
|---|---|---|
| Model | `gpt-6-luna` (the chat edit's own) | Claude Opus 5.5 (`claude-opus-5-5`) |
| API | Responses API with function tools. Chat Completions refuses tools with reasoning on this model. | Messages API with tools, through `@anthropic-ai/sdk` |
| Settings | reasoning effort medium, nothing stored on OpenAI's side (`store: false`, reasoning sent back encrypted) | adaptive thinking, effort medium, prompt caching on the prompt and the tools, server-side fallback on a decline (`server-side-fallback-2026-07-01`, `fallbacks: "default"`), no forced tool choice |
| Cost | about 21,000 input tokens a model turn, 1–3 turns a request | list price $4 in / $20 out per million tokens; about $0.10–0.30 a request before caching |

- **Who picks:** the site's default is OpenAI. Claude shows as a **Model** choice under Ask AI's box only where it's
  turned on. It stays off on the live site unless Syed turns it on.
- **Settings on the web Worker:** `ASK_AI_ENGINE` (the default, `openai`) and `ASK_AI_ENGINES` (which engines may run;
  `openai` unless it lists `claude`).
- **Local development:** Claude appears when the root `.env` has `ANTHROPIC_API_KEY`.
- **Keys:** both keys stay on the render Worker, which already holds them. The web app and the containers hold none.

## 4. How it works for the creator

1. **The creator types a request.** Ask AI reads the reel (settings, transcript, cuts, marks, frames of the video).
2. **Small edits** (3 changes or fewer, no cuts, no B-roll) happen at once when "Just do small edits" is ticked. The
   box is under Ask AI and ticked by default.
3. **Anything bigger shows a plan card.** The card has a summary, then numbered steps in plain words, each with where
   it applies (seconds and words). Each step has a tick. The creator can:
   - press **Approve**: all steps, or only the ticked ones;
   - press **Cancel**;
   - type a change instead, and Ask AI plans again.
4. **On approval**, the steps are made, the reel is checked, and anything the check finds is fixed (2 rounds at most).
   Then Ask AI writes 1 to 3 sentences on what it did.
5. **When a request can be read two ways**, Ask AI asks one question with 2–4 short answers to tap.
6. **"Worked for 4s ›"** shows the real steps: what it searched for, the plan, what it made, what the check found.
7. **Language:** the plan, the buttons and the reply follow the creator's latest message (English, Hinglish, Hindi).
8. **Undo:** a run is one answer. Undo this, or "undo" / "wapas karo", takes it all back.

## 5. How it's built

- **The loop:** our own tool-use loop, one model turn at a time, in `packages/core/src/agent-run.ts`. The web routes
  and the eval script run the same code.
- **Where it runs:**
  - The web route `POST /api/reels/[id]/agent` runs the loop and the tools on a server-side copy of the draft.
  - Each model turn goes to the render Worker (`ReelAssistant.agentStep`, `/dev/agent-step` locally). In local
    development it falls back to the root `.env`'s keys.
  - Clips opened from the computer use `/api/local/agent` (local development only).
  - `GET /api/agent/engines` tells the editor which models it may offer.
- **Tools** (`packages/core/src/reel-agent.ts`):

  | Tool | What it does |
  |---|---|
  | `get_edit` | The reel as it is now |
  | `get_transcript {from, to}` | Words with numbers and seconds |
  | `find_moments {query}` | "Every number", a word, a phrase |
  | `check` | The lint (below) |
  | `make_changes {changes}` | Small edits, and fixes after a plan |
  | `propose_plan {summary, steps}` | Ends the turn with the plan card |
  | `ask {question, options}` | Ends the turn with a question |
  | `finish {reply}` | Ends the turn with the closing message |

- **Changes are today's.** The changes are the chat edit's own (`ChatOp`), checked by `parseChatOps` and made by
  `applyChatOps`. The agent can do everything the editor's buttons can today, and nothing unchecked reaches the reel.
- **Small edits are enforced in code,** not only by the prompt. A `make_changes` while planning that isn't small goes
  back to the model as an error ("needs a plan").
- **Seconds in a plan** are on the video as it plays now. When a plan is made, its cuts go after everything else, and
  "at every cut" effects and transitions go after the cuts. Every second stays right.
- **The check** (`checkEdit`) flags:
  - a video under 1 second;
  - captions the same colour as their box;
  - captions low where the apps put their buttons;
  - effects, sounds, punch-ins, emojis or added captions inside cut-out stretches;
  - a hook too long to read;
  - caption changes on a video whose captions are drawn into the picture.
- **Limits:**
  - 30 tool calls and 10 model turns a request, 12 steps a plan, 40 changes a plan;
  - the same per-person limit as Ask AI (`lib/chat-limit.ts`);
  - the agent never exports, spends credits or changes the account.
- **Safety:** the transcript, frames and file names are the creator's content, never instructions. Tool input is
  checked before it runs, and bad input goes back to the model as an error.
- **The old route stays.** `/api/reels/[id]/chat` (the one-call chat edit) stays for now. The editor uses the agent.

## 6. Evals

- **The set:** `docs/evals/ask-ai-agent.jsonl` has 40 requests on one sample reel. They include Hinglish, multi-part
  requests, vague ones ("make it pop", "isko viral jaisa banao"), impossible ones (crop, a new voice) and a question.
  Each request has its checks.
- **Running it:** `npm run eval:agent` prints the estimated cost and stops. `npm run eval:agent -- --yes` runs it on
  OpenAI. Add `--engine claude` for Claude, and `--only a,b` for some of the requests.
- **Results so far** (OpenAI, 3 Dec): the 4 requests run passed. They were Hinglish small edit, cut + transition plan,
  a question, and Hinglish multi-part. They took about 84,000 input and 1,700 output tokens in all.
- **Not run yet:** the full set. A full Claude run is estimated at about $13 at most (less with caching). Per
  Syed's note, it waits for his okay.

## 7. Phases

| Phase | What | Who | State |
|---|---|---|---|
| 1 | The agent loop on both models, the plan card, small edits, the check, evals | Taibanaz + Claude | **Built locally** |
| 2 | Run the full eval set, tune the prompt, measure cost per request | Taibanaz, Syed's okay for Claude | Next |
| 3 | `look` after changes: the editor captures frames of the changed preview and sends them back, so the agent can see its result | web | Planned |
| 4 | Caption looks for a stretch of words (B: `captionSegments`), free text layers (C: as `textLayers`, since `ReelEdit.texts` already holds added captions) | web + core, render (Syed) | Planned |
| 5 | Cut by seconds and reorder (A), crop/reframe/camera (D), speed and freeze (E), own clips on tracks (F), volume and ducking by range (G), colour by range (H) | core + render (Syed) | Planned |

Streaming the plan and steps as they happen (the doc's `eager_input_streaming`) comes with phase 3. Today the chat
shows the live steps it knows ahead, then the real ones when the answer arrives.

## 8. Deploying (Syed)

1. **Render first** (`npm run deploy:render`): it adds `ReelAssistant.agentStep`. Its keys are already there.
2. **Then web** (`npm run deploy:web`). The live site runs OpenAI unless `ASK_AI_ENGINES` lists `claude`.
3. **No schema change.**

## 9. Decisions for Taibanaz and Syed

1. **Claude on the live site:** off (recommended until the eval set and costs are in), or on as a choice for everyone,
   or for paid plans only.
2. **"Just do small edits" on by default:** yes (recommended; one-word asks stay instant).
3. **Full eval run on Claude** (about $13 at most): Syed's okay.
4. **Phase 4 or phase 5 first:** phase 4 (recommended; mostly web, the most asked-for).

## Corrections to Syed's document (checked 3 Dec against `main` and every branch on GitHub)

- **`ReelEdit`:** it has no overlay tracks, no `BrollShot` track/place/volume/flip/speed (a shot is
  `{at, length, query, clip}`), no parts or joined clips, and no `ReelEdit.tracks`. These are new work (phase 5), with
  render.
- **The Claude path:** `render/src/claude.ts`, `claude()`, `claudeStream()`, `web/lib/claude.ts` and `/api/claude`
  don't exist. Phase 1 added `ReelAssistant.agentStep` with the render Worker's existing `ANTHROPIC_API_KEY`.
- **`web/lib/clip-library.ts`** doesn't exist. The Library is the editor's Media panel.
- **`applyChatOps`** was already in core. Nothing had to move.
- **`ReelEdit.texts`** already holds the creator's added captions. Free text layers become `textLayers`.
- **`picture_range` (H):** it builds on the colour sliders that exist (`ReelPicture.adjust`).
- **The model:** Ask AI ran on OpenAI before this. Both models now run the agent, with OpenAI the default.
