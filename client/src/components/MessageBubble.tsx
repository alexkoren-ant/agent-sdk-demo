import React from 'react';
import { ChatMessage } from '../types';
import ToolCallCard from './ToolCallCard';
import HookEventCard from './HookEventCard';

interface Props {
  message: ChatMessage;
}

export default function MessageBubble({ message }: Props) {
  const isUser = message.role === 'user';
  const hasBlocks = !isUser && message.blocks && message.blocks.length > 0;

  return (
    <div className={`flex ${isUser ? 'justify-end' : 'justify-start'} mb-4`}>
      <div className={`max-w-[80%] ${isUser ? 'order-last' : ''}`}>
        <div className="text-xs text-slate-500 mb-1 px-1">
          {isUser ? 'You' : 'Assistant'}
        </div>
        {hasBlocks ? (
          <>
            {message.blocks!.map((block, i) =>
              block.type === 'text' ? (
                <div
                  key={i}
                  className="px-4 py-3 rounded-lg text-sm leading-relaxed bg-slate-700 text-slate-200 rounded-bl-sm mb-2"
                >
                  <div className="message-content whitespace-pre-wrap">{block.text}</div>
                </div>
              ) : block.type === 'hook_event' ? (
                <div key={`hook-${i}`} className="mb-2">
                  <HookEventCard hookEvent={block.hookEvent} />
                </div>
              ) : (
                <div key={block.toolCall.id} className="mb-2">
                  <ToolCallCard toolCall={block.toolCall} />
                </div>
              )
            )}
          </>
        ) : (
          <>
            <div
              className={`px-4 py-3 rounded-lg text-sm leading-relaxed ${
                isUser
                  ? 'bg-blue-600 text-white rounded-br-sm'
                  : 'bg-slate-700 text-slate-200 rounded-bl-sm'
              }`}
            >
              <div className="message-content whitespace-pre-wrap">{message.content}</div>
            </div>
            {message.toolCalls && message.toolCalls.length > 0 && (
              <div className="mt-2">
                {message.toolCalls.map(tc => (
                  <ToolCallCard key={tc.id} toolCall={tc} />
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
