// Storage — file-based persistence for all conversation data.
//
// Each conversation gets its own directory under data/conversations/{id}/:
//
//   data/conversations/{uuid}/
//   ├── meta.json       — ConversationMeta (name, timestamps, session ID)
//   ├── config.json     — ConversationConfig (model, prompt, tools, hooks)
//   ├── files/          — User-uploaded context files (available as /workspace/resources/)
//   ├── skills/         — Skill directories, each containing SKILL.md + supporting files
//   ├── agents/         — Subagent definitions as {name}.md with YAML frontmatter
//   └── session/        — SDK session transcripts (JSONL) for multi-turn resume
//
// This flat file approach keeps the demo simple and dependency-free (no database).
// For production use, you'd replace this with a proper data store.

import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const AdmZip = require('adm-zip');
import { ConversationMeta, ConversationConfig, SkillInfo, FileInfo, AgentInfo } from '../types';

/** Root directory for all conversation data. Relative to the orchestrator's cwd. */
const DATA_DIR = path.resolve(process.cwd(), 'data', 'conversations');

function ensureDir(dir: string): void {
  fs.mkdirSync(dir, { recursive: true });
}

function conversationDir(id: string): string {
  return path.join(DATA_DIR, id);
}

// ── Conversations ──────────────────────────────────────────────────────────

export function listConversations(): ConversationMeta[] {
  ensureDir(DATA_DIR);
  const dirs = fs.readdirSync(DATA_DIR, { withFileTypes: true });
  const conversations: ConversationMeta[] = [];

  for (const dir of dirs) {
    if (!dir.isDirectory()) continue;
    const metaPath = path.join(DATA_DIR, dir.name, 'meta.json');
    if (fs.existsSync(metaPath)) {
      try {
        const meta = JSON.parse(fs.readFileSync(metaPath, 'utf-8'));
        conversations.push(meta);
      } catch {
        // Skip corrupt entries
      }
    }
  }

  return conversations.sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
  );
}

export function getConversation(id: string): ConversationMeta | null {
  const metaPath = path.join(conversationDir(id), 'meta.json');
  if (!fs.existsSync(metaPath)) return null;
  return JSON.parse(fs.readFileSync(metaPath, 'utf-8'));
}

export function createConversation(id: string, name: string): ConversationMeta {
  const dir = conversationDir(id);
  ensureDir(dir);
  ensureDir(path.join(dir, 'skills'));
  ensureDir(path.join(dir, 'files'));
  ensureDir(path.join(dir, 'agents'));
  ensureDir(path.join(dir, 'session'));
  ensureDir(path.join(dir, 'output'));

  const meta: ConversationMeta = {
    id,
    name,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const config: ConversationConfig = {
    model: 'claude-sonnet-4-5-20250929',
    systemPrompt: '',
    allowedTools: [],
    permissionMode: 'acceptEdits',
  };

  fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify(meta, null, 2));
  fs.writeFileSync(path.join(dir, 'config.json'), JSON.stringify(config, null, 2));

  return meta;
}

export function updateConversation(id: string, updates: Partial<ConversationMeta>): ConversationMeta | null {
  const meta = getConversation(id);
  if (!meta) return null;

  const updated = { ...meta, ...updates, updatedAt: new Date().toISOString() };
  fs.writeFileSync(
    path.join(conversationDir(id), 'meta.json'),
    JSON.stringify(updated, null, 2)
  );
  return updated;
}

export function deleteConversation(id: string): boolean {
  const dir = conversationDir(id);
  if (!fs.existsSync(dir)) return false;
  fs.rmSync(dir, { recursive: true, force: true });
  return true;
}

// ── Config ──────────────────────────────────────────────────────────────────

export function getConfig(id: string): ConversationConfig | null {
  const configPath = path.join(conversationDir(id), 'config.json');
  if (!fs.existsSync(configPath)) return null;
  return JSON.parse(fs.readFileSync(configPath, 'utf-8'));
}

export function updateConfig(id: string, config: ConversationConfig): ConversationConfig {
  const configPath = path.join(conversationDir(id), 'config.json');
  fs.writeFileSync(configPath, JSON.stringify(config, null, 2));
  updateConversation(id, {});
  return config;
}

/** Slug validation: lowercase alpha start, alphanumeric segments separated by single hyphens. */
export const SLUG_PATTERN = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;

