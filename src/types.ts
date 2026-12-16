/**
 * Shared types for the context-prune extension.
 *
 * Design decisions (Phase 1):
 *
 * SUMMARIZATION BATCH (Ph1 step 2):
 *   One batch = one completed assistant turn with tool calls, captured from
 *   the `turn_end` event when event.toolResults.length > 0.
 *   event.message = AssistantMessage (contains ToolCall content blocks with ids)
 *   event.toolResults = ToolResultMessage[] (one per tool call in this turn)
 *
 * STATE MODEL (Ph1 step 3):
 *   - Runtime state: Map<toolCallId, ToolCallRecord> rebuilt on session_start
 *   - Session metadata: pi.appendEntry("context-prune-index", IndexEntryData)
 *     stored once per summarized batch; NOT in LLM context
 *   - User config: ~/.pi/agent/context-prune/settings.json (global) and
 *     <cwd>/.pi/context-prune/settings.json (trusted project overrides), managed
 *     via `pi-extension-settings-tui` (override-only JSON persistence).
 *
 * CONFIG FORMAT (v3):
 *   { "enabled": true, "summarizerModel": { "model": "provider/model-id", "thinkingLevel": "low" } }
 *   summarizerModel: null = use current active model (ctx.model) and its default thinking
 *                    { model: "provider/model-id", thinkingLevel } = explicit model + thinking level
 *
 * SUMMARY MESSAGE FORMAT (Ph1 step 5):
 *   customType: "context-prune-summary"
 *   content: <context-prune-summary> wrapped markdown with one bullet per tool call + short-id footer
 *   details: SummaryMessageDetails (toolCallRefs, toolNames, turnIndex, timestamp)
 *   The content itself includes short alias IDs in plain text so the model can
 *   reference them in future context_tree_query calls without needing details.
 *
 * API CONSTRAINTS (Ph1 step 6):
 *   - Pruning MUST happen in the `context` event via { messages: filtered },
 *     never by mutating session history (pi.appendEntry / session file untouched)
 *   - Runtime summary injection uses pi.sendMessage(..., { triggerTurn: false })
 *     so it lands after tool results and before the next natural LLM call
 *   - Original full tool outputs are preserved in IndexEntryData (session custom
 *     entries) and accessible via context_tree_query at any time
 *   - v1 prunes only ToolResultMessage entries; the AssistantMessage tool-call
 *     blocks (which carry the toolCallIds) are intentionally kept so the model
 *     can still reference them when calling context_tree_query
 *   - "default" summarizer = ctx.model (current active model + its credentials),
 *     NOT a hidden side-channel. It makes an explicit LLM call from turn_end.
 */

import type {
  ModelSelection,
  ModelThinkingLevel,
} from "pi-extension-settings-tui/schema";

export type { ModelSelection, ModelThinkingLevel };

// ── Constants ──────────────────────────────────────────────────────────────

/** customType for summary custom_message entries (appear in LLM context) */
export const CUSTOM_TYPE_SUMMARY = "context-prune-summary";

/** customType for index persistence entries (NOT in LLM context) */
export const CUSTOM_TYPE_INDEX = "context-prune-index";

/** customType for stats persistence entries (NOT in LLM context) */
export const CUSTOM_TYPE_STATS = "context-prune-stats";

/** customType for prune-frontier persistence entries (NOT in LLM context) */
export const CUSTOM_TYPE_FRONTIER = "context-prune-frontier";

/** Footer status widget ID */
export const STATUS_WIDGET_ID = "context-prune";

/**
 * Widget ID for the live /pruner now progress panel shown above the editor.
 */
export const PROGRESS_WIDGET_ID = "context-prune-progress";

/** Name of the context_prune tool (injected only when agentic-auto mode is active) */
export const CONTEXT_PRUNE_TOOL_NAME = "context_prune";

/**
 * Tool names from the pi-context extension that trigger a flush in "on-context-tag" mode.
 *
 * Current pi-context versions renamed `context_tag` to `context_checkpoint`
 * (see https://github.com/ttttmr/pi-context). The legacy name is kept for
 * backward compatibility with older installs of that extension.
 */
export const CONTEXT_TAG_TOOL_NAMES = ["context_checkpoint", "context_tag"] as const;

