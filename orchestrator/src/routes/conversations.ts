// Conversation routes — CRUD for conversations + message history.
//
// GET  /api/conversations          — list all conversations
// POST /api/conversations          — create a new conversation
// GET  /api/conversations/:id      — get conversation with formatted message history
// PATCH /api/conversations/:id     — update conversation metadata (e.g. rename)
// POST /api/conversations/:id/title — auto-generate title from first message
// DELETE /api/conversations/:id    — delete conversation and all its data

import { Router } from 'express';
import { v4 as uuid } from 'uuid';
import * as storage from '../services/storage';

/** A chat message formatted for the frontend, with interleaved text and tool call blocks. */
interface FormattedMessage {
  id: string;
  role: 'user' | 'assistant';
  /** Plain text content (concatenation of all text blocks) */
  content: string;
  /** Ordered sequence of content blocks (text and tool_use) for rich rendering */
  blocks?: Array<
    | { type: 'text'; text: string }
    | { type: 'tool_use'; toolCall: { id: string; name: string; input?: unknown; output?: string } }
  >;
  /** Flat list of tool calls in this message (convenience for simpler UIs) */
  toolCalls?: Array<{ id: string; name: string; input?: unknown; output?: string }>;
  timestamp: string;
}

/**
 * Transform raw JSONL session transcript entries into frontend-friendly messages.
 *
 * The SDK's JSONL transcript contains low-level entries (user, assistant, tool_result,
 * summary, etc.) that don't map 1:1 to what the UI should display. This function:
 *   - Merges consecutive assistant entries with the same requestId
 *   - Attaches tool_result outputs back to their corresponding tool_use blocks
 *   - Skips SDK-internal entries (meta, summary)
 *   - Extracts text content from the structured content arrays
 */
function formatMessages(rawLines: any[]): FormattedMessage[] {
  const messages: FormattedMessage[] = [];
  let msgId = 0;

  for (const entry of rawLines) {
    if (!entry.message || entry.type === 'summary') continue;
    if (entry.isMeta) continue;  // Skip SDK-injected skill instructions

    const { role, content } = entry.message;
    const timestamp = entry.timestamp || new Date().toISOString();

    if (entry.type === 'user') {
      if (!Array.isArray(content)) continue;

      // Check if this is a tool_result message
      const hasToolResult = content.some((c: any) => c.type === 'tool_result');
      if (hasToolResult) {
        // Attach tool results to the previous assistant message
        const lastAssistant = [...messages].reverse().find(m => m.role === 'assistant');
        if (lastAssistant) {
          for (const block of content) {
            if (block.type !== 'tool_result') continue;
            const output = typeof block.content === 'string'
              ? block.content
              : Array.isArray(block.content)
                ? block.content.map((c: any) => c.text || '').join('')
                : '';
            if (lastAssistant.toolCalls) {
              lastAssistant.toolCalls = lastAssistant.toolCalls.map(tc =>
                tc.id === block.tool_use_id ? { ...tc, output } : tc
              );
            }
            if (lastAssistant.blocks) {
              lastAssistant.blocks = lastAssistant.blocks.map(b =>
                b.type === 'tool_use' && b.toolCall.id === block.tool_use_id
                  ? { ...b, toolCall: { ...b.toolCall, output } }
                  : b
              );
            }
          }
        }
        continue;
      }

      // Regular user text message
      const textParts = content.filter((c: any) => c.type === 'text');
      if (textParts.length > 0) {
        messages.push({
          id: String(++msgId),
          role: 'user',
          content: textParts.map((c: any) => c.text).join(''),
          timestamp,
        });
      }
      continue;
    }

    if (entry.type === 'assistant') {
      if (!Array.isArray(content)) continue;

      // Check if we should merge with the previous assistant message (same requestId)
      const lastMsg = messages[messages.length - 1];
      const shouldMerge = lastMsg?.role === 'assistant' && entry.requestId && (lastMsg as any)._requestId === entry.requestId;

      const blocks: FormattedMessage['blocks'] = shouldMerge ? [...(lastMsg.blocks || [])] : [];
      const toolCalls: FormattedMessage['toolCalls'] = shouldMerge ? [...(lastMsg.toolCalls || [])] : [];
      let textContent = shouldMerge ? lastMsg.content : '';

      for (const block of content) {
        if (block.type === 'text') {
          const lastBlock = blocks[blocks.length - 1];
          if (lastBlock && lastBlock.type === 'text') {
            lastBlock.text += block.text;
          } else {
            blocks.push({ type: 'text', text: block.text });
          }
          textContent += block.text;
        } else if (block.type === 'tool_use') {
          const tc = { id: block.id, name: block.name, input: block.input };
          toolCalls.push(tc);
          blocks.push({ type: 'tool_use', toolCall: tc });
        }
        // Skip thinking blocks
      }

      if (shouldMerge) {
        Object.assign(lastMsg, { content: textContent, blocks, toolCalls });
      } else {
        const msg: any = {
          id: String(++msgId),
          role: 'assistant' as const,
          content: textContent,
          blocks,
          toolCalls,
          timestamp,
          _requestId: entry.requestId,
        };
        messages.push(msg);
      }
      continue;
    }
  }

  // Strip internal _requestId before returning
  return messages.map(({ ...m }) => {
    delete (m as any)._requestId;
    return m;
  });
}