// ── Frontmatter Parsing ────────────────────────────────────────────────────

/** Parse YAML-style `---` frontmatter from a markdown string, returning raw key-value fields and the body. */
function parseFrontmatter(content: string): { fields: Record<string, string>; body: string } {
  const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) return { fields: {}, body: content.trim() };
  const yaml = match[1];
  const fields: Record<string, string> = {};
  for (const line of yaml.split('\n')) {
    const m = line.match(/^(\w+)\s*:\s*(.+)$/);
    if (m) {
      fields[m[1].trim()] = m[2].trim().replace(/^["']|["']$/g, '');
    }
  }
  const body = content.replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n*/, '').trim();
  return { fields, body };
}

// ── Skills ──────────────────────────────────────────────────────────────────
//
// Skills are reusable capabilities defined as directories under
// .claude/skills/{name}/. Each must contain a SKILL.md with YAML frontmatter
// (name, description). Skills can be uploaded as ZIP files via the API.

function parseYamlFrontmatter(content: string): { name?: string; description?: string } {
  const { fields } = parseFrontmatter(content);
  return { name: fields.name, description: fields.description };
}

function countFiles(dir: string): number {
  let count = 0;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isFile()) {
      count++;
    } else if (entry.isDirectory()) {
      count += countFiles(path.join(dir, entry.name));
    }
  }
  return count;
}

export function listSkills(id: string): SkillInfo[] {
  const skillsDir = path.join(conversationDir(id), 'skills');
  ensureDir(skillsDir);

  const dirs = fs.readdirSync(skillsDir, { withFileTypes: true });
  const skills: SkillInfo[] = [];

  for (const dir of dirs) {
    if (!dir.isDirectory()) continue;
    const skillPath = path.join(skillsDir, dir.name, 'SKILL.md');
    if (fs.existsSync(skillPath)) {
      const content = fs.readFileSync(skillPath, 'utf-8');
      const frontmatter = parseYamlFrontmatter(content);
      skills.push({
        name: frontmatter.name || dir.name,
        description: frontmatter.description || '',
        fileCount: countFiles(path.join(skillsDir, dir.name)),
      });
    }
  }

  return skills;
}

export function createSkillFromZip(id: string, zipBuffer: Buffer): SkillInfo {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'skill-'));

  try {
    const zip = new AdmZip(zipBuffer);
    zip.extractAllTo(tmpDir, true);

    // Find SKILL.md at root or one level deep
    let skillMdPath: string | null = null;
    let skillRoot = tmpDir;

    if (fs.existsSync(path.join(tmpDir, 'SKILL.md'))) {
      skillMdPath = path.join(tmpDir, 'SKILL.md');
    } else {
      const entries = fs.readdirSync(tmpDir, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.isDirectory()) {
          const nested = path.join(tmpDir, entry.name, 'SKILL.md');
          if (fs.existsSync(nested)) {
            skillMdPath = nested;
            skillRoot = path.join(tmpDir, entry.name);
            break;
          }
        }
      }
    }

    if (!skillMdPath) {
      throw new Error('No SKILL.md found in zip (checked root and one level deep)');
    }

    const skillContent = fs.readFileSync(skillMdPath, 'utf-8');
    const frontmatter = parseYamlFrontmatter(skillContent);

    if (!frontmatter.name) {
      throw new Error('SKILL.md is missing required "name" field in YAML frontmatter');
    }

    if (!SLUG_PATTERN.test(frontmatter.name)) {
      throw new Error(
        `Invalid skill name "${frontmatter.name}": must be lowercase, use hyphens, no consecutive hyphens`
      );
    }

    const skillDir = path.join(conversationDir(id), 'skills', frontmatter.name);
    if (fs.existsSync(skillDir)) {
      fs.rmSync(skillDir, { recursive: true, force: true });
    }

    // Copy extracted contents to skill directory
    copyDirRecursive(skillRoot, skillDir);

    updateConversation(id, {});

    return {
      name: frontmatter.name,
      description: frontmatter.description || '',
      fileCount: countFiles(skillDir),
    };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