/** System prompt injected when agentic-auto mode is active */
export const AGENTIC_AUTO_SYSTEM_PROMPT = `[Context Prune — Agentic Auto Mode]
You have access to the context_prune tool. Use it to summarize and compact preceding tool-call results from context.

Why use context_prune:
- Pruning reduces context size, which helps you sustain longer and more complex work without running into context limits.
- Summaries preserve the important takeaways while freeing space for new reasoning and tool use.

How to decide when to prune:
- Prune at a natural task boundary. Call context_prune when the currently pending tool calls all belong to one completed task, investigation, or tightly related subtask.
- Keep each prune cohesive. Do not bundle unrelated work together; if you are about to switch to a different task, prune the completed batch first.
- A good target is usually about 8–12 related tool calls.
- Prune once that task chunk is finished and you are unlikely to need to reread every raw tool result from it again during the rest of the session.
- Avoid pruning too early: calling context_prune after every 2–3 tool calls hurts prompt-cache efficiency.
- Avoid waiting too long: letting more than about 12–13 tool calls pile up before pruning makes the eventual prune job larger and slower.

When NOT to use context_prune:
- Do NOT call it for trivial or single tool calls.
- Do NOT use it in the middle of an active task if you still expect to consult the full raw tool outputs repeatedly.

What happens when you call context_prune:
- All pending tool-call results are summarized into concise bullet points.
- The original full outputs are removed from context but preserved in the session index.
- You can retrieve the full original output at any time using the context_tree_query tool with the short refs listed in the summary.`;

// ── Config ─────────────────────────────────────────────────────────────────

/**
 * When summarization (and context pruning) is triggered.
 * - "every-turn"     : after every assistant turn that calls tools
 * - "on-context-tag" : batches up turns and flushes when the model calls context_checkpoint
 *                       (legacy pi-context name: context_tag)
 * - "on-demand"      : only when the user runs /pruner now
 * - "agent-message"  : batches up turns and flushes when the agent sends a final text response
 *                       (a turn with no tool calls), or when the agent loop ends
 * - "agentic-auto"   : the LLM agent decides when to prune by calling the context_prune tool;
 *                       the tool is only active in this mode and guided by prompt instructions
 *                       (default)
 */
export type PruneOn = "every-turn" | "on-context-tag" | "on-demand" | "agent-message" | "agentic-auto";

/**
 * Granularity of pruning batches.
 * - "turn"          : one summary per assistant turn
 * - "agent-message" : one summary per full user → final-agent-message span
 *                     (merges all turns between two consecutive user messages; default)
 */
export type BatchingMode = "turn" | "agent-message";

/**
 * How multiple pending batches are summarized during a flush.
 * - "parallel" : all pending batches summarized concurrently (default)
 * - "serial"   : one summarizer LLM call at a time, in order (safe for local / single-slot servers)
 */
type BatchExecutionMode = "serial" | "parallel";

/** Thinking/reasoning level requested for explicit summarizer LLM calls. */
export type SummarizerThinking = ModelThinkingLevel;

/** Choices for the summarizer thinking setting (used by CLI commands and help) */
export const SUMMARIZER_THINKING_LEVELS: { value: SummarizerThinking; label: string }[] = [
  { value: "off", label: "Off" },
  { value: "minimal", label: "Minimal" },
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
  { value: "xhigh", label: "XHigh" },
  { value: "max", label: "Max" },
];

/** Choices for the batching-mode setting (used by commands and settings overlay) */
export const BATCHING_MODES: { value: BatchingMode; label: string }[] = [
  { value: "turn", label: "Per turn" },
  { value: "agent-message", label: "Per agent message" },
];

/** Choices for the batch-execution setting (used by commands and settings overlay) */
export const BATCH_EXECUTION_MODES: { value: BatchExecutionMode; label: string }[] = [
  { value: "parallel", label: "Parallel" },
  { value: "serial", label: "Serial" },
];

/** Choices for the prune-on setting (used by commands and settings overlay) */
export const PRUNE_ON_MODES: { value: PruneOn; label: string }[] = [
  { value: "every-turn", label: "Every turn" },
  { value: "on-context-tag", label: "On context tag" },
  { value: "on-demand", label: "On demand" },
  { value: "agent-message", label: "On agent message" },
  { value: "agentic-auto", label: "Agentic auto" },
];

