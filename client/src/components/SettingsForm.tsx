import React, { useState, useEffect } from 'react';
import { ConversationConfig } from '../types';
import { MODELS, AVAILABLE_TOOLS } from '../constants';

interface Props {
  config: ConversationConfig;
  onSave: (config: ConversationConfig) => void;
}

const PERMISSION_MODES = [
  { value: 'default', label: 'Default' },
  { value: 'plan', label: 'Plan' },
  { value: 'acceptEdits', label: 'Accept Edits' },
];

const ALL_TOOL_NAMES = AVAILABLE_TOOLS.map(t => t.name);

export default function SettingsForm({ config, onSave }: Props) {
  const [model, setModel] = useState(config.model || 'claude-sonnet-4-5-20250929');
  const [systemPrompt, setSystemPrompt] = useState(config.systemPrompt || '');
  const [claudeMd, setClaudeMd] = useState(config.claudeMd || '');
  const [permissionMode, setPermissionMode] = useState(config.permissionMode || 'acceptEdits');
  const [allowedTools, setAllowedTools] = useState<Set<string>>(() => {
    const configured = config.allowedTools || [];
    return new Set(configured.length > 0 ? configured : ALL_TOOL_NAMES);
  });
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    setModel(config.model || 'claude-sonnet-4-5-20250929');
    setSystemPrompt(config.systemPrompt || '');
    setClaudeMd(config.claudeMd || '');
    setPermissionMode(config.permissionMode || 'acceptEdits');
    const configured = config.allowedTools || [];
    setAllowedTools(new Set(configured.length > 0 ? configured : ALL_TOOL_NAMES));
    setDirty(false);
  }, [config]);

  const handleSave = () => {
    const allChecked = allowedTools.size === ALL_TOOL_NAMES.length &&
      ALL_TOOL_NAMES.every(t => allowedTools.has(t));
    onSave({
      ...config,
      model,
      systemPrompt,
      claudeMd,
      permissionMode,
      allowedTools: allChecked ? [] : Array.from(allowedTools),
    });
    setDirty(false);
  };

  const markDirty = () => setDirty(true);

  const toggleTool = (name: string) => {
    setAllowedTools(prev => {
      const next = new Set(prev);
      if (next.has(name)) {
        next.delete(name);
      } else {
        next.add(name);
      }
      return next;
    });
    markDirty();
  };

  const allChecked = allowedTools.size === ALL_TOOL_NAMES.length &&
    ALL_TOOL_NAMES.every(t => allowedTools.has(t));

  const toggleAll = () => {
    if (allChecked) {
      setAllowedTools(new Set());
    } else {
      setAllowedTools(new Set(ALL_TOOL_NAMES));
    }
    markDirty();
  };

  return (
    <div>
      <h3 className="text-sm font-medium text-slate-300 mb-3">Settings</h3>

      <div className="space-y-4">
        <div>
          <label className="block text-xs text-slate-400 mb-1">Model</label>
          <select
            value={model}
            onChange={e => { setModel(e.target.value); markDirty(); }}
            className="w-full bg-slate-700 text-slate-200 px-3 py-2 rounded text-sm outline-none border border-slate-600 focus:border-blue-500"
          >
            {MODELS.map(m => (
              <option key={m.value} value={m.value}>{m.label}</option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs text-slate-400 mb-1">System Prompt</label>
          <textarea
            value={systemPrompt}
            onChange={e => { setSystemPrompt(e.target.value); markDirty(); }}
            rows={3}
            className="w-full bg-slate-700 text-slate-200 px-3 py-2 rounded text-sm outline-none border border-slate-600 focus:border-blue-500 resize-none"
            placeholder="Replaces default identity (e.g. &quot;You are Homer Simpson&quot;)"
          />
        </div>

        <div>
          <label className="block text-xs text-slate-400 mb-1">CLAUDE.md</label>
          <textarea
            value={claudeMd}
            onChange={e => { setClaudeMd(e.target.value); markDirty(); }}
            rows={4}
            className="w-full bg-slate-700 text-slate-200 px-3 py-2 rounded text-sm outline-none border border-slate-600 focus:border-blue-500 resize-none font-mono"
            placeholder="Project instructions (e.g. &quot;Always use TypeScript&quot;)"
          />
        </div>

        <div>
          <label className="block text-xs text-slate-400 mb-1">Permission Mode</label>
          <select
            value={permissionMode}
            onChange={e => { setPermissionMode(e.target.value); markDirty(); }}
            className="w-full bg-slate-700 text-slate-200 px-3 py-2 rounded text-sm outline-none border border-slate-600 focus:border-blue-500"
          >
            {PERMISSION_MODES.map(m => (
              <option key={m.value} value={m.value}>{m.label}</option>
            ))}
          </select>
        </div>

        <div>
          <div className="flex items-center justify-between mb-2">
            <label className="block text-xs text-slate-400">Allowed Tools</label>
            <button
              type="button"
              onClick={toggleAll}
              className="text-xs text-blue-400 hover:text-blue-300"
            >
              {allChecked ? 'Deselect All' : 'Select All'}
            </button>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {AVAILABLE_TOOLS.map(t => (
              <label
                key={t.name}
                className={`flex items-center gap-2 px-2 py-1.5 rounded text-xs cursor-pointer hover:bg-slate-600/50 ${
                  t.custom ? 'bg-slate-700/80 border border-indigo-500/30' : 'bg-slate-700/50'
                }`}
              >
                <input
                  type="checkbox"
                  checked={allowedTools.has(t.name)}
                  onChange={() => toggleTool(t.name)}
                  className="rounded border-slate-500 text-blue-500 focus:ring-blue-500 focus:ring-offset-0 bg-slate-600"
                />
                <span className="text-slate-200 truncate" title={t.description}>
                  {t.label || t.name}
                </span>
                {t.custom && (
                  <span className="ml-auto text-[10px] px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-300 shrink-0">
                    Custom
                  </span>
                )}
              </label>
            ))}
          </div>
        </div>

        <div className="flex justify-end">
          <button
            onClick={handleSave}
            disabled={!dirty}
            className="text-xs px-3 py-1.5 bg-blue-600 text-white rounded hover:bg-blue-500 disabled:bg-slate-600 disabled:opacity-50"
          >
            Save Settings
          </button>
        </div>
      </div>
    </div>
  );
}
