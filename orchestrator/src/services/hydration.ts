// Hydration / Dehydration — moves conversation state in and out of containers.
//
// "Hydrate" means writing all the files a container needs to serve a conversation:
//   CLAUDE.md, .system-prompt, skills, context files, chat config,
//   and session history (for resume).
//
// "Dehydrate" means pulling ALL state back out of the container so it can be
// persisted on the orchestrator side. This includes agents, skills, resources,
// config files, output files, and session transcripts — everything needed to
// fully reconstruct the workspace in a different container later.

import { ContainerInfo } from '../types';
import * as storage from './storage';
import { serializeAgentMd } from './storage';

interface FileEntry {
  path: string;
  content: string; // base64-encoded
}

interface ContainerHydratePayload {
  files: FileEntry[];
  homeFiles?: FileEntry[];
  resume?: string;
}

export async function hydrateContainer(
  container: ContainerInfo,
  conversationId: string
): Promise<void> {
  const meta = storage.getConversation(conversationId);
  if (!meta) throw new Error(`Conversation ${conversationId} not found`);

  const config = storage.getConfig(conversationId) || {};
  const files: FileEntry[] = [];
  const contextFiles = storage.listFiles(conversationId);

  // Output instruction appended to CLAUDE.md so the agent knows where to save files.
  // This lives here (not in the system prompt) so it's supplementary and doesn't
  // replace the SDK's built-in agent identity when no custom system prompt is set.
  const OUTPUT_INSTRUCTION =
    '\n\nWhen the user asks you to create or generate files for them, save those files to /workspace/output/. Files in this directory are available for the user to download.';

  // CLAUDE.md — project-level instructions that Claude reads automatically
  {
    let claudeMd = config.claudeMd || '';

    // Append context file listing
    if (contextFiles.length) {
      claudeMd += '\n\n## Available Resources\n' +
        contextFiles.map(f => `- /workspace/resources/${f.name}`).join('\n');
    }

    claudeMd += OUTPUT_INSTRUCTION;

    files.push({ path: 'CLAUDE.md', content: toBase64(claudeMd) });
  }

  // .system-prompt — replaces the built-in coding-agent identity entirely
  if (config.systemPrompt) {
    files.push({ path: '.system-prompt', content: toBase64(config.systemPrompt) });
  }

  // Skills — custom slash-command-style capabilities (.claude/skills/{name}/**)
  const skillList = storage.listSkills(conversationId);
  for (const skill of skillList) {
    const skillFiles = storage.getSkillFiles(conversationId, skill.name);
    for (const f of skillFiles) {
      files.push({
        path: `.claude/skills/${skill.name}/${f.path}`,
        content: f.content, // already base64 from storage
      });
    }
  }

  // Agents — subagent definitions (.claude/agents/{name}.md)
  const agentList = storage.listAgents(conversationId);
  for (const agent of agentList) {
    files.push({
      path: `.claude/agents/${agent.name}.md`,
      content: toBase64(serializeAgentMd(agent)),
    });
  }

  // Context files — user-uploaded resources available at /workspace/resources/
  for (const f of contextFiles) {
    const content = storage.getFileContent(conversationId, f.name);
    files.push({
      path: `resources/${f.name}`,
      content: content ? content.toString('base64') : '',
    });
  }

  // Output files — agent-generated files preserved across hydration cycles
  const outputFiles = storage.getOutputFiles(conversationId);
  for (const f of outputFiles) {
    files.push({
      path: `output/${f.path}`,
      content: f.content, // already base64
    });
  }

  // .chat-config.json — runtime config read by the agent (model, permissions, tools, hooks)
  const chatConfig: Record<string, any> = {};
  if (config.model) chatConfig.model = config.model;
  if (config.permissionMode) chatConfig.permissionMode = config.permissionMode;

  // Build allowedTools, always enabling Skill
  const userTools = (config.allowedTools && config.allowedTools.length > 0)
    ? config.allowedTools
    : [];
  chatConfig.allowedTools = userTools;
  chatConfig.skillEnabled = true;
  if (config.enabledHooks?.length) chatConfig.enabledHooks = config.enabledHooks;

  files.push({
    path: '.chat-config.json',
    content: toBase64(JSON.stringify(chatConfig, null, 2)),
  });

  // Session files — JSONL transcripts for ~/.claude/projects/-workspace/ (enables resume)
  const homeFiles: FileEntry[] = storage.getSessionFiles(conversationId).map(f => ({
    path: f.name,
    content: toBase64(f.content),
  }));

  const body: ContainerHydratePayload = {
    files,
    homeFiles: homeFiles.length ? homeFiles : undefined,
    resume: meta.sessionId,
  };

  const url = `http://${container.host}:${container.port}/hydrate`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  if (!res.ok) {
    const error = await res.text();
    throw new Error(`Hydration failed: ${error}`);
  }

  console.log(`Hydrated container ${container.name} for conversation ${conversationId}`);
}

