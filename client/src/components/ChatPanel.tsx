import React, { useState, useRef, useEffect } from 'react';
import { ChatMessage } from '../types';
import MessageBubble from './MessageBubble';

interface Props {
  messages: ChatMessage[];
  connected: boolean;
  streaming: boolean;
  onSendMessage: (content: string) => void;
  conversationName: string | null;
}

export default function ChatPanel({
  messages, connected, streaming, onSendMessage, conversationName,
}: Props) {
  const [input, setInput] = useState('');
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || !connected || streaming) return;
    onSendMessage(input.trim());
    setInput('');
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit(e);
    }
  };

  if (!conversationName) {
    return (
      <div className="flex items-center justify-center h-full bg-slate-800 text-slate-500">
        <div className="text-center">
          <div className="text-4xl mb-4">&#128172;</div>
          <div className="text-lg">Select or create a conversation</div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full bg-slate-800">
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-700 flex items-center gap-3">
        <h2 className="font-medium text-slate-200 truncate">{conversationName}</h2>
        <span className={`w-2 h-2 rounded-full ${connected ? 'bg-green-400' : 'bg-red-400'}`} />
        <span className="text-xs text-slate-500">
          {connected ? 'Connected' : 'Disconnected'}
        </span>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-4 py-4">
        {messages.length === 0 && (
          <div className="text-center text-slate-500 mt-16">
            <div className="text-sm">Start a conversation by sending a message below.</div>
          </div>
        )}
        {messages.map(msg => (
          <MessageBubble key={msg.id} message={msg} />
        ))}
        {streaming && (
          <div className="flex justify-start mb-4">
            <div className="bg-slate-700 text-slate-400 px-4 py-3 rounded-lg text-sm animate-pulse">
              Thinking...
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Input */}
      <form onSubmit={handleSubmit} className="p-4 border-t border-slate-700">
        <div className="flex gap-2">
          <textarea
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={connected ? 'Type a message...' : 'Connecting...'}
            disabled={!connected}
            rows={1}
            className="flex-1 bg-slate-700 text-slate-200 px-4 py-2.5 rounded-lg resize-none outline-none border border-slate-600 focus:border-blue-500 transition-colors placeholder-slate-500 disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={!connected || streaming || !input.trim()}
            className="px-4 py-2.5 bg-blue-600 hover:bg-blue-500 disabled:bg-slate-600 disabled:opacity-50 text-white rounded-lg transition-colors text-sm font-medium"
          >
            Send
          </button>
        </div>
      </form>
    </div>
  );
}
