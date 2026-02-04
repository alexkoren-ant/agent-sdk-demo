// Hydration — populates the container's filesystem with conversation state.
//
// Called by the orchestrator before a chat session starts. The container is
// stateless between conversations, so hydration is what makes it "know about"
// a particular conversation's config, skills, files, and session history.
//
// Two directories are populated:
//   /workspace/      — project files the agent works with (CLAUDE.md, tools, resources)
//   ~/.claude/       — SDK session data for multi-turn resume

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { HydrateRequest } from './types';

const WORKSPACE = '/workspace';
const SESSION_DIR = path.join(os.homedir(), '.claude', 'projects', '-workspace');

/**
 * Write all conversation state into the container's filesystem.
 *
 * 1. Wipes the workspace to remove any leftover state from a previous conversation.
 * 2. Cleans the SDK session directory to prevent transcript leakage between conversations.
 * 3. Writes workspace files (CLAUDE.md, .system-prompt, skills, resources,
 *    .chat-config.json) from the base64-encoded entries in `request.files`.
 * 4. Writes session transcript files (JSONL) into ~/.claude/projects/-workspace/
 *    so the SDK can resume a previous conversation.
 */
export async function hydrate(request: HydrateRequest): Promise<void> {
  cleanWorkspace();
  cleanSessionDir();

  // Write workspace files (CLAUDE.md, skills, resources, etc.)
  for (const file of request.files) {
    const filePath = path.join(WORKSPACE, file.path);
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, Buffer.from(file.content, 'base64'));
  }

  // Write session files for resume (JSONL etc. under ~/.claude/projects/-workspace/)
  // The SDK looks for session transcripts here to restore conversation context.
  if (request.homeFiles?.length) {
    const dir = SESSION_DIR;
    fs.mkdirSync(dir, { recursive: true });
    for (const file of request.homeFiles) {
      const filePath = path.join(dir, file.path);
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      fs.writeFileSync(filePath, Buffer.from(file.content, 'base64'));
    }
  }
}

/** Remove all files from /workspace/ so hydration starts from a clean slate. */
function cleanWorkspace(): void {
  if (!fs.existsSync(WORKSPACE)) return;
  const entries = fs.readdirSync(WORKSPACE, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(WORKSPACE, entry.name);
    fs.rmSync(fullPath, { recursive: true, force: true });
  }
}

/** Remove all files from the SDK session directory to prevent transcript leakage between conversations. */
function cleanSessionDir(): void {
  if (!fs.existsSync(SESSION_DIR)) return;
  const entries = fs.readdirSync(SESSION_DIR, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(SESSION_DIR, entry.name);
    fs.rmSync(fullPath, { recursive: true, force: true });
  }
}
