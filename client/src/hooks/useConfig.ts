import { useState, useEffect, useCallback } from 'react';
import { ConversationConfig, SkillInfo, FileInfo, AgentInfo } from '../types';
import * as api from '../api';

export function useConfig(conversationId: string | null) {
  const [config, setConfig] = useState<ConversationConfig | null>(null);
  const [skills, setSkills] = useState<SkillInfo[]>([]);
  const [files, setFiles] = useState<FileInfo[]>([]);
  const [agents, setAgents] = useState<AgentInfo[]>([]);

  const loadAll = useCallback(async () => {
    if (!conversationId) {
      setConfig(null);
      setSkills([]);
      setFiles([]);
      setAgents([]);
      return;
    }
    try {
      const [c, s, f, a] = await Promise.all([
        api.getConfig(conversationId),
        api.listSkills(conversationId),
        api.listFiles(conversationId),
        api.listAgents(conversationId),
      ]);
      setConfig(c);
      setSkills(s);
      setFiles(f);
      setAgents(a);
    } catch (err) {
      console.error('Failed to load config:', err);
    }
  }, [conversationId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const saveConfig = useCallback(async (updated: ConversationConfig) => {
    if (!conversationId) return;
    const result = await api.updateConfig(conversationId, updated);
    setConfig(result);
  }, [conversationId]);

  const addSkill = useCallback(async (zipBase64: string) => {
    if (!conversationId) return;
    const skill = await api.createSkill(conversationId, zipBase64);
    setSkills(prev => [...prev, skill]);
  }, [conversationId]);

  const removeSkill = useCallback(async (name: string) => {
    if (!conversationId) return;
    await api.deleteSkill(conversationId, name);
    setSkills(prev => prev.filter(s => s.name !== name));
  }, [conversationId]);

  const addFile = useCallback(async (name: string, content: string) => {
    if (!conversationId) return;
    const file = await api.uploadFile(conversationId, name, content);
    setFiles(prev => [...prev, file]);
  }, [conversationId]);

  const removeFile = useCallback(async (name: string) => {
    if (!conversationId) return;
    await api.deleteFile(conversationId, name);
    setFiles(prev => prev.filter(f => f.name !== name));
  }, [conversationId]);

  const addAgent = useCallback(async (agent: AgentInfo) => {
    if (!conversationId) return;
    const created = await api.createAgent(conversationId, agent);
    setAgents(prev => [...prev, created]);
  }, [conversationId]);

  const removeAgent = useCallback(async (name: string) => {
    if (!conversationId) return;
    await api.deleteAgent(conversationId, name);
    setAgents(prev => prev.filter(a => a.name !== name));
  }, [conversationId]);

  return {
    config, skills, files, agents,
    saveConfig, addSkill, removeSkill,
    addFile, removeFile,
    addAgent, removeAgent, refresh: loadAll,
  };
}