function copyDirRecursive(src: string, dest: string): void {
  ensureDir(dest);
  const entries = fs.readdirSync(src, { withFileTypes: true });
  for (const entry of entries) {
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

export function deleteSkill(id: string, name: string): boolean {
  const skillDir = path.join(conversationDir(id), 'skills', name);
  if (!fs.existsSync(skillDir)) return false;
  fs.rmSync(skillDir, { recursive: true, force: true });
  updateConversation(id, {});
  return true;
}

export function getSkillFiles(id: string, name: string): { path: string; content: string }[] {
  const skillDir = path.join(conversationDir(id), 'skills', name);
  if (!fs.existsSync(skillDir)) return [];

  const files: { path: string; content: string }[] = [];

  function walk(dir: string, prefix: string): void {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      const relativePath = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        walk(fullPath, relativePath);
      } else {
        files.push({
          path: relativePath,
          content: fs.readFileSync(fullPath).toString('base64'),
        });
      }
    }
  }

  walk(skillDir, '');
  return files;
}

// ── Context Files ──────────────────────────────────────────────────────────
//
// User-uploaded files that are made available to the agent at /workspace/resources/.
// These are referenced in CLAUDE.md so the agent knows they exist.

export function listFiles(id: string): FileInfo[] {
  const filesDir = path.join(conversationDir(id), 'files');
  ensureDir(filesDir);

  const files = fs.readdirSync(filesDir, { withFileTypes: true });
  return files
    .filter(f => f.isFile())
    .map(f => ({
      name: f.name,
      size: fs.statSync(path.join(filesDir, f.name)).size,
    }));
}

export function saveFile(id: string, name: string, content: Buffer): FileInfo {
  const filesDir = path.join(conversationDir(id), 'files');
  ensureDir(filesDir);
  const filePath = path.join(filesDir, name);
  fs.writeFileSync(filePath, content);
  updateConversation(id, {});
  return { name, size: content.length };
}

export function getFileContent(id: string, name: string): Buffer | null {
  const filePath = path.join(conversationDir(id), 'files', name);
  if (!fs.existsSync(filePath)) return null;
  return fs.readFileSync(filePath);
}

export function deleteFile(id: string, name: string): boolean {
  const filePath = path.join(conversationDir(id), 'files', name);
  if (!fs.existsSync(filePath)) return false;
  fs.unlinkSync(filePath);
  updateConversation(id, {});
  return true;
}

// ── Agents ─────────────────────────────────────────────────────────────────
//
// Subagent definitions are stored as markdown files with YAML frontmatter:
//
//   ---
//   name: code-reviewer
//   description: "Reviews code for bugs and style issues"
//   tools: FileRead, Grep
//   model: sonnet
//   ---
//
//   You are a code reviewer. Analyze the provided code for...
//
// During hydration, these are written to .claude/agents/{name}.md in the container.

/** Parse an agent `.md` file into its structured fields (name, description, tools, model, prompt). */
function parseAgentFrontmatter(content: string): Partial<AgentInfo> {
  const { fields, body } = parseFrontmatter(content);
  if (!fields.name) return {};
  return {
    name: fields.name,
    description: fields.description,
    tools: fields.tools ? fields.tools.split(',').map(t => t.trim()) : [],
    model: fields.model || 'sonnet',
    prompt: body,
  };
}

/**
 * Serialize an AgentInfo into the markdown format used on disk:
 * YAML frontmatter (name, description, tools, model) followed by the prompt body.
 */
export function serializeAgentMd(agent: AgentInfo): string {
  const frontmatter = [
    '---',
    `name: ${agent.name}`,
    `description: "${agent.description}"`,
    `tools: ${agent.tools.join(', ')}`,
    `model: ${agent.model}`,
    '---',
  ].join('\n');
  return `${frontmatter}\n\n${agent.prompt}`;
}

/** List all agents defined for a conversation. */
export function listAgents(id: string): AgentInfo[] {
  const agentsDir = path.join(conversationDir(id), 'agents');
  ensureDir(agentsDir);

  const files = fs.readdirSync(agentsDir).filter(f => f.endsWith('.md'));
  const agents: AgentInfo[] = [];

  for (const file of files) {
    const content = fs.readFileSync(path.join(agentsDir, file), 'utf-8');
    const parsed = parseAgentFrontmatter(content);
    if (parsed.name) {
      agents.push({
        name: parsed.name,
        description: parsed.description || '',
        prompt: parsed.prompt || '',
        tools: parsed.tools || [],
        model: parsed.model || 'sonnet',
      });
    }
  }

  return agents;
}

