import React, { useState } from 'react';
import { ConversationConfig, SkillInfo, FileInfo, AgentInfo } from '../types';
import SkillEditor from './SkillEditor';
import AgentBuilder from './AgentBuilder';
import FileManager from './FileManager';
import SettingsForm from './SettingsForm';
import HooksConfig from './HooksConfig';
import ContainerFileTree from './ContainerFileTree';

interface Props {
  config: ConversationConfig | null;
  skills: SkillInfo[];
  files: FileInfo[];
  agents: AgentInfo[];
  onSaveConfig: (config: ConversationConfig) => void;
  onAddSkill: (zipBase64: string) => void;
  onDeleteSkill: (name: string) => void;
  onAddAgent: (agent: AgentInfo) => void;
  onDeleteAgent: (name: string) => void;
  onUploadFile: (name: string, content: string) => void;
  onDeleteFile: (name: string) => void;
  conversationId: string | null;
}

type Tab = 'skills' | 'agents' | 'files' | 'settings' | 'hooks';

export default function ConfigPanel({
  config, skills, files, agents,
  onSaveConfig, onAddSkill, onDeleteSkill,
  onAddAgent, onDeleteAgent,
  onUploadFile, onDeleteFile,
  conversationId,
}: Props) {
  const [activeTab, setActiveTab] = useState<Tab | null>('settings');

  const toggleSection = (tab: Tab) => {
    setActiveTab(prev => prev === tab ? null : tab);
  };

  if (!config) {
    return (
      <div className="flex items-center justify-center h-full bg-slate-900 border-l border-slate-700 text-slate-500 text-sm">
        Select a conversation to configure
      </div>
    );
  }

  const tabs: { key: Tab; label: string }[] = [
    { key: 'settings', label: 'Settings' },
    { key: 'agents', label: 'Agents' },
    { key: 'hooks', label: 'Hooks' },
    { key: 'skills', label: 'Skills' },
    { key: 'files', label: 'Uploads' },
  ];

  const renderContent = (tab: Tab) => {
    switch (tab) {
      case 'settings':
        return <SettingsForm config={config} onSave={onSaveConfig} />;
      case 'agents':
        return <AgentBuilder agents={agents} onAdd={onAddAgent} onDelete={onDeleteAgent} />;
      case 'hooks':
        return <HooksConfig config={config} onSave={onSaveConfig} />;
      case 'skills':
        return <SkillEditor skills={skills} onAdd={onAddSkill} onDelete={onDeleteSkill} />;
      case 'files':
        return <FileManager files={files} onUpload={onUploadFile} onDelete={onDeleteFile} />;
    }
  };

  return (
    <div className="flex flex-col h-full bg-slate-900 border-l border-slate-700">
      {/* Collapsible accordion tabs */}
      <div className="flex flex-col min-h-0 shrink-0" style={activeTab ? { flex: '1 1 0%', minHeight: 0 } : undefined}>
        {tabs.map(tab => (
          <React.Fragment key={tab.key}>
            <button
              onClick={() => toggleSection(tab.key)}
              className={`flex items-center justify-between px-4 py-3 text-base font-semibold border-b border-slate-700 transition-colors ${
                activeTab === tab.key
                  ? 'text-blue-400 bg-slate-800/50'
                  : 'text-slate-300 hover:text-slate-100 hover:bg-slate-800/30'
              }`}
            >
              {tab.label}
              <span className="text-sm text-slate-500">{activeTab === tab.key ? '▾' : '▸'}</span>
            </button>
            {activeTab === tab.key && (
              <div className="flex-1 overflow-y-auto p-4 min-h-0">
                {renderContent(tab.key)}
              </div>
            )}
          </React.Fragment>
        ))}
      </div>

      {/* File System — always visible */}
      <div className="flex flex-col flex-1 min-h-0 border-t border-slate-700">
        <div className="px-4 py-3 text-base font-semibold text-blue-400 bg-slate-800/50 border-b border-slate-700">
          File System
        </div>
        <div className="flex-1 overflow-y-auto p-4 min-h-0">
          <p className="text-xs text-slate-500 mb-3">Click on a file to download it.</p>
          <ContainerFileTree conversationId={conversationId} />
        </div>
      </div>
    </div>
  );
}
