// API client — typed wrappers around the orchestrator's REST endpoints.
//
// Each function maps to one REST endpoint and returns a typed Promise.
// All requests go through the `request()` helper which handles JSON
// serialization, error extraction, and 204 (no content) responses.
//
// Usage:
//   import * as api from './api';
//   const conversations = await api.listConversations();
//   const config = await api.getConfig(conversationId);

import { ConversationMeta, ConversationConfig, SkillInfo, FileInfo, FileTreeEntry, PoolStatus, AgentInfo } from './types';

const BASE = '/api';

/** Generic fetch wrapper with JSON handling and error extraction. */
async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${url}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  if (!res.ok) {
    const error = await res.text();
    throw new Error(error);
  }
  if (res.status === 204) return undefined as T;
  return res.json();
}

// ── Conversations ──────────────────────────────────────────────────────────
export const listConversations = () => request<ConversationMeta[]>('/conversations');
export const createConversation = (name: string) =>
  request<ConversationMeta>('/conversations', {
    method: 'POST',
    body: JSON.stringify({ name }),
  });
export const getConversation = (id: string) =>
  request<ConversationMeta & { messages: any[] }>(`/conversations/${id}`);
export const updateConversation = (id: string, updates: Partial<ConversationMeta>) =>
  request<ConversationMeta>(`/conversations/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(updates),
  });
export const deleteConversation = (id: string) =>
  request<void>(`/conversations/${id}`, { method: 'DELETE' });
export const autoTitle = (id: string, message: string) =>
  request<ConversationMeta>(`/conversations/${id}/title`, {
    method: 'POST',
    body: JSON.stringify({ message }),
  });

// ── Config ──────────────────────────────────────────────────────────────────
export const getConfig = (id: string) =>
  request<ConversationConfig>(`/conversations/${id}/config`);
export const updateConfig = (id: string, config: ConversationConfig) =>
  request<ConversationConfig>(`/conversations/${id}/config`, {
    method: 'PUT',
    body: JSON.stringify(config),
  });

// ── Skills ──────────────────────────────────────────────────────────────────
export const listSkills = (id: string) =>
  request<SkillInfo[]>(`/conversations/${id}/skills`);
export const createSkill = (id: string, zipBase64: string) =>
  request<SkillInfo>(`/conversations/${id}/skills`, {
    method: 'POST',
    body: JSON.stringify({ zip: zipBase64 }),
  });
export const deleteSkill = (id: string, name: string) =>
  request<void>(`/conversations/${id}/skills/${name}`, { method: 'DELETE' });

// ── Agents ──────────────────────────────────────────────────────────────────
export const listAgents = (id: string) =>
  request<AgentInfo[]>(`/conversations/${id}/agents`);
export const createAgent = (id: string, agent: AgentInfo) =>
  request<AgentInfo>(`/conversations/${id}/agents`, {
    method: 'POST',
    body: JSON.stringify(agent),
  });
export const deleteAgent = (id: string, name: string) =>
  request<void>(`/conversations/${id}/agents/${name}`, { method: 'DELETE' });

// ── Files ───────────────────────────────────────────────────────────────────
export const listFiles = (id: string) =>
  request<FileInfo[]>(`/conversations/${id}/files`);
export const uploadFile = (id: string, name: string, content: string) =>
  request<FileInfo>(`/conversations/${id}/files`, {
    method: 'POST',
    body: JSON.stringify({ name, content }),
  });
export const deleteFile = (id: string, name: string) =>
  request<void>(`/conversations/${id}/files/${name}`, { method: 'DELETE' });

// ── Container Files ─────────────────────────────────────────────────────────
export const getContainerFiles = (id: string) =>
  request<{ tree: FileTreeEntry[] | null; message?: string }>(
    `/conversations/${id}/container-files`
  );

// ── Pool ────────────────────────────────────────────────────────────────────
export const getPoolStatus = () => request<PoolStatus>('/pool/status');
