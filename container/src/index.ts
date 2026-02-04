// Container entry point — this process runs inside each Docker container.
//
// It exposes an HTTP + WebSocket server on port 8080 (internal) that the
// orchestrator talks to. Each container is a stateless worker: the orchestrator
// hydrates it with conversation state before use and dehydrates it after.
//
// Endpoints:
//   GET  /health            — container status (idle/active/busy)
//   POST /hydrate           — load conversation state into /workspace and ~/.claude/
//   GET  /dehydrate         — extract session state for persistence
//   GET  /files             — recursive file tree of /workspace/
//   GET  /files/download/*  — download a file from /workspace/
//   WS   /chat              — WebSocket for real-time agent chat
//
// CRUD endpoints (container is source of truth while active):
//   GET/POST/DELETE /agents    — manage .claude/agents/*.md
//   GET/POST/DELETE /skills    — manage .claude/skills/
//   GET/POST/DELETE /resources — manage resources/ (context files)
//   GET/PUT         /config    — manage CLAUDE.md, .system-prompt, .chat-config.json

import express from 'express';
import { createServer } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { hydrate } from './hydrate';
import { dehydrate } from './dehydrate';
import { handleAgentQuery } from './agent';
import { HydrateRequest, HealthResponse } from './types';

const app = express();
app.use(express.json({ limit: '50mb' }));

const WORKSPACE = '/workspace';

let status: HealthResponse = { status: 'idle' };
let currentResume: string | undefined;

// ── Health ──────────────────────────────────────────────────────────────────

app.get('/health', (_req, res) => {
  res.json(status);
});

// ── Hydrate / Dehydrate ─────────────────────────────────────────────────────

app.post('/hydrate', async (req, res) => {
  try {
    const request: HydrateRequest = req.body;
    await hydrate(request);
    currentResume = request.resume;
    status = { status: 'active' };
    res.json({ ok: true });
  } catch (error: any) {
    console.error('Hydrate error:', error);
    res.status(500).json({ error: error.message });
  }
});

app.get('/dehydrate', async (_req, res) => {
  try {
    const result = await dehydrate();
    currentResume = undefined;
    status = { status: 'idle' };
    res.json(result);
  } catch (error: any) {
    console.error('Dehydrate error:', error);
    res.status(500).json({ error: error.message });
  }
});

// ── File tree / download ────────────────────────────────────────────────────

app.get('/files/download/:path(*)', (req, res) => {
  const filePath = path.resolve(WORKSPACE, req.params.path);
  if (!filePath.startsWith(WORKSPACE + '/')) return res.status(403).send('Forbidden');
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) return res.status(404).send('Not found');
  res.download(filePath);
});

app.get('/files', (_req, res) => {
  function walkDir(dir: string): any[] {
    if (!fs.existsSync(dir)) return [];
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    return entries
      .filter(e => e.name !== 'node_modules' && e.name !== '.git')
      .sort((a, b) => {
        if (a.isDirectory() && !b.isDirectory()) return -1;
        if (!a.isDirectory() && b.isDirectory()) return 1;
        return a.name.localeCompare(b.name);
      })
      .map(e => {
        const fullPath = path.join(dir, e.name);
        const relPath = path.relative(WORKSPACE, fullPath);
        if (e.isDirectory()) {
          return { name: e.name, path: relPath, type: 'directory', children: walkDir(fullPath) };
        }
        const stat = fs.statSync(fullPath);
        return { name: e.name, path: relPath, type: 'file', size: stat.size };
      });
  }

  res.json({ tree: walkDir(WORKSPACE) });
});

// ── Agents CRUD ─────────────────────────────────────────────────────────────

const AGENTS_DIR = path.join(WORKSPACE, '.claude', 'agents');

/** Slug validation: lowercase alpha start, alphanumeric segments separated by single hyphens. */
const SLUG_PATTERN = /^[a-z][a-z0-9]*(-[a-z0-9]+)*$/;

