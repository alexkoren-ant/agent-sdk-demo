// Shared types for the container process.
//
// These types define the contracts between the container and orchestrator:
//   - HydrateRequest: orchestrator → container (load conversation state)
//   - DehydrateResponse: container → orchestrator (extract session state)
//   - StreamMessage: container → client via WebSocket (real-time chat events)

/** A file to be written into the container's workspace during hydration. */
export interface FileEntry {
  /** Relative path within /workspace (e.g. "CLAUDE.md", ".chat-config.json") */
  path: string;
  /** File content, base64-encoded */
  content: string;
}

/**
 * Payload sent by the orchestrator to load conversation state into a container.
 * The container writes these files to /workspace and ~/.claude/ before serving chat.
 */
export interface HydrateRequest {
  /** Workspace files: CLAUDE.md, .system-prompt, skills, resources, config, etc. */
  files: FileEntry[];
  /** Session files written to ~/.claude/projects/-workspace/ for SDK resume */
  homeFiles?: FileEntry[];
  /** Session ID from a previous turn — enables multi-turn conversation continuity */
  resume?: string;
}

/**
 * Response from a container when the orchestrator extracts session state.
 * The orchestrator persists these files so a different container can resume later.
 */
export interface DehydrateResponse {
  /** The SDK session ID (derived from the JSONL filename) */
  sessionId: string;
  /** Session transcript files (JSONL logs, session-memory, etc.) */
  sessionFiles: { name: string; content: string }[];
  /** All workspace files: agents, skills, resources, config, output, etc. */
  workspaceFiles: { path: string; content: string }[];
}

/** Incoming chat message from the client via WebSocket. */
export interface ChatMessage {
  content: string;
}

/**
 * Messages streamed from the container to the client over WebSocket.
 *
 * Message types:
 *   - `init`: session initialized, contains session ID for resume
 *   - `assistant_text`: incremental text from Claude's response
 *   - `tool_use`: Claude is invoking a tool (name + input)
 *   - `tool_result`: result returned from a tool invocation
 *   - `result`: final message — indicates success or error
 *   - `hook_event`: lifecycle event from an SDK hook (forwarded for UI display)
 */
export interface StreamMessage {
  type: 'assistant_text' | 'tool_use' | 'tool_result' | 'result' | 'init' | 'hook_event';
  /** Text content (for assistant_text and result) */
  content?: string;
  /** Tool name (for tool_use) */
  name?: string;
  /** Tool input arguments (for tool_use) */
  input?: unknown;
  /** Tool output (for tool_result) */
  output?: string;
  /** Whether the result was a success or error (for result) */
  subtype?: 'success' | 'error';
  /** SDK session ID (for init and result) */
  sessionId?: string;
  /** Correlates tool_use with its tool_result */
  toolUseId?: string;
  /** Hook trigger name, e.g. "PreToolUse" (for hook_event) */
  hookName?: string;
  /** Hook event payload (for hook_event) */
  hookData?: unknown;
}

/**
 * Container health status returned by GET /health.
 *   - `idle`: no conversation loaded, ready for hydration
 *   - `active`: hydrated with a conversation, no active chat
 *   - `busy`: actively processing a chat WebSocket connection
 */
export interface HealthResponse {
  status: 'idle' | 'active' | 'busy';
  conversationId?: string;
}