/** Extension config stored in ~/.pi/agent/context-prune/settings.json (and optional trusted project overrides) */
export interface ContextPruneConfig extends Record<string, unknown> {
  /** Whether to prune raw tool outputs from future LLM context */
  enabled: boolean;
  /** Whether to show the prune footer status line and queued turn notifications */
  showPruneStatusLine: boolean;
  /** Include summarizer tokens/cost in the visible footer; separate to preserve old visibility settings. */
  showPruneStatusCost: boolean;
  /** Experimental: use Nerd Font glyphs instead of standard Unicode status icons. */
  useNerdFontIcons: boolean;
  /** Whether to show the passive "pruner loaded" notice when a session starts */
  showStartupNotice: boolean;
  /**
   * Model and thinking level used for summarization.
   * `null` = current active Pi session model (ctx.model) and its default thinking
   * `{ model: "provider/model-id", thinkingLevel }` = explicit model + thinking level
   */
  summarizerModel: ModelSelection | null;
  /** When to trigger summarization and pruning */
  pruneOn: PruneOn;
  /**
   * Fork: maximum number of summarizer LLM calls in flight at once when
   * batchExecution is "parallel". Serial mode always runs one at a time.
   */
  summarizerConcurrency: number;
  /**
   * Minimum raw tool-result character count required before a batch is even
   * considered for summarization. 0 disables this pre-summarization guard.
   */
  minRawCharsToPrune: number;
  /**
   * Whether to inject a small ephemeral reminder before each LLM call
   * telling the model how many unpruned tool-call results have piled up.
   * Only honored when `enabled && pruneOn === "agentic-auto"`. In all other
   * modes this flag is a no-op (the reminder is meant to nudge the LLM to
   * call `context_prune` at a sensible cadence).
   */
  remindUnprunedCount: boolean;
  /**
   * Whether to show a warning notification when pruning is skipped because the
   * generated summary would be larger than the raw tool output it replaces.
   */
  notifySkipped: boolean;
  /**
   * Granularity of each pruning batch.
   * - "turn"          : one summary per assistant turn
   * - "agent-message" : one summary per user → final-agent-message span
   *                     (all turns between two user messages are merged; default)
   */
  batchingMode: BatchingMode;
  /**
   * Execution strategy when summarizing multiple pending batches in a flush.
   * - "parallel" : run all pending batch summarizer calls concurrently (default)
   * - "serial"   : run one summarizer call at a time (avoids concurrent requests on local setups)
   */
  batchExecution: BatchExecutionMode;
}

export const DEFAULT_CONFIG: ContextPruneConfig = {
  enabled: false,
  showPruneStatusLine: true,
  showPruneStatusCost: true,
  useNerdFontIcons: false,
  showStartupNotice: true,
  summarizerModel: null,
  pruneOn: "agentic-auto",
  minRawCharsToPrune: 700,
  summarizerConcurrency: 4,
  remindUnprunedCount: true,
  notifySkipped: true,
  batchingMode: "agent-message",
  batchExecution: "parallel",
};

// ── Captured batch ─────────────────────────────────────────────────────────

/** A single tool call + its result as captured from turn_end */
export interface CapturedToolCall {
  toolCallId: string;
  toolName: string;
  args: Record<string, unknown>;
  resultText: string;
  isError: boolean;
}

/**
 * One complete batch from a single turn_end event.
 * Represents one assistant turn that contained tool calls.
 */
export interface CapturedBatch {
  turnIndex: number;
  timestamp: number;
  /** Any non-tool-call text from the assistant message (may be empty) */
  assistantText: string;
  toolCalls: CapturedToolCall[];
  /**
   * Grouping key assigned by `captureUnindexedBatchesFromSession`.
   * Increments for each user message seen while walking the branch.
   * Batches from the live `turn_end` path do NOT have this field set
   * (they are always emitted one-per-turn regardless of batchingMode).
   * Used by `groupBatchesByMode` to merge turns within the same
   * user → agent-message span when batchingMode === "agent-message".
   */
  userTurnGroup?: number;
}

// ── Index record ───────────────────────────────────────────────────────────

/**
 * A single tool call record stored in the runtime index.
 * Contains the full original tool output for context_tree_query recovery.
 */
export interface ToolCallRecord {
  toolCallId: string;
  toolName: string;
  args: Record<string, unknown>;
  /** Full original result text (potentially large; truncated only at query time) */
  resultText: string;
  isError: boolean;
  turnIndex: number;
  timestamp: number;
}

// ── Session persistence types ──────────────────────────────────────────────

/**
 * Data stored via pi.appendEntry(CUSTOM_TYPE_INDEX, data).
 * One entry per summarized batch; reconstructed into the runtime index on session_start.
 */
export interface IndexEntryData {
  toolCalls: ToolCallRecord[];
}

// ── Summarizer stats ────────────────────────────────────────────────────────

/**
 * Cumulative token/cost stats for summarizer LLM calls.
 * Persisted via pi.appendEntry(CUSTOM_TYPE_STATS, ...) so stats survive
 * restarts and branch navigation.
 */
export interface SummarizerStats {
  /** Cumulative input tokens across all summarizer calls */
  totalInputTokens: number;
  /** Cumulative output tokens across all summarizer calls */
  totalOutputTokens: number;
  /** Cumulative cost in USD across all summarizer calls */
  totalCost: number;
  /** Number of summarizer LLM calls made */
  callCount: number;
}

/** Outcome of the most recent completed prune attempt. */
type PruneFrontierOutcome = "summarized" | "skipped-oversized" | "skipped-too-small" | "skipped";

/**
 * Snapshot of the last successfully completed prune attempt boundary.
 *
 * This advances both when pruning succeeds and when a summary is rejected for
 * being larger than the raw tool-result text it would replace. Operational
 * failures do not advance the frontier.
 */