interface AgentFrontmatter {
  name: string;
  description: string;
  tools: string[];
  model: string;
  prompt: string;
}

function serializeAgentMd(agent: AgentFrontmatter): string {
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

function parseAgentFile(filePath: string): AgentFrontmatter | null {
  const content = fs.readFileSync(filePath, 'utf-8');
  const { fields, body } = parseFrontmatter(content);
  if (!fields.name) return null;
  return {
    name: fields.name,
    description: fields.description || '',
    tools: fields.tools ? fields.tools.split(',').map(t => t.trim()) : [],
    model: fields.model || 'sonnet',
    prompt: body,
  };
}

app.get('/agents', (_req, res) => {
  if (!fs.existsSync(AGENTS_DIR)) {
    return res.json([]);
  }
  const files = fs.readdirSync(AGENTS_DIR).filter(f => f.endsWith('.md'));
  const agents: AgentFrontmatter[] = [];
  for (const file of files) {
    const agent = parseAgentFile(path.join(AGENTS_DIR, file));
    if (agent) agents.push(agent);
  }
  res.json(agents);
});

app.post('/agents', (req, res) => {
  const { name, description, prompt, tools, model } = req.body;
  if (!name || !description || !prompt) {
    return res.status(400).json({ error: 'name, description, and prompt are required' });
  }
  if (!SLUG_PATTERN.test(name)) {
    return res.status(400).json({
      error: `Invalid agent name "${name}": must be lowercase, use hyphens, no consecutive hyphens`,
    });
  }
  fs.mkdirSync(AGENTS_DIR, { recursive: true });
  const agent: AgentFrontmatter = {
    name,
    description,
    prompt,
    tools: tools || [],
    model: model || 'sonnet',
  };
  fs.writeFileSync(path.join(AGENTS_DIR, `${name}.md`), serializeAgentMd(agent));
  res.status(201).json(agent);
});

app.delete('/agents/:name', (req, res) => {
  const agentPath = path.join(AGENTS_DIR, `${req.params.name}.md`);
  if (!fs.existsSync(agentPath)) {
    return res.status(404).json({ error: 'Agent not found' });
  }
  fs.unlinkSync(agentPath);
  res.status(204).send();
});

// ── Skills CRUD ─────────────────────────────────────────────────────────────

const SKILLS_DIR = path.join(WORKSPACE, '.claude', 'skills');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const AdmZip = require('adm-zip');

function parseSkillFrontmatter(content: string): { name?: string; description?: string } {
  const { fields } = parseFrontmatter(content);
  return { name: fields.name, description: fields.description };
}

function countFiles(dir: string): number {
  let count = 0;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isFile()) count++;
    else if (entry.isDirectory()) count += countFiles(path.join(dir, entry.name));
  }
  return count;
}

