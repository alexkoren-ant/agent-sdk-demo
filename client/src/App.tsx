import React, { useState, useEffect, useCallback, useRef } from 'react';
import ConversationList from './components/ConversationList';
import ChatPanel from './components/ChatPanel';
import ConfigPanel from './components/ConfigPanel';
import { useConversations } from './hooks/useConversations';
import { useWebSocket } from './hooks/useWebSocket';
import { useConfig } from './hooks/useConfig';
import { PoolStatus } from './types';
import * as api from './api';

export default function App() {
  const [activeId, setActiveId] = useState<string | null>(null);
  const [poolStatus, setPoolStatus] = useState<PoolStatus | null>(null);
  const { conversations, create, remove, rename } = useConversations();
  const { messages, connected, streaming, sendMessage } = useWebSocket(activeId);
  const {
    config, skills, files, agents,
    saveConfig, addSkill, removeSkill,
    addFile, removeFile,
    addAgent, removeAgent,
  } = useConfig(activeId);

  // Poll pool status
  useEffect(() => {
    const fetchPool = async () => {
      try {
        const status = await api.getPoolStatus();
        setPoolStatus(status);
      } catch {
        // Pool might not be available
      }
    };
    fetchPool();
    const interval = setInterval(fetchPool, 5000);
    return () => clearInterval(interval);
  }, []);

  const handleSelectConversation = useCallback((id: string) => {
    setActiveId(id);
  }, []);

  const handleCreate = useCallback(async (name: string) => {
    const conv = await create(name);
    setActiveId(conv.id);
  }, [create]);

  const handleDelete = useCallback(async (id: string) => {
    await remove(id);
    if (activeId === id) setActiveId(null);
  }, [remove, activeId]);

  const activeConversation = conversations.find(c => c.id === activeId) || null;

  // Auto-title: generate a short title from the first message of a new conversation.
  // Reset the flag each time we switch conversations so it can fire once per new chat.
  const autoTitleFiredRef = useRef(false);
  useEffect(() => {
    autoTitleFiredRef.current = false;
  }, [activeId]);

  const handleSendMessage = useCallback((content: string) => {
    sendMessage(content);
    if (!autoTitleFiredRef.current && activeId && messages.length === 0) {
      const conv = conversations.find(c => c.id === activeId);
      if (conv?.name === 'New Conversation') {
        autoTitleFiredRef.current = true;
        api.autoTitle(activeId, content)
          .then(updated => { if (updated?.name) rename(activeId, updated.name); })
          .catch(() => {});
      }
    }
  }, [sendMessage, activeId, messages, conversations, rename]);

  return (
    <div className="h-screen flex">
      {/* Left sidebar */}
      <div className="w-64 flex-shrink-0">
        <ConversationList
          conversations={conversations}
          activeId={activeId}
          poolStatus={poolStatus}
          onSelect={handleSelectConversation}
          onCreate={handleCreate}
          onDelete={handleDelete}
          onRename={rename}
        />
      </div>

      {/* Center chat */}
      <div className="flex-1 min-w-0">
        <ChatPanel
          messages={messages}
          connected={connected}
          streaming={streaming}
          onSendMessage={handleSendMessage}
          conversationName={activeConversation?.name || null}
        />
      </div>

      {/* Right config panel */}
      <div className="w-80 flex-shrink-0">
        <ConfigPanel
          config={config}
          skills={skills}
          files={files}
          agents={agents}
          onSaveConfig={saveConfig}
          onAddSkill={addSkill}
          onDeleteSkill={removeSkill}
          onAddAgent={addAgent}
          onDeleteAgent={removeAgent}
          onUploadFile={addFile}
          onDeleteFile={removeFile}
          conversationId={activeId}
        />
      </div>
    </div>
  );
}
