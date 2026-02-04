import { useState, useEffect, useCallback } from 'react';
import { ConversationMeta } from '../types';
import * as api from '../api';

export function useConversations() {
  const [conversations, setConversations] = useState<ConversationMeta[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const data = await api.listConversations();
      setConversations(data);
    } catch (err) {
      console.error('Failed to load conversations:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const create = useCallback(async (name: string) => {
    const conv = await api.createConversation(name);
    setConversations(prev => [conv, ...prev]);
    return conv;
  }, []);

  const remove = useCallback(async (id: string) => {
    await api.deleteConversation(id);
    setConversations(prev => prev.filter(c => c.id !== id));
  }, []);

  const rename = useCallback(async (id: string, name: string) => {
    const updated = await api.updateConversation(id, { name } as any);
    setConversations(prev => prev.map(c => (c.id === id ? updated : c)));
  }, []);

  return { conversations, loading, refresh, create, remove, rename };
}
