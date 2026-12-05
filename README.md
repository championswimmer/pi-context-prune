![pi-context-prune](https://raw.githubusercontent.com/championswimmer/pi-context-prune/main/assets/banner.png)

[![npm version](https://img.shields.io/npm/v/pi-context-prune?style=flat-square)](https://www.npmjs.com/package/pi-context-prune)
[![npm downloads](https://img.shields.io/npm/dm/pi-context-prune?style=flat-square)](https://www.npmjs.com/package/pi-context-prune)

A [Pi coding-agent](https://github.com/badlogic/pi-mono) extension that **summarizes completed tool-call batches**, prunes raw tool outputs from future LLM context, and exposes a `context_tree_query` escape hatch to recover any original output on demand.

## Install

```bash
pi install npm:pi-context-prune
```

Requires Pi `@earendil-works/pi-coding-agent` **1.5.0 or later**.

### Install from npm (stable releases)

The package is published on [npmjs.org](https://www.npmjs.com/package/pi-context-prune). Use this for stable, versioned releases:

```bash
# Install globally (all projects)
pi install npm:pi-context-prune

# Or install for the current project only
pi install -l npm:pi-context-prune
```

Once installed, the extension is auto-loaded every time you run `pi`. No flags needed.

To **upgrade to a newer release**, simply re-run the install command — Pi will pull the latest version from npm.

### Try without installing

```bash
# Load for this session only (no install)
pi -e npm:pi-context-prune
```

### From source (development)

```bash
git clone https://github.com/championswimmer/pi-context-prune
cd pi-context-prune
npm install
npm run build
pi -e .
```

### Manage installed extensions

```bash
pi list           # show installed packages
pi remove pi-context-prune
```

## Why use it

- Long sessions stay lean: verbose tool outputs are replaced by compact summaries in future LLM context.
- Nothing is lost: every original output stays in a session-backed index and is retrievable with `context_tree_query`.
- Pick when pruning happens with five trigger modes, from every turn to fully manual, with a cache-friendly default batching mode.
- Use a cheap, fast summarizer model separate from your coding model.
- Original tool-result messages in the session are never rewritten or deleted.

### How it works

> 📖 For a deep dive into how pruning works, how prefix caching interacts with it, and the research behind summarization-based context management, see [**PRUNING.md**](PRUNING.md).

As long agent sessions grow, every tool call adds token-heavy output to the context window. Most of it is not needed verbatim after the first use. This extension:

1. **Captures** completed tool-result batches from `turn_end`, and re-scans the current session branch when a flush runs so unsummarized results can still be picked up
2. **Summarizes** those batches using your configured model when the selected trigger fires
3. **Stores** a compact hidden summary message either as a non-triggering runtime message or a session custom message, depending on the flush path
4. **Prunes** the original verbose tool outputs from future context (`context` event)
5. **Preserves** every original output in a session-backed index — retrievable at any time via `context_tree_query`

The extension does append its own custom summary/index/frontier/stats entries to the session, but it does **not** rewrite or delete the original tool-result messages. Pruning only changes how future request context is assembled.

## How to use

### Commands

The extension registers the `/pruner` command:

| Command | Effect |
|---|---|
| `/pruner` | Interactive picker over all subcommands |
| `/pruner settings` | Opens a tabbed, mouse-capable TUI settings overlay powered by `pi-extension-settings-tui` (with RPC fallback) |
| `/pruner on` | Enable pruning |
| `/pruner off` | Disable pruning |
| `/pruner status` | Show enabled state, summarizer model & thinking level, prune trigger, batching mode, notices, and cumulative stats |
| `/pruner model` | Show current summarizer model and thinking level |
| `/pruner model default` | Reset summarizer model to the active session model |
| `/pruner model <id>` | Set explicit summarizer model (e.g. `anthropic/claude-haiku-3-5`) |
| `/pruner model <id>:<thinking>` | Set summarizer model and thinking together (e.g. `openai/gpt-5-mini:low`) |
| `/pruner thinking` | Show current summarizer thinking level |
| `/pruner thinking <level>` | Set summarizer thinking (`off`, `minimal`, `low`, `medium`, `high`, `xhigh`, `max`) for an explicit summarizer model |
| `/pruner prune-on` | Interactive picker over all trigger modes |
| `/pruner prune-on <mode>` | Set trigger mode directly |
| `/pruner batching` | Interactive picker over batching modes |
| `/pruner batching <mode>` | Set batching mode directly (`turn` or `agent-message`) |
| `/pruner concurrency [n]` | Show or set max parallel summarizer calls (1–16, default 4) |
| `/pruner stats` | Show cumulative summarizer token/cost stats |
| `/pruner tree` | Browse pruned tool calls in a foldable tree browser; press `Ctrl-O` on a summary to open it in a bordered overlay |
| `/pruner now` | Flush pending tool calls immediately (works in all modes) with a live multi-row progress widget above the editor |
| `/pruner help` | Show full help text |

### Settings overlay

`/pruner settings` opens a tabbed, mouse-capable TUI overlay powered by `pi-extension-settings-tui` (with automatic RPC fallback when no interactive TUI is available):

- **General** tab:
  - **Enabled** — toggle pruning on/off
  - **Prune trigger** — pick from all five `pruneOn` modes
  - **Remind unpruned count** — toggle the `agentic-auto` `<pruner-note>` reminder
- **Summarizer** tab:
  - **Summarizer model** — unified 2-step model + thinking picker (Scoped/All toggle + fuzzy search), or reset to **Active model (default)**
  - **Batching mode** — switch between per-agent-message and per-turn summaries
  - **Batch calls** — switch between **Parallel** (default, concurrent batch calls) and **Serial** (one summarizer call at a time)
  - **Max parallel calls** — cap concurrent summarizer calls in Parallel mode (default 4)
  - **Min raw chars to prune** — skip batches whose raw tool output is below this many chars (default 700, `0` disables)
- **Display** tab:
  - **Prune status line** — show or hide the footer status widget and queued turn notifications
  - **Show tokens & cost** — include cumulative summarizer tokens and dollar cost in the visible footer (shown when the status line is visible)
  - **[labs] Use Nerd Font icons** — switch scissors and turn-count icons from Unicode to Nerd Font glyphs (default off; requires a Nerd Font)
  - **Startup notice** — show or hide the passive `pruner loaded — ...` info notice on session start
  - **Notify skipped prunes** — show or silence the warning when pruning is skipped because a summary was larger than the raw tool output

The dialog also supports **Global** + trusted **Project** scope switching, provenance indicators showing where each effective value comes from, and **Restore defaults** for the active scope. All changes are saved immediately (override-only JSON persistence) and reflected in the footer status widget and active tool list.

### Tools

#### `context_tree_query`

When pruning is on, the LLM sees compact summary messages instead of raw tool outputs. Each summary ends with short aliases such as:

```
Summarized tool refs: `t1`, `t2`
Use `context_tree_query` with these refs to retrieve the original full outputs.
```

Those short refs are generated by the extension and mapped back to the real `toolCallId`s in the summary message metadata. The LLM only sees the short refs in future context; the full IDs stay in the stored details used by `context_tree_query` and internal tree/browser recovery. The tool is always available when the extension is loaded.

#### `context_prune` (agentic-auto mode only)

When `pruneOn` is set to `agentic-auto`, the `context_prune` tool is activated and made available to the LLM. It is removed from the active tool list in all other modes.

When the model calls `context_prune`:
- All pending tool-call batches are summarized (in parallel by default, or serially one call at a time when `batchExecution` is set to `"serial"`)
- While the tool is running, compact live progress is streamed into the tool output box above the input (for example `Context prune running… batch 2/4 · 1.2k chars received`)
- If the summary is smaller than the raw tool-result text it would replace, the original outputs are pruned from future context and a summary message is appended after the current turn without triggering extra model turns
- If the batch's raw tool-result text is below `minRawCharsToPrune`, pruning is skipped quietly for that range before the summarizer runs: the original results remain in context and the prune frontier still advances
- If streamed summary text exceeds the combined original raw tool-result length, that batch's generation is aborted immediately (other batches keep running). Any final provider usage is still recorded. The existing final size check also includes summary wrapping and recovery refs.
- If the summary is larger than the raw tool-result text, pruning is skipped for that attempted range: the original tool results remain in context, but the prune frontier still advances so the next prune attempt starts after that range instead of retrying it forever

The tool is guided by a system prompt that instructs the model to use it after completing a meaningful batch of work (not after every trivial call).

## Prune-On Modes

The extension supports five trigger modes controlling **when** summarization and pruning happen.

### Cache-aware guidance

This extension rewrites the **future request context** by replacing old raw `toolResult` messages with a compact summary. That saves tokens, but it also changes the prompt prefix seen by the model.

On providers with **prefix / prompt caching** (for example Anthropic-style prompt caching), cache hits require the earlier prompt prefix to stay identical. If you keep changing earlier context, the provider has to recompute from the point of change onward, which means **higher latency, higher input cost, and fewer cache hits**. In other words: pruning too often can save tokens in-context while still hurting overall performance by repeatedly busting the provider cache.

That is why **`agent-message` remains the safest batching default**: it batches a whole stretch of tool work, prunes **once** when the agent is done and sends a final text reply, and then leaves the new shorter context stable again. You usually pay one cache bust per meaningful work batch instead of one cache bust per tool turn.

References:
- Anthropic prompt caching docs: <https://docs.claude.com/en/docs/build-with-claude/prompt-caching>
- AWS Bedrock prompt caching overview: <https://docs.aws.amazon.com/bedrock/latest/userguide/prompt-caching.html>
- `pi-context` extension (`context_checkpoint`, `context_timeline`, `context_compact`; legacy names `context_tag`, `context_log`, `context_checkout`): <https://github.com/ttttmr/pi-context>

### Mode trade-offs

| Mode | Trigger | Pros | Cons / cache impact | Recommendation |
|---|---|---|---|---|
| `every-turn` | Immediately after each tool-calling turn | Smallest raw context as fast as possible; easiest to reason about | **Busts prompt cache the most often** because earlier context is rewritten after almost every tool turn; adds summarizer latency every turn; can cost more overall despite saving context tokens | **Debugging only.** Useful to test the extension, inspect summaries, or study behavior — not recommended for normal day-to-day use |
| `on-context-tag` | When `context_checkpoint` is called | Lets you align pruning with explicit milestones / save-points; fewer cache busts than `every-turn` if you tag sparingly | Only auto-triggers if you have the [`pi-context`](https://github.com/ttttmr/pi-context) extension installed, because that extension provides the `context_checkpoint` tool (legacy name `context_tag` is still recognized); if you tag too often, you still churn cache; if you forget to tag, pending batches keep growing | Good if you already use `pi-context` and think in checkpoints / milestones |
| `on-demand` | Only when you run `/pruner now` | Maximum manual control; easiest mode for preserving cache because nothing changes until you decide; good for long investigations where you want to delay pruning | Easy to forget; pending batches can grow large; you must manage timing yourself | Good for advanced users who want explicit control over when the cache is intentionally invalidated |
| `agent-message` | When the agent sends a final text-only response | Best balance of automation, context savings, and cache friendliness; batches many tool turns into one prune; after the prune, future requests become highly cacheable again until the next batch finishes | You do not reclaim space mid-batch; if a run goes extremely long before the final reply, context can grow more than in aggressive modes | Safest general-purpose mode when you want deterministic pruning only after the final reply |
| `agentic-auto` | The model decides by calling `context_prune` | Lets the agent compact context before it gets too large; can work well for long autonomous runs when the model is disciplined | Depends on model judgment; if the model calls `context_prune` too often, it can churn cache similarly to `every-turn`; behavior is less predictable than `agent-message` | **Default trigger.** Good for longer autonomous sessions after prompt-tuning and observation |

### How each mode works

**`every-turn`** — Every tool-calling turn is summarized and pruned immediately. This is intentionally aggressive. It is useful for debugging the extension or validating summaries, but in real work it usually rewrites the prompt prefix too frequently and hurts provider-side prompt caching.

**`on-context-tag`** — Tool-call turns are queued until `context_checkpoint` is called, then all pending batches are summarized in one LLM call and pruned together. This mode is meant to pair with the [`pi-context`](https://github.com/ttttmr/pi-context) extension; without that extension, `context_checkpoint` is not available, so this mode will not auto-trigger unless you switch modes or flush manually with `/pruner now`. The legacy tool name `context_tag` from older `pi-context` versions is still recognized.

**`on-demand`** — Tool-call turns are batched but never summarized automatically. You decide when to flush with `/pruner now`. This is the most manual mode and also the easiest to keep cache-friendly, because you can wait until a large chunk of work is complete before changing earlier context.

**`agent-message`** — Tool-call turns are batched. When the agent finally replies with a normal text answer (a turn with no tool calls), all pending batches are summarized and pruned together from `message_end`. If the session ends before that happens, the extension does **not** start a last-second summarizer call from `agent_end`; it simply leaves the batches pending so you can flush them later (for example with `/pruner now`). Use this trigger when you want pruning to wait until the final text reply instead of letting the model choose a prune point.

**`agentic-auto`** — The `context_prune` tool is activated and exposed to the LLM. The system prompt tells the model to use it only after a meaningful batch of related tool calls, not after every small step. Used well, this gives the agent flexibility; used badly, it can over-prune and reduce cache effectiveness.

## Configuration

Settings use override-only JSON persistence via `pi-extension-settings-tui` across two scopes:

- **Global**: `~/.pi/agent/context-prune/settings.json` (honors `PI_CODING_AGENT_DIR`)
- **Project** (optional, trust-gated): `<cwd>/.pi/context-prune/settings.json` (loaded only when the current project is trusted by Pi)

Only keys that differ from their defaults are written to disk. For example:

```json
{
  "enabled": true,
  "summarizerModel": {
    "model": "openrouter/qwen/qwen3-30b-a3b",
    "thinkingLevel": "low"
  },
  "pruneOn": "agentic-auto"
}
```

> **Upgrading from v2.x:** Legacy string `summarizerModel` (`"default"` or `"provider/model-id"`) and separate `summarizerThinking` keys are automatically migrated in place to the v3 `summarizerModel` object format on startup, and the obsolete `summarizerThinking` key is removed.

| Key | Values | Default |
|---|---|---|
| `enabled` | `true` / `false` | `false` |
| `showPruneStatusLine` | `true` / `false` | `true` |
| `showPruneStatusCost` | `true` / `false` (tokens/cost in visible footer) | `true` |
| `useNerdFontIcons` | `true` / `false` (requires a Nerd Font) | `false` |
| `showStartupNotice` | `true` / `false` | `true` |
| `summarizerModel` | `null` or `{ "model": "provider/model-id", "thinkingLevel": "<level>" }` | `null` |
| `pruneOn` | `"every-turn"`, `"on-context-tag"`, `"on-demand"`, `"agent-message"`, `"agentic-auto"` | `"agentic-auto"` |
| `remindUnprunedCount` | `true` / `false` | `true` |
| `notifySkipped` | `true` / `false` | `true` |
| `batchingMode` | `"turn"` / `"agent-message"` | `"agent-message"` |
| `batchExecution` | `"parallel"` / `"serial"` | `"parallel"` |
| `summarizerConcurrency` | integer 1–16 (max parallel summarizer calls in `parallel` mode) | `4` |
| `minRawCharsToPrune` | integer ≥ 0 (raw tool-result chars; `0` disables) | `700` |

- `showPruneStatusLine: true` keeps the prune footer widget and the automatic queued-turn notice visible. Turn it off if you want pruning to stay active without that extra status noise.
- `showPruneStatusCost: false` keeps status (mode, pending turns, summarizing) without token/cost details. Defaults to `true` for backward compatibility. Configure both in `/pruner settings` → **Display**; `/pruner stats` always remains available.
- `useNerdFontIcons: true` enables **[labs] Use Nerd Font icons**: uses Nerd Font scissors (`nf-fa-scissors`, U+F0C4) and turn (`nf-fa-refresh`, U+F021) glyphs. Off by default: uses standard Unicode `✂` and `↻`. Install/select a Nerd Font in your terminal before enabling; both footer and queued notices use the selected icons.
- `showStartupNotice: true` shows the passive `pruner loaded — pruning ON/OFF | model: ...` info notice when a session starts. Turn it off if you want startup to stay quiet; manual command output and real errors still appear.
- `summarizerConcurrency: 4` caps parallel summarizer calls when `batchExecution` is `"parallel"`. Use `1`–`2` for strict provider limits. Cancellation waits for active calls to settle and records their usage; queued calls do not start. Also settable via `/pruner concurrency <n>`.
- `minRawCharsToPrune: 700` skips obviously tiny batches before the summarizer runs (summaries of small batches are typically ~600–700 chars, so they rarely save space). Skipped results stay in context and the prune frontier advances. Set it to `0` to disable the guard.
- `remindUnprunedCount: true` appends a small ephemeral `<pruner-note>` to the last tool result before each LLM call to remind the model of the number of unpruned tool calls in context. This only has an effect when `pruneOn` is set to `"agentic-auto"`.
- `notifySkipped: false` silences the "skipped pruning" warning shown when a summary would be larger than the raw tool output it replaces (pruning is skipped in that case; only the notification is suppressed).
- `batchingMode: "turn"` keeps one summary per assistant tool-using turn. This is mainly useful for debugging or closely inspecting prune behavior. `batchingMode: "agent-message"` is the default and recommended setting because it merges all assistant turns between two user messages into one summary.
- `batchExecution: "parallel"` (default) summarizes pending batches concurrently for lower latency on cloud APIs. Switch to `"serial"` in `/pruner settings` → **Summarizer** → **Batch calls** to run one summarizer call at a time so local or single-concurrency inference setups are not hit with simultaneous requests.
- `summarizerModel: null` means the current active Pi session model (`ctx.model`) and its default thinking. An explicit object `{ "model": "provider/model-id", "thinkingLevel": "<level>" }` uses that model (must be registered in Pi and have an API key) with `thinkingLevel` set to `"off"`, `"minimal"`, `"low"`, `"medium"`, `"high"`, `"xhigh"`, or `"max"`. For cheap background summarization, prefer `"off"`, `"minimal"`, or `"low"` with a small/fast model.
- Settings are persisted on every change via `/pruner` subcommands or `/pruner settings`.

### Choosing a Summarizer Model

The default (`null`) reuses whatever model you have active in Pi. **This is convenient but wasteful** — you don't need a powerful coding model to write a bullet-point summary of tool outputs. Using a cheaper, faster model here reduces both latency and cost without any quality trade-off.

> **Rule of thumb:** pick the smallest/fastest model available on your current subscription or API plan.

| Subscription / API plan | Recommended summarizer model |
|---|---|
| GitHub Copilot / Codex | `openai/gpt-4.1-mini` or `google/gemini-2.5-flash` or `xai/grok-3-fast` |
| OpenRouter | `openrouter/qwen/qwen3-30b-a3b` (fast MoE, very cheap) |
| Anthropic direct | `anthropic/claude-haiku-3-5` |
| Google AI direct | `google/gemini-2.5-flash` |

Set it with:

```bash
/pruner model openai/gpt-4.1-mini
/pruner thinking low

# Or set both at once:
/pruner model openai/gpt-4.1-mini:low

# Or via the interactive settings overlay
/pruner settings
```

Or directly in `~/.pi/agent/context-prune/settings.json` (or `<cwd>/.pi/context-prune/settings.json` for a trusted project):

```json
{
  "summarizerModel": {
    "model": "openrouter/qwen/qwen3-30b-a3b",
    "thinkingLevel": "low"
  }
}
```

## Architecture

```
index.ts                    — TypeScript source entry point, wires events + modules
dist/index.js               — generated ESM bundle shipped in the npm package
src/
  types.ts                  — shared types, constants, PruneOn modes
  config.ts                 — pi-extension-settings-tui schema, Global/Project persistence, v2→v3 migration
  batch-capture.ts          — capture turn_end/session-branch tool results → CapturedBatch
  summarizer.ts             — resolve model, stream LLM summaries, report final usage
  indexer.ts                — Map<toolCallId, ToolCallRecord> + session persistence
  pruner.ts                 — filter context event messages
  reminder.ts               — append <pruner-note> count hints in agentic-auto mode
  summary-refs.ts           — short ref generation + summary wrapper/details helpers
  progress-text.ts          — shared live progress text formatter
  query-tool.ts             — context_tree_query tool registration
  context-prune-tool.ts     — context_prune tool registration (agentic-auto)
  frontier.ts               — persisted prune-frontier tracker for last attempted prune boundary
  stats.ts                  — StatsAccumulator for cumulative token/cost tracking
  usage-report.ts           — record provider usage in Pi session entries
  tree-browser.ts           — foldable tree browser for /pruner tree
  commands.ts               — /pruner command, pi-extension-settings-tui dialog, widgets, and message renderer
```

### Event flow

```
session_start
  └─► loadConfig({ persistMigration: true })  read global + trusted project settings; migrate v2→v3 in place
  └─► indexer.reconstruct()     rebuild Map from session branch entries
  └─► statsAccum.reconstruct()  rebuild stats from session branch entries
  └─► frontier.reconstruct()    rebuild last prune-attempt boundary from session entries
  └─► syncToolActivation()      activate/deactivate context_prune tool

session_tree
  └─► indexer.reconstruct()     rebuild Map (branch may have different history)
  └─► statsAccum.reconstruct()  rebuild stats (branch may have different history)
  └─► frontier.reconstruct()    rebuild last prune-attempt boundary for the branch
  └─► clear pendingBatches      discard queued batches from old branch

turn_end (tool calls present + enabled)
  └─► captureBatch()            serialize the just-finished tool call batch
  └─► trim against index/frontier so same-turn later tool calls survive an earlier mid-turn prune
  └─► drop context_prune housekeeping results
  └─► push remaining tool calls to pendingBatches
  └─► if every-turn: flushPending() immediately (session delivery)
  └─► otherwise: notify user of pending count + trigger

tool_execution_end (context_checkpoint / legacy context_tag, on-context-tag mode)
  └─► flushPending()            runtime delivery

message_end (final text-only assistant message, agent-message mode)
  └─► flushPending()            session delivery

agent_end
  └─► update footer status only if batches remain pending

context_prune tool call (agentic-auto mode)
  └─► flushPending()            runtime delivery

flushPending()
  └─► scan the current session branch for completed unpruned tool results, including mid-turn subsets
  └─► trim against index/frontier so already-attempted prefixes are ignored
  └─► summarize batches         parallel by default; serial when batchExecution is "serial"
  └─► compare summary chars vs raw tool-result chars
  └─► if smaller: persist index + hidden summary, then advance frontier
  └─► if larger: keep original tool results, skip summary/index writes, still advance frontier
  └─► onUsage()                record each final provider response, even if its summary is discarded
  └─► statsAccum.add()/persist() accumulate token/cost stats for the summarizer call

context
  └─► pruneMessages()            remove summarized toolResult messages from future context
  └─► optionally append <pruner-note> with the unpruned-count reminder in agentic-auto mode

before_agent_start (agentic-auto mode)
  └─► append AGENTIC_AUTO_SYSTEM_PROMPT to system prompt
```

### Session persistence

- **Config** uses `pi-extension-settings-tui` override-only JSON persistence in `<agentDir>/context-prune/settings.json` (normally `~/.pi/agent/`, honoring `PI_CODING_AGENT_DIR`) and optional trusted project overrides in `<cwd>/.pi/context-prune/settings.json`
- **Summarizer usage** is recorded once per final provider response with usage, including failed or oversized summaries. Pi `type: "usage"` entries drive its footer and `/session`, and pi-stats (>= 0.5.0) now reads those usage entries directly, so no extra sidecar mirror is needed.
- **Index** is persisted via `pi.appendEntry("context-prune-index", { toolCalls })` — one entry per summarized batch, NOT in LLM context
- **Prune frontier** is persisted via `pi.appendEntry("context-prune-frontier", ...)` — it records the last attempted prune boundary even when an oversized summary is rejected
- **Summaries** are injected as hidden `custom_message` entries with `customType: "context-prune-summary"` — these ARE in LLM context (replacing the raw outputs only when pruning is accepted) but are not rendered into Pi's main message window. Their text uses short refs, while the `details.toolCallRefs` metadata keeps the full `toolCallId` mapping for later recovery.
- The underlying session JSONL file always retains the original `ToolResultMessage` entries unchanged

### Footer status widget

The extension registers a status widget in the Pi footer that shows the current state:

- `✂ OFF (On agent message)` — pruning disabled, showing what mode it would use
- `✂ ON (On agent message)` — pruning active with the current trigger mode
- `✂ ON (Every turn) │ ↑1.2k ↓340 $0.003` — pruning active with cumulative stats (input/output tokens, cost)
- `✂ 3 ↻ pending` — batches queued, waiting for the trigger
- `✂ summarizing…` — currently running the summarizer LLM call
- Live progress details are shown in richer surfaces instead: `/pruner now` uses a multi-row widget above the editor, and agentic-auto `context_prune` streams updates in the tool output box above the input
- When `showPruneStatusLine` is `false`, the footer stays clear and the queued-turn notice is suppressed, but pruning still works normally.
- When `showStartupNotice` is `false`, the passive `pruner loaded — ...` info notice is suppressed at session start.

## v1 Limitations

- The `context_tree_query` tool is only active when the extension is loaded.
- The `context_prune` tool is only activated in `agentic-auto` mode.
- Summarizer latency is paid at the configured flush boundary (`turn_end`, `message_end`, `context_checkpoint`, `/pruner now`, or `context_prune`). More aggressive modes make that cost visible more often.
- Mid-turn pruning now supports completed subsets of a longer tool chain, but batching is still based on assistant-message groups rather than arbitrary semantic task labels.
- The `/pruner tree` browser shows pruned tool calls grouped under their summaries. Press `Ctrl-O` on a summary node to open the full pruned summary message in a bordered overlay. It still does not recover full original tool outputs inline (use `context_tree_query` for that).
- Summary grouping across multiple turns (e.g., "compress the last 5 summaries") is a follow-up item.

## Follow-up ideas

- Auto-summarize older unsummarized turns on `/pruner on`
- Batch multiple turn summaries into a single meta-summary at compaction time
- ~~`/pruner original-tree`~~ ✅ `/pruner tree` foldable tree browser — done
- Configurable pruning policy (prune only large tool results, prune by token count threshold)

## Check out my other Pi extensions

- [![pi-cache-graph](https://img.shields.io/badge/📊_pi--cache--graph-orange?style=flat-square)](https://github.com/championswimmer/pi-cache-graph) — Real-time prompt cache hit rates and token metrics.
- [![pi-checklist](https://img.shields.io/badge/✅_pi--checklist-teal?style=flat-square)](https://github.com/championswimmer/pi-checklist) — Session task checklist with dependencies and a TUI renderer.
- [![pi-context-decisions](https://img.shields.io/badge/🧠_pi--context--decisions-indigo?style=flat-square)](https://github.com/championswimmer/pi-context-decisions) — Selects relevant skills and optionally filters tools for each task.
- [![pi-context-prune](https://img.shields.io/badge/✂️_pi--context--prune-green?style=flat-square)](https://github.com/championswimmer/pi-context-prune) — Prunes verbose tool outputs from context while preserving history.
- [![pi-context-usage](https://img.shields.io/badge/🪟_pi--context--usage-purple?style=flat-square)](https://github.com/championswimmer/pi-context-usage) — Dot-grid visualization of context window token usage.
- [![pi-gauge](https://img.shields.io/badge/⚡_pi--gauge-yellow?style=flat-square)](https://github.com/championswimmer/pi-gauge) — Live tokens/sec and TTFT in the status bar.
- [![pi-subagent-manager](https://img.shields.io/badge/🤖_pi--subagent--manager-blue?style=flat-square)](https://github.com/championswimmer/pi-subagent-manager) — Delegate work to parallel subagents and monitor their progress.