/** Create (or overwrite) an agent definition for a conversation. */
export function createAgent(id: string, agent: AgentInfo): void {
  const agentsDir = path.join(conversationDir(id), 'agents');
  ensureDir(agentsDir);
  fs.writeFileSync(path.join(agentsDir, `${agent.name}.md`), serializeAgentMd(agent));
  updateConversation(id, {});
}

/** Delete an agent by name. Returns false if it didn't exist. */
export function deleteAgent(id: string, name: string): boolean {
  const agentPath = path.join(conversationDir(id), 'agents', `${name}.md`);
  if (!fs.existsSync(agentPath)) return false;
  fs.unlinkSync(agentPath);
  updateConversation(id, {});
  return true;
}

// ── Session ────────────────────────────────────────────────────────────────
//
// Session files are JSONL transcripts written by the SDK during a conversation.
// They're stored under data/conversations/{id}/session/ and hydrated into
// ~/.claude/projects/-workspace/ inside the container to enable multi-turn resume.

export function getSessionFiles(id: string): { name: string; content: string }[] {
  const sessionDir = path.join(conversationDir(id), 'session');
  ensureDir(sessionDir);

  const results: { name: string; content: string }[] = [];

  function walk(dir: string, prefix: string): void {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      const relativePath = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        walk(fullPath, relativePath);
      } else {
        results.push({
          name: relativePath,
          content: fs.readFileSync(fullPath, 'utf-8'),
        });
      }
    }
  }

  walk(sessionDir, '');
  return results;
}

export function saveSessionFiles(id: string, files: { name: string; content: string }[]): void {
  const sessionDir = path.join(conversationDir(id), 'session');
  ensureDir(sessionDir);

  for (const file of files) {
    const filePath = path.join(sessionDir, file.name);
    ensureDir(path.dirname(filePath));
    fs.writeFileSync(filePath, file.content);
  }
}

// ── Skill Files (raw) ───────────────────────────────────────────────────────
//
// Save individual skill files during dehydration (as opposed to ZIP upload).

export function saveSkillFile(id: string, skillName: string, filePath: string, base64Content: string): void {
  const skillDir = path.join(conversationDir(id), 'skills', skillName);
  const fullPath = path.join(skillDir, filePath);
  ensureDir(path.dirname(fullPath));
  fs.writeFileSync(fullPath, Buffer.from(base64Content, 'base64'));
}

// ── Output Files ────────────────────────────────────────────────────────────
//
// Agent-generated files from /workspace/output/ — preserved across hydration cycles.

export function saveOutputFile(id: string, filePath: string, base64Content: string): void {
  const outputDir = path.join(conversationDir(id), 'output');
  const fullPath = path.join(outputDir, filePath);
  ensureDir(path.dirname(fullPath));
  fs.writeFileSync(fullPath, Buffer.from(base64Content, 'base64'));
}

export function getOutputFiles(id: string): { path: string; content: string }[] {
  const outputDir = path.join(conversationDir(id), 'output');
  if (!fs.existsSync(outputDir)) return [];

  const files: { path: string; content: string }[] = [];

  function walk(dir: string, prefix: string): void {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      const relativePath = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        walk(fullPath, relativePath);
      } else {
        files.push({
          path: relativePath,
          content: fs.readFileSync(fullPath).toString('base64'),
        });
      }
    }
  }

  walk(outputDir, '');
  return files;
}

export function clearOutputFiles(id: string): void {
  const outputDir = path.join(conversationDir(id), 'output');
  if (fs.existsSync(outputDir)) {
    fs.rmSync(outputDir, { recursive: true, force: true });
  }
}

export function getMessages(id: string): any[] {
  const sessionDir = path.join(conversationDir(id), 'session');
  if (!fs.existsSync(sessionDir)) return [];

  const files = fs.readdirSync(sessionDir).filter(f => f.endsWith('.jsonl'));
  const messages: any[] = [];

  for (const file of files) {
    const content = fs.readFileSync(path.join(sessionDir, file), 'utf-8');
    const lines = content.split('\n').filter(l => l.trim());
    for (const line of lines) {
      try {
        messages.push(JSON.parse(line));
      } catch {
        // Skip corrupt lines
      }
    }
  }

  return messages;
}