export async function dehydrateContainer(
  container: ContainerInfo,
  conversationId: string
): Promise<void> {
  const url = `http://${container.host}:${container.port}/dehydrate`;
  const res = await fetch(url);

  if (!res.ok) {
    const error = await res.text();
    throw new Error(`Dehydration failed: ${error}`);
  }

  const data = (await res.json()) as {
    sessionId?: string;
    sessionFiles?: { name: string; content: string }[];
    workspaceFiles?: { path: string; content: string }[];
  };

  // Save session ID
  if (data.sessionId) {
    storage.updateConversation(conversationId, { sessionId: data.sessionId } as any);
  }

  // Save session files
  if (data.sessionFiles?.length) {
    storage.saveSessionFiles(conversationId, data.sessionFiles);
  }

  // Process workspace files — persist all state back to orchestrator storage
  if (data.workspaceFiles?.length) {
    processWorkspaceFiles(conversationId, data.workspaceFiles);
  }

  console.log(`Dehydrated container ${container.name} for conversation ${conversationId}`);
}

/**
 * Process workspace files returned from the container during dehydration.
 * Maps each file to the appropriate storage location and cleans up stale entries.
 */
function processWorkspaceFiles(
  conversationId: string,
  workspaceFiles: { path: string; content: string }[]
): void {
  const config = storage.getConfig(conversationId) || {};

  // Track what we see from the container so we can remove stale entries
  const seenAgents = new Set<string>();
  const seenSkills = new Set<string>();
  const seenFiles = new Set<string>();

  for (const file of workspaceFiles) {
    const content = Buffer.from(file.content, 'base64');

    if (file.path.startsWith('.claude/agents/') && file.path.endsWith('.md')) {
      // Agent definition — parse and save
      const name = file.path.replace('.claude/agents/', '').replace('.md', '');
      seenAgents.add(name);
      const text = content.toString('utf-8');
      const parsed = parseAgentFromMd(text);
      if (parsed) {
        storage.createAgent(conversationId, parsed);
      }
    } else if (file.path.startsWith('.claude/skills/')) {
      // Skill file — save raw file to skill directory
      const relPath = file.path.replace('.claude/skills/', '');
      const parts = relPath.split('/');
      const skillName = parts[0];
      seenSkills.add(skillName);
      storage.saveSkillFile(conversationId, skillName, parts.slice(1).join('/'), file.content);
    } else if (file.path.startsWith('resources/')) {
      // Context file — save to files storage
      const name = file.path.replace('resources/', '');
      seenFiles.add(name);
      storage.saveFile(conversationId, name, content);
    } else if (file.path.startsWith('output/')) {
      // Output files are handled separately below (clear + re-save)
    } else if (file.path === 'CLAUDE.md') {
      // Strip the "Available Resources" section (it's generated during hydration)
      let claudeMd = content.toString('utf-8');
      claudeMd = claudeMd.replace(/\n\n## Available Resources\n[\s\S]*$/, '');
      config.claudeMd = claudeMd;
    } else if (file.path === '.system-prompt') {
      config.systemPrompt = content.toString('utf-8');
    } else if (file.path === '.chat-config.json') {
      try {
        const chatConfig = JSON.parse(content.toString('utf-8'));
        if (chatConfig.model) config.model = chatConfig.model;
        if (chatConfig.permissionMode) config.permissionMode = chatConfig.permissionMode;
        if (chatConfig.allowedTools) config.allowedTools = chatConfig.allowedTools;
        if (chatConfig.enabledHooks) config.enabledHooks = chatConfig.enabledHooks;
      } catch {
        // ignore corrupt chat config
      }
    }
  }

  // Save updated config
  storage.updateConfig(conversationId, config as any);

  // Clean up agents that no longer exist in the container
  const existingAgents = storage.listAgents(conversationId);
  for (const agent of existingAgents) {
    if (!seenAgents.has(agent.name)) {
      storage.deleteAgent(conversationId, agent.name);
    }
  }

  // Clean up skills that no longer exist in the container
  const existingSkills = storage.listSkills(conversationId);
  for (const skill of existingSkills) {
    if (!seenSkills.has(skill.name)) {
      storage.deleteSkill(conversationId, skill.name);
    }
  }

  // Clean up files that no longer exist in the container
  const existingFiles = storage.listFiles(conversationId);
  for (const file of existingFiles) {
    if (!seenFiles.has(file.name)) {
      storage.deleteFile(conversationId, file.name);
    }
  }

  // Clean up stale output files
  storage.clearOutputFiles(conversationId);
  for (const file of workspaceFiles) {
    if (file.path.startsWith('output/')) {
      const relPath = file.path.replace('output/', '');
      storage.saveOutputFile(conversationId, relPath, file.content);
    }
  }
}

/** Parse agent frontmatter from a markdown string. */
function parseAgentFromMd(content: string): {
  name: string; description: string; prompt: string; tools: string[]; model: string;
} | null {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) return null;
  const yaml = match[1];
  const fields: Record<string, string> = {};
  for (const line of yaml.split('\n')) {
    const m = line.match(/^(\w+)\s*:\s*(.+)$/);
    if (m) {
      fields[m[1].trim()] = m[2].trim().replace(/^["']|["']$/g, '');
    }
  }
  if (!fields.name) return null;
  const body = content.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n*/, '').trim();
  return {
    name: fields.name,
    description: fields.description || '',
    tools: fields.tools ? fields.tools.split(',').map(t => t.trim()) : [],
    model: fields.model || 'sonnet',
    prompt: body,
  };
}

function toBase64(str: string): string {
  return Buffer.from(str).toString('base64');
}
