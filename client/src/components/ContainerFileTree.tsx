import React, { useState, useEffect, useCallback } from 'react';
import { FileTreeEntry } from '../types';
import * as api from '../api';

interface Props {
  conversationId: string | null;
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function TreeNode({ entry, conversationId, defaultExpanded }: { entry: FileTreeEntry; conversationId: string; defaultExpanded?: boolean }) {
  const [expanded, setExpanded] = useState(defaultExpanded ?? false);

  if (entry.type === 'directory') {
    return (
      <div>
        <button
          onClick={() => setExpanded(!expanded)}
          className="flex items-center gap-1.5 w-full text-left py-0.5 px-1 rounded hover:bg-slate-700/50 text-sm text-slate-300"
        >
          <span className="text-xs text-slate-500">{expanded ? '▼' : '▶'}</span>
          <span>📁</span>
          <span>{entry.name}</span>
        </button>
        {expanded && entry.children && (
          <div className="ml-4 border-l border-slate-700/50 pl-1">
            {entry.children.map(child => (
              <TreeNode key={child.path} entry={child} conversationId={conversationId} />
            ))}
          </div>
        )}
      </div>
    );
  }

  const downloadUrl = `/api/conversations/${conversationId}/container-files/download/${entry.path}`;

  return (
    <div className="flex items-center gap-1.5 py-0.5 px-1 text-sm text-slate-400 group">
      <span className="text-xs text-transparent">▶</span>
      <span>📄</span>
      <a
        href={downloadUrl}
        download
        className="text-slate-300 hover:text-blue-400 hover:underline cursor-pointer"
      >
        {entry.name}
      </a>
      {entry.size !== undefined && (
        <span className="ml-auto text-xs text-slate-500">{formatSize(entry.size)}</span>
      )}
    </div>
  );
}

export default function ContainerFileTree({ conversationId }: Props) {
  const [tree, setTree] = useState<FileTreeEntry[] | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    if (!conversationId) return;
    setLoading(true);
    try {
      const data = await api.getContainerFiles(conversationId);
      setTree(data.tree);
      setMessage(data.message || null);
    } catch (err: any) {
      setTree(null);
      setMessage(err.message || 'Failed to load files');
    } finally {
      setLoading(false);
    }
  }, [conversationId]);

  useEffect(() => {
    setTree(null);
    setMessage(null);
    refresh();
  }, [conversationId, refresh]);

  // Poll for file changes every 3s
  useEffect(() => {
    if (!conversationId) return;
    const interval = setInterval(refresh, 3000);
    return () => clearInterval(interval);
  }, [conversationId, refresh]);

  if (!conversationId) {
    return (
      <div className="text-slate-500 text-sm text-center py-8">
        Select a conversation to view container files
      </div>
    );
  }

  return (
    <div>
      {loading && (
        <div className="text-xs text-slate-500 mb-2">Loading...</div>
      )}

      {!tree && message && (
        <div className="text-slate-500 text-sm text-center py-4">{message}</div>
      )}

      {tree && tree.length === 0 && (
        <div className="text-slate-500 text-sm text-center py-4">Workspace is empty</div>
      )}

      {tree && tree.length > 0 && (
        <div className="space-y-0.5">
          {tree.map(entry => (
            <TreeNode key={entry.path} entry={entry} conversationId={conversationId} defaultExpanded />
          ))}
        </div>
      )}
    </div>
  );
}
