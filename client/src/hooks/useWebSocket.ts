// useWebSocket — React hook that manages the chat WebSocket connection.
//
// This hook handles the entire real-time chat lifecycle:
//   1. Connects to the orchestrator's WebSocket when a conversation is selected
//   2. Loads existing message history via REST API
//   3. Processes incoming stream messages and builds up ChatMessage state
//   4. Provides a sendMessage() function for the chat input
//   5. Cleans up the WebSocket when the conversation changes or component unmounts
//
// The stream message protocol (see StreamMessage in types.ts) uses incremental
// updates: assistant text arrives in chunks, tool calls appear as they happen,
// and the `result` message signals completion.

import { useState, useEffect, useRef, useCallback } from 'react';
import { ChatMessage, ContentBlock, ToolCall, StreamMessage } from '../types';
import * as api from '../api';

/**
 * Manage a WebSocket connection for real-time chat with the agent.
 *
 * @param conversationId - The conversation to connect to (null = disconnected)
 * @returns messages, connection state, streaming state, and sendMessage callback
 */
export function useWebSocket(conversationId: string | null) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [connected, setConnected] = useState(false);
  const [streaming, setStreaming] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);
  const currentAssistantRef = useRef<string>('');
  const currentToolCallsRef = useRef<ToolCall[]>([]);
  const currentBlocksRef = useRef<ContentBlock[]>([]);
  const messageIdRef = useRef(0);
  const isStreamingRef = useRef(false);
  const conversationIdRef = useRef(conversationId);
  conversationIdRef.current = conversationId;

  const nextId = () => String(++messageIdRef.current);

  // Connect/disconnect based on conversationId
  useEffect(() => {
    if (!conversationId) {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      setConnected(false);
      setMessages([]);
      return;
    }

    // Clear old messages immediately so stale content doesn't linger
    setMessages([]);
    messageIdRef.current = 0;

    // Load conversation history
    api.getConversation(conversationId).then(data => {
      if (data.messages && data.messages.length > 0) {
        setMessages(data.messages as ChatMessage[]);
        messageIdRef.current = data.messages.length;
      }
    }).catch(err => {
      console.error('Failed to load conversation history:', err);
    });

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws?conversationId=${conversationId}`;

    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onopen = () => {
      setConnected(true);
      console.log('WebSocket connected');
    };

    ws.onmessage = (event) => {
      try {
        const msg: StreamMessage = JSON.parse(event.data);
        handleStreamMessage(msg);
      } catch (err) {
        console.error('Failed to parse WS message:', err);
      }
    };

    ws.onclose = () => {
      setConnected(false);
      setStreaming(false);
      console.log('WebSocket disconnected');
    };

    ws.onerror = (err) => {
      console.error('WebSocket error:', err);
    };

    return () => {
      ws.close();
      wsRef.current = null;
    };
  }, [conversationId]);

  const handleStreamMessage = useCallback((msg: StreamMessage) => {
    switch (msg.type) {
      case 'init':
        // Session initialized — re-fetch history to pick up any data that
        // was dehydrated after the initial REST call.  Skip when a user
        // message is in-flight: the REST response won't include it yet, and
        // replacing the array would wipe the optimistic message off the
        // screen.  All message data during streaming arrives via stream events.
        if (conversationIdRef.current && !isStreamingRef.current) {
          api.getConversation(conversationIdRef.current).then(data => {
            if (data.messages && data.messages.length > 0) {
              setMessages(data.messages as ChatMessage[]);
              messageIdRef.current = data.messages.length;
            }
          }).catch(() => {});
        }
        break;

      case 'assistant_text': {
        currentAssistantRef.current += msg.content || '';
        const blocks = currentBlocksRef.current;
        const lastBlock = blocks[blocks.length - 1];
        if (lastBlock && lastBlock.type === 'text') {
          lastBlock.text += msg.content || '';
        } else {
          blocks.push({ type: 'text', text: msg.content || '' });
        }
        setMessages(prev => {
          const last = prev[prev.length - 1];
          const update = { content: currentAssistantRef.current, toolCalls: [...currentToolCallsRef.current], blocks: [...currentBlocksRef.current] };
          if (last?.role === 'assistant') {
            return [...prev.slice(0, -1), { ...last, ...update }];
          }
          return [
            ...prev,
            {
              id: nextId(),
              role: 'assistant',
              ...update,
              timestamp: new Date().toISOString(),
            },
          ];
        });
        break;
      }

      case 'hook_event': {
        currentBlocksRef.current.push({
          type: 'hook_event',
          hookEvent: {
            triggerType: msg.hookName || 'Unknown',
            detail: (msg.hookData as Record<string, unknown>) || {},
          },
        });
        setMessages(prev => {
          const last = prev[prev.length - 1];
          if (last?.role === 'assistant') {
            return [
              ...prev.slice(0, -1),
              { ...last, blocks: [...currentBlocksRef.current] },
            ];
          }
          return [
            ...prev,
            {
              id: nextId(),
              role: 'assistant',
              content: '',
              blocks: [...currentBlocksRef.current],
              timestamp: new Date().toISOString(),
            },
          ];
        });
        break;
      }

      case 'tool_use': {
        const toolCall: ToolCall = {
          id: msg.toolUseId || nextId(),
          name: msg.name || 'unknown',
          input: msg.input,
        };
        currentToolCallsRef.current.push(toolCall);
        currentBlocksRef.current.push({ type: 'tool_use', toolCall });
        setMessages(prev => {
          const last = prev[prev.length - 1];
          if (last?.role === 'assistant') {
            return [
              ...prev.slice(0, -1),
              { ...last, toolCalls: [...currentToolCallsRef.current], blocks: [...currentBlocksRef.current] },
            ];
          }
          return prev;
        });
        break;
      }

      case 'tool_result':
        currentToolCallsRef.current = currentToolCallsRef.current.map(tc =>
          tc.id === msg.toolUseId ? { ...tc, output: msg.output } : tc
        );
        currentBlocksRef.current = currentBlocksRef.current.map(block =>
          block.type === 'tool_use' && block.toolCall.id === msg.toolUseId
            ? { ...block, toolCall: { ...block.toolCall, output: msg.output } }
            : block
        );
        setMessages(prev => {
          const last = prev[prev.length - 1];
          if (last?.role === 'assistant') {
            return [
              ...prev.slice(0, -1),
              { ...last, toolCalls: [...currentToolCallsRef.current], blocks: [...currentBlocksRef.current] },
            ];
          }
          return prev;
        });
        break;

      case 'result':
        isStreamingRef.current = false;
        setStreaming(false);
        // Reset for next message
        currentAssistantRef.current = '';
        currentToolCallsRef.current = [];
        currentBlocksRef.current = [];
        break;
    }
  }, []);

  const sendMessage = useCallback((content: string) => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;

    // Add user message to state
    setMessages(prev => [
      ...prev,
      {
        id: nextId(),
        role: 'user',
        content,
        timestamp: new Date().toISOString(),
      },
    ]);

    // Reset assistant state for new response
    currentAssistantRef.current = '';
    currentToolCallsRef.current = [];
    currentBlocksRef.current = [];
    isStreamingRef.current = true;
    setStreaming(true);

    wsRef.current.send(JSON.stringify({ content }));
  }, []);

  return { messages, connected, streaming, sendMessage, setMessages };
}