function copyDirRecursive(src: string, dest: string): void {
  fs.mkdirSync(dest, { recursive: true });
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

app.get('/skills', (_req, res) => {
  if (!fs.existsSync(SKILLS_DIR)) {
    return res.json([]);
  }
  const dirs = fs.readdirSync(SKILLS_DIR, { withFileTypes: true });
  const skills: { name: string; description: string; fileCount: number }[] = [];
  for (const dir of dirs) {
    if (!dir.isDirectory()) continue;
    const skillMdPath = path.join(SKILLS_DIR, dir.name, 'SKILL.md');
    if (fs.existsSync(skillMdPath)) {
      const content = fs.readFileSync(skillMdPath, 'utf-8');
      const fm = parseSkillFrontmatter(content);
      skills.push({
        name: fm.name || dir.name,
        description: fm.description || '',
        fileCount: countFiles(path.join(SKILLS_DIR, dir.name)),
      });
    }
  }
  res.json(skills);
});

app.post('/skills', (req, res) => {
  const { zip } = req.body;
  if (!zip) {
    return res.status(400).json({ error: 'zip (base64-encoded) is required' });
  }
  try {
    const zipBuffer = Buffer.from(zip, 'base64');
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'skill-'));

    try {
      const archive = new AdmZip(zipBuffer);
      archive.extractAllTo(tmpDir, true);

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
      const fm = parseSkillFrontmatter(skillContent);
      if (!fm.name) {
        throw new Error('SKILL.md is missing required "name" field in YAML frontmatter');
      }
      if (!SLUG_PATTERN.test(fm.name)) {
        throw new Error(
          `Invalid skill name "${fm.name}": must be lowercase, use hyphens, no consecutive hyphens`
        );
      }

      const skillDir = path.join(SKILLS_DIR, fm.name);
      if (fs.existsSync(skillDir)) {
        fs.rmSync(skillDir, { recursive: true, force: true });
      }
      fs.mkdirSync(SKILLS_DIR, { recursive: true });
      copyDirRecursive(skillRoot, skillDir);

      const skill = {
        name: fm.name,
        description: fm.description || '',
        fileCount: countFiles(skillDir),
      };
      res.status(201).json(skill);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

app.delete('/skills/:name', (req, res) => {
  const skillDir = path.join(SKILLS_DIR, req.params.name);
  if (!fs.existsSync(skillDir)) {
    return res.status(404).json({ error: 'Skill not found' });
  }
  fs.rmSync(skillDir, { recursive: true, force: true });
  res.status(204).send();
});

// ── Resources (context files) CRUD ──────────────────────────────────────────

const RESOURCES_DIR = path.join(WORKSPACE, 'resources');

app.get('/resources', (_req, res) => {
  if (!fs.existsSync(RESOURCES_DIR)) {
    return res.json([]);
  }
  const files = fs.readdirSync(RESOURCES_DIR, { withFileTypes: true });
  const result = files
    .filter(f => f.isFile())
    .map(f => ({
      name: f.name,
      size: fs.statSync(path.join(RESOURCES_DIR, f.name)).size,
    }));
  res.json(result);
});

app.post('/resources', (req, res) => {
  const { name, content } = req.body;
  if (!name || !content) {
    return res.status(400).json({ error: 'name and content are required' });
  }
  fs.mkdirSync(RESOURCES_DIR, { recursive: true });
  const buffer = Buffer.from(content, 'base64');
  fs.writeFileSync(path.join(RESOURCES_DIR, name), buffer);

  // Update CLAUDE.md with resource listing
  updateClaudeMdResources();

  res.status(201).json({ name, size: buffer.length });
});

app.delete('/resources/:name', (req, res) => {
  const filePath = path.join(RESOURCES_DIR, req.params.name);
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'File not found' });
  }
  fs.unlinkSync(filePath);

  // Update CLAUDE.md with resource listing
  updateClaudeMdResources();

  res.status(204).send();
});

