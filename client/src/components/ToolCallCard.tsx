import React, { useState } from 'react';
import { ToolCall } from '../types';

interface Props {
  toolCall: ToolCall;
}

export default function ToolCallCard({ toolCall }: Props) {
  const [expanded, setExpanded] = useState(false);

  const hasOutput = toolCall.output !== undefined;
  const statusColor = hasOutput ? 'text-green-400' : 'text-yellow-400';

  return (
    <div className="my-1.5 border border-slate-600 rounded-md overflow-hidden bg-slate-800/50">
      <button
        onClick={() => setExpanded(!expanded)}
        className="w-full flex items-center gap-2 px-3 py-2 text-left text-sm hover:bg-slate-700/50 transition-colors"
      >
        <span className="text-slate-400">{expanded ? '▾' : '▸'}</span>
        <span className={statusColor}>{hasOutput ? '●' : '○'}</span>
        <span className="font-mono text-slate-300">{toolCall.name}</span>
        {!expanded && toolCall.input != null ? (
          <span className="text-xs text-slate-500 truncate ml-auto max-w-[200px]">
            {String(typeof toolCall.input === 'string'
              ? toolCall.input
              : JSON.stringify(toolCall.input).slice(0, 60))}
          </span>
        ) : null}
      </button>
      {expanded && (
        <div className="border-t border-slate-700">
          {toolCall.input != null ? (
            <div className="px-3 py-2">
              <div className="text-xs text-slate-500 mb-1">Input</div>
              <pre className="text-xs text-slate-300 whitespace-pre-wrap overflow-x-auto max-h-48 overflow-y-auto">
                {String(typeof toolCall.input === 'string'
                  ? toolCall.input
                  : JSON.stringify(toolCall.input, null, 2))}
              </pre>
            </div>
          ) : null}
          {toolCall.output && (
            <div className="px-3 py-2 border-t border-slate-700">
              <div className="text-xs text-slate-500 mb-1">Output</div>
              <pre className="text-xs text-slate-300 whitespace-pre-wrap overflow-x-auto max-h-48 overflow-y-auto">
                {toolCall.output}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
