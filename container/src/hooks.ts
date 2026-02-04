// Hooks — builds SDK hook config that forwards lifecycle events over WebSocket.
//
// SDK hooks let you observe agent events (tool calls, errors, notifications, etc.).
// This module creates hook callbacks that serialize each event and send it to the
// client via WebSocket, so the frontend can display them in real time.

import { WebSocket } from 'ws';
import type { HookCallback, HookEvent, HookCallbackMatcher } from '@anthropic-ai/claude-agent-sdk';
import { StreamMessage } from './types';

const VALID_TRIGGERS: HookEvent[] = [
  'PreToolUse', 'PostToolUse', 'PostToolUseFailure', 'Notification',
  'UserPromptSubmit', 'Stop', 'SubagentStart', 'SubagentStop',
  'PreCompact', 'PermissionRequest', 'SessionStart', 'SessionEnd', 'Setup',
];

/**
 * Build a hooks config object from a list of enabled hook names.
 * Returns undefined if no hooks are enabled.
 */
export function buildHooks(
  enabledHooks: string[],
  ws: WebSocket,
): Partial<Record<HookEvent, HookCallbackMatcher[]>> | undefined {
  const hookConfig: Partial<Record<HookEvent, HookCallbackMatcher[]>> = {};

  for (const trigger of enabledHooks) {
    if (!VALID_TRIGGERS.includes(trigger as HookEvent)) continue;
    hookConfig[trigger as HookEvent] = [{ hooks: [makeHookCallback(trigger, ws)] }];
  }

  return Object.keys(hookConfig).length > 0 ? hookConfig : undefined;
}

function makeHookCallback(trigger: string, ws: WebSocket): HookCallback {
  return async (input, _toolUseID, _ctx) => {
    const detail: Record<string, unknown> = {};
    if ('tool_name' in input) detail.tool = (input as any).tool_name;
    if ('tool_input' in input) detail.input = (input as any).tool_input;
    if ('tool_response' in input) detail.response = (input as any).tool_response;
    if ('error' in input) detail.error = (input as any).error;
    if ('prompt' in input) detail.prompt = (input as any).prompt;
    if ('message' in input) detail.message = (input as any).message;
    if ('source' in input) detail.source = (input as any).source;
    if ('reason' in input) detail.reason = (input as any).reason;
    if ('trigger' in input) detail.trigger = (input as any).trigger;
    if ('agent_id' in input) detail.agentId = (input as any).agent_id;
    if ('agent_type' in input) detail.agentType = (input as any).agent_type;

    sendMessage(ws, {
      type: 'hook_event',
      hookName: trigger,
      hookData: detail,
    });
    return {};
  };
}

function sendMessage(ws: WebSocket, message: StreamMessage): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(message));
  }
}