/** Append or update the "Available Resources" section in CLAUDE.md. */
function updateClaudeMdResources(): void {
  const claudeMdPath = path.join(WORKSPACE, 'CLAUDE.md');
  if (!fs.existsSync(claudeMdPath)) return;

  let claudeMd = fs.readFileSync(claudeMdPath, 'utf-8');

  // Remove existing resources section
  claudeMd = claudeMd.replace(/\n\n## Available Resources\n[\s\S]*$/, '');

  // Re-add if resources exist
  if (fs.existsSync(RESOURCES_DIR)) {
    const files = fs.readdirSync(RESOURCES_DIR, { withFileTypes: true })
      .filter(f => f.isFile());
    if (files.length > 0) {
      claudeMd += '\n\n## Available Resources\n' +
        files.map(f => `- /workspace/resources/${f.name}`).join('\n');
    }
  }

  fs.writeFileSync(claudeMdPath, claudeMd);
}

// ── Config CRUD ─────────────────────────────────────────────────────────────

app.get('/config', (_req, res) => {
  const result: Record<string, any> = {};

  // Read CLAUDE.md
  const claudeMdPath = path.join(WORKSPACE, 'CLAUDE.md');
  if (fs.existsSync(claudeMdPath)) {
    result.claudeMd = fs.readFileSync(claudeMdPath, 'utf-8');
  }

  // Read .system-prompt
  const systemPromptPath = path.join(WORKSPACE, '.system-prompt');
  if (fs.existsSync(systemPromptPath)) {
    result.systemPrompt = fs.readFileSync(systemPromptPath, 'utf-8');
  }

  // Read .chat-config.json
  const chatConfigPath = path.join(WORKSPACE, '.chat-config.json');
  if (fs.existsSync(chatConfigPath)) {
    try {
      const chatConfig = JSON.parse(fs.readFileSync(chatConfigPath, 'utf-8'));
      if (chatConfig.model) result.model = chatConfig.model;
      if (chatConfig.permissionMode) result.permissionMode = chatConfig.permissionMode;
      if (chatConfig.allowedTools) result.allowedTools = chatConfig.allowedTools;
      if (chatConfig.enabledHooks) result.enabledHooks = chatConfig.enabledHooks;
    } catch {
      // ignore corrupt config
    }
  }

  res.json(result);
});

app.put('/config', (req, res) => {
  const body = req.body;

  // Write CLAUDE.md
  if (body.claudeMd !== undefined) {
    fs.writeFileSync(path.join(WORKSPACE, 'CLAUDE.md'), body.claudeMd);
  }

  // Write .system-prompt
  if (body.systemPrompt !== undefined) {
    if (body.systemPrompt) {
      fs.writeFileSync(path.join(WORKSPACE, '.system-prompt'), body.systemPrompt);
    } else {
      const sp = path.join(WORKSPACE, '.system-prompt');
      if (fs.existsSync(sp)) fs.unlinkSync(sp);
    }
  }

  // Write .chat-config.json
  if (body.model !== undefined || body.permissionMode !== undefined ||
      body.allowedTools !== undefined || body.enabledHooks !== undefined) {
    const chatConfigPath = path.join(WORKSPACE, '.chat-config.json');
    let chatConfig: Record<string, any> = {};
    if (fs.existsSync(chatConfigPath)) {
      try {
        chatConfig = JSON.parse(fs.readFileSync(chatConfigPath, 'utf-8'));
      } catch {
        chatConfig = {};
      }
    }
    if (body.model !== undefined) chatConfig.model = body.model;
    if (body.permissionMode !== undefined) chatConfig.permissionMode = body.permissionMode;
    if (body.allowedTools !== undefined) chatConfig.allowedTools = body.allowedTools;
    if (body.enabledHooks !== undefined) chatConfig.enabledHooks = body.enabledHooks;
    fs.writeFileSync(chatConfigPath, JSON.stringify(chatConfig, null, 2));
  }

  res.json({ ok: true });
});

// ── WebSocket server for chat ───────────────────────────────────────────────

const server = createServer(app);

const wss = new WebSocketServer({ server, path: '/chat' });

wss.on('connection', (ws: WebSocket) => {
  console.log('Chat WebSocket connected');
  status = { ...status, status: 'busy' };

  ws.on('message', async (data: Buffer) => {
    try {
      const message = JSON.parse(data.toString());
      if (message.content) {
        const sessionId = await handleAgentQuery(ws, message.content, currentResume);
        if (sessionId) {
          currentResume = sessionId;
        }
      }
    } catch (error: any) {
      console.error('Chat error:', error);
      ws.send(JSON.stringify({
        type: 'result',
        subtype: 'error',
        content: error.message || 'Chat error',
      }));
    }
  });

  ws.on('close', () => {
    console.log('Chat WebSocket disconnected');
    if (status.status === 'busy') {
      status = { ...status, status: 'active' };
    }
  });
});

const PORT = process.env.PORT || 8080;
server.listen(PORT, () => {
  console.log(`Agent container listening on port ${PORT}`);
});
