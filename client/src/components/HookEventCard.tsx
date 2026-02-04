import React, { useState } from 'react';
import { HookEventData } from '../types';

interface Props {
  hookEvent: HookEventData;
}

export default function HookEventCard({ hookEvent }: Props) {
  const [expanded, setExpanded] = useState(false);
  const hasDetail = Object.keys(hookEvent.detail).length > 0;

  const preview = hasDetail
    ? hookEvent.detail.tool
      ? `Tool: ${hookEvent.detail.tool}`
      : JSON.stringify(hookEvent.detail).slice(0, 60)
    : '';

  return (
    <div className="my-1.5 border border-purple-500/30 rounded-md overflow-hidden bg-purple-950/20">
      <button
        onClick={() => setExpanded(!expanded)}
        className="w-full flex items-center gap-2 px-3 py-2 text-left text-sm hover:bg-purple-900/20 transition-colors"
      >
        <span className="text-slate-400">{expanded ? '▾' : '▸'}</span>
        <span className="text-purple-400">⬡</span>
        <span className="font-mono text-purple-300">Hook: {hookEvent.triggerType}</span>
        {!expanded && preview ? (
          <span className="text-xs text-slate-500 truncate ml-auto max-w-[200px]">
            {preview}
          </span>
        ) : null}
      </button>
      {expanded && hasDetail && (
        <div className="border-t border-purple-500/20 px-3 py-2">
          <div className="text-xs text-slate-500 mb-1">Detail</div>
          <pre className="text-xs text-slate-300 whitespace-pre-wrap overflow-x-auto max-h-48 overflow-y-auto">
            {JSON.stringify(hookEvent.detail, null, 2)}
          </pre>
        </div>
      )}
    </div>
  );
}