export interface PruneFrontier {
  /** Last tool call included in the completed prune attempt */
  lastAttemptedToolCallId: string;
  /** Name of the last tool call included in the completed prune attempt */
  lastAttemptedToolName: string;
  /** Assistant turn index containing the last attempted tool call */
  lastAttemptedTurnIndex: number;
  /** Timestamp captured when that last attempted tool call batch was recorded */
  lastAttemptedTimestamp: number;
  /** Number of batches included in the completed prune attempt */
  attemptedBatchCount: number;
  /** Number of tool calls included in the completed prune attempt */
  attemptedToolCallCount: number;
  /** Character count of the raw tool-result text that was eligible for pruning */
  rawCharCount: number;
  /** Character count of the rendered summary text that was produced */
  summaryCharCount: number;
  /** Whether the attempt actually pruned or was skipped for being oversized */
  outcome: PruneFrontierOutcome;
}

/**
 * Progress callback invoked by `flushPending` / `summarizeBatches` before and after
 * each batch summarizer call. Used by `/pruner now` to drive the multi-row progress widget.
 */
type ProgressCallback = (
  index: number,
  total: number,
  batch: CapturedBatch,
  stage: "start" | "done" | "skipped",
) => void;

/** Live text-progress callback for a batch currently being summarized. */
type BatchTextProgressCallback = (
  index: number,
  total: number,
  batch: CapturedBatch,
  receivedChars: number,
) => void;

/** Options accepted by `flushPending`. */
export interface FlushOptions {
  /** Delivery path: "runtime" uses non-triggering sendMessage (default); "session" writes directly to session. */
  delivery?: "runtime" | "session";
  /**
   * When provided, invoked before and after each batch summarizer call. Used by
   * `/pruner now` to drive the multi-row progress widget.
   */
  onProgress?: ProgressCallback;
  /**
   * When provided, receives the number of summary characters streamed so far for
   * the currently-running batch. Used by `/pruner now` to show live progress.
   */
  onBatchTextProgress?: BatchTextProgressCallback;
  /**
   * Pre-captured batches from a prior `capturePendingBatches()` call.
   * When set, `flushPending` skips the internal capture step and uses these directly.
   * Avoids double-capture when the caller needs to know the batch count before
   * opening the progress overlay.
   */
  previewedBatches?: CapturedBatch[];
  /**
   * Abort signal — when fired the in-flight summarization is cancelled and
   * `flushPending` returns `{ ok: false, reason: "aborted" }` without advancing
   * the frontier. All pending batches are restored so the next flush can retry.
   */
  signal?: AbortSignal;
}

/** Options for a single summarizeBatch() call. */
export interface SummarizeBatchOptions {
  /** Reports a final provider response once, even when its summary cannot be used. */
  onUsage?: (response: import("@earendil-works/pi-ai").AssistantMessage) => void;
  /** Receives the number of summary text characters streamed so far. */
  onTextProgress?: (receivedChars: number) => void;
  /**
   * Abort signal — when fired the in-flight stream call is cancelled and the
   * batch is treated as aborted (not a summarizer failure).
   */
  signal?: AbortSignal;
  /**
   * Session id forwarded to the provider so OpenCode providers attach their
   * required per-conversation routing header (x-opencode-session).
   */
  sessionId?: string;
}

/** Options for summarizeBatches() when callers want live per-batch progress or usage hooks. */
export interface SummarizeBatchesOptions {
  /** Reports each completed provider call independently of batch persistence. */
  onUsage?: (batch: CapturedBatch, response: import("@earendil-works/pi-ai").AssistantMessage) => void;
  /** Invoked before and after each batch summarizer call. */
  onProgress?: ProgressCallback;
  /** Receives streamed summary text character counts for each batch. */
  onBatchTextProgress?: BatchTextProgressCallback;
  /** Invoked when one batch's summarizer call has finished (success or failed/null). */
  onBatchComplete?: (index: number, total: number, batch: CapturedBatch, result: SummarizeResult | null) => void;
  /**
   * Abort signal forwarded to every individual summarizeBatch() call.
   * When fired, all in-flight stream calls are cancelled.
   */
  signal?: AbortSignal;
  /** Session id forwarded to every individual summarizeBatch() call. */
  sessionId?: string;
}

/**
 * Result of a summarization call — the summary text plus LLM usage data.
 */
export interface SummarizeResult {
  summaryText: string;
  /** Usage data from the LLM response (tokens + cost) */
  usage: {
    input: number;
    output: number;
    cacheRead: number;
    cacheWrite: number;
    totalTokens: number;
    cost: {
      input: number;
      output: number;
      cacheRead: number;
      cacheWrite: number;
      total: number;
    };
  };
}
