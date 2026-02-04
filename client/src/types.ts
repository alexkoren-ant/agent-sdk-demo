// Client-side type definitions.
//
// These mirror the orchestrator's types and define the data structures used
// throughout the React frontend. Types are organized by feature area:
//   - Conversation metadata and configuration
//   - Chat messages and streaming protocol
//   - Container/pool status
//   - Skills, agents, files

// ── Conversation ───────────────────────────────────────────────────────────

export interface ConversationMeta {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  /** SDK session ID for multi-turn resume */
  sessionId?: string;
}

/** Per-conversation settings configurable through the UI's config panel. */
export interface ConversationConfig {
  /** Claude model ID (e.g. "claude-sonnet-4-5-20250929") */
  model?: string;
  /** Custom system prompt — replaces the agent's default identity */
  systemPrompt?: string;
  /** CLAUDE.md content — project instructions the agent reads automatically */
  claudeMd?: string;
  /** Restrict which tools the agent can use */
  allowedTools?: string[];
  /** SDK permission mode (e.g. "acceptEdits", "plan") */
  permissionMode?: string;
  /** SDK hook events to forward to the UI (e.g. "PreToolUse", "Stop") */
  enabledHooks?: string[];
}

// ── Skills & Agents ────────────────────────────────────────────────────────

export interface SkillInfo {
  name: string;
  description: string;
  fileCount: number;
}

export interface AgentInfo {
  name: string;
  description: string;
  prompt: string;
  tools: string[];
  model: string;
}

// ── Files ──────────────────────────────────────────────────────────────────

export interface FileInfo {
  name: string;
  size: number;
}

/** Recursive file tree node, returned by the container's /files endpoint. */
export interface FileTreeEntry {
  name: string;
  /** Relative path from /workspace/ */
  path: string;
  type: 'file' | 'directory';
  size?: number;
  children?: FileTreeEntry[];
}

// ── Container Pool ─────────────────────────────────────────────────────────

export interface PoolStatus {
  total: number;
  idle: number;
  warm: number;
  active: number;
  containers: ContainerStatus[];
}

export interface ContainerStatus {
  id: string;
  name: string;
  port: number;
  status: string;
  conversationId?: string;
  conversationName?: string;
}

// ── Chat Messages ──────────────────────────────────────────────────────────

/** Data from an SDK hook event, forwarded for real-time display in the UI. */
export interface HookEventData {
  /** Hook trigger type, e.g. "PreToolUse", "PostToolUse", "Notification" */
  triggerType: string;
  /** Event-specific data (tool name, input, error, etc.) */
  detail: Record<string, unknown>;
}

/**
 * A content block within a chat message. Messages are rendered as a sequence
 * of these blocks, allowing text, tool calls, and hook events to be interleaved.
 */
export type ContentBlock =
  | { type: 'text'; text: string }
  | { type: 'tool_use'; toolCall: ToolCall }
  | { type: 'hook_event'; hookEvent: HookEventData };

/** A single chat message (user or assistant) with optional rich content blocks. */
export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  /** Plain text content (concatenation of all text blocks) */
  content: string;
  /** Ordered content blocks for rich rendering (text + tool calls + hook events) */
  blocks?: ContentBlock[];
  /** Flat list of tool calls for simpler access */
  toolCalls?: ToolCall[];
  timestamp: string;
}

export interface ToolCall {
  id: string;
  name: string;
  input?: unknown;
  output?: string;
}

// ── WebSocket Protocol ─────────────────────────────────────────────────────

/**
 * Messages received from the container over WebSocket during a chat session.
 * See container/src/types.ts for the authoritative definition.
 */
export interface StreamMessage {
  type: 'assistant_text' | 'tool_use' | 'tool_result' | 'result' | 'init' | 'hook_event';
  content?: string;
  name?: string;
  input?: unknown;
  output?: string;
  subtype?: 'success' | 'error';
  sessionId?: string;
  toolUseId?: string;
  hookName?: string;
  hookData?: unknown;
}