const router = Router();

// List conversations
router.get('/', (_req, res) => {
  const conversations = storage.listConversations();
  res.json(conversations);
});

// Create conversation
router.post('/', (req, res) => {
  const id = uuid();
  const name = req.body.name || 'New Conversation';
  const conversation = storage.createConversation(id, name);
  res.status(201).json(conversation);
});

// Get conversation
router.get('/:id', (req, res) => {
  const conversation = storage.getConversation(req.params.id);
  if (!conversation) {
    return res.status(404).json({ error: 'Conversation not found' });
  }
  const rawMessages = storage.getMessages(req.params.id);
  const messages = formatMessages(rawMessages);
  res.json({ ...conversation, messages });
});

// Update conversation
router.patch('/:id', (req, res) => {
  const updated = storage.updateConversation(req.params.id, req.body);
  if (!updated) {
    return res.status(404).json({ error: 'Conversation not found' });
  }
  res.json(updated);
});

// Auto-generate title from first message using Claude
router.post('/:id/title', async (req, res) => {
  const conversation = storage.getConversation(req.params.id);
  if (!conversation) {
    return res.status(404).json({ error: 'Conversation not found' });
  }

  const { message } = req.body;
  if (!message || typeof message !== 'string') {
    return res.status(400).json({ error: 'Message required' });
  }

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return res.status(503).json({ error: 'No API key configured' });
  }

  try {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: 'claude-haiku-4-5-20251001',
        max_tokens: 10,
        system: 'Generate a 2-4 word title for a conversation based on the user\'s first message. Reply with ONLY the title in title case. No quotes, no trailing punctuation.',
        messages: [{ role: 'user', content: message.slice(0, 200) }],
      }),
    });

    if (!response.ok) {
      return res.status(500).json({ error: 'Title generation failed' });
    }

    const data = await response.json() as { content?: Array<{ type: string; text: string }> };
    const title = data.content?.[0]?.text?.trim().split('\n')[0];
    if (!title) {
      return res.status(500).json({ error: 'Empty title from API' });
    }

    const updated = storage.updateConversation(req.params.id, { name: title });
    res.json(updated);
  } catch (err: any) {
    console.error('Title generation error:', err.message);
    res.status(500).json({ error: 'Title generation failed' });
  }
});

// Delete conversation
router.delete('/:id', (req, res) => {
  const deleted = storage.deleteConversation(req.params.id);
  if (!deleted) {
    return res.status(404).json({ error: 'Conversation not found' });
  }
  res.status(204).send();
});

export default router;
