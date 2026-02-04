import React from 'react';
import { ConversationConfig } from '../types';

interface Props {
  config: ConversationConfig;
  onSave: (config: ConversationConfig) => void;
}

const HOOK_TRIGGERS = [
  { name: 'PreToolUse', description: 'Fires before each tool call' },
  { name: 'PostToolUse', description: 'Fires after each tool call' },
  { name: 'PostToolUseFailure', description: 'Fires when a tool call fails' },
  { name: 'Notification', description: 'Fires on agent status messages' },
  { name: 'UserPromptSubmit', description: 'Fires when a user prompt is submitted' },
  { name: 'Stop', description: 'Fires when the agent finishes' },
  { name: 'SubagentStart', description: 'Fires when a subagent starts' },
  { name: 'SubagentStop', description: 'Fires when a subagent finishes' },
  { name: 'PreCompact', description: 'Fires before conversation compaction' },
  { name: 'PermissionRequest', description: 'Fires on permission dialogs' },
  { name: 'SessionStart', description: 'Fires on session initialization' },
  { name: 'SessionEnd', description: 'Fires on session termination' },
  { name: 'Setup', description: 'Fires on agent setup/maintenance' },
] as const;

export default function HooksConfig({ config, onSave }: Props) {
  const enabledHooks = config.enabledHooks || [];

  const toggle = (name: string) => {
    const next = enabledHooks.includes(name)
      ? enabledHooks.filter(h => h !== name)
      : [...enabledHooks, name];
    onSave({ ...config, enabledHooks: next });
  };

  return (
    <div>
      <h3 className="text-sm font-medium text-slate-300 mb-3">Hook Triggers</h3>
      <p className="text-xs text-slate-500 mb-4">
        Enable hooks to observe SDK events during chat. Triggered hooks will appear as purple cards in the conversation.
      </p>
      <div className="space-y-1">
        {HOOK_TRIGGERS.map(trigger => {
          const enabled = enabledHooks.includes(trigger.name);
          return (
            <button
              key={trigger.name}
              onClick={() => toggle(trigger.name)}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-md text-left hover:bg-slate-800 transition-colors"
            >
              <div
                className={`w-9 h-5 rounded-full flex items-center transition-colors ${
                  enabled ? 'bg-purple-600 justify-end' : 'bg-slate-600 justify-start'
                }`}
              >
                <div className="w-4 h-4 rounded-full bg-white mx-0.5" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-sm font-mono text-slate-300">{trigger.name}</div>
                <div className="text-xs text-slate-500">{trigger.description}</div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
