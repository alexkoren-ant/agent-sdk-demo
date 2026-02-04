// Agent runner — wires together tools, hooks, and config, then runs
// the Claude agent query and streams results over WebSocket.
//
// This is the core integration point with the Claude Agent SDK. It:
//   1. Reads runtime config written by the orchestrator during hydration
//   2. Builds SDK Options from that config (model, tools, hooks, permissions)
//   3. Calls `query()` to start the agent loop
//   4. Streams each SDK message to the client via WebSocket
//
// The SDK's `query()` function returns an async iterable of messages. Each
// message represents an event in the agent's execution: initialization,
// assistant text, tool calls, and the final result.

import { WebSocket } from 'ws';
import { query, type Options } from '@anthropic-ai/claude-agent-sdk';
import fs from 'fs';
import path from 'path';
import { StreamMessage } from './types';
import { customToolServer, STANDARD_TOOLS } from './tools';
import { buildHooks } from './hooks';

const WORKSPACE = '/workspace';

// Maximum agentic turns before the SDK stops automatically.
// Increase for complex multi-step tasks; decrease to limit cost.
const MAX_TURNS = 30;

// Appended to the system prompt so the agent knows where to save generated files.
// Files in /workspace/output/ are surfaced to the user via the download API.
const OUTPUT_INSTRUCTION =
  '\n\nWhen the user asks you to create or generate files for them, save those files to /workspace/output/. Files in this directory are available for the user to download.';

/**
 * Run a Claude agent query and stream results to the client.
 *
 * @param ws - WebSocket connection to the client (via orchestrator proxy)
 * @param userMessage - The user's chat message
 * @param resume - Optional session ID to resume a previous conversation
 * @returns The session ID for this turn (used for subsequent resume)
 */
export async function handleAgentQuery(ws: WebSocket, userMessage: string, resume?: string): Promise<string | undefined> {
  const opts: Options = {
    maxTurns: MAX_TURNS,
    cwd: WORKSPACE,
    permissionMode: 'acceptEdits',
    ...(resume ? { resume } : {}),
  };

  // settingSources: ['project'] makes Claude Code read CLAUDE.md as project instructions
  opts.settingSources = ['project'];

  // .system-prompt replaces the built-in coding-agent identity entirely
  const systemPromptPath = path.join(WORKSPACE, '.system-prompt');
  if (fs.existsSync(systemPromptPath)) {
    opts.systemPrompt = fs.readFileSync(systemPromptPath, 'utf-8') + OUTPUT_INSTRUCTION;
  }

  // Read chat config written by the orchestrator during hydration
  const configPath = path.join(WORKSPACE, '.chat-config.json');
  let chatConfig: any = {};
  if (fs.existsSync(configPath)) {
    chatConfig = JSON.parse(fs.readFileSync(configPath, 'utf-8'));
  }

  // Apply model override
  if (chatConfig.model) opts.model = chatConfig.model;

  // Apply permissionMode override
  if (chatConfig.permissionMode) opts.permissionMode = chatConfig.permissionMode as any;

  // Apply allowedTools
  if (chatConfig.allowedTools?.length > 0) {
    opts.allowedTools = chatConfig.allowedTools;
  } else {
    opts.allowedTools = STANDARD_TOOLS;
  }

  // Register custom MCP server (defined in tools.ts) so custom tools are available
  opts.mcpServers = { 'custom-tools': customToolServer };

  // Build hooks from config (defined in hooks.ts)
  const hooks = buildHooks(chatConfig.enabledHooks || [], ws);
  if (hooks) {
    opts.hooks = hooks;
  }

  let resultSessionId: string | undefined;

  try {
    const messages = query({
      prompt: userMessage,
      options: opts,
    });

    let assistantText = '';

    // --- Streaming Loop ---
    // The SDK yields messages as they arrive. Key message types:
    //   - system (init): contains the session ID for resume
    //   - assistant: text blocks and tool_use blocks from Claude
    //   - result: final message indicating success or error
    for await (const message of messages) {
      if (message.type === 'system' && 'subtype' in message && message.subtype === 'init') {
        resultSessionId = message.session_id;
        sendMessage(ws, { type: 'init', sessionId: resultSessionId });
        continue;
      }

      if (message.type === 'assistant') {
        const content = message.message.content;
        if (Array.isArray(content)) {
          for (const block of content) {
            if (block.type === 'text') {
              assistantText += block.text;
              sendMessage(ws, {
                type: 'assistant_text',
                content: block.text,
              });
            } else if (block.type === 'tool_use') {
              sendMessage(ws, {
                type: 'tool_use',
                name: block.name,
                input: block.input,
                toolUseId: block.id,
              });
            }
          }
        }
      }

      if (message.type === 'result') {
        resultSessionId = message.session_id;
        sendMessage(ws, {
          type: 'result',
          subtype: message.subtype === 'success' ? 'success' : 'error',
          content: assistantText,
          sessionId: resultSessionId,
        });
      }
    }
  } catch (error: any) {
    sendMessage(ws, {
      type: 'result',
      subtype: 'error',
      content: error.message || 'Unknown error occurred',
    });
  }

  return resultSessionId;
}

function sendMessage(ws: WebSocket, message: StreamMessage): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(message));
  }
}
