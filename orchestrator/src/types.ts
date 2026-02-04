// Shared types for the orchestrator process.
//
// The orchestrator sits between the React frontend and the Docker containers.
// These types define the data structures for container management, conversation
// persistence, and the WebSocket protocol.

/**
 * Runtime state of a Docker container in the pool.
 *
 * Lifecycle states:
 *   starting → idle → active → warm (parked) → idle (released)
 *                  ↘ active → warm → active (reused for same conversation)
 *                                  → active (evicted for different conversation)
 */
export interface ContainerInfo {
  /** Docker container ID (truncated to 12 chars) */
  id: string;
  /** Docker container name (e.g. "agent-pool-9100") */
  name: string;
  /** Hostname to reach the container (always "localhost" in this demo) */
  host: string;
  /** Host port mapped to the container's internal port 8080 */
  port: number;
  /** Current lifecycle state (see class comment above) */
  status: 'idle' | 'warm' | 'active' | 'busy' | 'starting' | 'error';
  /** ID of the conversation currently loaded in this container */
  conversationId?: string;
  /** Timestamp when the container was parked (used for LRU eviction) */
  parkedAt?: number;
}

/** Persistent metadata for a conversation, stored in meta.json. */
export interface ConversationMeta {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  /** SDK session ID — used to resume the conversation across container assignments */
  sessionId?: string;
}

/**
 * Per-conversation configuration, stored in config.json.
 * All fields are optional; defaults are applied by the container agent.
 */
export interface ConversationConfig {
  /** Claude model to use (e.g. "claude-sonnet-4-5-20250929") */
  model?: string;
  /** Replaces the agent's built-in identity entirely */
  systemPrompt?: string;
  /** Project-level instructions the agent reads (keeps its default identity) */
  claudeMd?: string;
  /** Restrict which tools the agent can use (empty = all standard tools) */
  allowedTools?: string[];
  /** SDK permission mode: "acceptEdits", "plan", "bypassPermissions", etc. */
  permissionMode?: string;
  /** SDK hook events to forward to the client (e.g. "PreToolUse", "Stop") */
  enabledHooks?: string[];
}

/** Summary of a skill definition (returned by list endpoints). */
export interface SkillInfo {
  /** Skill slug (e.g. "search-docs") — must match SLUG_PATTERN */
  name: string;
  /** Human-readable description from SKILL.md frontmatter */
  description: string;
  /** Total number of files in the skill directory */
  fileCount: number;
}

/** A subagent definition, stored as .claude/agents/{name}.md with YAML frontmatter. */
export interface AgentInfo {
  /** Agent slug (e.g. "code-reviewer") — must match SLUG_PATTERN */
  name: string;
  /** One-line description of what the agent does */
  description: string;
  /** Full prompt/instructions for the agent */
  prompt: string;
  /** Tools the agent is allowed to use */
  tools: string[];
  /** Model to use for this agent (e.g. "sonnet", "opus") */
  model: string;
}

/** Metadata for a user-uploaded context file. */
export interface FileInfo {
  name: string;
  /** File size in bytes */
  size: number;
}

/** Snapshot of the container pool, returned by GET /api/pool/status. */
export interface PoolStatus {
  total: number;
  idle: number;
  warm: number;
  active: number;
  containers: ContainerInfo[];
}

/**
 * WebSocket message protocol between the container and the client.
 * Identical to the container's StreamMessage — defined here for the
 * orchestrator proxy to forward without transformation.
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
