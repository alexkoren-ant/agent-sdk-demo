// AgentBuilder — lists subagent definitions with a modal for creating new ones.

import React, { useState } from 'react';
import ReactDOM from 'react-dom';
import { AgentInfo } from '../types';
import { AVAILABLE_TOOLS, AGENT_MODELS, SLUG_PATTERN } from '../constants';

interface Props {
  agents: AgentInfo[];
  onAdd: (agent: AgentInfo) => void;
  onDelete: (name: string) => void;
}

// Agents can't spawn sub-agents, so filter out the Agent tool.
const AGENT_TOOLS = AVAILABLE_TOOLS.filter(t => t.name !== 'Agent');

function getModelBadge(model: string) {
  const m = AGENT_MODELS.find(m => m.value === model);
  return m || { label: model, color: 'bg-slate-500/20 text-slate-300' };
}

/* ── Modal form for creating a new agent ────────────────────────────── */

function AgentModal({ onAdd, onClose }: { onAdd: (agent: AgentInfo) => void; onClose: () => void }) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [model, setModel] = useState('sonnet');
  const [tools, setTools] = useState<Set<string>>(new Set());
  const [prompt, setPrompt] = useState('');
  const [error, setError] = useState<string | null>(null);

  const toggleTool = (toolName: string) => {
    setTools(prev => {
      const next = new Set(prev);
      if (next.has(toolName)) next.delete(toolName);
      else next.add(toolName);
      return next;
    });
  };

  const handleCreate = async () => {
    setError(null);

    if (!name.trim()) { setError('Name is required'); return; }
    if (!SLUG_PATTERN.test(name)) { setError('Name must be lowercase with hyphens (e.g. "my-agent")'); return; }
    if (!description.trim()) { setError('Description is required'); return; }
    if (!prompt.trim()) { setError('Prompt is required'); return; }

    try {
      await onAdd({ name, description, model, tools: Array.from(tools), prompt });
      onClose();
    } catch (err: any) {
      setError(err.message || 'Failed to create agent');
    }
  };

  return ReactDOM.createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="bg-slate-800 border border-slate-600 rounded-lg shadow-xl w-full max-w-lg mx-4 max-h-[85vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-700">
          <h2 className="text-base font-semibold text-slate-100">Create Agent</h2>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-200 text-lg leading-none">
            ✕
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          <div>
            <label className="block text-xs text-slate-400 mb-1">Name</label>
            <input
              type="text"
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder="my-agent"
              className="w-full bg-slate-700 text-slate-200 px-3 py-2 rounded text-sm outline-none border border-slate-600 focus:border-blue-500"
              autoFocus
            />
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1">Description</label>
            <input
              type="text"
              value={description}
              onChange={e => setDescription(e.target.value)}
              placeholder="When to use this agent"
              className="w-full bg-slate-700 text-slate-200 px-3 py-2 rounded text-sm outline-none border border-slate-600 focus:border-blue-500"
            />
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1">Model</label>
            <select
              value={model}
              onChange={e => setModel(e.target.value)}
              className="w-full bg-slate-700 text-slate-200 px-3 py-2 rounded text-sm outline-none border border-slate-600 focus:border-blue-500"
            >
              {AGENT_MODELS.map(m => (
                <option key={m.value} value={m.value}>{m.label}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1">Tools</label>
            <div className="grid grid-cols-2 gap-1.5">
              {AGENT_TOOLS.map(t => (
                <label
                  key={t.name}
                  className="flex items-center gap-2 px-2 py-1.5 rounded text-xs cursor-pointer hover:bg-slate-600/50 bg-slate-700/50"
                >
                  <input
                    type="checkbox"
                    checked={tools.has(t.name)}
                    onChange={() => toggleTool(t.name)}
                    className="rounded border-slate-500 text-blue-500 focus:ring-blue-500 focus:ring-offset-0 bg-slate-600"
                  />
                  <span className="text-slate-200 truncate" title={t.description}>
                    {t.name}
                  </span>
                </label>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-xs text-slate-400 mb-1">Prompt</label>
            <textarea
              value={prompt}
              onChange={e => setPrompt(e.target.value)}
              rows={4}
              placeholder="System prompt for this agent..."
              className="w-full bg-slate-700 text-slate-200 px-3 py-2 rounded text-sm outline-none border border-slate-600 focus:border-blue-500 resize-none font-mono"
            />
          </div>

          {error && <p className="text-xs text-red-400">{error}</p>}
        </div>

        {/* Footer */}
        <div className="flex justify-end gap-2 px-5 py-4 border-t border-slate-700">
          <button
            onClick={onClose}
            className="text-xs px-3 py-1.5 text-slate-300 hover:text-white rounded border border-slate-600 hover:border-slate-500"
          >
            Cancel
          </button>
          <button
            onClick={handleCreate}
            className="text-xs px-3 py-1.5 bg-blue-600 text-white rounded hover:bg-blue-500"
          >
            Create Agent
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/* ── Main component — agent list + add button ───────────────────────── */

export default function AgentBuilder({ agents, onAdd, onDelete }: Props) {
  const [showModal, setShowModal] = useState(false);

  return (
    <div>
      <h3 className="text-sm font-medium text-slate-300 mb-3">Agents</h3>

      {/* Existing agents list */}
      {agents.length > 0 ? (
        <div className="space-y-2 mb-4">
          {agents.map(agent => {
            const badge = getModelBadge(agent.model);
            return (
              <div
                key={agent.name}
                className="flex items-center gap-2 px-3 py-2 bg-slate-800 rounded border border-slate-700"
              >
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-slate-200">{agent.name}</span>
                    <span className={`text-[10px] px-1.5 py-0.5 rounded ${badge.color}`}>
                      {badge.label}
                    </span>
                    {agent.tools.length > 0 && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-700 text-slate-400">
                        {agent.tools.length} tools
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-400 truncate mt-0.5">{agent.description}</p>
                </div>
                <button
                  onClick={() => onDelete(agent.name)}
                  className="text-slate-500 hover:text-red-400 text-sm px-1"
                  title="Delete agent"
                >
                  X
                </button>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="text-xs text-slate-500 mb-4">No agents yet.</p>
      )}

      {/* Add Agent button */}
      <button
        onClick={() => setShowModal(true)}
        className="w-full text-xs px-3 py-2 bg-blue-600 text-white rounded hover:bg-blue-500"
      >
        + Add Agent
      </button>

      {showModal && (
        <AgentModal onAdd={onAdd} onClose={() => setShowModal(false)} />
      )}
    </div>
  );
}
