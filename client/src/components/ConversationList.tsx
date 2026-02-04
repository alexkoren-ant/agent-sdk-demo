import React, { useState } from 'react';
import { ConversationMeta, PoolStatus } from '../types';

interface Props {
  conversations: ConversationMeta[];
  activeId: string | null;
  poolStatus: PoolStatus | null;
  onSelect: (id: string) => void;
  onCreate: (name: string) => void;
  onDelete: (id: string) => void;
  onRename: (id: string, name: string) => void;
}

export default function ConversationList({
  conversations, activeId, poolStatus, onSelect, onCreate, onDelete, onRename,
}: Props) {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');

  const handleCreate = () => {
    onCreate('New Conversation');
  };

  const startRename = (conv: ConversationMeta) => {
    setEditingId(conv.id);
    setEditName(conv.name);
  };

  const submitRename = (id: string) => {
    if (editName.trim()) {
      onRename(id, editName.trim());
    }
    setEditingId(null);
  };

  return (
    <div className="flex flex-col h-full bg-slate-900 border-r border-slate-700">
      <div className="p-3 border-b border-slate-700">
        <h2 className="text-sm font-semibold text-slate-300 mb-2">Conversations</h2>
        <button
          onClick={handleCreate}
          className="w-full px-3 py-2 bg-blue-600 hover:bg-blue-500 text-white text-sm rounded-md transition-colors"
        >
          + New Conversation
        </button>
      </div>

      <div className="flex-1 overflow-y-auto">
        {conversations.map(conv => (
          <div
            key={conv.id}
            className={`group px-3 py-2.5 cursor-pointer border-b border-slate-800 transition-colors ${
              activeId === conv.id ? 'bg-slate-700' : 'hover:bg-slate-800'
            }`}
            onClick={() => onSelect(conv.id)}
          >
            {editingId === conv.id ? (
              <input
                autoFocus
                value={editName}
                onChange={e => setEditName(e.target.value)}
                onBlur={() => submitRename(conv.id)}
                onKeyDown={e => {
                  if (e.key === 'Enter') submitRename(conv.id);
                  if (e.key === 'Escape') setEditingId(null);
                }}
                className="w-full bg-slate-600 text-white text-sm px-2 py-1 rounded outline-none"
                onClick={e => e.stopPropagation()}
              />
            ) : (
              <div className="flex items-center justify-between">
                <span className="text-sm text-slate-200 truncate">{conv.name}</span>
                <div className="hidden group-hover:flex gap-1">
                  <button
                    onClick={e => { e.stopPropagation(); startRename(conv); }}
                    className="text-slate-400 hover:text-white text-xs px-1"
                    title="Rename"
                  >
                    &#9998;
                  </button>
                  <button
                    onClick={e => { e.stopPropagation(); onDelete(conv.id); }}
                    className="text-slate-400 hover:text-red-400 text-xs px-1"
                    title="Delete"
                  >
                    &times;
                  </button>
                </div>
              </div>
            )}
            <div className="text-xs text-slate-500 mt-0.5">
              {new Date(conv.updatedAt).toLocaleDateString()}
            </div>
          </div>
        ))}
        {conversations.length === 0 && (
          <div className="text-center text-slate-500 text-sm mt-8 px-4">
            No conversations yet. Create one to get started.
          </div>
        )}
      </div>

      {poolStatus && poolStatus.containers.length > 0 && (
        <div className="p-3 border-t border-slate-700">
          <div className="text-xs text-slate-500 mb-2">Containers</div>
          <div className="space-y-1">
            {poolStatus.containers.map(c => {
              const dotColor =
                c.status === 'active' ? 'bg-blue-400' :
                c.status === 'warm' ? 'bg-yellow-400' :
                c.status === 'idle' ? 'bg-green-400' :
                'bg-slate-500';
              const shortName = c.name.replace(/^agent-/, '');
              return (
                <div key={c.id} className="rounded bg-slate-800 px-2 py-1.5">
                  <div className="flex items-center gap-1.5 text-xs">
                    <span className={`w-2 h-2 rounded-full flex-shrink-0 ${dotColor}`} />
                    <span className="text-slate-300 truncate">{shortName}</span>
                    <span className="text-slate-500 ml-auto flex-shrink-0">{c.status}</span>
                  </div>
                  {c.conversationName && (
                    <div className="text-[11px] text-slate-500 ml-3.5 truncate">
                      &crarr; {c.conversationName}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
